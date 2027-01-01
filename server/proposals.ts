/** Next-year budget proposals: submission window, review and the forecasts that approval creates. */
import { canRead, canWrite, type Actor } from './access';
import type { Context } from './finance';
import type { Row } from './types';
import { amount, date, fail, optionalText, text, version } from './validate';

export const APPROVED = ['approved', 'approved_with_notes'];
const MAX_LINES = 300;

const has = (actor: Actor, campusId: string, role: string) => actor.roles.some((r) => r.campusId === campusId && r.role === role);
const leads = (actor: Actor, ministryId: string) => actor.roles.some((r) => r.role === 'ministry' && r.ministryId === ministryId);
const seesAll = (actor: Actor, campusId: string) =>
  actor.isAdmin || ['editor', 'auditor', 'board'].some((role) => has(actor, campusId, role));
const reviews = (actor: Actor, campusId: string) => actor.isAdmin || has(actor, campusId, 'editor') || has(actor, campusId, 'board');

export function localDate(now: Date, timeZone: string): { year: number; month: number } {
  const [year, month] = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit' }).format(now).split('-');
  return { year: Number(year), month: Number(month) };
}

export interface WindowYear {
  year: number;
  delayed: boolean;
  openedManually: boolean;
}

/**
 * October and November open next year's submissions automatically (November is "delayed").
 * The manual switch opens the previous, current and next year at any time, without the flag.
 */
export function openYears({ year, month }: { year: number; month: number }, switchOn: boolean): WindowYear[] {
  const years: WindowYear[] = [];
  if (month === 10 || month === 11) years.push({ year: year + 1, delayed: month === 11, openedManually: false });
  if (switchOn) {
    for (const y of [year - 1, year, year + 1]) {
      if (!years.some((open) => open.year === y)) years.push({ year: y, delayed: false, openedManually: true });
    }
  }
  // The form preselects the last one, which must be the furthest year.
  return years.sort((a, b) => a.year - b.year);
}

const switchRow = async ({ repo }: Context, campusId: string) =>
  (await repo.list('SubmissionSwitches')).find((s) => s.campusId === campusId);
const isOn = async (context: Context, campusId: string) => (await switchRow(context, campusId))?.isOpen === 'true';

/** Editors may submit for others only while the switch is on. */
async function ministriesFor(context: Context, campusId: string) {
  const { repo, actor } = context;
  const all = (await repo.list('Ministries')).filter((m) => m.campusId === campusId);
  if (actor.isAdmin || (has(actor, campusId, 'editor') && (await isOn(context, campusId)))) return all;
  return all.filter((m) => leads(actor, m.id));
}

export async function submissionState(context: Context, now: Date) {
  const { repo, actor, timeZone } = context;
  const today = localDate(now, timeZone);
  const campuses = (await repo.list('Campuses')).filter((c) => canRead(actor, c.id));
  return {
    campuses: await Promise.all(
      campuses.map(async (c) => {
        const on = await isOn(context, c.id);
        return {
          campusId: c.id,
          open: on,
          canToggle: canWrite(actor, c.id),
          years: openYears(today, on),
          ministries: (await ministriesFor(context, c.id)).map((m) => ({ id: m.id, name: m.name })),
        };
      }),
    ),
  };
}

export async function setSwitch(context: Context, campusId: string, open: unknown) {
  const { repo, actor, audit } = context;
  if (!(await repo.list('Campuses')).some((c) => c.id === campusId)) fail(404, 'not_found');
  if (!canWrite(actor, campusId)) fail(403, 'forbidden');
  if (typeof open !== 'boolean') fail(400, 'invalid');
  const current = await switchRow(context, campusId);
  const values = { campusId, isOpen: String(open) };
  if (current) await repo.update('SubmissionSwitches', current.id, values, null, actor.id);
  else await repo.insert('SubmissionSwitches', values, actor.id);
  await audit(open ? 'open_submissions' : 'close_submissions', 'Campus', campusId, null, null);
  return { ok: true };
}

