import type { HeightUnit, Language, WaterUnit, WeightUnit } from '../schemas/preferences';
import { roundTo } from './volume';

// ---------------------------------------------------------------------------- Weight (canonical: kg)
export const KG_TO_LBS = 2.20462262185;
export const MAX_WEIGHT_KG = 1000;

export function kgToLbs(kg: number): number {
  if (!Number.isFinite(kg) || kg < 0) return 0;
  return roundTo(kg * KG_TO_LBS, 1);
}

/** Retains 4 decimal places so round-tripping e.g. 225 lbs → 102.0583 kg → 225 lbs does not drift. */
export function lbsToKg(lbs: number): number {
  if (!Number.isFinite(lbs) || lbs < 0) return 0;
  return roundTo(lbs / KG_TO_LBS, 4);
}

function intlLocaleTag(language: Language): string {
  return language === 'vi' ? 'vi-VN' : 'en-US';
}

export function formatLocaleNumber(
  value: number,
  language: Language,
  maximumFractionDigits = 0,
): string {
  if (!Number.isFinite(value)) return '0';
  return new Intl.NumberFormat(intlLocaleTag(language), {
    maximumFractionDigits,
  }).format(value);
}

export function formatCalories(kcal: number, language: Language): string {
  return `${formatLocaleNumber(Math.max(0, Math.round(kcal)), language, 0)} kcal`;
}

export function formatLocaleDate(epochMs: number, language: Language): string {
  if (!Number.isFinite(epochMs)) return '';
  return new Intl.DateTimeFormat(intlLocaleTag(language), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(epochMs));
}

export function formatWeight(
  weightKg: number,
  unit: WeightUnit,
  language: Language = 'en',
): string {
  if (!Number.isFinite(weightKg) || weightKg < 0) return `0 ${unit}`;
  if (unit === 'lbs') {
    const lbs = kgToLbs(weightKg);
    return `${formatLocaleNumber(lbs, language, 1)} lbs`;
  }
  const rounded = roundTo(weightKg, 2);
  return `${formatLocaleNumber(rounded, language, 2)} kg`;
}

export type ParseWeightErrorCode = 'empty' | 'invalid' | 'negative' | 'exceeds_max';

export type ParseWeightResult =
  | { ok: true; canonicalKg: number; displayValue: number }
  | { ok: false; errorCode: ParseWeightErrorCode };

export function parseWeightInput(raw: string, unit: WeightUnit): ParseWeightResult {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { ok: false, errorCode: 'empty' };
  }

  const normalized = trimmed.replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) {
    return { ok: false, errorCode: 'invalid' };
  }

  const numeric = Number(normalized);
  if (!Number.isFinite(numeric)) {
    return { ok: false, errorCode: 'invalid' };
  }

  if (numeric < 0) {
    return { ok: false, errorCode: 'negative' };
  }

  const canonicalKg = unit === 'lbs' ? lbsToKg(numeric) : roundTo(numeric, 4);
  if (canonicalKg > MAX_WEIGHT_KG) {
    return { ok: false, errorCode: 'exceeds_max' };
  }

  return { ok: true, canonicalKg, displayValue: numeric };
}

// ---------------------------------------------------------------------------- Height (canonical: cm)
export const CM_TO_INCHES = 0.3937007874;

export interface FeetInches {
  feet: number;
  inches: number;
}

export function cmToFeetInches(cm: number): FeetInches {
  if (!Number.isFinite(cm) || cm <= 0) return { feet: 0, inches: 0 };
  const totalInches = Math.round(cm * CM_TO_INCHES);
  const feet = Math.floor(totalInches / 12);
  const inches = totalInches % 12;
  return { feet, inches };
}

export function feetInchesToCm(feet: number, inches: number): number {
  if (!Number.isFinite(feet) || !Number.isFinite(inches)) return 0;
  const totalInches = Math.max(0, feet * 12 + inches);
  return roundTo(totalInches / CM_TO_INCHES, 1);
}

export function formatHeight(cm: number, unit: HeightUnit): string {
  if (!Number.isFinite(cm) || cm < 0) return unit === 'ft' ? `0'0"` : '0 cm';
  if (unit === 'ft') {
    const { feet, inches } = cmToFeetInches(cm);
    return `${feet}'${inches}"`;
  }
  return `${roundTo(cm, 1)} cm`;
}

// ---------------------------------------------------------------------------- Water (canonical: L)
export const LITERS_TO_FL_OZ = 33.8140227;

export function litersToOz(liters: number): number {
  if (!Number.isFinite(liters) || liters < 0) return 0;
  return roundTo(liters * LITERS_TO_FL_OZ, 1);
}

export function ozToLiters(oz: number): number {
  if (!Number.isFinite(oz) || oz < 0) return 0;
  return roundTo(oz / LITERS_TO_FL_OZ, 3);
}

export function formatWater(
  liters: number,
  unit: WaterUnit,
  language: Language = 'en',
): string {
  if (!Number.isFinite(liters) || liters < 0) return `0 ${unit}`;
  if (unit === 'oz') {
    return `${formatLocaleNumber(litersToOz(liters), language, 1)} oz`;
  }
  return `${formatLocaleNumber(roundTo(liters, 2), language, 2)} L`;
}
