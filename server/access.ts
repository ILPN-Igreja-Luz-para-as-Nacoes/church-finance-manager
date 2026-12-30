import type { Role } from './types';

export interface Assignment {
  campusId: string;
  role: Role;
  /** Set for Ministry Leaders only. */
  ministryId?: string;
}

export interface Actor {
  id: string;
  email: string;
  name: string;
  isAdmin: boolean;
  roles: Assignment[];
}

export const canRead = (actor: Actor, campusId: string) => actor.isAdmin || actor.roles.some((r) => r.campusId === campusId);

export const canWrite = (actor: Actor, campusId: string) =>
  actor.isAdmin || actor.roles.some((r) => r.campusId === campusId && r.role === 'editor');

/** Categories are shared by all campuses: an Editor of any campus may change them. */
export const canEditShared = (actor: Actor) => actor.isAdmin || actor.roles.some((r) => r.role === 'editor');

export const isPublicOnly = (actor: Actor, campusId: string) =>
  !actor.isAdmin && actor.roles.filter((r) => r.campusId === campusId).every((r) => r.role === 'public');
