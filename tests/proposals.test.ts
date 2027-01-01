import { describe, expect, it } from 'vitest';
import { openYears } from '../server/proposals';
import { call, clock, repo, setup, signIn } from './helpers';

async function world() {
  const base = await setup();
  const { admin, campus, ministry, addUser } = base;
  const create = async (path: string, body: object) => (await call('POST', path, body, admin)).body.item;
  const food = await create('expense-categories', { name: 'Food' });
  const fees = await create('income-categories', { name: 'Fees' });
  const session = async (role: string, email = `${role}@example.com`) => {
    await addUser(email, role);
    return (await signIn(email)).cookie;
  };
  const toggle = (open: boolean, cookie = admin) => call('PUT', `submission/${campus.id}`, { open }, cookie);
  const proposal = (extra: object = {}) => ({
    campusId: campus.id,
    ministryId: ministry.id,
    year: 2027,
    events: [{ key: 'new1', name: 'Youth Camp', startDate: '2027-07-01', endDate: '2027-07-03' }],
    lines: [
      { kind: 'expense', categoryId: food.id, month: 1, untilMonth: 3, amount: '10' },
      { kind: 'income', categoryId: fees.id, eventRef: 'new1', month: 7, amount: '25.50' },
    ],
    ...extra,
  });
  return { ...base, food, session, toggle, proposal };
}

const version = async (id: string) => Number((await repo.list('Proposals')).find((p) => p.id === id)!.version);
const step = async (id: string, action: string, cookie: string, extra: object = {}) =>
  call('POST', `proposals/${id}/${action}`, { version: await version(id), ...extra }, cookie);

describe('submission window', () => {
  it('opens next year in October and November, and three years with the switch', () => {
    expect(openYears({ year: 2026, month: 9 }, false)).toEqual([]);
    expect(openYears({ year: 2026, month: 10 }, false)).toEqual([{ year: 2027, delayed: false, openedManually: false }]);
    expect(openYears({ year: 2026, month: 11 }, false)[0].delayed).toBe(true);
    expect(openYears({ year: 2026, month: 12 }, false)).toEqual([]);
    expect(openYears({ year: 2026, month: 12 }, true).map((y) => [y.year, y.openedManually])).toEqual([[2025, true], [2026, true], [2027, true]]);
    expect(openYears({ year: 2026, month: 11 }, true).map((y) => [y.year, y.openedManually])).toEqual([[2025, true], [2026, true], [2027, false]]);
  });

  it('is off by default and toggled by editors of the campus only', async () => {
    const { session, toggle, proposal, other, admin } = await world();
    const leader = await session('ministry');
    expect((await call('POST', 'proposals', proposal(), leader)).body.error).toBe('window_closed');
    expect((await toggle(true, leader)).status).toBe(403);
    const editor = await session('editor');
    expect((await call('PUT', `submission/${other.id}`, { open: true }, editor)).status).toBe(403);
    expect((await call('POST', 'proposals', proposal(), editor)).status).toBe(403);
    expect((await toggle(true, editor)).status).toBe(200);
    const sent = await call('POST', 'proposals', proposal(), editor);
    expect(sent.body.item).toMatchObject({ status: 'submitted', openedManually: 'true', isDelayed: 'false' });
    expect((await call('GET', 'proposals', undefined, admin)).body.items[0]).toMatchObject({ expenseCents: 3000, incomeCents: 2550 });
  });

  it('flags late submissions in November', async () => {
    const { session, proposal } = await world();
    clock.now = new Date('2026-11-05T12:00:00Z');
    const sent = await call('POST', 'proposals', proposal(), await session('ministry'));
    expect(sent.body.item).toMatchObject({ isDelayed: 'true', openedManually: 'false' });
  });
});

describe('budget preview', () => {
  it('shows proposals that were not denied to campus-wide roles only', async () => {
    const { session, toggle, proposal } = await world();
    await toggle(true);
    const leader = await session('ministry');
    const board = await session('board');
    const first = (await call('POST', 'proposals', proposal(), leader)).body.item;

    expect((await call('GET', 'budget-preview', undefined, leader)).status).toBe(403);
    const preview = (await call('GET', 'budget-preview', undefined, board)).body;
    expect(preview.proposals).toMatchObject([{ id: first.id, year: '2027', status: 'submitted' }]);
    expect(preview.lines).toHaveLength(4);

    await step(first.id, 'review', board);
    await step(first.id, 'decision', board, { status: 'denied', reviewerNote: 'No' });
    expect((await call('GET', 'budget-preview', undefined, board)).body).toEqual({ proposals: [], lines: [] });
  });
});

