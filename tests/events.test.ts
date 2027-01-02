import { describe, expect, it } from 'vitest';
import { byCampusThenDate, eventStatus, mostRecentFirst } from '../src/events';

const event = (campusId: string, name: string, startDate: string) => ({ campusId, name, startDate });
const events = [event('SAT', 'Camp', '2027-07-01'), event('MTL', 'Retreat', '2026-03-01'), event('MTL', 'Party', '2027-05-01'), event('MTL', 'Dinner', '2027-05-01')];

describe('events', () => {
  it('orders by date, most recent first, then name', () => {
    expect(mostRecentFirst(events, 'en').map((e) => e.name)).toEqual(['Camp', 'Dinner', 'Party', 'Retreat']);
  });

  it('orders by campus first in the list', () => {
    expect(byCampusThenDate(events, (id) => id, 'en').map((e) => e.name)).toEqual(['Dinner', 'Party', 'Retreat', 'Camp']);
  });

  it('names the status', () => {
    expect(eventStatus({ pending: 'proposed', unplanned: false })).toBe('proposed');
    expect(eventStatus({ pending: 'denied', unplanned: false })).toBe('denied');
    expect(eventStatus({ pending: '', unplanned: true })).toBe('unplanned');
    expect(eventStatus({ pending: '', unplanned: false })).toBe('approved');
  });
});
