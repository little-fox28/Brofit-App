import { describe, expect, it } from 'vitest';
import {
  computeInBodyResizeTarget,
  convertInBodyMetricsToDisplay,
  evaluateInBodyExtraction,
  mapInBodyScanError,
  parseInBodyReviewFormToMetric,
  resolveInBodyScanAvailability,
} from './inbody';

const FULL_HIGH_CONFIDENCE = {
  metrics: {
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
    fatControlKg: -5.4,
    muscleControlKg: 4.2,
    deviceModel: 'InBody 270S',
  },
  confidence: {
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
  },
  warnings: [],
} as const;

describe('InBody offline, partial extraction, rotated resize, error recovery & bilingual/unit workflow (Spec 003)', () => {
  describe('resolveInBodyScanAvailability', () => {
    it('allows AI scan when online and falls back to manual entry when offline', () => {
      expect(resolveInBodyScanAvailability({ isOnline: true })).toEqual({ mode: 'ai_scan' });
      expect(resolveInBodyScanAvailability({ isOnline: false })).toEqual({
        mode: 'manual_fallback',
        reason: 'OFFLINE',
      });
    });
  });

  describe('computeInBodyResizeTarget (90-degree rotated & portrait photos)', () => {
    it('resizes portrait and 90-degree rotated landscape photos by longest edge without upscaling', () => {
      expect(computeInBodyResizeTarget({ width: 3024, height: 4032, maxDimension: 1280 })).toEqual({
        height: 1280,
      });

      expect(computeInBodyResizeTarget({ width: 4032, height: 3024, maxDimension: 1280 })).toEqual({
        width: 1280,
      });

      expect(
        computeInBodyResizeTarget({ width: 800, height: 1100, maxDimension: 1280 }),
      ).toBeNull();
    });
  });

  describe('evaluateInBodyExtraction', () => {
    it('marks full 14-field high-confidence extraction as ready with zero highlighted or missing required fields', () => {
      expect(evaluateInBodyExtraction(FULL_HIGH_CONFIDENCE)).toEqual({
        status: 'ready',
        highlightedFields: [],
        missingRequiredFields: [],
        canSaveDirectly: true,
      });
    });

    it('handles partial extraction (unreadable core & extended fields null) as saveable while highlighting them', () => {
      const partial = {
        metrics: {
          ...FULL_HIGH_CONFIDENCE.metrics,
          visceralFatLevel: null,
          inbodyScore: null,
          waistHipRatio: null,
          recommendedCalorieKcal: null,
        },
        confidence: {
          ...FULL_HIGH_CONFIDENCE.confidence,
          visceralFatLevel: 'low' as const,
          inbodyScore: 'low' as const,
          waistHipRatio: 'low' as const,
          recommendedCalorieKcal: 'low' as const,
        },
        warnings: [],
      };

      expect(evaluateInBodyExtraction(partial)).toEqual({
        status: 'partial',
        highlightedFields: [
          'visceralFatLevel',
          'inbodyScore',
          'waistHipRatio',
          'recommendedCalorieKcal',
        ],
        missingRequiredFields: [],
        canSaveDirectly: true,
      });
    });

    it('highlights non-null low-confidence fields for human verification', () => {
      const lowConfidence = {
        metrics: { ...FULL_HIGH_CONFIDENCE.metrics },
        confidence: {
          ...FULL_HIGH_CONFIDENCE.confidence,
          fatControlKg: 'low' as const,
        },
        warnings: [],
      };

      const evaluation = evaluateInBodyExtraction(lowConfidence);
      expect(evaluation.status).toBe('partial');
      if (evaluation.status !== 'invalid_image') {
        expect(evaluation.highlightedFields).toContain('fatControlKg');
        expect(evaluation.canSaveDirectly).toBe(true);
      }
    });

    it('blocks direct save when required measuredAt or weightKg is missing', () => {
      const missingWeight = {
        metrics: {
          ...FULL_HIGH_CONFIDENCE.metrics,
          weightKg: null,
        },
        confidence: {
          ...FULL_HIGH_CONFIDENCE.confidence,
          weightKg: 'low' as const,
        },
        warnings: [],
      };

      const evaluation = evaluateInBodyExtraction(missingWeight);
      expect(evaluation.status).toBe('partial');
      if (evaluation.status !== 'invalid_image') {
        expect(evaluation.missingRequiredFields).toEqual(['weightKg']);
        expect(evaluation.highlightedFields).toContain('weightKg');
        expect(evaluation.canSaveDirectly).toBe(false);
      }
    });

    it('classifies an all-14-null extraction as INVALID_INBODY_IMAGE', () => {
      const allNull = {
        metrics: {
          measuredAt: null,
          weightKg: null,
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
          measuredAt: 'low' as const,
          weightKg: 'low' as const,
          skeletalMuscleMassKg: 'low' as const,
          bodyFatPercentage: 'low' as const,
          bodyFatMassKg: 'low' as const,
          visceralFatLevel: 'low' as const,
          bmrKcal: 'low' as const,
          inbodyScore: 'low' as const,
          bmi: 'low' as const,
          waistHipRatio: 'low' as const,
          recommendedCalorieKcal: 'low' as const,
          fatControlKg: 'low' as const,
          muscleControlKg: 'low' as const,
          deviceModel: 'low' as const,
        },
        warnings: [],
      };

      expect(evaluateInBodyExtraction(allNull)).toEqual({
        status: 'invalid_image',
        errorCode: 'INVALID_INBODY_IMAGE',
      });
    });
  });

  describe('mapInBodyScanError', () => {
    it('maps structured backend errors, timeouts, user abort, and offline errors cleanly', () => {
      expect(mapInBodyScanError({ code: 'INVALID_INBODY_IMAGE' })).toEqual({
        code: 'INVALID_INBODY_IMAGE',
        allowRetake: true,
        allowManualEntry: true,
      });

      expect(mapInBodyScanError({ code: 'AI_TIMEOUT' })).toEqual({
        code: 'AI_TIMEOUT',
        allowRetake: true,
        allowManualEntry: true,
      });

      const abortErr = new Error('The operation was aborted.');
      abortErr.name = 'AbortError';
      expect(mapInBodyScanError(abortErr)).toEqual({
        code: 'CANCELLED',
        allowRetake: false,
        allowManualEntry: false,
      });

      expect(mapInBodyScanError({ code: 'OFFLINE' })).toEqual({
        code: 'OFFLINE',
        allowRetake: false,
        allowManualEntry: true,
      });

      expect(mapInBodyScanError({ code: 'AI_SERVICE_UNAVAILABLE' })).toEqual({
        code: 'AI_SERVICE_UNAVAILABLE',
        allowRetake: true,
        allowManualEntry: true,
      });
    });
  });

  describe('review form unit conversion & Vietnamese comma decimal round-trip', () => {
    it('converts canonical weights including signed fatControlKg/muscleControlKg to lbs and parses back to canonical kg', () => {
      const displayLbs = convertInBodyMetricsToDisplay(FULL_HIGH_CONFIDENCE.metrics, 'lbs');
      expect(displayLbs.weight).toBe('163.6');
      expect(displayLbs.skeletalMuscleMass).toBe('76.7');
      expect(displayLbs.bodyFatMass).toBe('26.9');
      expect(displayLbs.fatControl).toBe('-11.9');
      expect(displayLbs.muscleControl).toBe('9.3');
      expect(displayLbs.bmi).toBe('23.4');
      expect(displayLbs.waistHipRatio).toBe('0.86');
      expect(displayLbs.recommendedCalorieKcal).toBe('2150');
      expect(displayLbs.deviceModel).toBe('InBody 270S');

      const parsed = parseInBodyReviewFormToMetric(displayLbs, 'lbs');
      expect(parsed.ok).toBe(true);
      if (parsed.ok) {
        expect(Math.abs(parsed.data.weightKg - 74.2)).toBeLessThanOrEqual(0.1);
        expect(Math.abs((parsed.data.skeletalMuscleMassKg ?? 0) - 34.8)).toBeLessThanOrEqual(0.1);
        expect(Math.abs((parsed.data.bodyFatMassKg ?? 0) - 12.2)).toBeLessThanOrEqual(0.1);
        expect(Math.abs((parsed.data.fatControlKg ?? 0) - -5.4)).toBeLessThanOrEqual(0.1);
        expect(Math.abs((parsed.data.muscleControlKg ?? 0) - 4.2)).toBeLessThanOrEqual(0.1);
        expect(parsed.data.bmi).toBe(23.4);
        expect(parsed.data.waistHipRatio).toBe(0.86);
        expect(parsed.data.recommendedCalorieKcal).toBe(2150);
        expect(parsed.data.deviceModel).toBe('InBody 270S');
      }
    });

    it('parses Vietnamese comma decimal strings cleanly in kg mode (e.g., 74,2 and -5,4)', () => {
      const displayKg = convertInBodyMetricsToDisplay(FULL_HIGH_CONFIDENCE.metrics, 'kg');
      const parsed = parseInBodyReviewFormToMetric(
        {
          ...displayKg,
          weight: '74,2',
          fatControl: '-5,4',
          waistHipRatio: '0,86',
        },
        'kg',
      );
      expect(parsed.ok).toBe(true);
      if (parsed.ok) {
        expect(parsed.data.weightKg).toBe(74.2);
        expect(parsed.data.fatControlKg).toBe(-5.4);
        expect(parsed.data.waistHipRatio).toBe(0.86);
      }
    });
  });
});
