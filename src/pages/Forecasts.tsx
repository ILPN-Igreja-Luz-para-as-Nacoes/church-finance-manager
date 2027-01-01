import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { Category, Event, Forecast } from '../api';
import { ErrorText, FormActions, MonthInput, RowActions, Select } from '../components';
import { money, monthLabel, today } from '../format';
import { campusList, deleteItem, list, saveItem, useData, usePermissions } from '../hooks';
import type { Kind } from '../reports';

type Form = Forecast & { untilMonth?: string };

function ForecastList({ kind }: { kind: Kind }) {
  const { t, i18n } = useTranslation();
  const { canWrite } = usePermissions();
  const path = `${kind}-forecasts`;
  const { data, error, busy, run } = useData(async () => {
    const [campuses, categories, events, forecasts] = await Promise.all([
      campusList(), list<Category>(`${kind}-categories`), list<Event>('events'), list<Forecast>(path),
    ]);
    categories.sort((a, b) => a.name.localeCompare(b.name));
    return { campuses, categories, events, forecasts };
  });
  const year = today().slice(0, 4);
  const blank = (): Form => ({ id: '', version: '0', campusId: '', categoryId: '', eventId: '', month: `${Number(year) + 1}-01`, amount: '', note: '', untilMonth: '' });
  const [form, setForm] = useState(blank);
  const [filter, setFilter] = useState({ campusId: '', year: String(Number(year) + 1) });

  const writable = data?.campuses.filter((c) => canWrite(c.id)) ?? [];
  const campusId = form.campusId || writable[0]?.id || '';

  async function save(event: FormEvent) {
    event.preventDefault();
    // Keep the campus and months for the next line.
    if (await run(() => saveItem(path, { ...form, campusId }))) {
      setForm({ ...blank(), campusId, month: form.month, untilMonth: form.untilMonth });
    }
  }

  const campus = (id: string) => data!.campuses.find((c) => c.id === id);
  const categoryName = (id: string) => data!.categories.find((c) => c.id === id)?.name ?? '?';
  const shown = (data?.forecasts ?? [])
    .filter((f) => (!filter.campusId || f.campusId === filter.campusId) && f.month.startsWith(filter.year))
    .sort((a, b) => a.month.localeCompare(b.month) || categoryName(a.categoryId).localeCompare(categoryName(b.categoryId)));
  const totals = new Map<string, number>();
  for (const f of shown) {
    const currency = campus(f.campusId)?.currency;
    if (currency) totals.set(currency, (totals.get(currency) ?? 0) + Math.round(Number(f.amount) * 100));
  }
  const years = [...new Set([year, String(Number(year) + 1), ...(data?.forecasts.map((f) => f.month.slice(0, 4)) ?? [])])].sort();

  return (
    <>
      <ErrorText code={error} />
      {!data && !error && <p>{t('loading')}</p>}
      {data && writable.length > 0 && !data.categories.length && <p className="muted">{t('records.needCategory')}</p>}
      {data && writable.length > 0 && data.categories.length > 0 && (
        <form onSubmit={save} className="panel">
          <Select label={t('common.campus')} value={campusId} options={writable} onChange={(v) => setForm({ ...form, campusId: v, eventId: '' })} />
          <Select label={t('common.category')} value={form.categoryId} options={data.categories} empty="—" required
            onChange={(v) => setForm({ ...form, categoryId: v })} />
          <MonthInput label={t('common.month')} value={form.month} onChange={(v) => setForm({ ...form, month: v })} />
          {!form.id && (
            <MonthInput optional label={t('forecasts.until')} value={form.untilMonth ?? ''} onChange={(v) => setForm({ ...form, untilMonth: v })} />
          )}
          <label>
            {t('records.amount')}
            <input type="number" inputMode="decimal" min="0.01" step="0.01" required value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })} />
          </label>
          <Select label={t('common.event')} value={form.eventId} empty={t('records.noEvent')}
            options={data.events.filter((e) => e.campusId === campusId)} onChange={(v) => setForm({ ...form, eventId: v })} />
          <label>
            {t('common.note')}
            <textarea maxLength={500} rows={2} value={form.note ?? ''} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          </label>
          <FormActions editing={!!form.id} busy={busy} onCancel={() => setForm(blank())} />
        </form>
      )}
      {data && (
        <>
          <div className="filters">
            <Select label={t('common.campus')} value={filter.campusId} options={data.campuses} empty={t('common.all')}
              onChange={(v) => setFilter({ ...filter, campusId: v })} />
            <Select ordered label={t('common.year')} value={filter.year} options={years.map((y) => ({ id: y, name: y }))}
              onChange={(v) => setFilter({ ...filter, year: v })} />
          </div>
          <p className="total">
            {t('records.total', { count: shown.length })}{' '}
            {[...totals].map(([currency, cents]) => <strong key={currency}>{money(cents / 100, currency, i18n.language)} </strong>)}
          </p>
          {!shown.length && <p className="muted">{t('common.empty')}</p>}
          <ul className="list">
            {shown.map((f) => (
              <li key={f.id} style={{ borderLeft: `4px solid ${campus(f.campusId)?.color}` }}>
                <span className="grow">
                  <strong>{categoryName(f.categoryId)}</strong>
                  <div className="muted">
                    {[monthLabel(f.month, i18n.language), campus(f.campusId)?.shortName, data.events.find((e) => e.id === f.eventId)?.name, f.note]
                      .filter(Boolean).join(' · ')}
                  </div>
                </span>
                <span className="amount">{campus(f.campusId) && money(Number(f.amount), campus(f.campusId)!.currency, i18n.language)}</span>
                {canWrite(f.campusId) && (
                  <RowActions name={`${categoryName(f.categoryId)} ${monthLabel(f.month, i18n.language)}`} busy={busy}
                    onEdit={() => setForm({ ...f, untilMonth: '' })} onDelete={() => run(() => deleteItem(path, f))} />
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

export default function Forecasts() {
  const { t } = useTranslation();
  const [kind, setKind] = useState<Kind>('expense');
  return (
    <section>
      <h1>{t('forecasts.title')}</h1>
      <div className="tabs">
        {(['expense', 'income'] as const).map((k) => (
          <button key={k} className={k === kind ? '' : 'idle'} aria-pressed={k === kind} onClick={() => setKind(k)}>{t(`records.${k}`)}</button>
        ))}
      </div>
      <ForecastList key={kind} kind={kind} />
    </section>
  );
}
