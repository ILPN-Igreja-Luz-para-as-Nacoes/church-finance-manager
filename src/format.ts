export const money = (value: number, currency: string, language: string) =>
  new Intl.NumberFormat(language, { style: 'currency', currency }).format(value);

/** Dates are calendar days, so they are formatted in UTC to avoid shifting. */
export const day = (value: string, language: string) =>
  new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`));

export function today(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

export const monthNames = (language: string, style: 'long' | 'short' = 'short') =>
  Array.from({ length: 12 }, (_, i) =>
    new Intl.DateTimeFormat(language, { month: style, timeZone: 'UTC' }).format(new Date(Date.UTC(2000, i, 1))));

export const monthLabel = (value: string, language: string) =>
  new Intl.DateTimeFormat(language, { month: 'short', year: '2-digit', timeZone: 'UTC' }).format(new Date(`${value}-01T00:00:00Z`));
