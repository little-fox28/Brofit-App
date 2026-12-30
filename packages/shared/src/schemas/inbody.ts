import { z } from 'zod';
import { syncableEntitySchema } from './common';

export const INBODY_CORE_METRIC_KEYS = [
  'measuredAt',
  'weightKg',
  'skeletalMuscleMassKg',
  'bodyFatPercentage',
  'bodyFatMassKg',
  'visceralFatLevel',
  'bmrKcal',
  'inbodyScore',
] as const;

export const INBODY_EXTENDED_METRIC_KEYS = [
  'bmi',
  'waistHipRatio',
  'recommendedCalorieKcal',
  'fatControlKg',
  'muscleControlKg',
  'deviceModel',
] as const;

export const INBODY_METRIC_KEYS = [
  ...INBODY_CORE_METRIC_KEYS,
  ...INBODY_EXTENDED_METRIC_KEYS,
] as const;

export type InBodyCoreMetricKey = (typeof INBODY_CORE_METRIC_KEYS)[number];
export type InBodyExtendedMetricKey = (typeof INBODY_EXTENDED_METRIC_KEYS)[number];
export type InBodyMetricKey = (typeof INBODY_METRIC_KEYS)[number];

export const INBODY_CONFIDENCE_LEVELS = ['high', 'medium', 'low'] as const;
export const inbodyFieldConfidenceSchema = z.enum(INBODY_CONFIDENCE_LEVELS);
export type InBodyFieldConfidence = z.infer<typeof inbodyFieldConfidenceSchema>;

export const INBODY_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const inbodyMimeTypeSchema = z.enum(INBODY_MIME_TYPES);
export type InBodyMimeType = z.infer<typeof inbodyMimeTypeSchema>;

/** ~4 MB decoded image cap (compressed 1280px JPEG @ 0.8 is typically 150 KB–600 KB). */
export const INBODY_MAX_BASE64_LENGTH = 5_500_000;

/**
 * Validates `POST /api/v1/inbody/scan` payloads.
 * `timezoneOffsetMinutes` follows JavaScript `new Date().getTimezoneOffset()` semantics
 * (e.g. Vietnam UTC+7 = `-420`, US EST UTC-5 = `+300`; `utcMs = localWallClockMs + offset * 60_000`).
 */
export const inbodyScanRequestSchema = z.object({
  imageBase64: z
    .string()
    .trim()
    .min(1, 'Image payload cannot be empty')
    .max(INBODY_MAX_BASE64_LENGTH, 'Image payload exceeds maximum size')
    .regex(/^[A-Za-z0-9+/]+={0,2}$/, 'Invalid base64 image payload'),
  mimeType: inbodyMimeTypeSchema,
  timezoneOffsetMinutes: z.number().int().min(-840).max(840).optional(),
});

export const InBodyScanRequestSchema = inbodyScanRequestSchema;
export type InBodyScanRequest = z.infer<typeof inbodyScanRequestSchema>;

// ---------------------------------------------------------------------------- Date Normalization
const MIN_INBODY_EPOCH_MS = Date.UTC(2000, 0, 1, 0, 0, 0);
const FUTURE_TOLERANCE_MS = 24 * 60 * 60 * 1000;

const INBODY_270_EN_RE =
  /^(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})(?:\.\s*|\s+)(\d{1,2}):(\d{2})(?::(\d{2}))?$/;
const INBODY_270S_VI_RE =
  /^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})(?:(?:\.\s*|\s+)(\d{1,2})|(\d{2})):(\d{2})(?::(\d{2}))?$/;
const ISO_DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_DATETIME_RE =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:\d{2})$/;

function isRealCalendarDateTime(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
): boolean {
  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59 ||
    second < 0 ||
    second > 59
  ) {
    return false;
  }
  const dt = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day &&
    dt.getUTCHours() === hour &&
    dt.getUTCMinutes() === minute &&
    dt.getUTCSeconds() === second
  );
}

function isWithinAllowedRange(epochMs: number, nowMs: number): boolean {
  return (
    Number.isFinite(epochMs) &&
    epochMs >= MIN_INBODY_EPOCH_MS &&
    epochMs <= nowMs + FUTURE_TOLERANCE_MS
  );
}

