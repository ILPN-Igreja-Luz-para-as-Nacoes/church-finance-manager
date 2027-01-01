import type { Actor, Assignment } from './access';
import { listChallenges, openChallenge, updateChallenge } from './challenges';
import { handle, reportData, RESOURCES } from './finance';
import { act, budgetPreview, listProposals, proposalDetail, setSwitch, submissionState, submit } from './proposals';
import type { Repo } from './repo';
import { cookie, createToken, MAX_AGE, readToken } from './session';
import { ApiError, ROLES, type Role, type Row, type Tab } from './types';
import { fail, text, version } from './validate';

export interface Deps {
  settings: {
    googleClientId: string;
    environment: string;
    orgName: string;
    contactEmail: string;
    sessionSecret: string;
    bootstrapAdmin: string;
    timeZone: string;
  };
  repo: () => Repo;
  now?: () => Date;
  verifyGoogle: (credential: string) => Promise<{ email: string; name: string; emailVerified: boolean }>;
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers },
  });

function email(value: unknown): string {
  const out = text(value, 254).toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(out) ? out : fail(400, 'invalid_email');
}

const flag = (value: unknown): string => (typeof value === 'boolean' ? String(value) : fail(400, 'invalid'));

const toAssignment = (r: Row): Assignment => ({
  campusId: r.campusId,
  role: r.role as Role,
  ...(r.ministryId ? { ministryId: r.ministryId } : {}),
});

