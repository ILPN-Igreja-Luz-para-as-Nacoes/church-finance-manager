import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { api, type Campus } from '../api';

const blank = { id: '', shortName: '', name: '', color: '#2563eb', currency: 'BRL', version: '0' };

export default function Campuses() {
  const { t } = useTranslation();
  const [campuses, setCampuses] = useState<Campus[] | null>(null);
  const [form, setForm] = useState<Campus>(blank);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setCampuses((await api<{ campuses: Campus[] }>('campuses')).campuses);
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
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function save(event: FormEvent) {
    event.preventDefault();
    const body = { ...form, version: Number(form.version) };
    run(() => (form.id ? api(`campuses/${form.id}`, 'PUT', body) : api('campuses', 'POST', body)));
  }

  function remove(c: Campus) {
    if (window.confirm(t('actions.confirmDelete', { name: c.name }))) {
      run(() => api(`campuses/${c.id}?version=${c.version}`, 'DELETE'));
    }
  }

  const field = (key: 'shortName' | 'name' | 'color' | 'currency', props: object) => (
    <label>
      {t(`campuses.${key}`)}
      <input required value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} {...props} />
    </label>
  );

  return (
    <section>
      <h1>{t('campuses.title')}</h1>
      {error && <p className="error" role="alert">{t(`errors.${error}`)}</p>}
      <form onSubmit={save} className="panel">
        {field('shortName', { maxLength: 12 })}
        {field('name', { maxLength: 100 })}
        {field('color', { type: 'color' })}
        {field('currency', { maxLength: 3, list: 'currencies' })}
        <datalist id="currencies">
          {['BRL', 'CAD', 'USD', 'EUR', 'GBP'].map((c) => <option key={c} value={c} />)}
        </datalist>
        <div className="actions">
          <button disabled={busy}>{t(form.id ? 'actions.save' : 'actions.add')}</button>
          {form.id && <button type="button" className="link" onClick={() => setForm(blank)}>{t('actions.cancel')}</button>}
        </div>
      </form>
      {!campuses && !error && <p>{t('loading')}</p>}
      {campuses?.length === 0 && <p className="muted">{t('campuses.empty')}</p>}
      <ul className="list">
        {campuses?.map((c) => (
          <li key={c.id}>
            <span className="dot" style={{ background: c.color }} />
            <span className="grow"><strong>{c.name}</strong> <span className="muted">{c.shortName} · {c.currency}</span></span>
            <button className="link" onClick={() => setForm(c)}>{t('actions.edit')}</button>
            <button className="link danger" disabled={busy} onClick={() => remove(c)}>{t('actions.delete')}</button>
          </li>
        ))}
      </ul>
    </section>
  );
}
