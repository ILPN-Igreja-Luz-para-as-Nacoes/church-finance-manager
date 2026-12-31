import { APPROVED } from './proposals';
import { canEditShared, canRead, canWrite, isPublicOnly, type Actor } from './access';
import type { Repo } from './repo';
import type { Row, Tab } from './types';
import { amount, categoryName, date, fail, optionalText, text, version } from './validate';

export interface Context {
  repo: Repo;
  actor: Actor;
  timeZone: string;
  /** Filled in when events are listed. */
  proposalStatus?: Map<string, string>;
  audit: (action: string, entity: string, id: string, before: unknown, after: unknown) => Promise<unknown>;
}

interface Resource {
  tab: Tab;
  entity: string;
  /** Shared resources have no campus: everyone reads them, Admins and Editors change them. */
  shared?: boolean;
  values: (body: any, context: Context, before?: Row) => Promise<Row>;
  inUse?: (context: Context, row: Row) => Promise<boolean>;
  present?: (row: Row, context: Context) => object;
  /** Lets one request create several rows, e.g. a forecast repeated over months. */
  expand?: (values: Row, body: any) => Row[];
}

const find = async (repo: Repo, tab: Tab, id: unknown) => (await repo.list(tab)).find((r) => r.id === id);
const uses = async (repo: Repo, tabs: Tab[], column: string, id: string) => {
  for (const tab of tabs) if ((await repo.list(tab)).some((r) => r[column] === id)) return true;
  return false;
};

/** The campus of a record; it must exist and the actor must be allowed to edit it. */
async function writableCampus({ repo, actor }: Context, id: unknown): Promise<string> {
  const campus = (await find(repo, 'Campuses', id)) ?? fail(400, 'invalid');
  return canWrite(actor, campus.id) ? campus.id : fail(403, 'forbidden');
}

async function inCampus(repo: Repo, tab: Tab, id: unknown, campusId: string): Promise<string> {
  if (!id) return '';
  const row = await find(repo, tab, id);
  return row?.campusId === campusId ? row.id : fail(400, 'invalid');
}

const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

const ministries: Resource = {
  tab: 'Ministries',
  entity: 'Ministry',
  async values(body, context, before) {
    const campusId = before?.campusId ?? (await writableCampus(context, body.campusId));
    const name = text(body.name);
    const duplicate = (await context.repo.list('Ministries')).some(
      (m) => m.id !== before?.id && m.campusId === campusId && sameName(m.name, name),
    );
    return duplicate ? fail(409, 'duplicate') : { campusId, name };
  },
  inUse: ({ repo }, row) => uses(repo, ['Events', 'UserRoles', 'Proposals'], 'ministryId', row.id),
};

const categories = (tab: 'IncomeCategories' | 'ExpenseCategories', usedIn: Tab[]): Resource => ({
  tab,
  entity: tab === 'IncomeCategories' ? 'IncomeCategory' : 'ExpenseCategory',
  shared: true,
  async values(body, { repo }, before) {
    const name = categoryName(body.name);
    const duplicate = (await repo.list(tab)).some((c) => c.id !== before?.id && sameName(c.name, name));
    return duplicate ? fail(409, 'duplicate') : { name };
  },
  inUse: ({ repo }, row) => uses(repo, usedIn, 'categoryId', row.id),
});

/** Added during the event's own year (or later). Approved proposals will override this in phase 4. */
export function isUnplanned(event: Row, timeZone: string): boolean {
  const created = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric' }).format(new Date(event.createdAt));
  return Number(created) >= Number(event.startDate.slice(0, 4));
}

const events: Resource = {
  tab: 'Events',
  entity: 'Event',
  async values(body, context, before) {
    const campusId = before?.campusId ?? (await writableCampus(context, body.campusId));
    const startDate = date(body.startDate);
    const endDate = date(body.endDate);
    if (endDate < startDate) fail(400, 'date_order');
    return {
      campusId,
      ministryId: await inCampus(context.repo, 'Ministries', body.ministryId, campusId),
      name: text(body.name),
      startDate,
      endDate,
    };
  },
  inUse: ({ repo }, row) => uses(repo, ['IncomeRecords', 'ExpenseRecords', 'IncomeForecasts', 'ExpenseForecasts', 'ProposalLines'], 'eventId', row.id),
  present: (row, { timeZone, proposalStatus }) => {
    const status = row.proposalId ? proposalStatus?.get(row.proposalId) : undefined;
    const approved = status !== undefined && APPROVED.includes(status);
    return {
      ...row,
      unplanned: !row.proposalId && isUnplanned(row, timeZone),
      // Events that came with a proposal which is not (yet) approved.
      pending: row.proposalId && !approved ? (status === 'denied' ? 'denied' : 'proposed') : '',
    };
  },
};

