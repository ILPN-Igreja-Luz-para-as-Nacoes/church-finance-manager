import { Fragment, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { api, type ReportData } from '../api';
import { GroupedBars } from '../charts';
import { ErrorText, MonthInput, Select } from '../components';
import { money, monthLabel, monthNames, today } from '../format';
import { useData } from '../hooks';
import {
  between, categoryTree, eventRows, monthRange, net, percent, period, prepare, PRESETS, reimbursements, sum,
  variances, yearOutlook, type Entry, type Kind, type Node, type Pair, type Preset, type View,
} from '../reports';

const TABS = ['overview', 'categories', 'variances', 'trends', 'events', 'campuses', 'reimbursements'] as const;
type Tab = (typeof TABS)[number];
type Measure = Kind | 'net';

const measure = (entries: Entry[], m: Measure): Pair => (m === 'net' ? net(entries) : sum(entries, m));

function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="scroll">
      <table>
        <thead><tr>{head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

function useFormat(currency: string) {
  const { i18n, t } = useTranslation();
  const amount = (cents: number) => money(cents / 100, currency, i18n.language);
  const ratio = (value: number | null) =>
    value === null ? t('reports.na') : new Intl.NumberFormat(i18n.language, { style: 'percent', maximumFractionDigits: 0 }).format(value);
  /** Forecast, actual, variance and variance % cells. More income is good; more spending is not. */
  const cells = (pair: Pair, kind: Measure) => {
    const diff = pair.actual - pair.forecast;
    const tone = !diff ? '' : (diff > 0) === (kind !== 'expense') ? 'good' : 'bad';
    const p = percent(pair);
    return (
      <>
        <td>{amount(pair.forecast)}</td>
        <td>{amount(pair.actual)}</td>
        <td className={tone}>{diff > 0 ? '▲ ' : diff < 0 ? '▼ ' : ''}{amount(Math.abs(diff))}</td>
        <td>{ratio(p)}</td>
      </>
    );
  };
  return { amount, ratio, cells, language: i18n.language };
}

function pairHead(t: (key: string) => string, first: string) {
  return [first, t('reports.forecast'), t('reports.actual'), t('reports.variance'), '%'];
}

interface Props {
  data: ReportData;
  entries: Entry[];
  all: Entry[];
  view: View;
  from: string;
  to: string;
}

function usePeriod() {
  const now = today().slice(0, 7);
  const [preset, setPreset] = useState<Preset>('currentYear');
  const [custom, setCustom] = useState({ from: `${now.slice(0, 4)}-01`, to: now });
  const [month, setMonth] = useState(now.slice(5));
  // A half-typed or reversed custom range falls back to the current year.
  const complete = /^20\d\d-\d\d$/;
  const usable = complete.test(custom.from) && complete.test(custom.to) && custom.from <= custom.to;
  const [from, to] = preset === 'custom' && usable ? [custom.from, custom.to] : period(preset, now);
  return { now, preset, setPreset, custom, setCustom, month, setMonth, from, to };
}

function Overview({ entries, all, view, from, to, sameMonth }: Props & { sameMonth: string | null }) {
  const { t } = useTranslation();
  const f = useFormat(view.currency);
  const now = today().slice(0, 7);
  const rows: Measure[] = ['income', 'expense', 'net'];

  if (sameMonth) {
    const years = [...new Set(all.filter((e) => e.month.endsWith(`-${sameMonth}`)).map((e) => e.month.slice(0, 4)))].sort();
    const name = monthNames(f.language, 'long')[Number(sameMonth) - 1];
    if (!years.length) return <p className="muted">{t('common.empty')}</p>;
    return (
      <>
        {rows.map((m) => (
          <Fragment key={m}>
            <h2>{t(`reports.${m}`)} · {name}</h2>
            <Table head={pairHead(t, t('common.year'))}>
              {years.map((y) => (
                <tr key={y}><th>{y}</th>{f.cells(measure(all.filter((e) => e.month === `${y}-${sameMonth}`), m), m)}</tr>
              ))}
            </Table>
          </Fragment>
        ))}
      </>
    );
  }

  const months = monthRange(from, to);
  const outlook = yearOutlook(all, now.slice(0, 4), now);
  return (
    <>
      <Table head={pairHead(t, '')}>
        {rows.map((m) => <tr key={m}><th>{t(`reports.${m}`)}</th>{f.cells(measure(entries, m), m)}</tr>)}
      </Table>
      <h2>{t('reports.outlook', { year: now.slice(0, 4) })}</h2>
      <div className="cards">
        <div className="card"><span className="muted">{t('reports.burn')}</span><strong className="big">{f.ratio(outlook.burn)}</strong>
          <span className="muted">{t('reports.elapsed', { value: f.ratio(Number(now.slice(5)) / 12) })}</span></div>
        <div className="card"><span className="muted">{t('reports.projectedIncome')}</span><strong className="big">{f.amount(outlook.projectedIncome)}</strong></div>
        <div className="card"><span className="muted">{t('reports.projectedExpense')}</span><strong className="big">{f.amount(outlook.projectedExpense)}</strong></div>
      </div>
      {(['income', 'expense'] as const).map((kind) => {
        const values = months.map((m) => sum(entries.filter((e) => e.month === m), kind));
        return (
          <Fragment key={kind}>
            <h2>{t(`reports.${kind}`)}</h2>
            <GroupedBars language={f.language} format={f.amount} labels={months.map((m) => monthLabel(m, f.language))}
              series={[
                { name: t('reports.forecast'), values: values.map((v) => v.forecast) },
                { name: t('reports.actual'), values: values.map((v) => v.actual) },
              ]} />
            <Table head={pairHead(t, t('common.month'))}>
              {months.map((m, i) => <tr key={m}><th>{monthLabel(m, f.language)}</th>{f.cells(values[i], kind)}</tr>)}
            </Table>
          </Fragment>
        );
      })}
    </>
  );
}

function Categories({ entries, view }: Props) {
  const { t } = useTranslation();
  const f = useFormat(view.currency);
  const [open, setOpen] = useState<string[]>([]);
  return (
    <>
      {(['expense', 'income'] as const).map((kind) => {
        const tree = categoryTree(entries, kind);
        const total = sum(entries, kind).actual;
        const row = (node: Node, key: string, label: ReactNode, className = '') => (
          <tr key={key} className={className}>
            <th>{label}</th>{f.cells(node, kind)}<td>{total ? f.ratio(node.actual / total) : t('reports.na')}</td>
          </tr>
        );
        return (
          <Fragment key={kind}>
            <h2>{t(`reports.${kind}`)}</h2>
            {!tree.length ? <p className="muted">{t('common.empty')}</p> : (
              <Table head={[...pairHead(t, t('common.category')), t('reports.share')]}>
                {tree.map((parent) => {
                  const key = `${kind}:${parent.name}`;
                  const expanded = open.includes(key);
                  return (
                    <Fragment key={key}>
                      {row(parent, key, parent.children.length ? (
                        <button className="link" aria-expanded={expanded}
                          onClick={() => setOpen(expanded ? open.filter((k) => k !== key) : [...open, key])}>
                          {expanded ? '▾' : '▸'} {parent.name}
                        </button>
                      ) : parent.name)}
                      {expanded && parent.children.map((c) => row(c, `${key}>${c.name}`, c.name, 'child'))}
                    </Fragment>
                  );
                })}
              </Table>
            )}
          </Fragment>
        );
      })}
    </>
  );
}

function Variances({ data, entries, view }: Props) {
  const { t } = useTranslation();
  const f = useFormat(view.currency);
  const [threshold, setThreshold] = useState('10');
  const rows = variances(entries, (Number(threshold) || 0) / 100);
  return (
    <>
      <label className="narrow">
        {t('reports.threshold')}
        <input type="number" min="0" max="100" value={threshold} onChange={(e) => setThreshold(e.target.value)} />
      </label>
      {(['unexpected', 'missed', 'tooLow', 'tooHigh'] as const).map((status) => {
        const matching = rows.filter((r) => r.status === status);
        return (
          <Fragment key={status}>
            <h2>{t(`reports.${status}`)} ({matching.length})</h2>
            {!matching.length ? <p className="muted">{t('reports.none')}</p> : (
              <Table head={[t('common.category'), t('common.campus'), '', ...pairHead(t, '').slice(1)]}>
                {matching.map((r) => (
                  <tr key={`${r.campusId}${r.kind}${r.category}`}>
                    <th>{r.category}</th>
                    <td>{data.campuses.find((c) => c.id === r.campusId)?.shortName}</td>
                    <td>{t(`reports.${r.kind}`)}</td>
                    {f.cells(r, r.kind)}
                  </tr>
                ))}
              </Table>
            )}
          </Fragment>
        );
      })}
    </>
  );
}

function Trends({ all, view }: Props) {
  const { t } = useTranslation();
  const f = useFormat(view.currency);
  const [kind, setKind] = useState<Measure>('expense');
  // Up to the three latest years that have actual amounts.
  const years = [...new Set(all.filter((e) => e.type === 'actual').map((e) => e.month.slice(0, 4)))].sort().slice(-3);
  const months = monthNames(f.language);
  const value = (year: string, i: number) => measure(all.filter((e) => e.month === `${year}-${String(i + 1).padStart(2, '0')}`), kind).actual;
  const series = years.map((year) => ({ name: year, values: months.map((_, i) => value(year, i)) }));
  const total = (values: number[]) => values.reduce((a, b) => a + b, 0);

  return (
    <>
      <Select label={t('reports.measure')} value={kind} onChange={(v) => setKind(v as Measure)}
        options={(['expense', 'income', 'net'] as const).map((id) => ({ id, name: t(`reports.${id}`) }))} />
      {!years.length ? <p className="muted">{t('common.empty')}</p> : (
        <>
          <GroupedBars language={f.language} format={f.amount} labels={months} series={series} />
          <Table head={[t('common.month'), ...years]}>
            {months.map((m, i) => <tr key={m}><th>{m}</th>{series.map((s) => <td key={s.name}>{f.amount(s.values[i])}</td>)}</tr>)}
            <tr><th>{t('reports.total')}</th>{series.map((s) => <td key={s.name}><strong>{f.amount(total(s.values))}</strong></td>)}</tr>
          </Table>
        </>
      )}
    </>
  );
}

function Events({ data, all, view }: Props) {
  const { t } = useTranslation();
  const f = useFormat(view.currency);
  const [year, setYear] = useState(today().slice(0, 4));
  const years = [...new Set([today().slice(0, 4), ...data.events.map((e) => e.startDate.slice(0, 4))])].sort();
  const campuses = new Set(
    data.campuses.filter((c) => (!view.campusId || c.id === view.campusId) && (view.convert || c.currency === view.currency)).map((c) => c.id),
  );
  const rows = eventRows(all, data.events.filter((e) => campuses.has(e.campusId)), year);
  const both = (p: Pair) => <><td>{f.amount(p.forecast)}</td><td>{f.amount(p.actual)}</td></>;
  const label = (key: string) => [`${t(`reports.${key}`)}: ${t('reports.forecast')}`, `${t(`reports.${key}`)}: ${t('reports.actual')}`];

  return (
    <>
      <Select ordered label={t('common.year')} value={year} options={years.map((y) => ({ id: y, name: y }))} onChange={setYear} />
      {!rows.length ? <p className="muted">{t('common.empty')}</p> : (
        <Table head={[t('common.event'), ...label('income'), ...label('expense'), ...label('net'), t('reports.previous')]}>
          {rows.map((r) => (
            <tr key={r.event.id}>
              <th>{r.event.name} {r.event.unplanned && <span className="badge">{t('events.unplanned')}</span>}</th>
              {both(r.income)}{both(r.expense)}{both(r.net)}
              <td>{r.previousNet === null ? t('reports.na') : f.amount(r.previousNet)}</td>
            </tr>
          ))}
        </Table>
      )}
    </>
  );
}

function CampusComparison({ data, entries, view }: Props) {
  const { t } = useTranslation();
  const f = useFormat(view.currency);
  const campuses = data.campuses.filter((c) => entries.some((e) => e.campusId === c.id));
  if (!campuses.length) return <p className="muted">{t('common.empty')}</p>;
  return (
    <>
      {(['income', 'expense', 'net'] as const).map((kind) => (
        <Fragment key={kind}>
          <h2>{t(`reports.${kind}`)}</h2>
          <Table head={pairHead(t, t('common.campus'))}>
            {campuses.map((c) => (
              <tr key={c.id}><th>{c.name}</th>{f.cells(measure(entries.filter((e) => e.campusId === c.id), kind), kind)}</tr>
            ))}
          </Table>
        </Fragment>
      ))}
    </>
  );
}

function Reimbursements({ entries, view }: Props) {
  const { t } = useTranslation();
  const f = useFormat(view.currency);
  const rows = reimbursements(entries);
  if (!rows.length) return <p className="muted">{t('common.empty')}</p>;
  return (
    <Table head={[t('records.refundedTo'), t('reports.count'), t('reports.total')]}>
      {rows.map((r) => <tr key={r.name}><th>{r.name}</th><td>{r.count}</td><td>{f.amount(r.cents)}</td></tr>)}
    </Table>
  );
}

export default function Reports() {
  const { t, i18n } = useTranslation();
  const { data, error } = useData(() => api<ReportData>('report-data'));
  const [tab, setTab] = useState<Tab>('overview');
  const [campusId, setCampusId] = useState('');
  const [currencyChoice, setMoney] = useState('');
  const p = usePeriod();

  if (!data) return <section><h1>{t('reports.title')}</h1><ErrorText code={error} />{!error && <p>{t('loading')}</p>}</section>;
  if (!data.campuses.length) return <section><h1>{t('reports.title')}</h1><p className="muted">{t('common.empty')}</p></section>;

  // Amounts in different currencies are never added unless the reader asks for a conversion.
  const scope = data.campuses.filter((c) => !campusId || c.id === campusId);
  const currencies = [...new Set(data.campuses.map((c) => c.currency))].sort();
  const options = [
    ...[...new Set(scope.map((c) => c.currency))].sort().map((c) => ({ id: `only:${c}`, name: c })),
    ...(currencies.length > 1 ? currencies.map((c) => ({ id: `to:${c}`, name: t('reports.convertTo', { currency: c }) })) : []),
  ];
  // Start with the currency of the first campus, not the first in the alphabet.
  const preferred = options.find((o) => o.id === `only:${scope[0]?.currency}`)?.id ?? options[0].id;
  const selected = options.some((o) => o.id === currencyChoice) ? currencyChoice : preferred;
  const [mode, currency] = selected.split(':');
  const view = { campusId, currency, convert: mode === 'to' };
  const { entries: all, missing } = prepare(data, view);

  // Only the overview offers "same month across years".
  const presets = PRESETS.filter((x) => tab === 'overview' || x !== 'sameMonth');
  const preset = presets.includes(p.preset) ? p.preset : 'currentYear';
  const [from, to] = preset === p.preset ? [p.from, p.to] : period('currentYear', p.now);
  const hasPeriod = !['trends', 'events'].includes(tab);
  const props = { data, all, entries: between(all, from, to), view, from, to };
  const isPublic = data.expenseRecords.every((r) => r.refundedTo === undefined);
  const tabs = TABS.filter((x) => x !== 'reimbursements' || !isPublic);

  return (
    <section>
      <h1>{t('reports.title')}</h1>
      <div className="tabs">
        {tabs.map((x) => (
          <button key={x} className={x === tab ? '' : 'idle'} aria-pressed={x === tab} onClick={() => setTab(x)}>{t(`reports.tabs.${x}`)}</button>
        ))}
      </div>
      <div className="filters">
        <Select label={t('common.campus')} value={campusId} options={data.campuses} empty={t('common.all')} onChange={setCampusId} />
        <Select label={t('campuses.currency')} value={selected} options={options} onChange={setMoney} />
        {hasPeriod && (
          <Select ordered label={t('reports.period')} value={preset} onChange={(v) => p.setPreset(v as Preset)}
            options={presets.map((id) => ({ id, name: t(`reports.presets.${id}`) }))} />
        )}
        {hasPeriod && preset === 'custom' && (
          <>
            <MonthInput label={t('records.from')} value={p.custom.from} onChange={(v) => p.setCustom({ ...p.custom, from: v })} />
            <MonthInput label={t('records.to')} value={p.custom.to} onChange={(v) => p.setCustom({ ...p.custom, to: v })} />
          </>
        )}
        {hasPeriod && preset === 'sameMonth' && (
          <Select ordered label={t('common.month')} value={p.month} onChange={p.setMonth}
            options={monthNames(i18n.language, 'long').map((name, i) => ({ id: String(i + 1).padStart(2, '0'), name }))} />
        )}
      </div>
      {hasPeriod && preset !== 'sameMonth' && from && to && (
        <p className="muted">{monthLabel(from, i18n.language)} – {monthLabel(to, i18n.language)}</p>
      )}
      {missing.length > 0 && (
        <p className="error" role="alert">{t('reports.missingRates')} {missing.slice(0, 6).join(', ')}{missing.length > 6 ? '…' : ''}</p>
      )}
      {tab === 'overview' && <Overview {...props} sameMonth={preset === 'sameMonth' ? p.month : null} />}
      {tab === 'categories' && <Categories {...props} />}
      {tab === 'variances' && <Variances {...props} />}
      {tab === 'trends' && <Trends {...props} />}
      {tab === 'events' && <Events {...props} />}
      {tab === 'campuses' && <CampusComparison {...props} />}
      {tab === 'reimbursements' && <Reimbursements {...props} />}
    </section>
  );
}
