import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { Ministry } from '../api';
import { ErrorText, FormActions, RowActions, Select } from '../components';
import { campusList, deleteItem, list, saveItem, useData, usePermissions } from '../hooks';

const blank: Ministry = { id: '', version: '0', campusId: '', name: '' };

export default function Ministries() {
  const { t } = useTranslation();
  const { canWrite } = usePermissions();
  const { data, error, busy, run } = useData(async () => {
    const [campuses, ministries] = await Promise.all([campusList(), list<Ministry>('ministries')]);
    return { campuses, ministries };
  });
  const [form, setForm] = useState(blank);
  const writable = data?.campuses.filter((c) => canWrite(c.id)) ?? [];
  const campusId = form.campusId || writable[0]?.id || '';

  async function save(event: FormEvent) {
    event.preventDefault();
    if (await run(() => saveItem('ministries', { ...form, campusId }))) setForm({ ...blank, campusId });
  }

  return (
    <section>
      <h1>{t('ministries.title')}</h1>
      <ErrorText code={error} />
      {data && !writable.length && <p className="muted">{t('common.needCampus')}</p>}
      {writable.length > 0 && (
        <form onSubmit={save} className="panel">
          <Select label={t('common.campus')} value={campusId} options={writable} disabled={!!form.id} onChange={(v) => setForm({ ...form, campusId: v })} />
          <label>
            {t('common.name')}
            <input required maxLength={100} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </label>
          <FormActions editing={!!form.id} busy={busy} onCancel={() => setForm(blank)} />
        </form>
      )}
      {!data && !error && <p>{t('loading')}</p>}
      {data?.ministries.length === 0 && <p className="muted">{t('common.empty')}</p>}
      <ul className="list">
        {data?.ministries.map((m) => (
          <li key={m.id}>
            <span className="grow">
              <strong>{m.name}</strong> <span className="muted">{data.campuses.find((c) => c.id === m.campusId)?.shortName}</span>
            </span>
            {canWrite(m.campusId) && (
              <RowActions name={m.name} busy={busy} onEdit={() => setForm(m)} onDelete={() => run(() => deleteItem('ministries', m))} />
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
