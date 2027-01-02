import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { Category, Event, Ministry, MoneyRecord } from '../api';
import { ErrorText, FormActions, RowActions, Select } from '../components';
import { eventStatus, mostRecentFirst } from '../events';
import { day, money, today } from '../format';
import { api } from '../api';
import { useApp } from '../context';
import { campusList, deleteItem, list, saveItem, useData, usePermissions } from '../hooks';

const PAGE = 100;

export default function Records({ kind }: { kind: 'income' | 'expense' }) {
  const { t, i18n } = useTranslation();
  const { canWrite } = usePermissions();
  const expense = kind === 'expense';
  const me = useApp().me!;
  const [asked, setAsked] = useState(false);
  const canChallenge = (id: string) => expense && (me.isAdmin || me.roles.some((x) => x.campusId === id && x.role === 'auditor'));
  const path = `${kind}-records`;
  const { data, error, busy, run } = useData(async () => {
    const [campuses, categories, events, records, ministries] = await Promise.all([
      campusList(),
      list<Category>(`${kind}-categories`),
      list<Event>('events'),
      list<MoneyRecord>(path),
      list<Ministry>('ministries'),
    ]);
    categories.sort((a, b) => a.name.localeCompare(b.name));
    return { campuses, categories, events, records, ministries };
  });

  const blank = (): MoneyRecord => ({ id: '', version: '0', campusId: '', categoryId: '', eventId: '', date: today(), note: '' });
  const [form, setForm] = useState(blank);
  const year = today().slice(0, 4);
  const [filter, setFilter] = useState({ campusId: '', category: '', eventId: '', from: `${year}-01-01`, to: `${year}-12-31` });
  const [limit, setLimit] = useState(PAGE);

  const writable = data?.campuses.filter((c) => canWrite(c.id)) ?? [];
  const campusId = form.campusId || writable[0]?.id || '';

  async function save(event: FormEvent) {
    event.preventDefault();
    // Keep the campus and date so that several entries can be typed in a row.
    if (await run(() => saveItem(path, { ...form, campusId }))) setForm({ ...blank(), campusId, date: form.date });
  }

  const input = (key: 'amount' | 'billAmount' | 'refundedAmount', label: string, required: boolean) => (
    <label>
      {label}
      <input type="number" inputMode="decimal" min="0.01" step="0.01" required={required} value={form[key] ?? ''}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
    </label>
  );

  const categoryName = (id: string) => data!.categories.find((c) => c.id === id)?.name ?? '?';
  const campus = (id: string) => data!.campuses.find((c) => c.id === id);
  const value = (r: MoneyRecord) => Number(expense ? r.finalAmount : r.amount);
  // Filtering by a parent category includes its children.
  const parents = [...new Set(data?.categories.map((c) => c.name.split(' > ')[0]) ?? [])];
  const inCategory = (name: string) => !filter.category || name === filter.category || name.startsWith(`${filter.category} > `);
  const categoryOptions = [...new Set([...parents, ...(data?.categories.map((c) => c.name) ?? [])])]
    .sort((a, b) => a.localeCompare(b))
    .map((name) => ({ id: name, name }));

  const shown = (data?.records ?? [])
    .filter((r) =>
      (!filter.campusId || r.campusId === filter.campusId) &&
      (!filter.eventId || r.eventId === filter.eventId) &&
      (!filter.from || r.date >= filter.from) &&
      (!filter.to || r.date <= filter.to) &&
      inCategory(categoryName(r.categoryId)))
    .sort((a, b) => b.date.localeCompare(a.date));

  const eventOptions = (events: Event[]) =>
    mostRecentFirst(events, i18n.language).map((e) => ({
      id: e.id,
      name: [
        e.name,
        e.startDate.slice(0, 4),
        campus(e.campusId)?.shortName,
        data!.ministries.find((m) => m.id === e.ministryId)?.name ?? t('events.churchWide'),
        t(`events.${eventStatus(e)}`),
      ].join(' · '),
    }));

  // Totals are added in cents and never mix currencies.
  const totals = new Map<string, number>();
  for (const r of shown) {
    const currency = campus(r.campusId)?.currency;
    if (currency) totals.set(currency, (totals.get(currency) ?? 0) + Math.round(value(r) * 100));
  }

  return (
    <section>
      <h1>{t(`records.${kind}`)}</h1>
      <ErrorText code={error} />
      {asked && <p className="good" role="status">{t('challenges.sent')}</p>}
      {!data && !error && <p>{t('loading')}</p>}
      {data && writable.length > 0 && !data.categories.length && <p className="muted">{t('records.needCategory')}</p>}
      {data && writable.length > 0 && data.categories.length > 0 && (
        <form onSubmit={save} className="panel">
          <Select label={t('common.campus')} value={campusId} options={writable}
            onChange={(v) => setForm({ ...form, campusId: v, eventId: '' })} />
          <Select label={t('common.category')} value={form.categoryId} options={data.categories} empty="—" required
            onChange={(v) => setForm({ ...form, categoryId: v })} />
          <label>
            {t('common.date')}
            <input type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
          </label>
          {expense ? (
            <>
              {input('billAmount', t('records.bill'), true)}
              {input('refundedAmount', t('records.refunded'), false)}
              <label>
                {t('records.refundedTo')}
                <input maxLength={100} value={form.refundedTo ?? ''} onChange={(e) => setForm({ ...form, refundedTo: e.target.value })} />
              </label>
              <p>
                {t('records.final')}:{' '}
                <strong>{money(Number(form.refundedAmount || form.billAmount || 0), campus(campusId)!.currency, i18n.language)}</strong>
              </p>
            </>
          ) : (
            input('amount', t('records.amount'), true)
          )}
          <Select ordered label={t('common.event')} value={form.eventId} empty={t('records.noEvent')}
            options={eventOptions(data.events.filter((e) => e.campusId === campusId))} onChange={(v) => setForm({ ...form, eventId: v })} />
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
            <Select label={t('common.category')} value={filter.category} options={categoryOptions} empty={t('common.all')}
              onChange={(v) => setFilter({ ...filter, category: v })} />
            <Select ordered label={t('common.event')} value={filter.eventId} options={eventOptions(data.events)} empty={t('common.all')}
              onChange={(v) => setFilter({ ...filter, eventId: v })} />
            {(['from', 'to'] as const).map((key) => (
              <label key={key}>
                {t(`records.${key}`)}
                <input type="date" value={filter[key]} onChange={(e) => setFilter({ ...filter, [key]: e.target.value })} />
              </label>
            ))}
          </div>
          <p className="total">
            {t('records.total', { count: shown.length })}{' '}
            {[...totals].map(([currency, cents]) => <strong key={currency}>{money(cents / 100, currency, i18n.language)} </strong>)}
          </p>
          {!shown.length && <p className="muted">{t('common.empty')}</p>}
          <ul className="list">
            {shown.slice(0, limit).map((r) => {
              const where = campus(r.campusId);
              const event = data.events.find((e) => e.id === r.eventId);
              return (
                <li key={r.id} style={{ borderLeft: `4px solid ${where?.color}` }}>
                  <span className="grow">
                    <strong>{categoryName(r.categoryId)}</strong>
                    <div className="muted">
                      {[day(r.date, i18n.language), where?.shortName, event?.name, r.refundedTo, r.note].filter(Boolean).join(' · ')}
                    </div>
                  </span>
                  <span className="amount">
                    {where && money(value(r), where.currency, i18n.language)}
                    {r.refundedAmount && where && (
                      <div className="muted">{t('records.bill')}: {money(Number(r.billAmount), where.currency, i18n.language)}</div>
                    )}
                  </span>
                  {canChallenge(r.campusId) && (
                    <button className="link" disabled={busy}
                      onClick={async () => {
                        const message = window.prompt(t('challenges.ask'));
                        setAsked(false);
                        if (message?.trim()) setAsked(await run(() => api('challenges', 'POST', { expenseRecordId: r.id, message })));
                      }}>
                      {t('challenges.question')}
                    </button>
                  )}
                  {canWrite(r.campusId) && (
                    <RowActions name={categoryName(r.categoryId)} busy={busy} onEdit={() => setForm(r)}
                      onDelete={() => run(() => deleteItem(path, r))} />
                  )}
                </li>
              );
            })}
          </ul>
          {shown.length > limit && <button onClick={() => setLimit(limit + PAGE)}>{t('records.more')}</button>}
        </>
      )}
    </section>
  );
}
