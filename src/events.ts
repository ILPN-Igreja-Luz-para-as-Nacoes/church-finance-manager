/** How events are described and ordered in lists and drop-downs. */
import type { Event } from './api';

/** Events that did not come through a proposal and were planned ahead count as approved. */
export const eventStatus = (event: Pick<Event, 'pending' | 'unplanned'>) =>
  event.pending || (event.unplanned ? 'unplanned' : 'approved');

type Sortable = Pick<Event, 'campusId' | 'name' | 'startDate'>;

const byDateThenName = (a: Sortable, b: Sortable, language: string) =>
  b.startDate.localeCompare(a.startDate) || a.name.localeCompare(b.name, language, { numeric: true });

export const mostRecentFirst = <T extends Sortable>(events: T[], language: string) =>
  [...events].sort((a, b) => byDateThenName(a, b, language));

export const byCampusThenDate = <T extends Sortable>(events: T[], campusName: (id: string) => string, language: string) =>
  [...events].sort(
    (a, b) => campusName(a.campusId).localeCompare(campusName(b.campusId), language, { numeric: true }) || byDateThenName(a, b, language),
  );
