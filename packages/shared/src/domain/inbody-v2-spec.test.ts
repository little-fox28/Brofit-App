import { describe, expect, it } from 'vitest';
import * as shared from '../index';
import {
  INBODY_CORE_METRIC_KEYS,
  INBODY_EXTENDED_METRIC_KEYS,
  INBODY_METRIC_KEYS,
  InBodyExtractionSchema,
  InBodyRecordInputSchema,
  InBodyScanRequestSchema,
  computeInBodyResizeTarget,
  convertInBodyMetricsToDisplay,
  mapInBodyScanError,
  parseInBodyReviewFormToMetric,
  shouldSyncInBodyWeightToProfile,
  type InBodyReviewFormValues,
} from '../index';

/**
 * Spec-First Contract & Domain Test Suite for Spec 003 v2 (`.ai/specs/003-inbody-scan-v2.md`).
 *
 * Strictly authored against the v2 specification without adapting to legacy implementation details:
 *  - `[MVP]` cases verify baseline invariants (AC-1, AC-2, AC-3).
 *  - `[Hardening]` cases enforce new v2 contracts (AC-4 timezone wall-clock -> UTC,
 *    AC-5 duplicate scan detection ±60s & ±0.1 kg, AC-6 history edit/soft-delete Profile
 *    weight reconciliation, AC-7 localized validation error codes, AC-9 Pure-OCR error codes).
 */

type NormalizeDateV2Fn = (
  raw: string,
  nowMs?: number,
  timezoneOffsetMinutes?: number,
) => string | null;

type ParseMeasuredAtMsV2Fn = (
  raw: string,
  nowMs?: number,
  timezoneOffsetMinutes?: number,
) => number | null;

export interface ExistingInBodyRecordSummary {
  readonly id: string;
  readonly measuredAtMs: number;
  readonly weightKg: number;
  readonly deletedAt: number | null;
}

export interface DuplicateInBodyCheckInput {
  readonly incomingMeasuredAtMs: number;
  readonly incomingWeightKg: number;
  readonly existingRecords: readonly ExistingInBodyRecordSummary[];
  readonly timeToleranceMs?: number;
  readonly weightToleranceKg?: number;
}

type FindDuplicateInBodyRecordFn = (
  input: DuplicateInBodyCheckInput,
) => ExistingInBodyRecordSummary | null;

export interface ReconcileProfileWeightInput {
  readonly profileCurrentWeightKg: number | null;
  readonly profileWeightUpdatedAtMs: number | null;
  readonly remainingRecords: ReadonlyArray<{
    readonly id: string;
    readonly measuredAtMs: number;
    readonly weightKg: number;
    readonly deletedAt?: number | null;
  }>;
  readonly affectedRecordPreviousMeasuredAtMs: number;
}

export type ProfileWeightReconciliationResult =
  | {
      readonly action: 'update_profile';
      readonly currentWeightKg: number;
      readonly weightUpdatedAt: number;
    }
  | {
      readonly action: 'preserve_manual';
    };

type ReconcileProfileWeightFn = (
  input: ReconcileProfileWeightInput,
) => ProfileWeightReconciliationResult;

const sharedExports: Readonly<Record<string, unknown>> = shared;

function getNormalizeDateV2(): NormalizeDateV2Fn {
  const fn = sharedExports.normalizeInBodyDateString;
  if (typeof fn !== 'function') {
    throw new Error('Expected normalizeInBodyDateString to be exported from @brofit/shared');
  }
  return fn as NormalizeDateV2Fn;
}

function getParseMeasuredAtMsV2(): ParseMeasuredAtMsV2Fn {
  const fn = sharedExports.parseInBodyMeasuredAtMs;
  if (typeof fn !== 'function') {
    throw new Error('Expected parseInBodyMeasuredAtMs to be exported from @brofit/shared');
  }
  return fn as ParseMeasuredAtMsV2Fn;
}

function getFindDuplicateFn(): FindDuplicateInBodyRecordFn {
  const fn =
    sharedExports.findDuplicateInBodyRecord ?? sharedExports.detectDuplicateInBodyRecord;
  if (typeof fn !== 'function') {
    throw new Error(
      'Spec 003 v2 (FN-05.2 / AC-5): Expected findDuplicateInBodyRecord to be exported from @brofit/shared',
    );
  }
  return fn as FindDuplicateInBodyRecordFn;
}

