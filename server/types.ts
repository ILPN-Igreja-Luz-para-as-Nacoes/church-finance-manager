export const ROLES = ['editor', 'auditor', 'board', 'ministry', 'public'] as const;
export type Role = (typeof ROLES)[number];

export const SCHEMA = {
  Users: ['email', 'name', 'isAdmin', 'isActive'],
  UserRoles: ['userId', 'campusId', 'role', 'ministryId'],
  Campuses: ['shortName', 'name', 'color', 'currency'],
  Ministries: ['campusId', 'name'],
  IncomeCategories: ['name'],
  ExpenseCategories: ['name'],
  Events: ['campusId', 'ministryId', 'name', 'startDate', 'endDate', 'proposalId'],
  IncomeRecords: ['campusId', 'categoryId', 'eventId', 'date', 'amount', 'note'],
  ExpenseRecords: ['campusId', 'categoryId', 'eventId', 'date', 'billAmount', 'refundedAmount', 'refundedTo', 'finalAmount', 'note'],
  IncomeForecasts: ['campusId', 'categoryId', 'eventId', 'month', 'amount', 'note', 'sourceProposalId'],
  ExpenseForecasts: ['campusId', 'categoryId', 'eventId', 'month', 'amount', 'note', 'sourceProposalId'],
  ExchangeRates: ['month', 'fromCurrency', 'toCurrency', 'rate'],
  SubmissionSwitches: ['campusId', 'isOpen'],
  Proposals: [
    'campusId', 'ministryId', 'year', 'status', 'isDelayed', 'openedManually', 'submittedBy', 'submittedByName', 'submittedAt',
    'submitterNote', 'reviewStartedAt', 'reviewedBy', 'reviewedByName', 'decidedAt', 'reviewerNote', 'selfReview', 'forecastsCreated',
  ],
  ProposalLines: ['proposalId', 'kind', 'categoryId', 'eventId', 'month', 'amount', 'note'],
  Challenges: ['expenseRecordId', 'campusId', 'status'],
  ChallengeMessages: ['challengeId', 'message', 'authorName'],
  AuditLog: ['at', 'userId', 'action', 'entity', 'entityId', 'before', 'after'],
} as const;

export type Tab = keyof typeof SCHEMA;

export const META = ['id', 'createdAt', 'createdBy', 'updatedAt', 'updatedBy', 'version', 'deletedAt'] as const;

export type Row = Record<string, string>;
export type Cell = string | number;

/** Stored as real numbers so that the spreadsheet can still sum them. */
export const NUMERIC = new Set(['amount', 'billAmount', 'refundedAmount', 'finalAmount', 'rate']);

export class ApiError extends Error {
  constructor(public status: number, public code: string) {
    super(code);
  }
}
