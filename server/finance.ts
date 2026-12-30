import { canEditShared, canRead, canWrite, isPublicOnly, type Actor } from './access';
import type { Repo } from './repo';
import type { Row, Tab } from './types';
import { amount, categoryName, date, fail, optionalText, text, version } from './validate';

export interface Context {
  repo: Repo;
  actor: Actor;
  timeZone: string;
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
  inUse: ({ repo }, row) => uses(repo, ['Events', 'UserRoles'], 'ministryId', row.id),
};

const categories = (tab: 'IncomeCategories' | 'ExpenseCategories', records: Tab): Resource => ({
  tab,
  entity: tab === 'IncomeCategories' ? 'IncomeCategory' : 'ExpenseCategory',
  shared: true,
  async values(body, { repo }, before) {
    const name = categoryName(body.name);
    const duplicate = (await repo.list(tab)).some((c) => c.id !== before?.id && sameName(c.name, name));
    return duplicate ? fail(409, 'duplicate') : { name };
  },
  inUse: ({ repo }, row) => uses(repo, [records], 'categoryId', row.id),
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
  inUse: ({ repo }, row) => uses(repo, ['IncomeRecords', 'ExpenseRecords'], 'eventId', row.id),
  present: (row, { timeZone }) => ({ ...row, unplanned: isUnplanned(row, timeZone) }),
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

export const RESOURCES: Record<string, Resource> = {
  ministries,
  'income-categories': categories('IncomeCategories', 'IncomeRecords'),
  'expense-categories': categories('ExpenseCategories', 'ExpenseRecords'),
  events,
  'income-records': incomeRecords,
  'expense-records': expenseRecords,
};

export async function handle(resource: Resource, context: Context, method: string, id: string | undefined, body: any, url: URL) {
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
    const row = await repo.insert(tab, await resource.values(body, context), actor.id);
    await audit('create', entity, row.id, null, row);
    return { status: 201, body: { item: present(row) } };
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
