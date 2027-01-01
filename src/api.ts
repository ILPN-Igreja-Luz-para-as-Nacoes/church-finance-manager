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
  pending?: '' | 'proposed' | 'denied';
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

export interface WindowYear {
  year: number;
  delayed: boolean;
  openedManually: boolean;
}
export interface SubmissionCampus {
  campusId: string;
  open: boolean;
  canToggle: boolean;
  years: WindowYear[];
  ministries: { id: string; name: string }[];
}
export type ProposalStatus = 'submitted' | 'in_review' | 'approved' | 'approved_with_notes' | 'denied';
export interface Proposal extends Item {
  campusId: string;
  ministryId: string;
  year: string;
  status: ProposalStatus;
  isDelayed: string;
  openedManually: string;
  submittedByName: string;
  submittedAt: string;
  submitterNote: string;
  reviewedByName?: string;
  reviewerNote?: string;
  incomeCents: number;
  expenseCents: number;
}
export interface ProposalLine {
  id: string;
  kind: 'income' | 'expense';
  categoryId: string;
  eventId: string;
  month: string;
  amount: string;
  note: string;
}
export interface BudgetPreview {
  proposals: { id: string; campusId: string; year: string; status: ProposalStatus }[];
  lines: (Pick<ProposalLine, 'kind' | 'month' | 'amount'> & { proposalId: string })[];
}
export interface ProposalDetail {
  proposal: Proposal;
  lines: ProposalLine[];
  existing: { kind: 'income' | 'expense'; categoryId: string; month: string; amount: string }[];
  can: { review: boolean; decide: boolean; retryForecasts: boolean; submitterNote: boolean; reviewerNote: boolean };
}
export interface Challenge {
  id: string;
  status: 'open' | 'answered' | 'closed';
  expense?: { date: string; finalAmount: string; category: string };
  campusId: string;
  messages: { id: string; message: string; authorName: string; createdAt: string }[];
  canReply: boolean;
  canClose: boolean;
}