/**
 * Normalizes printed InBody 270 (`YYYY.MM.DD. HH:mm`), InBody 270S (`DD. MM. YYYY HH:mm`),
 * and ISO 8601 date/datetime strings into strict UTC ISO 8601 (`YYYY-MM-DDTHH:mm:ss.sssZ`).
 *
 * - Printed local wall-clock strings without a timezone suffix are shifted by
 *   `timezoneOffsetMinutes * 60_000` (matching JS `Date.prototype.getTimezoneOffset()`).
 * - Explicit ISO 8601 datetime strings ending in `Z` or `[+-]HH:MM` are parsed directly
 *   without re-applying `timezoneOffsetMinutes` to prevent double-offset shifts.
 * - Rejects impossible calendar dates, invalid times, pre-2000 dates, and future dates > +24h.
 */
export function normalizeInBodyDateString(
  raw: string,
  nowMs = Date.now(),
  timezoneOffsetMinutes = 0,
): string | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;

  const offsetMs = Number.isFinite(timezoneOffsetMinutes) ? timezoneOffsetMinutes * 60_000 : 0;

  const enMatch = INBODY_270_EN_RE.exec(trimmed);
  if (enMatch) {
    const year = Number(enMatch[1]);
    const month = Number(enMatch[2]);
    const day = Number(enMatch[3]);
    const hour = Number(enMatch[4]);
    const minute = Number(enMatch[5]);
    const second = enMatch[6] ? Number(enMatch[6]) : 0;
    if (!isRealCalendarDateTime(year, month, day, hour, minute, second)) return null;
    const epochMs = Date.UTC(year, month - 1, day, hour, minute, second, 0) + offsetMs;
    return isWithinAllowedRange(epochMs, nowMs) ? new Date(epochMs).toISOString() : null;
  }

  const viMatch = INBODY_270S_VI_RE.exec(trimmed);
  if (viMatch) {
    const day = Number(viMatch[1]);
    const month = Number(viMatch[2]);
    const year = Number(viMatch[3]);
    const hour = Number(viMatch[4] ?? viMatch[5]);
    const minute = Number(viMatch[6]);
    const second = viMatch[7] ? Number(viMatch[7]) : 0;
    if (!isRealCalendarDateTime(year, month, day, hour, minute, second)) return null;
    const epochMs = Date.UTC(year, month - 1, day, hour, minute, second, 0) + offsetMs;
    return isWithinAllowedRange(epochMs, nowMs) ? new Date(epochMs).toISOString() : null;
  }

  const isoDateMatch = ISO_DATE_ONLY_RE.exec(trimmed);
  if (isoDateMatch) {
    const year = Number(isoDateMatch[1]);
    const month = Number(isoDateMatch[2]);
    const day = Number(isoDateMatch[3]);
    if (!isRealCalendarDateTime(year, month, day, 0, 0, 0)) return null;
    const epochMs = Date.UTC(year, month - 1, day, 0, 0, 0, 0);
    return isWithinAllowedRange(epochMs, nowMs) ? new Date(epochMs).toISOString() : null;
  }

  const isoDatetimeMatch = ISO_DATETIME_RE.exec(trimmed);
  if (isoDatetimeMatch) {
    const year = Number(isoDatetimeMatch[1]);
    const month = Number(isoDatetimeMatch[2]);
    const day = Number(isoDatetimeMatch[3]);
    const hour = Number(isoDatetimeMatch[4]);
    const minute = Number(isoDatetimeMatch[5]);
    const second = isoDatetimeMatch[6] ? Number(isoDatetimeMatch[6]) : 0;
    if (!isRealCalendarDateTime(year, month, day, hour, minute, second)) return null;
    const epochMs = Date.parse(trimmed);
    return isWithinAllowedRange(epochMs, nowMs) ? new Date(epochMs).toISOString() : null;
  }

  return null;
}

/**
 * Parses either a printed InBody 270 / 270S date string or ISO 8601 string into UTC epoch ms.
 */
