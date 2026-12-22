import { describe, expect, it } from 'vitest';
import {
  buildProfileWeightSyncPatch,
  normalizeInBodyDateString,
  parseInBodyMeasuredAtMs,
  shouldSyncInBodyWeightToProfile,
} from './inbody';

const NOW_MS = Date.UTC(2026, 11, 22, 6, 0, 0);
const INBODY_270_2026_RAW = '2026.11.28. 21:03';
const INBODY_270_2026_ISO = '2026-11-28T21:03:00.000Z';
const INBODY_270_2026_MS = Date.UTC(2026, 10, 28, 21, 3, 0);

const INBODY_270S_2025_RAW = '24. 12. 2025 07:42';
const INBODY_270S_2025_ISO = '2025-12-24T07:42:00.000Z';
const INBODY_270S_2025_MS = Date.UTC(2025, 11, 24, 7, 42, 0);

const DEC_15_2026_MS = Date.UTC(2026, 11, 15, 8, 30, 0);

describe('InBody mixed date normalization & Profile currentWeightKg sync logic (Spec 003)', () => {
  describe('normalizeInBodyDateString', () => {
    it('normalizes InBody 270 EN format (YYYY.MM.DD. HH:mm) into strict ISO 8601', () => {
      expect(normalizeInBodyDateString(INBODY_270_2026_RAW, NOW_MS)).toBe(INBODY_270_2026_ISO);
    });

    it('normalizes InBody 270S VI format (DD. MM. YYYY HH:mm) into strict ISO 8601', () => {
      expect(normalizeInBodyDateString(INBODY_270S_2025_RAW, NOW_MS)).toBe(INBODY_270S_2025_ISO);
    });

    it('normalizes standard ISO 8601 date-only and datetime strings', () => {
      expect(normalizeInBodyDateString('2026-11-28', NOW_MS)).toBe('2026-11-28T00:00:00.000Z');
      expect(normalizeInBodyDateString(INBODY_270_2026_ISO, NOW_MS)).toBe(INBODY_270_2026_ISO);
    });

    it('rejects impossible calendar dates, invalid times, pre-2000 dates, and future dates > +24h', () => {
      expect(normalizeInBodyDateString('2026.02.30. 10:00', NOW_MS)).toBeNull();
      expect(normalizeInBodyDateString('31. 04. 2025 08:00', NOW_MS)).toBeNull();
      expect(normalizeInBodyDateString('2026.11.28. 25:99', NOW_MS)).toBeNull();
      expect(normalizeInBodyDateString('2026-02-30', NOW_MS)).toBeNull();
      expect(normalizeInBodyDateString('1999-12-31', NOW_MS)).toBeNull();
      expect(normalizeInBodyDateString('2026-12-25T00:00:00.000Z', NOW_MS)).toBeNull();
    });
  });

  describe('parseInBodyMeasuredAtMs', () => {
    it('parses both raw InBody 270 / 270S printed strings and strict ISO 8601 into UTC epoch ms', () => {
      expect(parseInBodyMeasuredAtMs(INBODY_270_2026_RAW, NOW_MS)).toBe(INBODY_270_2026_MS);
      expect(parseInBodyMeasuredAtMs(INBODY_270S_2025_RAW, NOW_MS)).toBe(INBODY_270S_2025_MS);
      expect(parseInBodyMeasuredAtMs(INBODY_270_2026_ISO, NOW_MS)).toBe(INBODY_270_2026_MS);
    });

    it('returns null for invalid or future dates', () => {
      expect(parseInBodyMeasuredAtMs('not-a-date', NOW_MS)).toBeNull();
      expect(parseInBodyMeasuredAtMs('2026.12.25. 12:00', NOW_MS)).toBeNull();
    });
  });

  describe('shouldSyncInBodyWeightToProfile & buildProfileWeightSyncPatch', () => {
    it('returns true for the first-ever InBody scan when no prior timestamps exist', () => {
      expect(
        shouldSyncInBodyWeightToProfile({
          incomingMeasuredAtMs: INBODY_270_2026_MS,
          latestRecordedMeasuredAtMs: null,
          profileWeightUpdatedAtMs: null,
        }),
      ).toBe(true);
    });

    it('updates Profile weight when scanning a newer 2026 InBody 270 sheet over a 2025 InBody 270S record', () => {
      expect(
        shouldSyncInBodyWeightToProfile({
          incomingMeasuredAtMs: INBODY_270_2026_MS,
          latestRecordedMeasuredAtMs: INBODY_270S_2025_MS,
          profileWeightUpdatedAtMs: INBODY_270S_2025_MS,
        }),
      ).toBe(true);

      expect(
        buildProfileWeightSyncPatch({
          weightKg: 74.2,
          incomingMeasuredAtMs: INBODY_270_2026_MS,
          latestRecordedMeasuredAtMs: INBODY_270S_2025_MS,
          profileWeightUpdatedAtMs: INBODY_270S_2025_MS,
        }),
      ).toEqual({
        currentWeightKg: 74.2,
        weightUpdatedAt: INBODY_270_2026_MS,
      });
    });

    it('returns true when incoming measuredAt equals the latest known weight timestamp (>= boundary)', () => {
      expect(
        shouldSyncInBodyWeightToProfile({
          incomingMeasuredAtMs: INBODY_270_2026_MS,
          latestRecordedMeasuredAtMs: INBODY_270_2026_MS,
          profileWeightUpdatedAtMs: INBODY_270S_2025_MS,
        }),
      ).toBe(true);
    });

    it('does NOT overwrite Profile currentWeightKg when scanning a 2025 sheet while a 2026 weight already exists', () => {
      expect(
        shouldSyncInBodyWeightToProfile({
          incomingMeasuredAtMs: INBODY_270S_2025_MS,
          latestRecordedMeasuredAtMs: INBODY_270_2026_MS,
          profileWeightUpdatedAtMs: INBODY_270_2026_MS,
        }),
      ).toBe(false);

      expect(
        buildProfileWeightSyncPatch({
          weightKg: 79.4,
          incomingMeasuredAtMs: INBODY_270S_2025_MS,
          latestRecordedMeasuredAtMs: INBODY_270_2026_MS,
          profileWeightUpdatedAtMs: INBODY_270_2026_MS,
        }),
      ).toBeNull();
    });

    it('does NOT overwrite Profile currentWeightKg when manual Profile weight update is newer than scanned sheet', () => {
      expect(
        shouldSyncInBodyWeightToProfile({
          incomingMeasuredAtMs: INBODY_270_2026_MS,
          latestRecordedMeasuredAtMs: null,
          profileWeightUpdatedAtMs: DEC_15_2026_MS,
        }),
      ).toBe(false);
    });

    it('still updates Profile weight when unrelated profile edits happened but weightUpdatedAt stayed older', () => {
      expect(
        shouldSyncInBodyWeightToProfile({
          incomingMeasuredAtMs: DEC_15_2026_MS,
          latestRecordedMeasuredAtMs: INBODY_270S_2025_MS,
          profileWeightUpdatedAtMs: INBODY_270_2026_MS,
        }),
      ).toBe(true);
    });
  });
});