export function createApi({ settings, repo, verifyGoogle, now = () => new Date() }: Deps) {
  const secret = () => (settings.sessionSecret.length >= 32 ? settings.sessionSecret : fail(500, 'not_configured'));

  async function rolesOf(userId: string): Promise<(Assignment & { id: string })[]> {
    return (await repo().list('UserRoles'))
      .filter((r) => r.userId === userId)
      .map((r) => ({ id: r.id, ...toAssignment(r) }));
  }

  async function findUser(address: string) {
    return (await repo().list('Users')).find((u) => u.email.toLowerCase() === address);
  }

  async function toActor(user: Row): Promise<Actor> {
    const roles = (await rolesOf(user.id)).map(({ id, ...assignment }) => assignment);
    return { id: user.id, email: user.email, name: user.name, isAdmin: user.isAdmin === 'true', roles };
  }

  /** Roles are re-read on each request, so revoking access does not wait for the session to expire. */
  async function authenticate(req: Request): Promise<Actor> {
    const address = readToken(req.headers.get('cookie'), secret()) ?? fail(401, 'signed_out');
    const user = await findUser(address);
    if (!user || user.isActive !== 'true') fail(401, 'signed_out');
    return toActor(user!);
  }

  const audit = (actor: Actor, action: string, entity: string, entityId: string, before: unknown, after: unknown) =>
    repo().insert(
      'AuditLog',
      {
        at: new Date().toISOString(),
        userId: actor.id,
        action,
        entity,
        entityId,
        before: before ? JSON.stringify(before) : '',
        after: after ? JSON.stringify(after) : '',
      },
      actor.id,
    );

  const requireAdmin = (actor: Actor) => actor.isAdmin || fail(403, 'forbidden');

  /** Campus ids on which the actor may grant Public access. */
  async function grantable(actor: Actor): Promise<Set<string>> {
    const all = (await repo().list('Campuses')).map((c) => c.id);
    const own = actor.roles.filter((r) => r.role === 'editor').map((r) => r.campusId);
    const ids = actor.isAdmin ? all : all.filter((id) => own.includes(id));
    if (!actor.isAdmin && !own.length) fail(403, 'forbidden');
    return new Set(ids);
  }

  async function signIn(body: any): Promise<Response> {
    const key = secret();
    const google = await verifyGoogle(text(body.credential, 4096)).catch(() => fail(401, 'google_failed'));
    if (!google.emailVerified) fail(401, 'google_failed');
    const address = google.email.toLowerCase();
    let user = await findUser(address);

    // The bootstrap address can create the first Admin, or recover when no active Admin is left.
    if (address === settings.bootstrapAdmin.trim().toLowerCase()) {
      const hasAdmin = (await repo().list('Users')).some((u) => u.isAdmin === 'true' && u.isActive === 'true');
      if (!hasAdmin) {
        user = user
          ? await repo().update('Users', user.id, { isAdmin: 'true', isActive: 'true' }, null, user.id)
          : await repo().insert(
              'Users',
              { email: address, name: google.name || address, isAdmin: 'true', isActive: 'true' },
              'bootstrap',
            );
      }
    }
    if (!user || user.isActive !== 'true') fail(403, 'no_access');
    const actor = await toActor(user!);
    if (!actor.isAdmin && !actor.roles.length) fail(403, 'no_access');
    return json({ user: actor }, 200, { 'Set-Cookie': cookie(createToken(address, key), MAX_AGE) });
  }

  async function usedBy(campusId: string, tabs: Tab[]) {
    for (const tab of tabs) if ((await repo().list(tab)).some((r) => r.campusId === campusId)) return true;
    return false;
  }

  async function campusValues(body: any, id?: string): Promise<Row> {
    const values = {
      shortName: text(body.shortName, 12),
      name: text(body.name),
      color: text(body.color, 7),
      currency: text(body.currency, 3).toUpperCase(),
    };
    if (!/^#[0-9a-f]{6}$/i.test(values.color)) fail(400, 'invalid');
    if (!Intl.supportedValuesOf('currency').includes(values.currency)) fail(400, 'invalid_currency');
    const duplicate = (await repo().list('Campuses')).some(
      (c) => c.id !== id && c.shortName.toLowerCase() === values.shortName.toLowerCase(),
    );
    if (duplicate) fail(409, 'duplicate');
    const current = id ? (await repo().list('Campuses')).find((c) => c.id === id) : undefined;
    if (current && current.currency !== values.currency && (await usedBy(id!, ['IncomeRecords', 'ExpenseRecords', 'IncomeForecasts', 'ExpenseForecasts', 'Proposals']))) {
      fail(409, 'currency_locked');
    }
    return values;
  }

  async function campuses(req: Request, actor: Actor, id: string | undefined, body: any, url: URL) {
    const all = await repo().list('Campuses');
    if (req.method === 'GET') {
      const mine = new Set(actor.roles.map((r) => r.campusId));
      return json({ campuses: actor.isAdmin ? all : all.filter((c) => mine.has(c.id)) });
    }
    requireAdmin(actor);
    if (req.method === 'POST' && !id) {
      const row = await repo().insert('Campuses', await campusValues(body), actor.id);
      await audit(actor, 'create', 'Campus', row.id, null, row);
      return json({ campus: row }, 201);
    }
    const before = all.find((c) => c.id === id) ?? fail(404, 'not_found');
    if (req.method === 'PUT') {
      const row = await repo().update('Campuses', before.id, await campusValues(body, id), version(body.version), actor.id);
      await audit(actor, 'update', 'Campus', row.id, before, row);
      return json({ campus: row });
    }
    if (req.method === 'DELETE') {
      if (await usedBy(before.id, ['UserRoles', 'Ministries', 'Events', 'IncomeRecords', 'ExpenseRecords', 'IncomeForecasts', 'ExpenseForecasts', 'Proposals'])) fail(409, 'in_use');
      await repo().remove('Campuses', before.id, version(Number(url.searchParams.get('version'))), actor.id);
      await audit(actor, 'delete', 'Campus', before.id, before, null);
      return json({ ok: true });
    }
    return fail(405, 'method_not_allowed');
  }

  const keyOf = (a: Assignment) => `${a.campusId}:${a.role}:${a.ministryId ?? ''}`;

  async function assignments(value: unknown): Promise<Assignment[]> {
    if (!Array.isArray(value)) fail(400, 'invalid');
    const known = new Set((await repo().list('Campuses')).map((c) => c.id));
    const ministries = await repo().list('Ministries');
    const unique = new Map<string, Assignment>();
    for (const item of value as any[]) {
      if (!known.has(item?.campusId) || !ROLES.includes(item?.role)) fail(400, 'invalid');
      const next: Assignment = { campusId: item.campusId, role: item.role };
      if (next.role === 'ministry') {
        const ministry = ministries.find((m) => m.id === item.ministryId && m.campusId === next.campusId);
        next.ministryId = ministry?.id ?? fail(400, 'ministry_required');
      }
      unique.set(keyOf(next), next);
    }
    return [...unique.values()];
  }

  async function replaceRoles(userId: string, next: Assignment[], actor: Actor) {
    const current = await rolesOf(userId);
    for (const old of current.filter((c) => !next.some((n) => keyOf(c) === keyOf(n)))) {
      await repo().remove('UserRoles', old.id, null, actor.id);
    }
    for (const added of next.filter((n) => !current.some((c) => keyOf(c) === keyOf(n)))) {
      await repo().insert('UserRoles', { userId, ...added, ministryId: added.ministryId ?? '' }, actor.id);
    }
  }

  const present = (user: Row, roles: Assignment[]) => ({
    id: user.id,
    email: user.email,
    name: user.name,
    isAdmin: user.isAdmin === 'true',
    isActive: user.isActive === 'true',
    version: Number(user.version),
    roles,
  });

  async function users(req: Request, actor: Actor, id: string | undefined, body: any) {
    if (req.method === 'GET') {
      const scope = await grantable(actor);
      const roles = await repo().list('UserRoles');
      const list = (await repo().list('Users')).map((u) =>
        present(
          u,
          roles
            .filter((r) => r.userId === u.id && (actor.isAdmin || scope.has(r.campusId)))
            .map(toAssignment),
        ),
      );
      if (actor.isAdmin) return json({ users: list });
      // Editors only see the people attached to their own campuses, without admin flags.
      return json({ users: list.filter((u) => u.roles.length).map((u) => ({ ...u, isAdmin: false })) });
    }

    requireAdmin(actor);
    if (req.method === 'POST' && !id) {
      const address = email(body.email);
      if (await findUser(address)) fail(409, 'duplicate');
      const values = { email: address, name: text(body.name), isAdmin: flag(body.isAdmin), isActive: flag(body.isActive) };
      const roles = await assignments(body.roles);
      const row = await repo().insert('Users', values, actor.id);
      await replaceRoles(row.id, roles, actor);
      await audit(actor, 'create', 'User', row.id, null, present(row, roles));
      return json({ user: present(row, roles) }, 201);
    }
    if (req.method === 'PUT' && id) {
      const before = (await repo().list('Users')).find((u) => u.id === id) ?? fail(404, 'not_found');
      const values = { name: text(body.name), isAdmin: flag(body.isAdmin), isActive: flag(body.isActive) };
      if (id === actor.id && (values.isAdmin !== 'true' || values.isActive !== 'true')) fail(409, 'self_lockout');
      const roles = await assignments(body.roles);
      const previous = present(before, await rolesOf(id));
      const row = await repo().update('Users', id, values, version(body.version), actor.id);
      await replaceRoles(id, roles, actor);
      await audit(actor, 'update', 'User', id, previous, present(row, roles));
      return json({ user: present(row, roles) });
    }
    return fail(405, 'method_not_allowed');
  }

  async function publicAccess(req: Request, actor: Actor, userId: string | undefined, campusId: string | undefined, body: any) {
    const scope = await grantable(actor);
    if (req.method === 'POST' && !userId) {
      const address = email(body.email);
      const campusIds: string[] = Array.isArray(body.campusIds) && body.campusIds.length ? body.campusIds : fail(400, 'invalid');
      if (!campusIds.every((c) => scope.has(c))) fail(403, 'forbidden');
      let user = await findUser(address);
      if (user && user.isActive !== 'true') fail(409, 'inactive_user');
      user ??= await repo().insert(
        'Users',
        { email: address, name: text(body.name), isAdmin: 'false', isActive: 'true' },
        actor.id,
      );
      const current = await rolesOf(user.id);
      for (const id of new Set(campusIds)) {
        if (current.some((r) => r.campusId === id && r.role === 'public')) continue;
        await repo().insert('UserRoles', { userId: user.id, campusId: id, role: 'public', ministryId: '' }, actor.id);
      }
      await audit(actor, 'grant_public', 'User', user.id, null, { campusIds });
      return json({ ok: true }, 201);
    }
    if (req.method === 'DELETE' && userId && campusId) {
      if (!scope.has(campusId)) fail(403, 'forbidden');
      const role = (await rolesOf(userId)).find((r) => r.campusId === campusId && r.role === 'public') ?? fail(404, 'not_found');
      await repo().remove('UserRoles', role.id, null, actor.id);
      await audit(actor, 'revoke_public', 'User', userId, { campusId }, null);
      return json({ ok: true });
    }
    return fail(405, 'method_not_allowed');
  }

  async function route(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const [resource, a, b] = url.pathname.replace(/^\/api\//, '').split('/');

    if (req.method !== 'GET') {
      // CSRF protection: state changes must come from this site.
      const origin = req.headers.get('origin');
      if (!origin || new URL(origin).host !== (req.headers.get('host') ?? url.host)) fail(403, 'bad_origin');
    }
    // Checks made before a change must see the current sheet, not a cached copy.
    const change = req.method !== 'GET';
    const body: any = ['POST', 'PUT'].includes(req.method) ? ((await req.json().catch(() => null)) ?? {}) : {};

    if (resource === 'config' && req.method === 'GET') {
      const { googleClientId, environment, orgName, contactEmail } = settings;
      return json({ googleClientId, environment, orgName, contactEmail });
    }
    if (resource === 'auth' && a === 'google' && req.method === 'POST') return signIn(body);
    if (resource === 'auth' && a === 'logout' && req.method === 'POST') {
      return json({ ok: true }, 200, { 'Set-Cookie': cookie('', 0) });
    }

    if (change) repo().invalidate();
    const actor = await authenticate(req);
    if (resource === 'me' && req.method === 'GET') return json({ user: actor });
    if (resource === 'campuses') return campuses(req, actor, a, body, url);
    if (resource === 'users') return users(req, actor, a, body);
    if (resource === 'public-access') return publicAccess(req, actor, a, b, body);
    const context = () => ({
      repo: repo(),
      actor,
      timeZone: settings.timeZone,
      audit: (action: string, entity: string, id: string, before: unknown, after: unknown) =>
        audit(actor, action, entity, id, before, after),
    });
    if (resource === 'report-data' && req.method === 'GET') return json(await reportData(context()));
    if (resource === 'budget-preview' && req.method === 'GET') return json(await budgetPreview(context()));
    if (resource === 'submission') {
      if (req.method === 'GET' && !a) return json(await submissionState(context(), now()));
      if (req.method === 'PUT' && a) return json(await setSwitch(context(), a, body.open));
    }
    if (resource === 'proposals') {
      if (req.method === 'GET') return json(a ? await proposalDetail(context(), a) : await listProposals(context()));
      if (req.method === 'POST' && !a) return json(await submit(context(), body, now()), 201);
      if (req.method === 'POST' && a && b) return json(await act(context(), a, b, body, now()));
    }
    if (resource === 'challenges') {
      if (req.method === 'GET' && !a) return json(await listChallenges(context()));
      if (req.method === 'POST' && !a) return json(await openChallenge(context(), body), 201);
      if (req.method === 'POST' && a && b) return json(await updateChallenge(context(), a, b, body));
    }
    if (Object.hasOwn(RESOURCES, resource)) {
      const result = await handle(RESOURCES[resource], context(), req.method, a, body, url);
      return json(result.body, result.status);
    }
    return fail(404, 'not_found');
  }

  return async (req: Request): Promise<Response> => {
    try {
      return await route(req);
    } catch (error) {
      if (error instanceof ApiError) return json({ error: error.code }, error.status);
      if ((error as { response?: { status?: number } }).response?.status === 429) return json({ error: 'busy' }, 503);
      // Log the message only: full Google API errors can carry request data.
      console.error(error instanceof Error ? error.message : 'unknown error');
      return json({ error: 'server_error' }, 500);
    }
  };
}