export function parseInBodyMeasuredAtMs(
  raw: string,
  nowMs = Date.now(),
  timezoneOffsetMinutes = 0,
): number | null {
  const iso = normalizeInBodyDateString(raw, nowMs, timezoneOffsetMinutes);
  if (iso === null) return null;
  return Date.parse(iso);
}

// ---------------------------------------------------------------------------- Metric Schemas
const inbodyIsoMeasuredAtSchema = z
  .string()
  .trim()
  .refine(
    (val) =>
      (ISO_DATE_ONLY_RE.test(val) || ISO_DATETIME_RE.test(val)) &&
      normalizeInBodyDateString(val) !== null,
    'measuredAt must be a valid ISO 8601 date between 2000-01-01 and now + 24h',
  );

const weightKgSchema = z.number().finite().min(20).max(300);
const skeletalMuscleMassKgSchema = z.number().finite().min(5).max(120).nullable();
const bodyFatPercentageSchema = z.number().finite().min(2).max(70).nullable();
const bodyFatMassKgSchema = z.number().finite().min(1).max(200).nullable();
const visceralFatLevelSchema = z.number().int().min(1).max(30).nullable();
const bmrKcalSchema = z.number().int().min(500).max(5000).nullable();
const inbodyScoreSchema = z.number().int().min(0).max(100).nullable();
const bmiSchema = z.number().finite().min(10).max(80).nullable();
const waistHipRatioSchema = z.number().finite().min(0.5).max(1.5).nullable();
const recommendedCalorieKcalSchema = z.number().int().min(800).max(6000).nullable();
const fatControlKgSchema = z.number().finite().min(-150).max(150).nullable();
const muscleControlKgSchema = z.number().finite().min(-50).max(100).nullable();
const deviceModelSchema = z.string().trim().min(1).max(60).nullable();

interface PhysiologicalMassCandidate {
  weightKg: number | null;
  skeletalMuscleMassKg: number | null;
  bodyFatMassKg: number | null;
}

function applyPhysiologicalCrossChecks(
  data: PhysiologicalMassCandidate,
  ctx: z.RefinementCtx,
): void {
  if (data.weightKg === null) return;

  if (data.bodyFatMassKg !== null && data.bodyFatMassKg >= data.weightKg) {
    ctx.addIssue({
      code: 'custom',
      path: ['bodyFatMassKg'],
      message: 'Body fat mass must be strictly less than total weight',
    });
  }

  if (data.skeletalMuscleMassKg !== null && data.skeletalMuscleMassKg >= data.weightKg) {
    ctx.addIssue({
      code: 'custom',
      path: ['skeletalMuscleMassKg'],
      message: 'Skeletal muscle mass must be strictly less than total weight',
    });
  }

  if (
    data.skeletalMuscleMassKg !== null &&
    data.bodyFatMassKg !== null &&
    data.skeletalMuscleMassKg + data.bodyFatMassKg > data.weightKg
  ) {
    ctx.addIssue({
      code: 'custom',
      path: ['skeletalMuscleMassKg'],
      message: 'Sum of skeletal muscle mass and body fat mass cannot exceed total weight',
    });
  }
}

const inbodyExtractionMetricsShape = {
  measuredAt: inbodyIsoMeasuredAtSchema.nullable(),
  weightKg: weightKgSchema.nullable(),
  skeletalMuscleMassKg: skeletalMuscleMassKgSchema,
  bodyFatPercentage: bodyFatPercentageSchema,
  bodyFatMassKg: bodyFatMassKgSchema,
  visceralFatLevel: visceralFatLevelSchema,
  bmrKcal: bmrKcalSchema,
  inbodyScore: inbodyScoreSchema,
  bmi: bmiSchema,
  waistHipRatio: waistHipRatioSchema,
  recommendedCalorieKcal: recommendedCalorieKcalSchema,
  fatControlKg: fatControlKgSchema,
  muscleControlKg: muscleControlKgSchema,
  deviceModel: deviceModelSchema,
};

export const inbodyExtractionMetricsSchema = z
  .object(inbodyExtractionMetricsShape)
  .superRefine(applyPhysiologicalCrossChecks);

