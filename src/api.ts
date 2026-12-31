export type Role = 'editor' | 'auditor' | 'board' | 'ministry' | 'public';
export const ROLES: Role[] = ['editor', 'auditor', 'board', 'ministry', 'public'];

export interface Assignment {
  campusId: string;
  role: Role;
  ministryId?: string;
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

export interface Item {
  id: string;
  version: string;
}
export interface Ministry extends Item {
  campusId: string;
  name: string;
}
export interface Category extends Item {
  name: string;
}
export interface Event extends Item {
  campusId: string;
  ministryId: string;
  name: string;
  startDate: string;
  endDate: string;
  unplanned: boolean;
}
/** Income and expense records. note and refundedTo are never sent to the Public role. */
export interface MoneyRecord extends Item {
  campusId: string;
  categoryId: string;
  eventId: string;
  date: string;
  note?: string;
  amount?: string;
  billAmount?: string;
  refundedAmount?: string;
  refundedTo?: string;
  finalAmount?: string;
}

export interface Forecast extends Item {
  campusId: string;
  categoryId: string;
  eventId: string;
  month: string;
  amount: string;
  note?: string;
}
export interface Rate extends Item {
  month: string;
  fromCurrency: string;
  toCurrency: string;
  rate: string;
}
export interface ReportData {
  campuses: Campus[];
  incomeCategories: Category[];
  expenseCategories: Category[];
  ministries: Ministry[];
  events: Event[];
  incomeRecords: MoneyRecord[];
  expenseRecords: MoneyRecord[];
  incomeForecasts: Forecast[];
  expenseForecasts: Forecast[];
  rates: Rate[];
}
