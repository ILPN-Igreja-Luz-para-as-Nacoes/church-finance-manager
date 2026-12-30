import { describe, expect, it } from 'vitest';
import { createToken, readToken } from '../server/session';
import { call, campusBody, repo, secret, setup, signIn } from './helpers';

describe('sign-in', () => {
  it('bootstraps the first admin and refuses unknown accounts', async () => {
    expect((await signIn('stranger@example.com')).body.error).toBe('no_access');
    const boss = await signIn('boss@example.com');
    expect(boss.body.user.isAdmin).toBe(true);
    expect((await call('GET', 'me', undefined, boss.cookie)).status).toBe(200);
  });

  it('rejects forged, expired and missing sessions', async () => {
    await signIn('boss@example.com');
    const forged = `cfm_session=${createToken('boss@example.com', 'y'.repeat(32))}`;
    expect((await call('GET', 'me', undefined, forged)).status).toBe(401);
    expect((await call('GET', 'me')).status).toBe(401);
    expect(readToken(`cfm_session=${createToken('a@b.co', secret, 0)}`, secret)).toBeNull();
  });

  it('rejects changes from another origin', async () => {
    const admin = (await signIn('boss@example.com')).cookie;
    const result = await call('POST', 'campuses', campusBody, admin, 'https://evil.example');
    expect(result.body.error).toBe('bad_origin');
  });

  it('ends access as soon as a user is deactivated', async () => {
    const { admin, addUser } = await setup();
    const user = (await addUser('aud@example.com', 'auditor')).body.user;
    const session = (await signIn('aud@example.com')).cookie;
    await call('PUT', `users/${user.id}`, { ...user, isActive: false }, admin);
    expect((await call('GET', 'me', undefined, session)).status).toBe(401);
  });
});

describe('permissions', () => {
  it('keeps auditors, board members, leaders and public read-only', async () => {
    const { campus, addUser } = await setup();
    for (const role of ['auditor', 'board', 'ministry', 'public']) {
      await addUser(`${role}@example.com`, role);
      const session = (await signIn(`${role}@example.com`)).cookie;
      expect((await call('POST', 'campuses', campusBody, session)).status).toBe(403);
      expect((await call('GET', 'users', undefined, session)).status).toBe(403);
      expect((await call('POST', 'public-access', { email: 'z@example.com', name: 'Z', campusIds: [campus.id] }, session)).status).toBe(403);
      expect((await call('GET', 'campuses', undefined, session)).body.campuses.map((c: any) => c.id)).toEqual([campus.id]);
    }
  });

  it('lets editors grant and revoke Public access on their campus only', async () => {
    const { campus, other, addUser } = await setup();
    await addUser('ed@example.com', 'editor');
    const editor = (await signIn('ed@example.com')).cookie;
    const grant = (campusId: string) => call('POST', 'public-access', { email: 'New@Example.com', name: 'New', campusIds: [campusId] }, editor);

    expect((await grant(other.id)).status).toBe(403);
    expect((await grant(campus.id)).status).toBe(201);
    const member = await signIn('new@example.com');
    expect(member.body.user.roles).toEqual([{ campusId: campus.id, role: 'public' }]);
    expect((await call('PUT', `users/${member.body.user.id}`, {}, editor)).status).toBe(403);
    expect((await call('DELETE', `public-access/${member.body.user.id}/${campus.id}`, undefined, editor)).status).toBe(200);
    expect((await signIn('new@example.com')).body.error).toBe('no_access');
  });

  it('stops an admin from locking themselves out', async () => {
    const { admin } = await setup();
    const me = (await call('GET', 'users', undefined, admin)).body.users.find((u: any) => u.isAdmin);
    const result = await call('PUT', `users/${me.id}`, { ...me, isAdmin: false }, admin);
    expect(result.body.error).toBe('self_lockout');
  });
});

describe('campuses', () => {
  it('detects stale updates, duplicates and campuses in use', async () => {
    const { admin, campus, addUser } = await setup();
    expect((await call('POST', 'campuses', { ...campusBody, shortName: 'mtl' }, admin)).body.error).toBe('duplicate');
    const update = { ...campusBody, name: 'Montréal', version: 1 };
    expect((await call('PUT', `campuses/${campus.id}`, update, admin)).status).toBe(200);
    expect((await call('PUT', `campuses/${campus.id}`, update, admin)).body.error).toBe('conflict');
    await addUser('p@example.com', 'public');
    expect((await call('DELETE', `campuses/${campus.id}?version=2`, undefined, admin)).body.error).toBe('in_use');
  });

  it('writes an audit entry', async () => {
    await setup();
    expect((await repo.list('AuditLog')).map((a) => a.action)).toContain('create');
  });
});
