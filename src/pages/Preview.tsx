import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api, type BudgetPreview } from '../api';
import { defaultYear, monthlyTotals } from '../budget';
import { GroupedBars } from '../charts';
import { ErrorText, Select } from '../components';
import { money, monthNames } from '../format';
import { campusList, useData } from '../hooks';

const APPROVED = ['approved', 'approved_with_notes'];

export default function Preview() {
  const { t, i18n } = useTranslation();
  const { data, error } = useData(async () => {
    const [campuses, preview] = await Promise.all([campusList(), api<BudgetPreview>('budget-preview')]);
    return { campuses, ...preview };
  });
  const [chosenYear, setYear] = useState('');
  const [campusId, setCampusId] = useState('');
  const [approvedOnly, setApprovedOnly] = useState(false);

  if (!data) return <section><ErrorText code={error} />{!error && <p>{t('loading')}</p>}</section>;

  const current = new Date().getFullYear();
  const years = [...new Set(data.proposals.map((p) => p.year))];
  const year = chosenYear || defaultYear(years, current);
  const options = [...new Set([...years, year])].sort().map((y) => ({ id: y, name: y }));
  const included = data.proposals.filter(
    (p) => p.year === year && (!campusId || p.campusId === campusId) && (!approvedOnly || APPROVED.includes(p.status)),
  );
  const pending = included.filter((p) => !APPROVED.includes(p.status)).length;
  const currencyOf = (id: string) => data.campuses.find((c) => c.id === id)?.currency ?? '';
  // Currencies are never added together.
  const currencies = [...new Set(included.map((p) => currencyOf(p.campusId)))].sort();

  return (
    <section>
      <h1>{t('preview.title')}</h1>
      <p className="muted">{t('preview.hint')}</p>
      <div className="filters">
        <Select ordered label={t('common.year')} value={year} options={options} onChange={setYear} />
        <Select label={t('common.campus')} value={campusId} options={data.campuses} empty={t('common.all')} onChange={setCampusId} />
      </div>
      <label className="check">
        <input type="checkbox" checked={approvedOnly} onChange={(e) => setApprovedOnly(e.target.checked)} />
        {t('preview.approvedOnly')}
      </label>
      <p>{t('preview.included', { count: included.length })}{pending > 0 && ` · ${t('preview.pending', { count: pending })}`}</p>
      {!included.length && <p className="muted">{t('common.empty')}</p>}
      {currencies.map((currency) => {
        const ids = new Set(included.filter((p) => currencyOf(p.campusId) === currency).map((p) => p.id));
        const { income, expense } = monthlyTotals(data.lines.filter((l) => ids.has(l.proposalId)));
        const format = (cents: number) => money(cents / 100, currency, i18n.language);
        const total = (values: number[]) => values.reduce((s, v) => s + v, 0);
        const row = (label: string, i: number, e: number) => (
          <tr key={label}>
            <th>{label}</th>
            <td>{format(i)}</td>
            <td className={e ? 'bad' : undefined}>{format(e)}</td>
            <td className={i - e < 0 ? 'bad' : undefined}>{format(i - e)}</td>
          </tr>
        );
        return (
          <div key={currency}>
            {currencies.length > 1 && <h2>{currency}</h2>}
            <GroupedBars labels={monthNames(i18n.language)} format={format} language={i18n.language}
              series={[{ name: t('reports.income'), values: income }, { name: t('reports.expense'), values: expense }]} />
            <div className="scroll">
              <table>
                <thead>
                  <tr>{[t('common.month'), t('reports.income'), t('reports.expense'), t('preview.net')].map((h) => <th key={h}>{h}</th>)}</tr>
                </thead>
                <tbody>{monthNames(i18n.language, 'long').map((name, m) => row(name, income[m], expense[m]))}</tbody>
                <tfoot>{row(t('preview.total'), total(income), total(expense))}</tfoot>
              </table>
            </div>
          </div>
        );
      })}
    </section>
  );
}