async function recordBase(body: any, context: Context, categoryTab: Tab) {
  const campusId = await writableCampus(context, body.campusId);
  const category = (await find(context.repo, categoryTab, body.categoryId)) ?? fail(400, 'invalid_category');
  return {
    campusId,
    categoryId: category.id,
    eventId: await inCampus(context.repo, 'Events', body.eventId, campusId),
    date: date(body.date),
    note: optionalText(body.note, 500),
  };
}

/** The Public role never receives free text or the names of reimbursed people. */
const redact = (row: Row, { actor }: Context) => {
  if (!isPublicOnly(actor, row.campusId)) return row;
  const { note, refundedTo, createdBy, updatedBy, ...safe } = row;
  return safe;
};

const incomeRecords: Resource = {
  tab: 'IncomeRecords',
  entity: 'IncomeRecord',
  async values(body, context) {
    return { ...(await recordBase(body, context, 'IncomeCategories')), amount: amount(body.amount) };
  },
  present: redact,
};

const expenseRecords: Resource = {
  tab: 'ExpenseRecords',
  entity: 'ExpenseRecord',
  // A question from an auditor must be closed before the expense can disappear.
  inUse: async ({ repo }, row) => (await repo.list('Challenges')).some((c) => c.expenseRecordId === row.id && c.status !== 'closed'),
  async values(body, context) {
    const base = await recordBase(body, context, 'ExpenseCategories');
    const billAmount = amount(body.billAmount);
    const refunded = body.refundedAmount === undefined || body.refundedAmount === null || body.refundedAmount === '';
    const refundedAmount = refunded ? '' : amount(body.refundedAmount);
    if (Number(refundedAmount) > Number(billAmount)) fail(400, 'refund_too_high');
    return {
      ...base,
      billAmount,
      refundedAmount,
      refundedTo: optionalText(body.refundedTo),
      // When informed, the refunded amount is what the church actually spent.
      finalAmount: refundedAmount || billAmount,
    };
  },
  present: redact,
};

export function month(value: unknown): string {
  return typeof value === 'string' && /^(19|20)\d\d-(0[1-9]|1[0-2])$/.test(value) ? value : fail(400, 'invalid_date');
}

export function monthsBetween(from: string, to: string): string[] {
  const index = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5)) - 1;
  const out: string[] = [];
  for (let i = index(from); i <= index(to); i++) out.push(`${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`);
  return out;
}

const forecasts = (tab: 'IncomeForecasts' | 'ExpenseForecasts', categoryTab: Tab): Resource => ({
  tab,
  entity: tab === 'IncomeForecasts' ? 'IncomeForecast' : 'ExpenseForecast',
  async values(body, context, before) {
    const campusId = await writableCampus(context, body.campusId);
    const category = (await find(context.repo, categoryTab, body.categoryId)) ?? fail(400, 'invalid_category');
    return {
      campusId,
      categoryId: category.id,
      eventId: await inCampus(context.repo, 'Events', body.eventId, campusId),
      month: month(body.month),
      amount: amount(body.amount),
      note: optionalText(body.note, 500),
      sourceProposalId: before?.sourceProposalId ?? '',
    };
  },
  expand(values, body) {
    if (!body.untilMonth) return [values];
    const until = month(body.untilMonth);
    if (until < values.month) fail(400, 'date_order');
    const months = monthsBetween(values.month, until);
    return months.length <= 24 ? months.map((m) => ({ ...values, month: m })) : fail(400, 'range_too_long');
  },
  present: redact,
});

const exchangeRates: Resource = {
  tab: 'ExchangeRates',
  entity: 'ExchangeRate',
  shared: true,
  async values(body, { repo }, before) {
    const code = (value: unknown) => {
      const out = text(value, 3).toUpperCase();
      return Intl.supportedValuesOf('currency').includes(out) ? out : fail(400, 'invalid_currency');
    };
    const values = { month: month(body.month), fromCurrency: code(body.fromCurrency), toCurrency: code(body.toCurrency), rate: '' };
    if (values.fromCurrency === values.toCurrency) fail(400, 'invalid');
    const raw = String(body.rate ?? '').trim();
    if (!/^\d{1,9}(\.\d{1,6})?$/.test(raw) || Number(raw) <= 0) fail(400, 'invalid_rate');
    values.rate = String(Number(raw));
    const duplicate = (await repo.list('ExchangeRates')).some(
      (x) => x.id !== before?.id && x.month === values.month && x.fromCurrency === values.fromCurrency && x.toCurrency === values.toCurrency,
    );
    return duplicate ? fail(409, 'duplicate') : values;
  },
};

