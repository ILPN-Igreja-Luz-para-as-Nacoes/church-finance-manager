export const ROLES = ['editor', 'auditor', 'board', 'ministry', 'public'] as const;
export type Role = (typeof ROLES)[number];

export const SCHEMA = {
  Users: ['email', 'name', 'isAdmin', 'isActive'],
  UserRoles: ['userId', 'campusId', 'role', 'ministryId'],
  Campuses: ['shortName', 'name', 'color', 'currency'],
  AuditLog: ['at', 'userId', 'action', 'entity', 'entityId', 'before', 'after'],
} as const;

export type Tab = keyof typeof SCHEMA;

export const META = ['id', 'createdAt', 'createdBy', 'updatedAt', 'updatedBy', 'version', 'deletedAt'] as const;

export type Row = Record<string, string>;

export class ApiError extends Error {
  constructor(public status: number, public code: string) {
    super(code);
  }
}