function getReconcileProfileWeightFn(): ReconcileProfileWeightFn {
  const fn =
    sharedExports.reconcileProfileWeightAfterInBodyMutation ??
    sharedExports.computeProfileWeightReconciliation;
  if (typeof fn !== 'function') {
    throw new Error(
      'Spec 003 v2 (FN-01.2 / AC-6): Expected reconcileProfileWeightAfterInBodyMutation to be exported from @brofit/shared',
    );
  }
  return fn as ReconcileProfileWeightFn;
}

const FIXED_NOW_MS = Date.UTC(2026, 11, 29, 10, 0, 0);

function buildValidReviewForm(
  overrides: Partial<InBodyReviewFormValues> = {},
): InBodyReviewFormValues {
  return {
    measuredAt: '2026-11-28T14:03:00.000Z',
    weight: '79.2',
    skeletalMuscleMass: '34.5',
    bodyFatPercentage: '23.2',
    bodyFatMass: '18.4',
    visceralFatLevel: '7',
    bmrKcal: '1683',
    inbodyScore: '77',
    bmi: '26.5',
    waistHipRatio: '0.90',
    recommendedCalorieKcal: '2397',
    fatControl: '-7.7',
    muscleControl: '0',
    deviceModel: 'InBody 270S',
    ...overrides,
  };
}

