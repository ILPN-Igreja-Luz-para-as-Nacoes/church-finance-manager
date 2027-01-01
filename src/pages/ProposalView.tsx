import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { sortLines } from '../budget';
import { api, type Category, type Event, type ProposalDetail } from '../api';
import { ErrorText } from '../components';
import { money, monthNames } from '../format';
import { campusList, list, useData } from '../hooks';
import { Flags } from './Proposals';

function Note({ label, value, editable, busy, onSave }: { label: string; value: string; editable: boolean; busy: boolean; onSave: (v: string) => void }) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(value);
  if (!editable) return value ? <p><strong>{label}:</strong> {value}</p> : null;
  return (
    <div className="panel">
      <label>{label}<textarea rows={3} maxLength={1000} value={draft} onChange={(e) => setDraft(e.target.value)} /></label>
      <div className="actions"><button disabled={busy || draft === value} onClick={() => onSave(draft)}>{t('actions.save')}</button></div>
    </div>
  );
}

export default function ProposalView() {
  const { id } = useParams();
  const { t, i18n } = useTranslation();
  const { data, error, busy, run } = useData(async () => {
    const [detail, campuses, ministries, events, income, expense] = await Promise.all([
      api<ProposalDetail>(`proposals/${id}`), campusList(), list<{ id: string; name: string }>('ministries'),
      list<Event>('events'), list<Category>('income-categories'), list<Category>('expense-categories'),
    ]);
    return { ...detail, campuses, ministries, events, categories: [...income, ...expense] };
  });
  const [decisionNote, setDecisionNote] = useState('');

  if (!data) return <section><ErrorText code={error} />{!error && <p>{t('loading')}</p>}</section>;

  const { proposal, lines, existing, can } = data;
  const campus = data.campuses.find((c) => c.id === proposal.campusId)!;
  const months = monthNames(i18n.language);
  const category = (categoryId: string) => data.categories.find((c) => c.id === categoryId)?.name ?? '?';
  const format = (value: number) => money(value, campus.currency, i18n.language);
  const act = (action: string, body: object = {}) =>
    run(() => api(`proposals/${proposal.id}/${action}`, 'POST', { version: Number(proposal.version), ...body }));
  const eventName = (eventId: string) => data.events.find((e) => e.id === eventId)?.name ?? '';
  const total = (kind: string) => lines.filter((l) => l.kind === kind).reduce((s, l) => s + Math.round(Number(l.amount) * 100), 0) / 100;

  return (
    <section>
      <p><Link to="/proposals">← {t('proposals.title')}</Link></p>
      <h1>{data.ministries.find((m) => m.id === proposal.ministryId)?.name} · {proposal.year}</h1>
      <p><Flags proposal={proposal} /></p>
      <p className="muted">
        {campus.name} · {proposal.submittedByName} · {new Date(proposal.submittedAt).toLocaleDateString(i18n.language)}
        {proposal.reviewedByName && ` · ${t('proposals.reviewedBy', { name: proposal.reviewedByName })}`}
      </p>
      <ErrorText code={error} />
      <p className="total">
        {t('reports.expense')}: <strong className="bad">{format(total('expense'))}</strong> · {t('reports.income')}: <strong>{format(total('income'))}</strong>
      </p>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              {[t('common.month'), t('common.event'), t('proposals.kind'), t('common.category'), t('common.note')].map((h) => <th key={h} className="text">{h}</th>)}
              <th>{t('records.amount')}</th>
            </tr>
          </thead>
          <tbody>
            {sortLines(lines, eventName, category, i18n.language).map((l) => (
              <tr key={l.id}>
                <th className="text">{months[Number(l.month) - 1]}</th>
                <td className="text">{eventName(l.eventId)}</td>
                <td className="text">{t(`reports.${l.kind}`)}</td>
                <td className="text">{category(l.categoryId)}</td>
                <td className="wrap">{l.note}</td>
                <td className={l.kind === 'expense' ? 'bad' : undefined}>{format(Number(l.amount))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {existing.length > 0 && (
        <>
          <h2>{t('proposals.existing')}</h2>
          <p className="muted">{t('proposals.existingHint')}</p>
          <ul>
            {existing.map((f, i) => (
              <li key={i}>{category(f.categoryId)} · {months[Number(f.month.slice(5)) - 1]} · {format(Number(f.amount))}</li>
            ))}
          </ul>
        </>
      )}

      <Note key={`s${proposal.version}`} label={t('proposals.submitterNote')} value={proposal.submitterNote} editable={can.submitterNote} busy={busy}
        onSave={(v) => act('notes', { submitterNote: v })} />
      {!can.decide && (
        <Note key={`r${proposal.version}`} label={t('proposals.reviewerNote')} value={proposal.reviewerNote ?? ''} editable={can.reviewerNote} busy={busy}
          onSave={(v) => act('notes', { reviewerNote: v })} />
      )}

      {can.review && <button disabled={busy} onClick={() => act('review')}>{t('proposals.startReview')}</button>}
      {can.decide && (
        <div className="panel">
          <label>{t('proposals.reviewerNote')}<textarea rows={3} maxLength={1000} value={decisionNote} onChange={(e) => setDecisionNote(e.target.value)} /></label>
          <div className="actions">
            {(['approved', 'approved_with_notes', 'denied'] as const).map((status) => (
              <button key={status} disabled={busy} className={status === 'denied' ? 'deny' : ''}
                onClick={() => window.confirm(t(`proposals.status.${status}`) + '?') && act('decision', { status, reviewerNote: decisionNote })}>
                {t(`proposals.status.${status}`)}
              </button>
            ))}
          </div>
        </div>
      )}
      {can.retryForecasts && <button disabled={busy} onClick={() => act('forecasts')}>{t('proposals.retry')}</button>}
    </section>
  );
}