export const inbodyConfidenceMapSchema = z.object({
  measuredAt: inbodyFieldConfidenceSchema,
  weightKg: inbodyFieldConfidenceSchema,
  skeletalMuscleMassKg: inbodyFieldConfidenceSchema,
  bodyFatPercentage: inbodyFieldConfidenceSchema,
  bodyFatMassKg: inbodyFieldConfidenceSchema,
  visceralFatLevel: inbodyFieldConfidenceSchema,
  bmrKcal: inbodyFieldConfidenceSchema,
  inbodyScore: inbodyFieldConfidenceSchema,
  bmi: inbodyFieldConfidenceSchema,
  waistHipRatio: inbodyFieldConfidenceSchema,
  recommendedCalorieKcal: inbodyFieldConfidenceSchema,
  fatControlKg: inbodyFieldConfidenceSchema,
  muscleControlKg: inbodyFieldConfidenceSchema,
  deviceModel: inbodyFieldConfidenceSchema,
});

export const inbodyExtractionSchema = z.object({
  metrics: inbodyExtractionMetricsSchema,
  confidence: inbodyConfidenceMapSchema,
  warnings: z.array(z.string()).default([]),
});

export const InBodyExtractionSchema = inbodyExtractionSchema;
export type InBodyExtractionMetrics = z.infer<typeof inbodyExtractionMetricsSchema>;
export type InBodyConfidenceMap = z.infer<typeof inbodyConfidenceMapSchema>;
export type InBodyExtractionDto = z.infer<typeof inbodyExtractionSchema>;

const inbodyRecordFieldsShape = {
  measuredAt: inbodyIsoMeasuredAtSchema,
  weightKg: weightKgSchema,
  skeletalMuscleMassKg: skeletalMuscleMassKgSchema,
  bodyFatPercentage: bodyFatPercentageSchema,
  bodyFatMassKg: bodyFatMassKgSchema,
  visceralFatLevel: visceralFatLevelSchema,
  bmrKcal: bmrKcalSchema,
  inbodyScore: inbodyScoreSchema,
  bmi: bmiSchema,
  waistHipRatio: waistHipRatioSchema,
  recommendedCalorieKcal: recommendedCalorieKcalSchema,
  fatControlKg: fatControlKgSchema,
  muscleControlKg: muscleControlKgSchema,
  deviceModel: deviceModelSchema,
};

export const inbodyRecordInputSchema = z
  .object(inbodyRecordFieldsShape)
  .superRefine(applyPhysiologicalCrossChecks);

export const InBodyRecordInputSchema = inbodyRecordInputSchema;
export type InBodyRecordInput = z.infer<typeof inbodyRecordInputSchema>;

export const inbodyRecordSchema = syncableEntitySchema
  .extend(inbodyRecordFieldsShape)
  .superRefine(applyPhysiologicalCrossChecks);

export const InBodyRecordSchema = inbodyRecordSchema;
export type InBodyRecordDto = z.infer<typeof inbodyRecordSchema>;

// ---------------------------------------------------------------------------- Crash-Safe Review Draft (Spec 003 v2 FN-05.4)
export const INBODY_REVIEW_DRAFT_STORAGE_KEY = 'brofit:inbody-review-draft:v2' as const;

export const inbodyReviewFormValuesSchema = z.object({
  measuredAt: z.string(),
  weight: z.string(),
  skeletalMuscleMass: z.string(),
  bodyFatPercentage: z.string(),
  bodyFatMass: z.string(),
  visceralFatLevel: z.string(),
  bmrKcal: z.string(),
  inbodyScore: z.string(),
  bmi: z.string(),
  waistHipRatio: z.string(),
  recommendedCalorieKcal: z.string(),
  fatControl: z.string(),
  muscleControl: z.string(),
  deviceModel: z.string(),
});

export const inbodyReviewDraftSchema = z.object({
  formValues: inbodyReviewFormValuesSchema,
  confidence: inbodyConfidenceMapSchema.nullable().optional().default(null),
  warnings: z.array(z.string()).default([]),
  editingRecordId: z.string().nullable().default(null),
  updatedAtMs: z.number().int().nonnegative(),
});

export const InBodyReviewDraftSchema = inbodyReviewDraftSchema;
export type InBodyReviewDraft = z.infer<typeof inbodyReviewDraftSchema>;
