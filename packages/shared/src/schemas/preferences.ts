import { z } from 'zod';

export const THEME_MODES = ['system', 'light', 'dark'] as const;
export const themeModeSchema = z.enum(THEME_MODES);
export type ThemeMode = z.infer<typeof themeModeSchema>;

export const RESOLVED_THEMES = ['light', 'dark'] as const;
export const resolvedThemeSchema = z.enum(RESOLVED_THEMES);
export type ResolvedTheme = z.infer<typeof resolvedThemeSchema>;

export const LANGUAGES = ['vi', 'en'] as const;
export const languageSchema = z.enum(LANGUAGES);
export type Language = z.infer<typeof languageSchema>;

export const WEIGHT_UNITS = ['kg', 'lbs'] as const;
export const weightUnitSchema = z.enum(WEIGHT_UNITS);
export type WeightUnit = z.infer<typeof weightUnitSchema>;

export const HEIGHT_UNITS = ['cm', 'ft'] as const;
export const heightUnitSchema = z.enum(HEIGHT_UNITS);
export type HeightUnit = z.infer<typeof heightUnitSchema>;

export const WATER_UNITS = ['L', 'oz'] as const;
export const waterUnitSchema = z.enum(WATER_UNITS);
export type WaterUnit = z.infer<typeof waterUnitSchema>;

export const REST_TIMER_PRESETS = [60, 90, 120] as const;
export type RestTimerPreset = (typeof REST_TIMER_PRESETS)[number];

export const APP_PREFERENCES_STORAGE_KEY = 'brofit:app-preferences:v1';

/**
 * Device-local user preferences validated with Zod on every `kv-store` hydration.
 * Phase 1: persisted locally on device only (never added to the NestJS sync queue).
 */
export const userPreferencesSchema = z.object({
  theme: themeModeSchema.default('system'),
  language: languageSchema.default('en'),
  hasManualLanguage: z.boolean().default(false),
  weightUnit: weightUnitSchema.default('kg'),
  heightUnit: heightUnitSchema.default('cm'),
  waterUnit: waterUnitSchema.default('L'),
  defaultRestTimerSec: z.number().int().min(15).max(600).default(90),
  hapticsEnabled: z.boolean().default(true),
});

export const UserPreferencesSchema = userPreferencesSchema;
export type UserPreferences = z.infer<typeof userPreferencesSchema>;

export function detectSupportedLanguage(locale: string | null | undefined): Language {
  if (!locale) return 'en';
  return locale.trim().toLowerCase().startsWith('vi') ? 'vi' : 'en';
}

export function createDefaultPreferences(fallbackLanguage: Language = 'en'): UserPreferences {
  return {
    theme: 'system',
    language: fallbackLanguage,
    hasManualLanguage: false,
    weightUnit: 'kg',
    heightUnit: 'cm',
    waterUnit: 'L',
    defaultRestTimerSec: 90,
    hapticsEnabled: true,
  };
}

/**
 * Safely parses persisted preference JSON. If storage is corrupted or holds an obsolete shape,
 * falls back cleanly to defaults without throwing or crashing startup.
 */
export function parseUserPreferences(
  raw: unknown,
  fallbackLanguage: Language = 'en',
): UserPreferences {
  const defaults = createDefaultPreferences(fallbackLanguage);
  if (!raw || typeof raw !== 'object') {
    return defaults;
  }

  const parsed = userPreferencesSchema.safeParse(raw);
  if (!parsed.success) {
    return defaults;
  }

  const result = parsed.data;
  if (!result.hasManualLanguage) {
    return { ...result, language: fallbackLanguage };
  }
  return result;
}
