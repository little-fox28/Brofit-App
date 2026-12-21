import { describe, expect, it } from 'vitest';
import {
  cmToFeetInches,
  feetInchesToCm,
  formatCalories,
  formatHeight,
  formatLocaleNumber,
  formatWater,
  formatWeight,
  kgToLbs,
  lbsToKg,
  litersToOz,
  ozToLiters,
  parseWeightInput,
} from './units';

describe('units', () => {
  it('converts weight kg <-> lbs with round-trip fidelity', () => {
    expect(kgToLbs(100)).toBe(220.5);
    expect(kgToLbs(20)).toBe(44.1);
    const kgFrom225 = lbsToKg(225);
    expect(kgFrom225).toBeCloseTo(102.0583, 4);
    expect(kgToLbs(kgFrom225)).toBe(225);
  });

  it('formats weight respecting unit and locale', () => {
    expect(formatWeight(60, 'kg', 'en')).toBe('60 kg');
    expect(formatWeight(62.5, 'kg', 'en')).toBe('62.5 kg');
    expect(formatWeight(100, 'lbs', 'en')).toBe('220.5 lbs');
    expect(formatLocaleNumber(1800, 'en')).toBe('1,800');
    expect(formatLocaleNumber(1800, 'vi')).toBe('1.800');
    expect(formatCalories(1240, 'en')).toBe('1,240 kcal');
  });

  it('validates weight input and normalizes comma decimals', () => {
    expect(parseWeightInput('', 'kg')).toEqual({ ok: false, errorCode: 'empty' });
    expect(parseWeightInput('abc', 'kg')).toEqual({ ok: false, errorCode: 'invalid' });
    expect(parseWeightInput('-5', 'kg')).toEqual({ ok: false, errorCode: 'negative' });
    expect(parseWeightInput('1001', 'kg')).toEqual({ ok: false, errorCode: 'exceeds_max' });
    expect(parseWeightInput('62,5', 'kg')).toEqual({
      ok: true,
      canonicalKg: 62.5,
      displayValue: 62.5,
    });
    expect(parseWeightInput('225', 'lbs')).toEqual({
      ok: true,
      canonicalKg: 102.0583,
      displayValue: 225,
    });
  });

  it('converts and formats height cm <-> ft', () => {
    expect(cmToFeetInches(180)).toEqual({ feet: 5, inches: 11 });
    expect(feetInchesToCm(5, 11)).toBeCloseTo(180.3, 1);
    expect(formatHeight(180, 'cm')).toBe('180 cm');
    expect(formatHeight(180, 'ft')).toBe(`5'11"`);
  });

  it('converts and formats water L <-> oz', () => {
    expect(litersToOz(2)).toBe(67.6);
    expect(ozToLiters(67.6)).toBeCloseTo(1.999, 3);
    expect(formatWater(1.6, 'L', 'en')).toBe('1.6 L');
    expect(formatWater(1.6, 'oz', 'en')).toBe('54.1 oz');
  });
});