/** Everything the reports need, in one request, filtered and redacted like the raw data. */
export async function withProposalStatus(context: Context): Promise<Context> {
  const proposals = await context.repo.list('Proposals');
  return { ...context, proposalStatus: new Map(proposals.map((p) => [p.id, p.status])) };
}

export async function reportData(base: Context) {
  const context = await withProposalStatus(base);
  const { repo, actor } = context;
  const visible = async (resource: Resource) => {
    const rows = await repo.list(resource.tab);
    return rows
      .filter((r) => resource.shared || canRead(actor, r.campusId))
      .map((r) => (resource.present ? resource.present(r, context) : r));
  };
  const entries = await Promise.all(
    Object.entries(REPORT_PARTS).map(async ([key, name]) => [key, await visible(RESOURCES[name])] as const),
  );
  const campuses = (await repo.list('Campuses')).filter((c) => canRead(actor, c.id));
  return { campuses, ...Object.fromEntries(entries) };
}

const REPORT_PARTS = {
  incomeCategories: 'income-categories',
  expenseCategories: 'expense-categories',
  ministries: 'ministries',
  events: 'events',
  incomeRecords: 'income-records',
  expenseRecords: 'expense-records',
  incomeForecasts: 'income-forecasts',
  expenseForecasts: 'expense-forecasts',
  rates: 'exchange-rates',
};

export const RESOURCES: Record<string, Resource> = {
  ministries,
  'income-categories': categories('IncomeCategories', ['IncomeRecords', 'IncomeForecasts', 'ProposalLines']),
  'expense-categories': categories('ExpenseCategories', ['ExpenseRecords', 'ExpenseForecasts', 'ProposalLines']),
  events,
  'income-records': incomeRecords,
  'expense-records': expenseRecords,
  'income-forecasts': forecasts('IncomeForecasts', 'IncomeCategories'),
  'expense-forecasts': forecasts('ExpenseForecasts', 'ExpenseCategories'),
  'exchange-rates': exchangeRates,
};

export async function handle(resource: Resource, base: Context, method: string, id: string | undefined, body: any, url: URL) {
  const context = resource.tab === 'Events' ? await withProposalStatus(base) : base;
  const { repo, actor, audit } = context;
  const { tab, entity, shared } = resource;
  const present = (row: Row) => (resource.present ? resource.present(row, context) : row);
  const authorize = (campusId: string) =>
    (shared ? canEditShared(actor) : canWrite(actor, campusId)) || fail(403, 'forbidden');

  if (method === 'GET' && !id) {
    const rows = await repo.list(tab);
    return { status: 200, body: { items: rows.filter((r) => shared || canRead(actor, r.campusId)).map(present) } };
  }
  // Refuse read-only users before looking at anything they sent.
  if (!canEditShared(actor)) fail(403, 'forbidden');

  if (method === 'POST' && !id) {
    const values = await resource.values(body, context);
    const rows = await repo.insertMany(tab, resource.expand?.(values, body) ?? [values], actor.id);
    await audit('create', entity, rows[0].id, null, rows.length > 1 ? { ...rows[0], ids: rows.map((r) => r.id) } : rows[0]);
    return { status: 201, body: { item: present(rows[0]), count: rows.length } };
  }
  const before = (await find(repo, tab, id)) ?? fail(404, 'not_found');
  authorize(before.campusId);
  if (method === 'PUT') {
    const values = await resource.values(body, context, before);
    const row = await repo.update(tab, before.id, values, version(body.version), actor.id);
    await audit('update', entity, row.id, before, row);
    return { status: 200, body: { item: present(row) } };
  }
  if (method === 'DELETE') {
    if (await resource.inUse?.(context, before)) fail(409, 'in_use');
    await repo.remove(tab, before.id, version(Number(url.searchParams.get('version'))), actor.id);
    await audit('delete', entity, before.id, before, null);
    return { status: 200, body: { ok: true } };
  }
  return fail(405, 'method_not_allowed');
}
