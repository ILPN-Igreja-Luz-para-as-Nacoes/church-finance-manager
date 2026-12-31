import { beforeEach } from 'vitest';
import { createApi } from '../server/api';
import { MemoryBackend, Repo } from '../server/repo';

const ORIGIN = 'https://cfm.example';
export const secret = 'x'.repeat(32);
export let repo: Repo;
/** Tests move this to open or close the submission window. */
export const clock = { now: new Date('2026-12-30T12:00:00Z') };
let api: ReturnType<typeof createApi>;

beforeEach(() => {
  clock.now = new Date('2026-12-30T12:00:00Z');
  repo = new Repo(new MemoryBackend());
  api = createApi({
    settings: {
      googleClientId: 'id', environment: 'Development', orgName: 'Org', contactEmail: 'a@b.co',
      sessionSecret: secret, bootstrapAdmin: 'boss@example.com', timeZone: 'America/Toronto',
    },
    repo: () => repo,
    now: () => clock.now,
    // The "credential" is simply the email in tests.
    verifyGoogle: async (email) => ({ email, name: email.split('@')[0], emailVerified: true }),
  });
});

export async function call(method: string, path: string, body?: unknown, cookie = '', origin = ORIGIN) {
  const response = await api(
    new Request(`${ORIGIN}/api/${path}`, {
      method,
      headers: { cookie, origin },
      body: body ? JSON.stringify(body) : undefined,
    }),
  );
  return { status: response.status, body: (await response.json()) as any, cookie: response.headers.get('set-cookie')?.split(';')[0] ?? '' };
}

export const signIn = (email: string) => call('POST', 'auth/google', { credential: email });
export const campusBody = { shortName: 'MTL', name: 'Montreal', color: '#112233', currency: 'CAD' };

export async function setup() {
  const admin = (await signIn('boss@example.com')).cookie;
  const campus = (await call('POST', 'campuses', campusBody, admin)).body.campus;
  const other = (await call('POST', 'campuses', { ...campusBody, shortName: 'SAT' }, admin)).body.campus;
  const ministry = (await call('POST', 'ministries', { campusId: campus.id, name: 'Youth' }, admin)).body.item;
  const addUser = (email: string, role: string, campusId = campus.id) => {
    const assignment = { campusId, role, ...(role === 'ministry' ? { ministryId: ministry.id } : {}) };
    return call('POST', 'users', { email, name: email, isAdmin: false, isActive: true, roles: [assignment] }, admin);
  };
  return { admin, campus, other, ministry, addUser };
}

