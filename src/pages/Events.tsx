import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { Event, Ministry } from '../api';
import { ErrorText, FormActions, RowActions, Select } from '../components';
import { byCampusThenDate } from '../events';
import { day } from '../format';
import { campusList, deleteItem, list, saveItem, useData, usePermissions } from '../hooks';

const blank: Event = { id: '', version: '0', campusId: '', ministryId: '', name: '', startDate: '', endDate: '', unplanned: false };

export default function Events() {
  const { t, i18n } = useTranslation();
  const { canWrite } = usePermissions();
  const { data, error, busy, run } = useData(async () => {
    const [campuses, ministries, events] = await Promise.all([campusList(), list<Ministry>('ministries'), list<Event>('events')]);
    return { campuses, ministries, events };
  });
  const [form, setForm] = useState(blank);
  const writable = data?.campuses.filter((c) => canWrite(c.id)) ?? [];
  const campusId = form.campusId || writable[0]?.id || '';

  async function save(event: FormEvent) {
    event.preventDefault();
    if (await run(() => saveItem('events', { ...form, campusId }))) setForm({ ...blank, campusId });
  }

  const campus = (id: string) => data?.campuses.find((c) => c.id === id);
  const owner = (e: Event) => data!.ministries.find((m) => m.id === e.ministryId)?.name ?? t('events.churchWide');

  return (
    <section>
      <h1>{t('events.title')}</h1>
      <ErrorText code={error} />
      {writable.length > 0 && (
        <form onSubmit={save} className="panel">
          <Select label={t('common.campus')} value={campusId} options={writable} disabled={!!form.id}
            onChange={(v) => setForm({ ...form, campusId: v, ministryId: '' })} />
          <Select label={t('common.ministry')} value={form.ministryId} empty={t('events.churchWide')}
            options={data!.ministries.filter((m) => m.campusId === campusId)} onChange={(v) => setForm({ ...form, ministryId: v })} />
          <label>
            {t('common.name')}
            <input required maxLength={100} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </label>
          <label>
            {t('events.start')}
            <input type="date" required value={form.startDate}
              onChange={(e) => setForm({ ...form, startDate: e.target.value, endDate: form.endDate || e.target.value })} />
          </label>
          <label>
            {t('events.end')}
            <input type="date" required min={form.startDate} value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
          </label>
          <FormActions editing={!!form.id} busy={busy} onCancel={() => setForm(blank)} />
        </form>
      )}
      {!data && !error && <p>{t('loading')}</p>}
      {data?.events.length === 0 && <p className="muted">{t('common.empty')}</p>}
      <ul className="list">
        {data && byCampusThenDate(data.events, (id) => campus(id)?.shortName ?? '', i18n.language).map((e) => (
          <li key={e.id} style={{ borderLeft: `4px solid ${campus(e.campusId)?.color}` }}>
            <span className="grow">
              <strong>{e.name}</strong> {e.unplanned && <span className="badge">{t('events.unplanned')}</span>}
              {e.pending && <span className="badge">{t(`events.${e.pending}`)}</span>}
              <div className="muted">
                {campus(e.campusId)?.shortName} · {owner(e)} · {day(e.startDate, i18n.language)} – {day(e.endDate, i18n.language)}
              </div>
            </span>
            {canWrite(e.campusId) && (
              <RowActions name={e.name} busy={busy} onEdit={() => setForm(e)} onDelete={() => run(() => deleteItem('events', e))} />
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
