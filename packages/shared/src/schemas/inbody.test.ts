import { describe, expect, it } from 'vitest';
import {
  INBODY_CORE_METRIC_KEYS,
  INBODY_EXTENDED_METRIC_KEYS,
  INBODY_METRIC_KEYS,
  InBodyExtractionSchema,
  InBodyRecordSchema,
  inbodyExtractionSchema,
  inbodyRecordInputSchema,
  inbodyRecordSchema,
  inbodyScanRequestSchema,
} from './inbody';

// Base64 encoding of "fake-jpeg-bytes" (pure JS literal; @brofit/shared stays runtime-agnostic).
const VALID_BASE64_JPEG = 'ZmFrZS1qcGVnLWJ5dGVz';

const VALID_CONFIDENCE_ALL_HIGH = {
  measuredAt: 'high',
  weightKg: 'high',
  skeletalMuscleMassKg: 'high',
  bodyFatPercentage: 'high',
  bodyFatMassKg: 'high',
  visceralFatLevel: 'high',
  bmrKcal: 'high',
  inbodyScore: 'high',
  bmi: 'high',
  waistHipRatio: 'high',
  recommendedCalorieKcal: 'high',
  fatControlKg: 'high',
  muscleControlKg: 'high',
  deviceModel: 'high',
} as const;

const VALID_INBODY_270_METRICS = {
  measuredAt: '2026-11-28T21:03:00.000Z',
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
  fatControlKg: -2.4,
  muscleControlKg: 3.1,
  deviceModel: 'InBody 270',
} as const;

const VALID_EXTRACTION = {
  metrics: VALID_INBODY_270_METRICS,
  confidence: VALID_CONFIDENCE_ALL_HIGH,
  warnings: [],
} as const;