describe('review', () => {
  it('creates forecasts once on approval and plans the events', async () => {
    const { admin, session, toggle, proposal } = await world();
    await toggle(true);
    const leader = await session('ministry');
    const board = await session('board');
    const { id } = (await call('POST', 'proposals', proposal(), leader)).body.item;

    expect((await call('POST', 'proposals', proposal(), leader)).body.error).toBe('already_submitted');
    expect((await call('GET', 'events', undefined, admin)).body.items[0]).toMatchObject({ pending: 'proposed', unplanned: false });
    expect((await step(id, 'review', leader)).status).toBe(403);
    expect((await step(id, 'decision', board, { status: 'approved' })).body.error).toBe('conflict');
    expect((await step(id, 'review', board)).body.item.status).toBe('in_review');
    expect((await step(id, 'decision', board, { status: 'denied' })).body.error).toBe('note_required');
    expect((await step(id, 'decision', board, { status: 'approved' })).body.item.forecastsCreated).toBe('true');
    expect((await step(id, 'forecasts', board)).body.error).toBe('conflict');

    const expenses = (await call('GET', 'expense-forecasts', undefined, admin)).body.items;
    expect(expenses.map((f: any) => f.month)).toEqual(['2027-01', '2027-02', '2027-03']);
    expect((await call('GET', 'income-forecasts', undefined, admin)).body.items).toMatchObject([{ amount: '25.5', sourceProposalId: id }]);
    expect((await call('GET', 'events', undefined, admin)).body.items[0].pending).toBe('');
  });

  it('allows self review only while the switch is on', async () => {
    const { admin, toggle, proposal } = await world();
    await toggle(true);
    const { id } = (await call('POST', 'proposals', proposal(), admin)).body.item;
    await toggle(false);
    expect((await step(id, 'review', admin)).status).toBe(403);
    await toggle(true);
    await step(id, 'review', admin);
    expect((await step(id, 'decision', admin, { status: 'approved' })).body.item.selfReview).toBe('true');
  });

  it('lets a denied proposal be resubmitted without duplicating events', async () => {
    const { admin, toggle, proposal, session } = await world();
    await toggle(true);
    const leader = await session('ministry');
    const { id } = (await call('POST', 'proposals', proposal(), leader)).body.item;
    await step(id, 'review', admin);
    await step(id, 'decision', admin, { status: 'denied', reviewerNote: 'Too high' });
    expect((await call('GET', 'expense-forecasts', undefined, admin)).body.items).toEqual([]);
    expect((await call('POST', 'proposals', proposal(), leader)).status).toBe(201);
    expect((await repo.list('Events')).length).toBe(1);
  });

  it('allows only note changes, by their owners', async () => {
    const { admin, toggle, proposal, session } = await world();
    await toggle(true);
    const leader = await session('ministry');
    const { id } = (await call('POST', 'proposals', proposal(), leader)).body.item;
    expect((await step(id, 'notes', admin, { submitterNote: 'x' })).status).toBe(403);
    expect((await step(id, 'notes', leader, { submitterNote: 'more', status: 'approved' })).body.item).toMatchObject({
      submitterNote: 'more', status: 'submitted',
    });
  });

  it('hides proposals from the public and from other ministries', async () => {
    const { admin, toggle, proposal, session, campus } = await world();
    await toggle(true);
    const { id } = (await call('POST', 'proposals', proposal(), admin)).body.item;
    const member = await session('public');
    expect((await call('GET', 'proposals', undefined, member)).body.items).toEqual([]);
    expect((await call('GET', `proposals/${id}`, undefined, member)).status).toBe(404);
    const choir = (await call('POST', 'ministries', { campusId: campus.id, name: 'Choir' }, admin)).body.item;
    await call('POST', 'users', { email: 'c@example.com', name: 'C', isAdmin: false, isActive: true, roles: [{ campusId: campus.id, role: 'ministry', ministryId: choir.id }] }, admin);
    expect((await call('GET', 'proposals', undefined, (await signIn('c@example.com')).cookie)).body.items).toEqual([]);
  });
});

describe('audit challenges', () => {
  it('lets auditors question and close, editors answer, and nobody else write', async () => {
    const { admin, campus, food, session } = await world();
    const expense = (await call('POST', 'expense-records', { campusId: campus.id, categoryId: food.id, date: '2026-12-01', billAmount: '5' }, admin)).body.item;
    const auditor = await session('auditor');
    const editor = await session('editor');
    const board = await session('board');
    const ask = { expenseRecordId: expense.id, message: 'Receipt?' };
    expect((await call('POST', 'challenges', ask, editor)).status).toBe(403);
    const { id } = (await call('POST', 'challenges', ask, auditor)).body.item;
    expect((await call('POST', `challenges/${id}/messages`, { message: 'hi' }, board)).status).toBe(403);
    await call('POST', `challenges/${id}/messages`, { message: 'Attached' }, editor);
    const [item] = (await call('GET', 'challenges', undefined, board)).body.items;
    expect(item).toMatchObject({ status: 'answered', canReply: false, messages: [{ message: 'Receipt?' }, { message: 'Attached' }] });
    expect((await call('DELETE', `expense-records/${expense.id}?version=1`, undefined, admin)).body.error).toBe('in_use');
    expect((await call('POST', `challenges/${id}/close`, {}, editor)).status).toBe(403);
    expect((await call('POST', `challenges/${id}/close`, {}, auditor)).status).toBe(200);
    expect((await call('DELETE', `expense-records/${expense.id}?version=1`, undefined, admin)).status).toBe(200);
    expect((await call('GET', 'challenges', undefined, await session('public'))).body.items).toEqual([]);
  });
});
