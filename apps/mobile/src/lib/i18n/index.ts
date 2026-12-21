import { APP_PREFERENCES_STORAGE_KEY, parseUserPreferences } from '@brofit/shared';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { getDetectedLanguage, usePreferencesStore } from '@/lib/preferences/preferences.store';
import { readKvJsonSync } from '@/lib/storage/sqlite-kv';
import { en } from './locales/en';
import { vi } from './locales/vi';

const resources = {
  en: { translation: en },
  vi: { translation: vi },
} as const;

function resolveInitialLanguage() {
  const detected = getDetectedLanguage();
  const persisted = readKvJsonSync(APP_PREFERENCES_STORAGE_KEY) as { state?: unknown } | null;
  if (persisted && typeof persisted === 'object' && 'state' in persisted) {
    return parseUserPreferences(persisted.state, detected).language;
  }
  return detected;
}

if (!i18n.isInitialized) {
  void i18n.use(initReactI18next).init({
    resources,
    lng: resolveInitialLanguage(),
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
    initAsync: false,
  });
}

// Keep i18next synchronized whenever Zustand preferences hydrate or update at runtime.
usePreferencesStore.subscribe((state, prevState) => {
  if (state.language !== prevState.language && i18n.language !== state.language) {
    void i18n.changeLanguage(state.language);
  }
});

export { i18n };
