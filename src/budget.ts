/** Pure calculations on budget proposal lines. Amounts are summed in integer cents. */
import type { ProposalLine } from './api';

/** By month, then event (lines without one last), then income before expense, then category. */
export function sortLines<T extends Pick<ProposalLine, 'month' | 'kind' | 'eventId' | 'categoryId'>>(
  lines: T[],
  eventName: (id: string) => string,
  categoryName: (id: string) => string,
  language: string,
): T[] {
  const byName = (a: string, b: string) => a.localeCompare(b, language, { numeric: true });
  return [...lines].sort(
    (a, b) =>
      Number(a.month) - Number(b.month) ||
      Number(!eventName(a.eventId)) - Number(!eventName(b.eventId)) ||
      byName(eventName(a.eventId), eventName(b.eventId)) ||
      Number(a.kind === 'expense') - Number(b.kind === 'expense') ||
      byName(categoryName(a.categoryId), categoryName(b.categoryId)),
  );
}

export function monthlyTotals(lines: Pick<ProposalLine, 'month' | 'kind' | 'amount'>[]) {
  const totals = { income: Array<number>(12).fill(0), expense: Array<number>(12).fill(0) };
  for (const line of lines) totals[line.kind][Number(line.month) - 1] += Math.round(Number(line.amount) * 100);
  return totals;
}

/** Next year when it has proposals, otherwise this year, otherwise the latest one. */
export function defaultYear(years: string[], current: number): string {
  return [String(current + 1), String(current)].find((y) => years.includes(y)) ?? [...years].sort().at(-1) ?? String(current + 1);
}
