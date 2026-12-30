import { ApiError } from './types';

export const fail = (status: number, code: string): never => {
  throw new ApiError(status, code);
};

export function text(value: unknown, max = 100): string {
  const out = typeof value === 'string' ? value.trim() : '';
  return out && out.length <= max ? out : fail(400, 'invalid');
}

export function optionalText(value: unknown, max = 100): string {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string' || value.trim().length > max) return fail(400, 'invalid');
  return value.trim();
}

export const version = (value: unknown): number => (Number.isInteger(value) ? (value as number) : fail(400, 'invalid'));

/** Positive, at most two decimals, returned as a plain decimal string. */
export function amount(value: unknown): string {
  const raw = typeof value === 'number' || typeof value === 'string' ? String(value).trim() : '';
  if (!/^\d{1,12}(\.\d{1,2})?$/.test(raw) || Number(raw) <= 0) return fail(400, 'invalid_amount');
  return String(Number(raw));
}

export function date(value: unknown): string {
  const raw = typeof value === 'string' ? value : '';
  const parsed = new Date(`${raw}T00:00:00Z`);
  const real = /^(19|20)\d\d-\d\d-\d\d$/.test(raw) && !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(raw);
  return real ? raw : fail(400, 'invalid_date');
}

/** "Parent>Child" becomes "Parent > Child". Only one level of sub-category exists. */
export function categoryName(value: unknown): string {
  const parts = text(value, 103).split('>').map((p) => p.trim().replace(/\s+/g, ' '));
  if (parts.length > 2 || parts.some((p) => !p || p.length > 50)) return fail(400, 'category_format');
  return parts.join(' > ');
}
