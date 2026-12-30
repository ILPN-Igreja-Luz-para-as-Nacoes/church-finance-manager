export const money = (value: number, currency: string, language: string) =>
  new Intl.NumberFormat(language, { style: 'currency', currency }).format(value);

/** Dates are calendar days, so they are formatted in UTC to avoid shifting. */
export const day = (value: string, language: string) =>
  new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`));

export function today(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}