const canView = (actor: Actor, p: Row) => seesAll(actor, p.campusId) || leads(actor, p.ministryId);

async function canDecide(context: Context, p: Row): Promise<boolean> {
  const { actor } = context;
  if (!reviews(actor, p.campusId)) return false;
  // Reviewing one's own proposal is allowed only while the campus switch is on.
  return p.submittedBy !== actor.id || (await isOn(context, p.campusId));
}

export async function listProposals(context: Context) {
  const { repo, actor } = context;
  const lines = await repo.list('ProposalLines');
  const items = (await repo.list('Proposals'))
    .filter((p) => canView(actor, p))
    .map((p) => {
      const total = (kind: string) =>
        lines.filter((l) => l.proposalId === p.id && l.kind === kind).reduce((sum, l) => sum + Math.round(Number(l.amount) * 100), 0);
      return { ...p, incomeCents: total('income'), expenseCents: total('expense') };
    });
  return { items };
}

/** Monthly amounts of every proposal that was not denied, for people who see the whole campus. */
export async function budgetPreview({ repo, actor }: Context) {
  if (!actor.isAdmin && !actor.roles.some((r) => seesAll(actor, r.campusId))) fail(403, 'forbidden');
  const proposals = (await repo.list('Proposals')).filter((p) => p.status !== 'denied' && seesAll(actor, p.campusId));
  const ids = new Set(proposals.map((p) => p.id));
  return {
    proposals: proposals.map(({ id, campusId, year, status }) => ({ id, campusId, year, status })),
    lines: (await repo.list('ProposalLines'))
      .filter((l) => ids.has(l.proposalId))
      .map(({ proposalId, kind, month, amount }) => ({ proposalId, kind, month, amount })),
  };
}

async function visibleProposal(context: Context, id: string | undefined) {
  const proposal = (await context.repo.list('Proposals')).find((p) => p.id === id);
  if (!proposal) return fail(404, 'not_found');
  return canView(context.actor, proposal) ? proposal : fail(404, 'not_found');
}

export async function proposalDetail(context: Context, id: string) {
  const { repo, actor } = context;
  const proposal = await visibleProposal(context, id);
  const lines = (await repo.list('ProposalLines')).filter((l) => l.proposalId === proposal.id);
  // Forecasts already entered for the same category and year, to avoid counting twice.
  const existing: { kind: string; categoryId: string; month: string; amount: string }[] = [];
  for (const kind of ['income', 'expense'] as const) {
    const categories = new Set(lines.filter((l) => l.kind === kind).map((l) => l.categoryId));
    for (const f of await repo.list(kind === 'income' ? 'IncomeForecasts' : 'ExpenseForecasts')) {
      if (f.campusId === proposal.campusId && f.sourceProposalId !== proposal.id && categories.has(f.categoryId) && f.month.startsWith(`${proposal.year}-`)) {
        existing.push({ kind, categoryId: f.categoryId, month: f.month, amount: f.amount });
      }
    }
  }
  const reviewer = await canDecide(context, proposal);
  return {
    proposal,
    lines,
    existing,
    can: {
      review: reviewer && proposal.status === 'submitted',
      decide: reviewer && proposal.status === 'in_review',
      retryForecasts: reviewer && APPROVED.includes(proposal.status) && proposal.forecastsCreated !== 'true',
      submitterNote: proposal.submittedBy === actor.id,
      reviewerNote: reviewer && proposal.status !== 'submitted',
    },
  };
}

interface LineInput {
  kind: 'income' | 'expense';
  categoryId: string;
  eventRef: string;
  month: string;
  amount: string;
  note: string;
}

