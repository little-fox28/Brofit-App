import { describe, expect, it } from 'vitest';
import {
  createDefaultPreferences,
  detectSupportedLanguage,
  parseUserPreferences,
} from './preferences';

describe('preferences schema', () => {
  it('detects supported locales and falls back to en', () => {
    expect(detectSupportedLanguage('vi-VN')).toBe('vi');
    expect(detectSupportedLanguage('VI')).toBe('vi');
    expect(detectSupportedLanguage('en-US')).toBe('en');
    expect(detectSupportedLanguage('ja-JP')).toBe('en');
    expect(detectSupportedLanguage(null)).toBe('en');
  });

  it('recovers safely from corrupted storage values', () => {
    expect(parseUserPreferences(null, 'vi')).toEqual(createDefaultPreferences('vi'));
    expect(parseUserPreferences({ theme: 'purple' }, 'en')).toEqual(createDefaultPreferences('en'));
  });

  it('preserves manual language override', () => {
    const parsed = parseUserPreferences(
      {
        theme: 'dark',
        language: 'en',
        hasManualLanguage: true,
        weightUnit: 'lbs',
        heightUnit: 'ft',
        waterUnit: 'oz',
      },
      'vi',
    );
    expect(parsed.language).toBe('en');
    expect(parsed.weightUnit).toBe('lbs');
    expect(parsed.heightUnit).toBe('ft');
    expect(parsed.waterUnit).toBe('oz');
    expect(parsed.defaultRestTimerSec).toBe(90);
    expect(parsed.hapticsEnabled).toBe(true);
  });

  it('hydrates custom rest timer and haptics preference', () => {
    const parsed = parseUserPreferences(
      {
        theme: 'light',
        language: 'vi',
        hasManualLanguage: true,
        weightUnit: 'kg',
        heightUnit: 'cm',
        waterUnit: 'L',
        defaultRestTimerSec: 120,
        hapticsEnabled: false,
      },
      'en',
    );
    expect(parsed.defaultRestTimerSec).toBe(120);
    expect(parsed.hapticsEnabled).toBe(false);
  });
});
