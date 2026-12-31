import { createContext, useContext } from 'react';
import type { Config, Me } from './api';

export interface AppState {
  config: Config | null;
  me: Me | null;
  setMe: (me: Me | null) => void;
}

export const AppContext = createContext<AppState>({ config: null, me: null, setMe: () => {} });
export const useApp = () => useContext(AppContext);
export const canManageUsers = (me: Me) => me.isAdmin || me.roles.some((r) => r.role === 'editor');
export const seesProposals = (me: Me) => me.isAdmin || me.roles.some((r) => r.role !== 'public');
export const seesAudit = (me: Me) => me.isAdmin || me.roles.some((r) => r.role === 'editor' || r.role === 'auditor' || r.role === 'board');
