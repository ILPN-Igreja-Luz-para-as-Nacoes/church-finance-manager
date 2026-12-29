export type Role = 'editor' | 'auditor' | 'board' | 'ministry' | 'public';
export const ROLES: Role[] = ['editor', 'auditor', 'board', 'ministry', 'public'];

export interface Assignment {
  campusId: string;
  role: Role;
}
export interface Me {
  id: string;
  email: string;
  name: string;
  isAdmin: boolean;
  roles: Assignment[];
}
export interface User extends Me {
  isActive: boolean;
  version: number;
}
export interface Campus {
  id: string;
  shortName: string;
  name: string;
  color: string;
  currency: string;
  version: string;
}
export interface Config {
  googleClientId: string;
  environment: string;
  orgName: string;
  contactEmail: string;
}

export class RequestError extends Error {}

export async function api<T = unknown>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch(`/api/${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new RequestError(data?.error ?? 'server_error');
  return data as T;
}
