/** Report calculations. Pure functions: money is in integer cents, months are "YYYY-MM". */
import type { Event, Rate, ReportData } from './api';

export type Kind = 'income' | 'expense';

export interface Entry {
  kind: Kind;
  type: 'actual' | 'forecast';
  campusId: string;
  categoryId: string;
  category: string;
  eventId: string;
  month: string;
  cents: number;
  person: string;
}

export interface Pair {
  forecast: number;
  actual: number;
}

const index = (month: string) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5)) - 1;
const fromIndex = (i: number) => `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;
export const shift = (month: string, by: number) => fromIndex(index(month) + by);
export const monthRange = (from: string, to: string) => {
  const out: string[] = [];
  for (let i = index(from); i <= index(to); i++) out.push(fromIndex(i));
  return out;
};

export const PRESETS = [
  'currentYear', 'previousYear', 'currentMonth', 'previousMonth', 'currentQuarter',
  'previousQuarter', 'last6', 'last12', 'last24', 'custom', 'sameMonth',
] as const;
export type Preset = (typeof PRESETS)[number];

/** "Current" periods run up to the current month; "last N" are the N complete months before it. */
export function period(preset: Preset, now: string): [string, string] {
  const year = Number(now.slice(0, 4));
  const quarter = fromIndex(index(now) - (index(now) % 3));
  switch (preset) {
    case 'previousYear': return [`${year - 1}-01`, `${year - 1}-12`];
    case 'currentMonth': return [now, now];
    case 'previousMonth': return [shift(now, -1), shift(now, -1)];
    case 'currentQuarter': return [quarter, now];
    case 'previousQuarter': return [shift(quarter, -3), shift(quarter, -1)];
    case 'last6': return [shift(now, -6), shift(now, -1)];
    case 'last12': return [shift(now, -12), shift(now, -1)];
    case 'last24': return [shift(now, -24), shift(now, -1)];
    default: return [`${year}-01`, now];
  }
}

/** The month's rate, otherwise the latest earlier one. A rate entered in reverse is inverted. */
export function rateFor(rates: Rate[], from: string, to: string, month: string): number | undefined {
  if (from === to) return 1;
  let best: { month: string; value: number; direct: boolean } | undefined;
  for (const r of rates) {
    const direct = r.fromCurrency === from && r.toCurrency === to;
    const reverse = r.fromCurrency === to && r.toCurrency === from;
    if ((!direct && !reverse) || r.month > month) continue;
    if (!best || r.month > best.month || (r.month === best.month && direct)) {
      best = { month: r.month, value: direct ? Number(r.rate) : 1 / Number(r.rate), direct };
    }
  }
  return best?.value;
}

export interface View {
  campusId: string;
  currency: string;
  /** false: only campuses that use the currency. true: every campus, converted into it. */
  convert: boolean;
}

export function prepare(data: ReportData, view: View): { entries: Entry[]; missing: string[] } {
  const names = new Map([...data.incomeCategories, ...data.expenseCategories].map((c) => [c.id, c.name]));
  const currencies = new Map(data.campuses.map((c) => [c.id, c.currency]));
  const entries: Entry[] = [];
  const missing = new Set<string>();

  function add(kind: Kind, type: Entry['type'], row: { campusId: string; categoryId: string; eventId: string }, month: string, value: string | undefined, person = '') {
    const currency = currencies.get(row.campusId);
    if (!currency || (view.campusId && row.campusId !== view.campusId)) return;
    if (!view.convert && currency !== view.currency) return;
    const rate = rateFor(data.rates, currency, view.currency, month);
    if (rate === undefined) {
      missing.add(`${currency} → ${view.currency} ${month}`);
      return;
    }
    entries.push({
      kind, type, month, person,
      campusId: row.campusId,
      categoryId: row.categoryId,
      category: names.get(row.categoryId) ?? '?',
      eventId: row.eventId,
      cents: Math.round(Number(value) * 100 * rate),
    });
  }

  for (const r of data.incomeRecords) add('income', 'actual', r, r.date.slice(0, 7), r.amount);
  for (const r of data.expenseRecords) add('expense', 'actual', r, r.date.slice(0, 7), r.finalAmount, r.refundedTo);
  for (const f of data.incomeForecasts) add('income', 'forecast', f, f.month, f.amount);
  for (const f of data.expenseForecasts) add('expense', 'forecast', f, f.month, f.amount);
  return { entries, missing: [...missing].sort() };
}

export const between = (entries: Entry[], from: string, to: string) => entries.filter((e) => e.month >= from && e.month <= to);

export function sum(entries: Entry[], kind: Kind): Pair {
  const pair = { forecast: 0, actual: 0 };
  for (const e of entries) if (e.kind === kind) pair[e.type] += e.cents;
  return pair;
}

export const net = (entries: Entry[]): Pair => {
  const income = sum(entries, 'income');
  const expense = sum(entries, 'expense');
  return { forecast: income.forecast - expense.forecast, actual: income.actual - expense.actual };
};

export const percent = ({ forecast, actual }: Pair): number | null =>
  forecast ? (actual - forecast) / Math.abs(forecast) : null;

export interface Node extends Pair {
  name: string;
  children: Node[];
}

/** Parents total their own amounts plus their children's. */
export function categoryTree(entries: Entry[], kind: Kind): Node[] {
  const parents = new Map<string, Node>();
  for (const e of entries) {
    if (e.kind !== kind) continue;
    const [top, child] = e.category.split(' > ');
    let parent = parents.get(top);
    if (!parent) parents.set(top, (parent = { name: top, forecast: 0, actual: 0, children: [] }));
    parent[e.type] += e.cents;
    if (!child) continue;
    let node = parent.children.find((c) => c.name === child);
    if (!node) parent.children.push((node = { name: child, forecast: 0, actual: 0, children: [] }));
    node[e.type] += e.cents;
  }
  return [...parents.values()].sort((a, b) => b.actual - a.actual || b.forecast - a.forecast);
}

export type Status = 'unexpected' | 'missed' | 'tooLow' | 'tooHigh' | 'onTrack';

/** tooLow: the projection was lower than what happened. tooHigh: the opposite. */
export function status({ forecast, actual }: Pair, threshold: number): Status {
  if (!forecast) return actual ? 'unexpected' : 'onTrack';
  if (!actual) return 'missed';
  if (actual > forecast * (1 + threshold)) return 'tooLow';
  if (actual < forecast * (1 - threshold)) return 'tooHigh';
  return 'onTrack';
}

export interface Variance extends Pair {
  campusId: string;
  kind: Kind;
  category: string;
  status: Status;
}

/** Compares per campus and category. When a parent was forecast, its children are judged with it. */
export function variances(entries: Entry[], threshold: number): Variance[] {
  const key = (e: Entry, category: string) => `${e.campusId}|${e.kind}|${category}`;
  const forecastAt = new Set(entries.filter((e) => e.type === 'forecast').map((e) => key(e, e.category)));
  const rows = new Map<string, Variance>();
  for (const e of entries) {
    const top = e.category.split(' > ')[0];
    const category = forecastAt.has(key(e, top)) ? top : e.category;
    let row = rows.get(key(e, category));
    if (!row) {
      row = { campusId: e.campusId, kind: e.kind, category, forecast: 0, actual: 0, status: 'onTrack' };
      rows.set(key(e, category), row);
    }
    row[e.type] += e.cents;
  }
  return [...rows.values()]
    .map((r) => ({ ...r, status: status(r, threshold) }))
    .sort((a, b) => Math.abs(b.actual - b.forecast) - Math.abs(a.actual - a.forecast));
}

export function yearOutlook(entries: Entry[], year: string, now: string) {
  const inYear = between(entries, `${year}-01`, `${year}-12`);
  // The last complete month of the year being looked at.
  const lastFull = year < now.slice(0, 4) ? `${year}-12` : year > now.slice(0, 4) ? `${Number(year) - 1}-12` : shift(now, -1);
  const project = (kind: Kind) =>
    inYear
      .filter((e) => e.kind === kind && (e.type === 'actual' ? e.month <= lastFull : e.month > lastFull))
      .reduce((total, e) => total + e.cents, 0);
  const expense = sum(inYear, 'expense');
  return {
    annual: expense.forecast,
    spent: expense.actual,
    burn: expense.forecast ? expense.actual / expense.forecast : null,
    projectedIncome: project('income'),
    projectedExpense: project('expense'),
  };
}

export function eventRows(entries: Entry[], events: Event[], year: string) {
  const totals = (id: string) => {
    const own = entries.filter((e) => e.eventId === id);
    return { income: sum(own, 'income'), expense: sum(own, 'expense'), net: net(own) };
  };
  return events
    .filter((event) => event.startDate.startsWith(year))
    .sort((a, b) => a.startDate.localeCompare(b.startDate))
    .map((event) => {
      // Last year's edition: same campus and same name.
      const previous = events.find(
        (p) =>
          p.campusId === event.campusId &&
          p.name.toLowerCase() === event.name.toLowerCase() &&
          Number(p.startDate.slice(0, 4)) === Number(year) - 1,
      );
      return { event, ...totals(event.id), previousNet: previous ? totals(previous.id).net.actual : null };
    });
}

export function reimbursements(entries: Entry[]) {
  const people = new Map<string, { name: string; count: number; cents: number }>();
  for (const e of entries) {
    if (!e.person) continue;
    const key = e.person.trim().toLowerCase();
    const row = people.get(key) ?? { name: e.person.trim(), count: 0, cents: 0 };
    row.count += 1;
    row.cents += e.cents;
    people.set(key, row);
  }
  return [...people.values()].sort((a, b) => b.cents - a.cents);
}