describe('InBody Zod schemas — 14-field contract (Spec 003)', () => {
  describe('inbodyScanRequestSchema', () => {
    it('accepts valid base64 jpeg, png, and webp payloads', () => {
      for (const mimeType of ['image/jpeg', 'image/png', 'image/webp'] as const) {
        const result = inbodyScanRequestSchema.safeParse({
          imageBase64: VALID_BASE64_JPEG,
          mimeType,
        });
        expect(result.success).toBe(true);
      }
    });

    it('rejects empty base64, invalid base64 chars, unsupported MIME, and oversized payloads', () => {
      expect(
        inbodyScanRequestSchema.safeParse({ imageBase64: '', mimeType: 'image/jpeg' }).success,
      ).toBe(false);

      expect(
        inbodyScanRequestSchema.safeParse({
          imageBase64: '!!!not-valid-base64!!!',
          mimeType: 'image/jpeg',
        }).success,
      ).toBe(false);

      expect(
        inbodyScanRequestSchema.safeParse({
          imageBase64: VALID_BASE64_JPEG,
          mimeType: 'application/pdf',
        }).success,
      ).toBe(false);

      expect(
        inbodyScanRequestSchema.safeParse({
          imageBase64: 'A'.repeat(5_500_004),
          mimeType: 'image/jpeg',
        }).success,
      ).toBe(false);
    });
  });

  describe('inbodyExtractionSchema / InBodyExtractionSchema', () => {
    it('exports 8 core + 6 extended metric keys (14 total) and validates full InBody 270 / 270S extraction', () => {
      expect(INBODY_CORE_METRIC_KEYS).toEqual([
        'measuredAt',
        'weightKg',
        'skeletalMuscleMassKg',
        'bodyFatPercentage',
        'bodyFatMassKg',
        'visceralFatLevel',
        'bmrKcal',
        'inbodyScore',
      ]);
      expect(INBODY_EXTENDED_METRIC_KEYS).toEqual([
        'bmi',
        'waistHipRatio',
        'recommendedCalorieKcal',
        'fatControlKg',
        'muscleControlKg',
        'deviceModel',
      ]);
      expect(INBODY_METRIC_KEYS).toHaveLength(14);
      expect(InBodyExtractionSchema).toBe(inbodyExtractionSchema);
      expect(inbodyExtractionSchema.parse(VALID_EXTRACTION)).toEqual(VALID_EXTRACTION);

      const inbody270s = {
        metrics: {
          ...VALID_INBODY_270_METRICS,
          measuredAt: '2025-12-24T07:42:00.000Z',
          deviceModel: 'InBody 270S',
        },
        confidence: VALID_CONFIDENCE_ALL_HIGH,
        warnings: [],
      };
      expect(inbodyExtractionSchema.safeParse(inbody270s).success).toBe(true);
    });

    it('accepts partial extraction with null optional core/extended fields and low confidence flags', () => {
      const partial = {
        metrics: {
          ...VALID_INBODY_270_METRICS,
          visceralFatLevel: null,
          inbodyScore: null,
          waistHipRatio: null,
          recommendedCalorieKcal: null,
          fatControlKg: null,
          muscleControlKg: null,
          deviceModel: null,
        },
        confidence: {
          ...VALID_CONFIDENCE_ALL_HIGH,
          visceralFatLevel: 'low',
          inbodyScore: 'low',
          waistHipRatio: 'low',
          recommendedCalorieKcal: 'low',
          fatControlKg: 'low',
          muscleControlKg: 'low',
          deviceModel: 'low',
        },
        warnings: ['Converted weights from lbs to kg'],
      };
      expect(inbodyExtractionSchema.safeParse(partial).success).toBe(true);
    });

    it('rejects invalid confidence values', () => {
      const invalid = {
        ...VALID_EXTRACTION,
        confidence: {
          ...VALID_CONFIDENCE_ALL_HIGH,
          bmi: 'certain',
        },
      };
      expect(inbodyExtractionSchema.safeParse(invalid).success).toBe(false);
    });
  });

  describe('inbodyRecordInputSchema & inbodyRecordSchema', () => {
    it('accepts full 14-field record and minimal record with only measuredAt and weightKg', () => {
      expect(inbodyRecordInputSchema.safeParse(VALID_INBODY_270_METRICS).success).toBe(true);

      const minimal = {
        measuredAt: '2026-11-28',
        weightKg: 70,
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
      };
      expect(inbodyRecordInputSchema.safeParse(minimal).success).toBe(true);

      expect(InBodyRecordSchema).toBe(inbodyRecordSchema);
      const syncable = {
        id: '66666666-6666-4666-8666-666666666601',
        createdAt: 1_766_219_400_000,
        updatedAt: 1_766_219_400_000,
        deletedAt: null,
        ...VALID_INBODY_270_METRICS,
      };
      expect(inbodyRecordSchema.safeParse(syncable).success).toBe(true);
    });

    it('accepts negative, zero, and positive signed values for fatControlKg and muscleControlKg', () => {
      for (const patch of [
        { fatControlKg: -12.8, muscleControlKg: 0 },
        { fatControlKg: 0, muscleControlKg: 4.5 },
        { fatControlKg: 2.3, muscleControlKg: -1.5 },
      ]) {
        expect(
          inbodyRecordInputSchema.safeParse({ ...VALID_INBODY_270_METRICS, ...patch }).success,
        ).toBe(true);
      }
    });

    it('rejects missing required measuredAt or weightKg on save', () => {
      expect(
        inbodyRecordInputSchema.safeParse({ ...VALID_INBODY_270_METRICS, measuredAt: null })
          .success,
      ).toBe(false);
      expect(
        inbodyRecordInputSchema.safeParse({ ...VALID_INBODY_270_METRICS, weightKg: null }).success,
      ).toBe(false);
    });

    it('rejects invalid calendar dates, pre-2000 dates, and future dates beyond 24h buffer', () => {
      expect(
        inbodyRecordInputSchema.safeParse({ ...VALID_INBODY_270_METRICS, measuredAt: '2026-02-30' })
          .success,
      ).toBe(false);

      expect(
        inbodyRecordInputSchema.safeParse({ ...VALID_INBODY_270_METRICS, measuredAt: '1999-12-31' })
          .success,
      ).toBe(false);

      const farFuture = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
      expect(
        inbodyRecordInputSchema.safeParse({ ...VALID_INBODY_270_METRICS, measuredAt: farFuture })
          .success,
      ).toBe(false);
    });

    it('enforces physiological bounds and integer constraints on all 8 core and 6 extended fields', () => {
      const invalidCases = [
        // 8 core metrics
        { weightKg: 19.9 },
        { weightKg: 300.1 },
        { skeletalMuscleMassKg: 4.9 },
        { skeletalMuscleMassKg: 120.1 },
        { bodyFatPercentage: 1.9 },
        { bodyFatPercentage: 70.1 },
        { bodyFatMassKg: 0.9 },
        { bodyFatMassKg: 200.1 },
        { visceralFatLevel: 0 },
        { visceralFatLevel: 31 },
        { visceralFatLevel: 5.5 },
        { bmrKcal: 499 },
        { bmrKcal: 5001 },
        { bmrKcal: 1650.5 },
        { inbodyScore: -1 },
        { inbodyScore: 101 },
        { inbodyScore: 82.5 },
        // 6 extended fields
        { bmi: 9.9 },
        { bmi: 80.1 },
        { waistHipRatio: 0.49 },
        { waistHipRatio: 1.51 },
        { recommendedCalorieKcal: 799 },
        { recommendedCalorieKcal: 6001 },
        { recommendedCalorieKcal: 2150.5 },
        { fatControlKg: -150.1 },
        { fatControlKg: 150.1 },
        { muscleControlKg: -50.1 },
        { muscleControlKg: 100.1 },
        { deviceModel: '   ' },
        { deviceModel: 'A'.repeat(61) },
      ];

      for (const patch of invalidCases) {
        const result = inbodyRecordInputSchema.safeParse({
          ...VALID_INBODY_270_METRICS,
          ...patch,
        });
        expect(result.success).toBe(false);
      }
    });

    it('enforces cross-field physiological sanity (BFM < weight, SMM < weight, SMM + BFM <= weight)', () => {
      expect(
        inbodyRecordInputSchema.safeParse({
          ...VALID_INBODY_270_METRICS,
          weightKg: 60,
          bodyFatMassKg: 60,
          skeletalMuscleMassKg: null,
        }).success,
      ).toBe(false);

      expect(
        inbodyRecordInputSchema.safeParse({
          ...VALID_INBODY_270_METRICS,
          weightKg: 60,
          skeletalMuscleMassKg: 60,
          bodyFatMassKg: null,
        }).success,
      ).toBe(false);

      expect(
        inbodyRecordInputSchema.safeParse({
          ...VALID_INBODY_270_METRICS,
          weightKg: 70,
          skeletalMuscleMassKg: 45,
          bodyFatMassKg: 30,
        }).success,
      ).toBe(false);
    });
  });
});
