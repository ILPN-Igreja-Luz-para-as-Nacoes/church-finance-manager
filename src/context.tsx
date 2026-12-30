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
