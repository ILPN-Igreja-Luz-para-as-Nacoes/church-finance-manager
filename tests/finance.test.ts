import { describe, expect, it } from 'vitest';
import { isUnplanned } from '../server/finance';
import { call, setup, signIn } from './helpers';

async function books() {
  const base = await setup();
  const { admin, campus, ministry } = base;
  const create = async (path: string, body: object) => (await call('POST', path, body, admin)).body.item;
  const food = await create('expense-categories', { name: 'Youth>Food' });
  const fees = await create('income-categories', { name: 'Fees' });
  const camp = await create('events', {
    campusId: campus.id, ministryId: ministry.id, name: 'Youth Camp', startDate: '2099-07-01', endDate: '2099-07-05',
  });
  const expense = { campusId: campus.id, categoryId: food.id, eventId: camp.id, date: '2026-12-01', billAmount: '100.10' };
  const session = async (role: string) => {
    await base.addUser(`${role}@example.com`, role);
    return (await signIn(`${role}@example.com`)).cookie;
  };
  return { ...base, food, fees, camp, expense, create, session };
}

describe('categories', () => {
  it('normalizes names and allows one level only', async () => {
    const { admin, food } = await books();
    expect(food.name).toBe('Youth > Food');
    const post = async (name: string) => (await call('POST', 'expense-categories', { name }, admin)).body.error;
    expect(await post('youth > food')).toBe('duplicate');
    expect(await post('a > b > c')).toBe('category_format');
    expect(await post('a >')).toBe('category_format');
  });
});

describe('records', () => {
  it('computes the final amount from the refund', async () => {
    const { admin, expense } = await books();
    const save = (extra: object) => call('POST', 'expense-records', { ...expense, ...extra }, admin);
    expect((await save({})).body.item.finalAmount).toBe('100.1');
    expect((await save({ refundedAmount: '40', finalAmount: '999' })).body.item.finalAmount).toBe('40');
    expect((await save({ refundedAmount: '101' })).body.error).toBe('refund_too_high');
    expect((await save({ billAmount: '-1' })).body.error).toBe('invalid_amount');
    expect((await save({ billAmount: '1.999' })).body.error).toBe('invalid_amount');
    expect((await save({ date: '2026-02-30' })).body.error).toBe('invalid_date');
  });

  it('hides names and notes from Public, on the server', async () => {
    const { admin, expense, session } = await books();
    await call('POST', 'expense-records', { ...expense, note: 'secret', refundedTo: 'Ana', refundedAmount: '5' }, admin);
    const read = async (cookie: string) => (await call('GET', 'expense-records', undefined, cookie)).body.items[0];
    const member = await read(await session('public'));
    expect(member.finalAmount).toBe('5');
    expect(JSON.stringify(member)).not.toMatch(/secret|Ana/);
    expect((await read(await session('auditor'))).refundedTo).toBe('Ana');
  });

  it('limits changes to editors of the campus', async () => {
    const { admin, other, expense, session } = await books();
    const saved = (await call('POST', 'expense-records', expense, admin)).body.item;
    for (const role of ['auditor', 'board', 'ministry', 'public']) {
      const cookie = await session(role);
      expect((await call('POST', 'expense-records', expense, cookie)).status).toBe(403);
      expect((await call('DELETE', `expense-records/${saved.id}?version=1`, undefined, cookie)).status).toBe(403);
    }
    const editor = await session('editor');
    const move = { ...expense, campusId: other.id, eventId: '', version: 1 };
    expect((await call('PUT', `expense-records/${saved.id}`, move, editor)).status).toBe(403);
    expect((await call('PUT', `expense-records/${saved.id}`, { ...expense, version: 1 }, editor)).status).toBe(200);
  });

  it('does not show another campus', async () => {
    const { admin, other, expense, session } = await books();
    await call('POST', 'expense-records', { ...expense, campusId: other.id, eventId: '' }, admin);
    const cookie = await session('board');
    expect((await call('GET', 'expense-records', undefined, cookie)).body.items).toEqual([]);
  });

  it('protects items in use and locks the currency', async () => {
    const { admin, campus, food, camp, ministry, expense } = await books();
    await call('POST', 'expense-records', expense, admin);
    for (const path of [`expense-categories/${food.id}`, `events/${camp.id}`, `ministries/${ministry.id}`]) {
      expect((await call('DELETE', `${path}?version=1`, undefined, admin)).body.error).toBe('in_use');
    }
    const change = { shortName: 'MTL', name: 'Montreal', color: '#112233', currency: 'BRL', version: 1 };
    expect((await call('PUT', `campuses/${campus.id}`, change, admin)).body.error).toBe('currency_locked');
  });
});

