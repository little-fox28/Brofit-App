import {
  APP_PREFERENCES_STORAGE_KEY,
  createDefaultPreferences,
  detectSupportedLanguage,
  parseUserPreferences,
  type HeightUnit,
  type Language,
  type ThemeMode,
  type UserPreferences,
  type WaterUnit,
  type WeightUnit,
} from '@brofit/shared';
import * as Localization from 'expo-localization';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { sqliteKvStorage } from '@/lib/storage/sqlite-kv';

export function getDeviceLocaleTag(): string {
  try {
    const primary = Localization.getLocales()[0];
    return primary?.languageTag ?? primary?.languageCode ?? 'en';
  } catch {
    return 'en';
  }
}

export function getDetectedLanguage(): Language {
  return detectSupportedLanguage(getDeviceLocaleTag());
}

export interface PreferencesState extends UserPreferences {
  setTheme: (theme: ThemeMode) => void;
  setLanguage: (language: Language) => void;
  setWeightUnit: (weightUnit: WeightUnit) => void;
  setHeightUnit: (heightUnit: HeightUnit) => void;
  setWaterUnit: (waterUnit: WaterUnit) => void;
  setDefaultRestTimerSec: (seconds: number) => void;
  setHapticsEnabled: (enabled: boolean) => void;
  resetPreferences: () => void;
}

export const usePreferencesStore = create<PreferencesState>()(
  persist(
    (set) => ({
      ...createDefaultPreferences(getDetectedLanguage()),

      setTheme: (theme) => set({ theme }),
      setLanguage: (language) => set({ language, hasManualLanguage: true }),
      setWeightUnit: (weightUnit) => set({ weightUnit }),
      setHeightUnit: (heightUnit) => set({ heightUnit }),
      setWaterUnit: (waterUnit) => set({ waterUnit }),
      setDefaultRestTimerSec: (defaultRestTimerSec) => set({ defaultRestTimerSec }),
      setHapticsEnabled: (hapticsEnabled) => set({ hapticsEnabled }),
      resetPreferences: () => {
        const defaults = createDefaultPreferences(getDetectedLanguage());
        set(defaults);
        void usePreferencesStore.persist.clearStorage();
      },
    }),
    {
      name: APP_PREFERENCES_STORAGE_KEY,
      storage: createJSONStorage(() => sqliteKvStorage),
      partialize: (state) => ({
        theme: state.theme,
        language: state.language,
        hasManualLanguage: state.hasManualLanguage,
        weightUnit: state.weightUnit,
        heightUnit: state.heightUnit,
        waterUnit: state.waterUnit,
        defaultRestTimerSec: state.defaultRestTimerSec,
        hapticsEnabled: state.hapticsEnabled,
      }),
      merge: (persistedState, currentState) => ({
        ...currentState,
        ...parseUserPreferences(persistedState, getDetectedLanguage()),
      }),
    },
  ),
);
