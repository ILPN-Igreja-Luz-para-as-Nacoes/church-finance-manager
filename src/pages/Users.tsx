import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { api, ROLES, type Campus, type Ministry, type Role, type User } from '../api';
import { list } from '../hooks';
import { useApp } from '../context';

const blank: User = { id: '', email: '', name: '', isAdmin: false, isActive: true, roles: [], version: 0 };

export default function Users() {
  const { t } = useTranslation();
  const { me, setMe } = useApp();
  const admin = me!.isAdmin;
  const [users, setUsers] = useState<User[] | null>(null);
  const [campuses, setCampuses] = useState<Campus[]>([]);
  const [ministries, setMinistries] = useState<Ministry[]>([]);
  const [form, setForm] = useState<User>(blank);
  const [grantTo, setGrantTo] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Editors may only grant access on the campuses they edit.
  const mine = admin ? campuses : campuses.filter((c) => me!.roles.some((r) => r.campusId === c.id && r.role === 'editor'));
  const shortName = (id: string) => campuses.find((c) => c.id === id)?.shortName ?? '?';

  const load = useCallback(async () => {
    const [u, c, m] = await Promise.all([
      api<{ users: User[] }>('users'),
      api<{ campuses: Campus[] }>('campuses'),
      list<Ministry>('ministries'),
    ]);
    setMinistries(m);
    setUsers(u.users);
    setCampuses(c.campuses);
  }, []);

  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, [load]);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError('');
    try {
      await action();
      await load();
      setForm(blank);
      setGrantTo([]);
      // My own roles may just have changed.
      const own = await api<{ user: typeof me }>('me');
      setMe(own.user);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function save(event: FormEvent) {
    event.preventDefault();
    if (!admin) {
      run(() => api('public-access', 'POST', { email: form.email, name: form.name, campusIds: grantTo }));
      return;
    }
    run(() => (form.id ? api(`users/${form.id}`, 'PUT', form) : api('users', 'POST', form)));
  }

  const has = (campusId: string, role: Role, ministryId?: string) =>
    form.roles.some((r) => r.campusId === campusId && r.role === role && r.ministryId === ministryId);

  const toggle = (campusId: string, role: Role, on: boolean, ministryId?: string) =>
    setForm({
      ...form,
      roles: on
        ? [...form.roles, { campusId, role, ...(ministryId ? { ministryId } : {}) }]
        : form.roles.filter((r) => r.campusId !== campusId || r.role !== role || r.ministryId !== ministryId),
    });

  return (
    <section>
      <h1>{t('users.title')}</h1>
      {error && <p className="error" role="alert">{t(`errors.${error}`)}</p>}
      <form onSubmit={save} className="panel">
        {!admin && <h2>{t('users.publicTitle')}</h2>}
        <label>
          {t('users.email')}
          <input type="email" required disabled={!!form.id} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </label>
        <label>
          {t('users.name')}
          <input required maxLength={100} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </label>
        {admin ? (
          <>
            <label className="check">
              <input type="checkbox" checked={form.isAdmin} onChange={(e) => setForm({ ...form, isAdmin: e.target.checked })} />
              {t('users.isAdmin')}
            </label>
            <label className="check">
              <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
              {t('users.isActive')}
            </label>
            <h3>{t('users.roles')}</h3>
            {!campuses.length && <p className="muted">{t('users.needCampus')}</p>}
            {campuses.map((c) => (
              <fieldset key={c.id}>
                <legend>{c.name}</legend>
                {ROLES.filter((role) => role !== 'ministry').map((role) => (
                  <label key={role} className="check">
                    <input type="checkbox" checked={has(c.id, role)} onChange={(e) => toggle(c.id, role, e.target.checked)} />
                    {t(`roles.${role}`)}
                  </label>
                ))}
                {/* A Ministry Leader is always tied to one or more ministries. */}
                {ministries.filter((m) => m.campusId === c.id).map((m) => (
                  <label key={m.id} className="check">
                    <input type="checkbox" checked={has(c.id, 'ministry', m.id)} onChange={(e) => toggle(c.id, 'ministry', e.target.checked, m.id)} />
                    {t('roles.ministry')}: {m.name}
                  </label>
                ))}
              </fieldset>
            ))}
          </>
        ) : (
          <fieldset>
            <legend>{t('users.campuses')}</legend>
            {mine.map((c) => (
              <label key={c.id} className="check">
                <input
                  type="checkbox"
                  checked={grantTo.includes(c.id)}
                  onChange={(e) => setGrantTo(e.target.checked ? [...grantTo, c.id] : grantTo.filter((id) => id !== c.id))}
                />
                {c.name}
              </label>
            ))}
          </fieldset>
        )}
        <div className="actions">
          <button disabled={busy || (!admin && !grantTo.length)}>
            {t(!admin ? 'users.grant' : form.id ? 'actions.save' : 'actions.add')}
          </button>
          {form.id && <button type="button" className="link" onClick={() => setForm(blank)}>{t('actions.cancel')}</button>}
        </div>
      </form>
      {!users && !error && <p>{t('loading')}</p>}
      {users?.length === 0 && <p className="muted">{t('users.empty')}</p>}
      <ul className="list">
        {users?.map((u) => (
          <li key={u.id}>
            <span className="grow">
              <strong>{u.name}</strong> <span className="muted">{u.email}</span>
              <div className="muted">
                {[u.isAdmin ? t('users.isAdmin') : '', u.isActive ? '' : t('users.inactive'), ...u.roles.map((r) => {
                  const ministry = ministries.find((m) => m.id === r.ministryId);
                  return `${shortName(r.campusId)}: ${t(`roles.${r.role}`)}${ministry ? ` (${ministry.name})` : ''}`;
                })]
                  .filter(Boolean)
                  .join(' · ')}
              </div>
            </span>
            {admin && <button className="link" onClick={() => setForm({ ...u, roles: u.roles.filter((r) => r.role !== 'ministry' || r.ministryId) })}>{t('actions.edit')}</button>}
            {!admin &&
              u.roles.filter((r) => r.role === 'public').map((r) => (
                <button key={r.campusId} className="link danger" disabled={busy} onClick={() => run(() => api(`public-access/${u.id}/${r.campusId}`, 'DELETE'))}>
                  {t('users.revoke')} ({shortName(r.campusId)})
                </button>
              ))}
          </li>
        ))}
      </ul>
    </section>
  );
}