export async function submit(context: Context, body: any, now: Date) {
  const { repo, actor, audit, timeZone } = context;
  const campus = (await repo.list('Campuses')).find((c) => c.id === body.campusId) ?? fail(400, 'invalid');
  const ministry = (await ministriesFor(context, campus.id)).find((m) => m.id === body.ministryId) ?? fail(403, 'forbidden');
  const open = openYears(localDate(now, timeZone), await isOn(context, campus.id)).find((o) => o.year === body.year);
  if (!open) fail(409, 'window_closed');
  const year = String(open!.year);
  const taken = (await repo.list('Proposals')).some((p) => p.ministryId === ministry.id && p.year === year && p.status !== 'denied');
  if (taken) fail(409, 'already_submitted');

  // Validate everything before writing anything.
  const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  const inYear = (value: unknown) => {
    const day = date(value);
    return day.startsWith(`${year}-`) ? day : fail(400, 'event_year');
  };
  const newEvents = (Array.isArray(body.events) ? body.events : []).slice(0, 50).map((e: any) => {
    const event = { key: text(e?.key, 40), name: text(e?.name), startDate: inYear(e?.startDate), endDate: inYear(e?.endDate) };
    return event.endDate >= event.startDate ? event : fail(400, 'date_order');
  }) as { key: string; name: string; startDate: string; endDate: string }[];
  if (new Set(newEvents.map((e) => e.name.toLowerCase())).size !== newEvents.length) fail(409, 'duplicate');

  const events = await repo.list('Events');
  const usable = new Set(
    events
      .filter((e) => e.campusId === campus.id && e.startDate.startsWith(`${year}-`) && (!e.ministryId || e.ministryId === ministry.id))
      .map((e) => e.id),
  );
  const categories = {
    income: new Set((await repo.list('IncomeCategories')).map((c) => c.id)),
    expense: new Set((await repo.list('ExpenseCategories')).map((c) => c.id)),
  };
  if (!Array.isArray(body.lines) || !body.lines.length) fail(400, 'no_lines');
  if (body.lines.length > MAX_LINES) fail(400, 'too_many_lines');
  const lines: LineInput[] = [];
  for (const line of body.lines as any[]) {
    const kind = line?.kind === 'income' || line?.kind === 'expense' ? (line.kind as 'income' | 'expense') : fail(400, 'invalid');
    if (!categories[kind].has(line.categoryId)) fail(400, 'invalid_category');
    const eventRef = optionalText(line.eventRef, 60);
    if (eventRef && !usable.has(eventRef) && !newEvents.some((e) => e.key === eventRef)) fail(400, 'invalid');
    const month = (value: unknown) => (Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 12 ? (value as number) : fail(400, 'invalid_date'));
    const first = month(line.month);
    const last = line.untilMonth ? month(line.untilMonth) : first;
    if (last < first) fail(400, 'date_order');
    const value = amount(line.amount);
    const note = optionalText(line.note, 500);
    for (let m = first; m <= last; m++) {
      lines.push({ kind, categoryId: line.categoryId, eventRef, month: String(m).padStart(2, '0'), amount: value, note });
    }
  }
  if (lines.length > MAX_LINES) fail(400, 'too_many_lines');
  const submitterNote = optionalText(body.submitterNote, 1000);

  const proposal = await repo.insert(
    'Proposals',
    {
      campusId: campus.id,
      ministryId: ministry.id,
      year,
      status: 'submitted',
      isDelayed: String(open!.delayed),
      openedManually: String(open!.openedManually),
      submittedBy: actor.id,
      submittedByName: actor.name,
      submittedAt: now.toISOString(),
      submitterNote,
    },
    actor.id,
  );

  try {
    const eventIds = new Map<string, string>();
    for (const { key, ...event } of newEvents) {
      // An event with this name is reused. Only one that came from a proposal takes the new dates.
      const earlier = events.find(
        (e) => e.campusId === campus.id && e.ministryId === ministry.id && e.startDate.startsWith(`${year}-`) && sameName(e.name, event.name),
      );
      const row = !earlier
        ? await repo.insert('Events', { ...event, campusId: campus.id, ministryId: ministry.id, proposalId: proposal.id }, actor.id)
        : earlier.proposalId
          ? await repo.update('Events', earlier.id, { ...event, proposalId: proposal.id }, null, actor.id)
          : earlier;
      eventIds.set(key, row.id);
    }
    await repo.insertMany(
      'ProposalLines',
      lines.map(({ eventRef, ...line }) => ({ ...line, proposalId: proposal.id, eventId: eventIds.get(eventRef) ?? eventRef })),
      actor.id,
    );
  } catch (error) {
    // Without its lines a proposal would only block the ministry from trying again.
    await repo.remove('Proposals', proposal.id, null, actor.id);
    throw error;
  }
  await audit('submit', 'Proposal', proposal.id, null, proposal);
  return { item: proposal };
}

