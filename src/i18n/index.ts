import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './en';
import fr from './fr';
import ptBR from './pt-BR';

export const LANGUAGES = [
  ['pt-BR', 'Português (Brasil)'],
  ['en', 'English'],
  ['fr', 'Français'],
] as const;

const KEY = 'cfm.language';

function saved(): string {
  try {
    const value = localStorage.getItem(KEY);
    return LANGUAGES.some(([code]) => code === value) ? value! : 'pt-BR';
  } catch {
    return 'pt-BR';
  }
}

i18n.on('languageChanged', (language) => {
  document.documentElement.lang = language;
  document.title = i18n.t('appName');
  try {
    localStorage.setItem(KEY, language);
  } catch {
    /* storage can be unavailable */
  }
});

i18n.use(initReactI18next).init({
  resources: { 'pt-BR': { translation: ptBR }, en: { translation: en }, fr: { translation: fr } },
  lng: saved(),
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
});

export default i18n;
