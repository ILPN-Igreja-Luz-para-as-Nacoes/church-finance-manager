import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { api, type Category, type Event, type Proposal, type SubmissionCampus } from '../api';
import { ErrorText, Select } from '../components';
import { money } from '../format';
import { campusList, list, useData } from '../hooks';
import ProposalForm from './ProposalForm';

export function Flags({ proposal }: { proposal: Proposal }) {
  const { t } = useTranslation();
  return (
    <>
      <span className={`status ${proposal.status}`}>{t(`proposals.status.${proposal.status}`)}</span>
      {proposal.isDelayed === 'true' && <span className="status late">{t('proposals.delayed')}</span>}
      {proposal.openedManually === 'true' && <span className="badge">{t('proposals.manual')}</span>}
    </>
  );
}

export default function Proposals() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { data, error, busy, run } = useData(async () => {
    const [campuses, submission, proposals, events, income, expense] = await Promise.all([
      campusList(),
      api<{ campuses: SubmissionCampus[] }>('submission'),
      list<Proposal>('proposals'),
      list<Event>('events'),
      list<Category>('income-categories'),
      list<Category>('expense-categories'),
    ]);
    // Ministry names come from here so that they show even when submissions are closed.
    const ministries = await list<{ id: string; name: string }>('ministries');
    return { campuses, submission: submission.campuses, proposals, events, income, expense, ministries };
  });
  const [campusId, setCampusId] = useState('');

  const open = data?.submission.filter((s) => s.years.length && s.ministries.length) ?? [];
  const current = open.find((s) => s.campusId === campusId) ?? open[0];
  const campus = (id: string) => data!.campuses.find((c) => c.id === id);
  const ministryName = (id: string) => data?.ministries.find((m) => m.id === id)?.name ?? '';
  const byName = (a: string, b: string) => a.localeCompare(b, i18n.language, { numeric: true });
  const sorted = [...(data?.proposals ?? [])].sort(
    (a, b) =>
      byName(campus(a.campusId)?.shortName ?? '', campus(b.campusId)?.shortName ?? '') ||
      b.year.localeCompare(a.year) ||
      byName(ministryName(a.ministryId), ministryName(b.ministryId)),
  );
  const toggles = data?.submission.filter((s) => s.canToggle) ?? [];

  return (
    <section>
      <h1>{t('proposals.title')}</h1>
      <ErrorText code={error} />
      {!data && !error && <p>{t('loading')}</p>}
      {toggles.length > 0 && (
        <div className="panel">
          <h2>{t('proposals.switchTitle')}</h2>
          <p className="muted">{t('proposals.switchHint')}</p>
          {toggles.map((s) => (
            <label key={s.campusId} className="check">
              <input type="checkbox" role="switch" checked={s.open} disabled={busy}
                onChange={(e) => run(() => api(`submission/${s.campusId}`, 'PUT', { open: e.target.checked }))} />
              {campus(s.campusId)?.name}: {t(s.open ? 'proposals.switchOn' : 'proposals.switchOff')}
            </label>
          ))}
        </div>
      )}
      {data && current && (
        <>
          <h2>{t('proposals.new')}</h2>
          {open.length > 1 && (
            <Select label={t('common.campus')} value={current.campusId} onChange={setCampusId}
              options={open.map((s) => ({ id: s.campusId, name: campus(s.campusId)?.name ?? '' }))} />
          )}
          <ProposalForm key={current.campusId} submission={current} currency={campus(current.campusId)!.currency}
            events={data.events} categories={{ income: data.income, expense: data.expense }} onSent={(id) => navigate(`/proposals/${id}`)} />
        </>
      )}
      {data && !open.length && <p className="muted">{t('proposals.closed')}</p>}
      {data && (
        <>
          <h2>{t('proposals.list')}</h2>
          {!data.proposals.length && <p className="muted">{t('common.empty')}</p>}
          <ul className="list">
            {sorted.map((p) => {
              const currency = campus(p.campusId)?.currency;
              return (
                <li key={p.id} style={{ borderLeft: `4px solid ${campus(p.campusId)?.color}` }}>
                  <span className="grow">
                    <Link to={`/proposals/${p.id}`}>
                      <strong>{ministryName(p.ministryId)} · {p.year}</strong>
                    </Link>{' '}
                    <Flags proposal={p} />
                    <div className="muted">{campus(p.campusId)?.shortName} · {p.submittedByName}</div>
                  </span>
                  {currency && (
                    <span className="amount">
                      {money(p.expenseCents / 100, currency, i18n.language)}
                      <div className="muted">{t('reports.income')}: {money(p.incomeCents / 100, currency, i18n.language)}</div>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