/** Safe to run again: a kind that already has forecasts from this proposal is skipped. */
async function createForecasts(context: Context, proposal: Row) {
  const { repo, actor } = context;
  const lines = (await repo.list('ProposalLines')).filter((l) => l.proposalId === proposal.id);
  for (const kind of ['income', 'expense'] as const) {
    const tab = kind === 'income' ? 'IncomeForecasts' : 'ExpenseForecasts';
    const own = lines.filter((l) => l.kind === kind);
    if (!own.length || (await repo.list(tab)).some((f) => f.sourceProposalId === proposal.id)) continue;
    await repo.insertMany(
      tab,
      own.map((l) => ({
        campusId: proposal.campusId,
        categoryId: l.categoryId,
        eventId: l.eventId,
        month: `${proposal.year}-${l.month.padStart(2, '0')}`,
        amount: l.amount,
        note: l.note,
        sourceProposalId: proposal.id,
      })),
      actor.id,
    );
  }
  return repo.update('Proposals', proposal.id, { forecastsCreated: 'true' }, null, actor.id);
}

export async function act(context: Context, id: string, action: string, body: any, now: Date) {
  const { repo, actor, audit } = context;
  const proposal = await visibleProposal(context, id);
  const save = async (patch: Row, name: string) => {
    const row = await repo.update('Proposals', proposal.id, patch, version(body.version), actor.id);
    await audit(name, 'Proposal', row.id, proposal, row);
    return row;
  };

  if (action === 'notes') {
    const patch: Row = {};
    if (body.submitterNote !== undefined) {
      if (proposal.submittedBy !== actor.id) fail(403, 'forbidden');
      patch.submitterNote = optionalText(body.submitterNote, 1000);
    }
    if (body.reviewerNote !== undefined) {
      if (!(await canDecide(context, proposal)) || proposal.status === 'submitted') fail(403, 'forbidden');
      patch.reviewerNote = optionalText(body.reviewerNote, 1000);
    }
    return { item: await save(patch, 'update_notes') };
  }

  if (!(await canDecide(context, proposal))) fail(403, 'forbidden');
  if (action === 'review') {
    if (proposal.status !== 'submitted') fail(409, 'conflict');
    return { item: await save({ status: 'in_review', reviewStartedAt: now.toISOString() }, 'start_review') };
  }
  if (action === 'decision') {
    if (proposal.status !== 'in_review') fail(409, 'conflict');
    const status = [...APPROVED, 'denied'].includes(body.status) ? (body.status as string) : fail(400, 'invalid');
    const reviewerNote = optionalText(body.reviewerNote, 1000);
    if (status !== 'approved' && !reviewerNote) fail(400, 'note_required');
    // The status is saved first: its version check stops two reviewers from both deciding.
    let row = await save(
      {
        status,
        reviewerNote,
        reviewedBy: actor.id,
        reviewedByName: actor.name,
        decidedAt: now.toISOString(),
        selfReview: String(proposal.submittedBy === actor.id),
      },
      `decide_${status}`,
    );
    if (APPROVED.includes(status)) row = await createForecasts(context, row);
    return { item: row };
  }
  if (action === 'forecasts') {
    if (!APPROVED.includes(proposal.status) || proposal.forecastsCreated === 'true') fail(409, 'conflict');
    return { item: await createForecasts(context, proposal) };
  }
  return fail(404, 'not_found');
}