describe('Spec 003 v2 — @brofit/shared Domain & Contract Suite (Spec-First)', () => {
  describe('[MVP] Baseline 14-Field Contracts, Resize & Out-of-Order Sync (AC-1..AC-3)', () => {
    it('TC-V2-S01 [MVP]: enforces 14 canonical fields (8 core + 6 extended), request payload caps, and SMM+BFM<=weightKg conservation', () => {
      expect(INBODY_CORE_METRIC_KEYS).toHaveLength(8);
      expect(INBODY_EXTENDED_METRIC_KEYS).toHaveLength(6);
      expect(INBODY_METRIC_KEYS).toHaveLength(14);

      expect(
        InBodyScanRequestSchema.safeParse({
          imageBase64: 'dmFsaWQtanBlZy1ieXRlcw==',
          mimeType: 'image/jpeg',
        }).success,
      ).toBe(true);

      expect(
        InBodyScanRequestSchema.safeParse({
          imageBase64: '',
          mimeType: 'image/jpeg',
        }).success,
      ).toBe(false);

      // Cross-field conservation failure: SMM (50) + BFM (35) = 85 > weightKg (75)
      expect(
        InBodyRecordInputSchema.safeParse({
          measuredAt: '2026-11-28T14:03:00.000Z',
          weightKg: 75,
          skeletalMuscleMassKg: 50,
          bodyFatPercentage: 25,
          bodyFatMassKg: 35,
          visceralFatLevel: 7,
          bmrKcal: 1650,
          inbodyScore: 78,
          bmi: 24.5,
          waistHipRatio: 0.88,
          recommendedCalorieKcal: 2200,
          fatControlKg: -3.2,
          muscleControlKg: 1.5,
          deviceModel: 'InBody 270',
        }).success,
      ).toBe(false);

      // Valid partial extraction with null optional fields
      expect(
        InBodyExtractionSchema.safeParse({
          metrics: {
            measuredAt: '2026-11-28T14:03:00.000Z',
            weightKg: 74.2,
            skeletalMuscleMassKg: null,
            bodyFatPercentage: null,
            bodyFatMassKg: null,
            visceralFatLevel: null,
            bmrKcal: null,
            inbodyScore: null,
            bmi: null,
            waistHipRatio: null,
            recommendedCalorieKcal: null,
            fatControlKg: null,
            muscleControlKg: null,
            deviceModel: null,
          },
          confidence: {
            measuredAt: 'high',
            weightKg: 'medium',
            skeletalMuscleMassKg: 'low',
            bodyFatPercentage: 'low',
            bodyFatMassKg: 'low',
            visceralFatLevel: 'low',
            bmrKcal: 'low',
            inbodyScore: 'low',
            bmi: 'low',
            waistHipRatio: 'low',
            recommendedCalorieKcal: 'low',
            fatControlKg: 'low',
            muscleControlKg: 'low',
            deviceModel: 'low',
          },
          warnings: [],
        }).success,
      ).toBe(true);
    });

    it('TC-V2-S02 [MVP]: resizes portrait and 90°-rotated landscape sheets by longest edge <= 1280px without upscaling and protects 2026 weight from 2025 scans', () => {
      expect(computeInBodyResizeTarget({ width: 3024, height: 4032 })).toEqual({ height: 1280 });
      expect(computeInBodyResizeTarget({ width: 4032, height: 3024 })).toEqual({ width: 1280 });
      expect(computeInBodyResizeTarget({ width: 800, height: 1100 })).toBeNull();

      const scan2025Ms = Date.parse('2025-12-24T00:42:00.000Z');
      const existing2026Ms = Date.parse('2026-11-28T14:03:00.000Z');
      expect(
        shouldSyncInBodyWeightToProfile({
          incomingMeasuredAtMs: scan2025Ms,
          latestRecordedMeasuredAtMs: existing2026Ms,
          profileWeightUpdatedAtMs: existing2026Ms,
        }),
      ).toBe(false);

      const displayLbs = convertInBodyMetricsToDisplay(
        {
          measuredAt: '2026-11-28T14:03:00.000Z',
          weightKg: 74.2,
          skeletalMuscleMassKg: 34.8,
          bodyFatPercentage: 16.5,
          bodyFatMassKg: 12.2,
          visceralFatLevel: 6,
          bmrKcal: 1710,
          inbodyScore: 84,
          bmi: 23.4,
          waistHipRatio: 0.86,
          recommendedCalorieKcal: 2150,
          fatControlKg: -5.4,
          muscleControlKg: 4.2,
          deviceModel: 'InBody 270S',
        },
        'lbs',
      );
      expect(Number(displayLbs.fatControl)).toBeLessThan(0);
      expect(Number(displayLbs.muscleControl)).toBeGreaterThan(0);
    });
  });

  describe('[Hardening] Timezone Wall-Clock Semantics (Section 4.2, AC-4, R3.7)', () => {
    it('TC-V2-S03 [Hardening]: converts printed local gym wall-clock timestamps using timezoneOffsetMinutes into accurate UTC ISO 8601', () => {
      const normalizeDate = getNormalizeDateV2();

      // Vietnam gym (UTC+7 -> JS Date.getTimezoneOffset() === -420 minutes):
      // Printed "24. 12. 2025 07:42" local wall-clock === 2025-12-24T00:42:00.000Z
      const vnIso = normalizeDate('24. 12. 2025 07:42', FIXED_NOW_MS, -420);
      expect(vnIso).toBe('2025-12-24T00:42:00.000Z');

      // InBody 270 format "2026.11.28. 21:03" at UTC+7 (-420) === 2026-11-28T14:03:00.000Z
      const vn270Iso = normalizeDate('2026.11.28. 21:03', FIXED_NOW_MS, -420);
      expect(vn270Iso).toBe('2026-11-28T14:03:00.000Z');

      // US Eastern Standard Time gym (UTC-5 -> JS Date.getTimezoneOffset() === +300 minutes):
      // Printed "2026.11.28. 21:03" local wall-clock === 2026-11-29T02:03:00.000Z (next UTC day!)
      const usEstIso = normalizeDate('2026.11.28. 21:03', FIXED_NOW_MS, 300);
      expect(usEstIso).toBe('2026-11-29T02:03:00.000Z');
    });

    it('TC-V2-S04 [Hardening]: prevents same-day chronological misordering between a 07:42 local gym scan and an 08:00 local manual weight edit', () => {
      const parseMeasuredAtMs = getParseMeasuredAtMsV2();

      // User in Vietnam (UTC+7, offset -420):
      // 1) Gym scan printed at 07:42 local time on 2026-12-28 -> 00:42 UTC
      // 2) User manually updates Profile weight at 08:00 local time on 2026-12-28 -> 01:00 UTC
      // 3) Later that morning user scans the 07:42 paper sheet -> MUST NOT overwrite the newer 08:00 manual weight!
      const manualEditAt0800LocalUtcMs = Date.UTC(2026, 11, 28, 1, 0, 0); // 08:00 ICT
      const printedScanMs = parseMeasuredAtMs(
        '28. 12. 2026 07:42',
        Date.UTC(2026, 11, 28, 3, 0, 0),
        -420,
      );

      expect(printedScanMs).toBe(Date.UTC(2026, 11, 28, 0, 42, 0));
      expect(
        shouldSyncInBodyWeightToProfile({
          incomingMeasuredAtMs: printedScanMs ?? 0,
          latestRecordedMeasuredAtMs: null,
          profileWeightUpdatedAtMs: manualEditAt0800LocalUtcMs,
        }),
      ).toBe(false);
    });
  });

  describe('[Hardening] Duplicate-Scan Detection ±60s & ±0.1 kg (FN-05.2, AC-5, R5.1)', () => {
    const baseMeasuredAtMs = Date.UTC(2026, 10, 28, 14, 3, 0);

    const existingRecords: readonly ExistingInBodyRecordSummary[] = [
      {
        id: 'rec-active-1',
        measuredAtMs: baseMeasuredAtMs,
        weightKg: 79.2,
        deletedAt: null,
      },
      {
        id: 'rec-soft-deleted',
        measuredAtMs: Date.UTC(2026, 11, 1, 9, 0, 0),
        weightKg: 80.0,
        deletedAt: Date.UTC(2026, 11, 2, 9, 0, 0),
      },
    ];

    it('TC-V2-S05 [Hardening]: flags a non-deleted record within ±60s AND ±0.1 kg as a duplicate', () => {
      const findDuplicate = getFindDuplicateFn();

      // Exact match
      expect(
        findDuplicate({
          incomingMeasuredAtMs: baseMeasuredAtMs,
          incomingWeightKg: 79.2,
          existingRecords,
        })?.id,
      ).toBe('rec-active-1');

      // Boundary match: +60s and -0.1 kg (e.g. kg <-> lbs rounding jitter)
      expect(
        findDuplicate({
          incomingMeasuredAtMs: baseMeasuredAtMs + 60_000,
          incomingWeightKg: 79.1,
          existingRecords,
        })?.id,
      ).toBe('rec-active-1');
    });

    it('TC-V2-S06 [Hardening]: allows saving cleanly as new when outside ±60s or ±0.1 kg tolerance or when existing match was soft-deleted', () => {
      const findDuplicate = getFindDuplicateFn();

      // +61s outside 60s window
      expect(
        findDuplicate({
          incomingMeasuredAtMs: baseMeasuredAtMs + 61_000,
          incomingWeightKg: 79.2,
          existingRecords,
        }),
      ).toBeNull();

      // +0.2 kg outside 0.1 kg window
      expect(
        findDuplicate({
          incomingMeasuredAtMs: baseMeasuredAtMs + 15_000,
          incomingWeightKg: 79.4,
          existingRecords,
        }),
      ).toBeNull();

      // Soft-deleted record must be ignored
      expect(
        findDuplicate({
          incomingMeasuredAtMs: Date.UTC(2026, 11, 1, 9, 0, 0),
          incomingWeightKg: 80.0,
          existingRecords,
        }),
      ).toBeNull();
    });
  });

  describe('[Hardening] History Edit & Soft-Delete Profile Weight Reconciliation (FN-01.2, AC-6, R5.3)', () => {
    const t2025 = Date.UTC(2025, 11, 24, 0, 42, 0);
    const t2026Nov = Date.UTC(2026, 10, 28, 14, 3, 0);
    const t2026Dec = Date.UTC(2026, 11, 20, 10, 0, 0);

    it('TC-V2-S07 [Hardening]: rolls back Profile currentWeightKg and weightUpdatedAt to next newest non-deleted InBody record when latest record is soft-deleted', () => {
      const reconcile = getReconcileProfileWeightFn();

      const result = reconcile({
        profileCurrentWeightKg: 77.5,
        profileWeightUpdatedAtMs: t2026Dec,
        affectedRecordPreviousMeasuredAtMs: t2026Dec,
        remainingRecords: [
          { id: 'rec-2025', measuredAtMs: t2025, weightKg: 82.0, deletedAt: null },
          { id: 'rec-2026-nov', measuredAtMs: t2026Nov, weightKg: 79.2, deletedAt: null },
        ],
      });

      expect(result).toEqual({
        action: 'update_profile',
        currentWeightKg: 79.2,
        weightUpdatedAt: t2026Nov,
      });
    });

    it('TC-V2-S08 [Hardening]: preserves current manual weight when the last remaining InBody record is soft-deleted, and updates Profile when latest record is edited', () => {
      const reconcile = getReconcileProfileWeightFn();

      // Deleting the only InBody record -> preserve manual weight (do not wipe to null)
      const emptyRemaining = reconcile({
        profileCurrentWeightKg: 77.5,
        profileWeightUpdatedAtMs: t2026Dec,
        affectedRecordPreviousMeasuredAtMs: t2026Dec,
        remainingRecords: [],
      });
      expect(emptyRemaining).toEqual({ action: 'preserve_manual' });

      // Editing latest record weight from 77.5 -> 76.8 kg -> update Profile weight
      const editedLatest = reconcile({
        profileCurrentWeightKg: 77.5,
        profileWeightUpdatedAtMs: t2026Dec,
        affectedRecordPreviousMeasuredAtMs: t2026Dec,
        remainingRecords: [
          { id: 'rec-2026-dec', measuredAtMs: t2026Dec, weightKg: 76.8, deletedAt: null },
        ],
      });
      expect(editedLatest).toEqual({
        action: 'update_profile',
        currentWeightKg: 76.8,
        weightUpdatedAt: t2026Dec,
      });
    });
  });

  describe('[Hardening] Pure-OCR Error Codes & Localized Validation Codes (FN-03.3, FN-04.3, AC-7, AC-9)', () => {
    it('TC-V2-S09 [Hardening]: emits OCR_TIMEOUT and OCR_UNAVAILABLE (purging legacy AI_TIMEOUT / AI_SERVICE_UNAVAILABLE codes)', () => {
      const timeoutErr = new Error('OCR request exceeded 60s');
      timeoutErr.name = 'TimeoutError';

      const mappedTimeout = mapInBodyScanError(timeoutErr);
      expect(String(mappedTimeout.code)).toBe('OCR_TIMEOUT');
      expect(mappedTimeout.allowRetake).toBe(true);
      expect(mappedTimeout.allowManualEntry).toBe(true);

      const mappedExplicitOcrTimeout = mapInBodyScanError({ code: 'OCR_TIMEOUT' });
      expect(String(mappedExplicitOcrTimeout.code)).toBe('OCR_TIMEOUT');

      const mappedUnavailable = mapInBodyScanError({ code: 'OCR_UNAVAILABLE' });
      expect(String(mappedUnavailable.code)).toBe('OCR_UNAVAILABLE');
      expect(mappedUnavailable.allowRetake).toBe(true);
      expect(mappedUnavailable.allowManualEntry).toBe(true);

      const mappedNetworkDown = mapInBodyScanError(new TypeError('Network request failed'));
      expect(String(mappedNetworkDown.code)).toBe('OCR_UNAVAILABLE');
    });

    it('TC-V2-S10 [Hardening]: returns typed errorCode from parseInBodyReviewFormToMetric so Review UI localizes errors in Vietnamese & English', () => {
      const missingWeight = parseInBodyReviewFormToMetric(
        buildValidReviewForm({ weight: '   ' }),
        'kg',
        FIXED_NOW_MS,
      ) as Record<string, unknown>;
      expect(missingWeight.ok).toBe(false);
      expect(missingWeight.errorCode).toBe('WEIGHT_REQUIRED');

      const invalidDate = parseInBodyReviewFormToMetric(
        buildValidReviewForm({ measuredAt: '2026.02.30. 10:00' }),
        'kg',
        FIXED_NOW_MS,
      ) as Record<string, unknown>;
      expect(invalidDate.ok).toBe(false);
      expect(invalidDate.errorCode).toBe('INVALID_DATE');

      const invalidNumber = parseInBodyReviewFormToMetric(
        buildValidReviewForm({ bodyFatPercentage: 'abc' }),
        'kg',
        FIXED_NOW_MS,
      ) as Record<string, unknown>;
      expect(invalidNumber.ok).toBe(false);
      expect(invalidNumber.errorCode).toBe('INVALID_NUMBER');

      const outOfBounds = parseInBodyReviewFormToMetric(
        buildValidReviewForm({ weight: '450' }),
        'kg',
        FIXED_NOW_MS,
      ) as Record<string, unknown>;
      expect(outOfBounds.ok).toBe(false);
      expect(outOfBounds.errorCode).toBe('BOUNDS_EXCEEDED');

      const physicsMismatch = parseInBodyReviewFormToMetric(
        buildValidReviewForm({
          weight: '70',
          skeletalMuscleMass: '45',
          bodyFatMass: '30',
        }),
        'kg',
        FIXED_NOW_MS,
      ) as Record<string, unknown>;
      expect(physicsMismatch.ok).toBe(false);
      expect(physicsMismatch.errorCode).toBe('PHYSIOLOGICAL_MISMATCH');
    });
  });
});
