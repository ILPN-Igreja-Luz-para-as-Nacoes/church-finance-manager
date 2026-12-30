import { createHmac, timingSafeEqual } from 'node:crypto';

export const COOKIE = 'cfm_session';
export const MAX_AGE = 8 * 60 * 60;

const sign = (payload: string, secret: string) => createHmac('sha256', secret).update(payload).digest('base64url');

export function createToken(email: string, secret: string, now = Date.now()): string {
  const payload = Buffer.from(JSON.stringify({ email, exp: now + MAX_AGE * 1000 })).toString('base64url');
  return `${payload}.${sign(payload, secret)}`;
}

export function readToken(cookieHeader: string | null, secret: string, now = Date.now()): string | null {
  const token = cookieHeader
    ?.split(';')
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${COOKIE}=`))
    ?.slice(COOKIE.length + 1);
  const [payload, signature] = token?.split('.') ?? [];
  if (!payload || !signature) return null;
  const expected = Buffer.from(sign(payload, secret));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  const { email, exp } = JSON.parse(Buffer.from(payload, 'base64url').toString());
  return exp > now ? email : null;
}

export const cookie = (value: string, maxAge: number) =>
  `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