describe('events and leaders', () => {
  it('requires a ministry of the same campus for leaders', async () => {
    const { admin, other, ministry } = await setup();
    const add = (campusId: string, ministryId?: string) =>
      call('POST', 'users', { email: 'l@example.com', name: 'L', isAdmin: false, isActive: true, roles: [{ campusId, role: 'ministry', ministryId }] }, admin);
    expect((await add(other.id, ministry.id)).body.error).toBe('ministry_required');
    expect((await add(other.id)).body.error).toBe('ministry_required');
  });

  it('marks events added during their own year as unplanned', () => {
    const event = (createdAt: string) => ({ createdAt, startDate: '2027-07-01' });
    // 04:30 UTC on January 1 is still December 31 in Toronto.
    expect(isUnplanned(event('2027-01-01T04:30:00Z'), 'America/Toronto')).toBe(false);
    expect(isUnplanned(event('2027-01-01T05:30:00Z'), 'America/Toronto')).toBe(true);
  });
});

describe('forecasts and rates', () => {
  it('repeats a forecast over months in one call', async () => {
    const { admin, campus, food } = await books();
    const body = { campusId: campus.id, categoryId: food.id, month: '2027-11', untilMonth: '2028-02', amount: '50', note: 'private' };
    expect((await call('POST', 'expense-forecasts', body, admin)).body.count).toBe(4);
    const items = (await call('GET', 'expense-forecasts', undefined, admin)).body.items;
    expect(items.map((f: any) => f.month)).toEqual(['2027-11', '2027-12', '2028-01', '2028-02']);
    expect((await call('POST', 'expense-forecasts', { ...body, untilMonth: '2027-01' }, admin)).body.error).toBe('date_order');
    expect((await call('POST', 'expense-forecasts', { ...body, untilMonth: '2030-01' }, admin)).body.error).toBe('range_too_long');
  });

  it('keeps report data within the reader rights', async () => {
    const { admin, other, expense, session, food } = await books();
    await call('POST', 'expense-records', { ...expense, note: 'secret', refundedTo: 'Ana' }, admin);
    await call('POST', 'expense-forecasts', { campusId: other.id, categoryId: food.id, month: '2027-01', amount: '1' }, admin);
    const data = (await call('GET', 'report-data', undefined, await session('public'))).body;
    expect(data.campuses).toHaveLength(1);
    expect(data.expenseForecasts).toEqual([]);
    expect(JSON.stringify(data)).not.toMatch(/secret|Ana/);
  });

  it('validates exchange rates', async () => {
    const { admin } = await books();
    const rate = { month: '2027-01', fromCurrency: 'CAD', toCurrency: 'BRL', rate: '4.123456' };
    const post = async (body: object) => (await call('POST', 'exchange-rates', body, admin)).body;
    expect((await post(rate)).item.rate).toBe('4.123456');
    expect((await post(rate)).error).toBe('duplicate');
    expect((await post({ ...rate, toCurrency: 'CAD' })).error).toBe('invalid');
    expect((await post({ ...rate, month: '2027-02', rate: '0' })).error).toBe('invalid_rate');
  });
});
