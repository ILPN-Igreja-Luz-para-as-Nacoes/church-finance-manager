import { describe, expect, it } from 'vitest';
import { defaultYear, monthlyTotals, sortLines } from '../src/budget';

const line = (month: string, eventId: string, kind: 'income' | 'expense', categoryId: string, amount = '1') =>
  ({ month, eventId, kind, categoryId, amount });

describe('budget calculations', () => {
  it('sorts by month, event, income first, then category', () => {
    const name = (id: string) => id;
    const sorted = sortLines(
      [
        line('10', '', 'income', 'a'),
        line('02', '', 'expense', 'a'),
        line('02', 'Camp', 'expense', 'b'),
        line('02', 'Camp', 'expense', 'a'),
        line('02', 'Camp', 'income', 'z'),
      ],
      name,
      name,
      'en',
    );
    expect(sorted.map((l) => `${l.month}${l.eventId}${l.kind[0]}${l.categoryId}`)).toEqual(['02Campiz', '02Campea', '02Campeb', '02ea', '10ia']);
  });

  it('adds monthly amounts in cents', () => {
    const totals = monthlyTotals([line('01', '', 'income', 'a', '0.1'), line('01', '', 'income', 'a', '0.2'), line('12', '', 'expense', 'a', '5')]);
    expect(totals.income[0]).toBe(30);
    expect(totals.expense[11]).toBe(500);
  });

  it('defaults to next year, then this year, then the latest', () => {
    expect(defaultYear(['2027', '2028'], 2027)).toBe('2028');
    expect(defaultYear(['2027'], 2027)).toBe('2027');
    expect(defaultYear(['2025'], 2027)).toBe('2025');
    expect(defaultYear([], 2027)).toBe('2028');
  });
});
