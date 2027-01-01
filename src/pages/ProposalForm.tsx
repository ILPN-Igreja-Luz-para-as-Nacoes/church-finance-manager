import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { api, type Category, type Event, type SubmissionCampus } from '../api';
import { ErrorText, Select } from '../components';
import { money, monthNames } from '../format';

interface DraftEvent { key: string; name: string; startDate: string; endDate: string }
interface DraftLine { kind: 'income' | 'expense'; categoryId: string; eventRef: string; month: number; untilMonth: number; amount: string; note: string }
interface Draft { ministryId: string; year: number; submitterNote: string; events: DraftEvent[]; lines: DraftLine[] }

const blankLine = (): DraftLine => ({ kind: 'expense', categoryId: '', eventRef: '', month: 1, untilMonth: 1, amount: '', note: '' });
const blank = (): Draft => ({ ministryId: '', year: 0, submitterNote: '', events: [], lines: [blankLine()] });

export default function ProposalForm({ submission, currency, events, categories, onSent }: {
  submission: SubmissionCampus;
  currency: string;
  events: Event[];
  categories: { income: Category[]; expense: Category[] };
  onSent: (id: string) => void;
}) {
  const { t, i18n } = useTranslation();
  // An unsent proposal is kept in this browser so that a misclick does not lose it.
  const storageKey = `cfm.draft.${submission.campusId}`;
  const [draft, setDraft] = useState<Draft>(() => {
    try {
      return { ...blank(), ...JSON.parse(localStorage.getItem(storageKey) ?? '{}') };
    } catch {
      return blank();
    }
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(draft));
    } catch {
      /* storage can be unavailable */
    }
  }, [draft, storageKey]);

  const ministryId = submission.ministries.some((m) => m.id === draft.ministryId) ? draft.ministryId : submission.ministries[0].id;
  const year = submission.years.find((y) => y.year === draft.year) ?? submission.years[submission.years.length - 1];
  const known = events.filter(
    (e) => e.campusId === submission.campusId && e.startDate.startsWith(`${year.year}-`) && (!e.ministryId || e.ministryId === ministryId),
  );
  const eventOptions = [...known.map((e) => ({ id: e.id, name: e.name })), ...draft.events.filter((e) => e.name).map((e) => ({ id: e.key, name: e.name }))];
  const months = monthNames(i18n.language, 'long').map((name, i) => ({ id: String(i + 1), name }));

  const setLine = (i: number, patch: Partial<DraftLine>) =>
    setDraft({ ...draft, lines: draft.lines.map((line, n) => (n === i ? { ...line, ...patch } : line)) });
  const setEvent = (i: number, patch: Partial<DraftEvent>) =>
    setDraft({ ...draft, events: draft.events.map((e, n) => (n === i ? { ...e, ...patch } : e)) });
  const total = (kind: string) =>
    draft.lines.filter((l) => l.kind === kind).reduce((sum, l) => sum + Math.round(Number(l.amount || 0) * 100) * (Math.max(l.untilMonth, l.month) - l.month + 1), 0) / 100;

  async function send(e: FormEvent) {
    e.preventDefault();
    // After sending, only notes can change.
    if (!window.confirm(t('proposals.confirmSend', { year: year.year }))) return;
    setBusy(true);
    setError('');
    try {
      const { item } = await api<{ item: { id: string } }>('proposals', 'POST', {
        ...draft,
        campusId: submission.campusId,
        ministryId,
        year: year.year,
        lines: draft.lines.map((l) => ({ ...l, untilMonth: Math.max(l.untilMonth, l.month), eventRef: eventOptions.some((o) => o.id === l.eventRef) ? l.eventRef : '' })),
      });
      try {
        localStorage.removeItem(storageKey);
      } catch {
        /* nothing to clear */
      }
      onSent(item.id);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={send} className="panel">
      <Select label={t('common.ministry')} value={ministryId} options={submission.ministries} onChange={(v) => setDraft({ ...draft, ministryId: v })} />
      <Select ordered label={t('common.year')} value={String(year.year)} options={submission.years.map((y) => ({ id: String(y.year), name: String(y.year) }))}
        onChange={(v) => setDraft({ ...draft, year: Number(v) })} />
      {year.delayed && <p><span className="status late">{t('proposals.delayed')}</span></p>}

      <h3>{t('proposals.newEvents')}</h3>
      {draft.events.map((event, i) => (
        <fieldset key={event.key} className="row">
          <label>{t('common.name')}<input required maxLength={100} value={event.name} onChange={(e) => setEvent(i, { name: e.target.value })} /></label>
          <label>{t('events.start')}
            <input type="date" required min={`${year.year}-01-01`} max={`${year.year}-12-31`} value={event.startDate}
              onChange={(e) => setEvent(i, { startDate: e.target.value, endDate: event.endDate || e.target.value })} />
          </label>
          <label>{t('events.end')}
            <input type="date" required min={event.startDate} max={`${year.year}-12-31`} value={event.endDate} onChange={(e) => setEvent(i, { endDate: e.target.value })} />
          </label>
          <button type="button" className="link danger" onClick={() => setDraft({ ...draft, events: draft.events.filter((_, n) => n !== i) })}>{t('proposals.remove')}</button>
        </fieldset>
      ))}
      <button type="button" className="link start"
        onClick={() => setDraft({ ...draft, events: [...draft.events, { key: `new-${Date.now()}`, name: '', startDate: '', endDate: '' }] })}>
        + {t('proposals.addEvent')}
      </button>

      <h3>{t('proposals.lines')}</h3>
      {draft.lines.map((line, i) => (
        <fieldset key={i} className="row">
          <Select label={t('proposals.kind')} value={line.kind} onChange={(v) => setLine(i, { kind: v as DraftLine['kind'], categoryId: '' })}
            options={(['expense', 'income'] as const).map((id) => ({ id, name: t(`reports.${id}`) }))} />
          <Select label={t('common.category')} value={line.categoryId} options={categories[line.kind]} empty="—" required onChange={(v) => setLine(i, { categoryId: v })} />
          <Select label={t('common.event')} value={line.eventRef} options={eventOptions} empty={t('records.noEvent')} onChange={(v) => setLine(i, { eventRef: v })} />
          <Select ordered label={t('common.month')} value={String(line.month)} options={months}
            onChange={(v) => setLine(i, { month: Number(v), untilMonth: Math.max(line.untilMonth, Number(v)) })} />
          <Select ordered label={t('forecasts.until')} value={String(Math.max(line.untilMonth, line.month))} options={months.slice(line.month - 1)}
            onChange={(v) => setLine(i, { untilMonth: Number(v) })} />
          <label>{t('records.amount')}
            <input type="number" inputMode="decimal" min="0.01" step="0.01" required value={line.amount} onChange={(e) => setLine(i, { amount: e.target.value })} />
          </label>
          <label>{t('common.note')}<input maxLength={500} value={line.note} onChange={(e) => setLine(i, { note: e.target.value })} /></label>
          {draft.lines.length > 1 && (
            <button type="button" className="link danger" onClick={() => setDraft({ ...draft, lines: draft.lines.filter((_, n) => n !== i) })}>{t('proposals.remove')}</button>
          )}
        </fieldset>
      ))}
      <button type="button" className="link start" onClick={() => setDraft({ ...draft, lines: [...draft.lines, { ...blankLine(), kind: draft.lines.at(-1)?.kind ?? 'expense' }] })}>
        + {t('proposals.addLine')}
      </button>

      <label>{t('proposals.submitterNote')}
        <textarea maxLength={1000} rows={3} value={draft.submitterNote} onChange={(e) => setDraft({ ...draft, submitterNote: e.target.value })} />
      </label>
      <p className="total">
        {t('reports.expense')}: <strong>{money(total('expense'), currency, i18n.language)}</strong> · {t('reports.income')}: <strong>{money(total('income'), currency, i18n.language)}</strong>
      </p>
      <ErrorText code={error} />
      <div className="actions">
        <button disabled={busy}>{t('proposals.send')}</button>
        <button type="button" className="link danger" onClick={() => window.confirm(t('proposals.confirmClear')) && setDraft(blank())}>{t('proposals.clear')}</button>
      </div>
    </form>
  );
}
