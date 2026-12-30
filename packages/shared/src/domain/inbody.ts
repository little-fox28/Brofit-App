import {
  INBODY_METRIC_KEYS,
  inbodyRecordInputSchema,
  normalizeInBodyDateString,
  parseInBodyMeasuredAtMs,
  type InBodyConfidenceMap,
  type InBodyExtractionMetrics,
  type InBodyMetricKey,
  type InBodyRecordInput,
} from '../schemas/inbody';
import type { WeightUnit } from '../schemas/preferences';
import { KG_TO_LBS } from './units';
import { roundTo } from './volume';

export { normalizeInBodyDateString, parseInBodyMeasuredAtMs };

// ---------------------------------------------------------------------------- Profile Weight Sync
export interface InBodyWeightSyncInput {
  incomingMeasuredAtMs: number;
  latestRecordedMeasuredAtMs: number | null;
  profileWeightUpdatedAtMs: number | null;
}

/**
 * Determines whether a newly saved InBody record should update Profile's `currentWeightKg`.
 * Compares against both the latest recorded InBody scan and the Profile's dedicated
 * `weightUpdatedAt` timestamp (unaffected by unrelated edits like displayName/equipment).
 */
export function shouldSyncInBodyWeightToProfile(input: InBodyWeightSyncInput): boolean {
  const latestKnownMs = Math.max(
    input.latestRecordedMeasuredAtMs ?? 0,
    input.profileWeightUpdatedAtMs ?? 0,
  );
  return input.incomingMeasuredAtMs >= latestKnownMs;
}

export interface ProfileWeightSyncPatch {
  currentWeightKg: number;
  weightUpdatedAt: number;
}

export interface BuildProfileWeightSyncPatchInput extends InBodyWeightSyncInput {
  weightKg: number;
}

export function buildProfileWeightSyncPatch(
  input: BuildProfileWeightSyncPatchInput,
): ProfileWeightSyncPatch | null {
  if (!shouldSyncInBodyWeightToProfile(input)) {
    return null;
  }
  return {
    currentWeightKg: input.weightKg,
    weightUpdatedAt: input.incomingMeasuredAtMs,
  };
}

// ---------------------------------------------------------------------------- Duplicate-Scan Detection (Spec 003 v2 FN-05.2, AC-5)
export const DEFAULT_INBODY_DUPLICATE_TIME_TOLERANCE_MS = 60_000;
export const DEFAULT_INBODY_DUPLICATE_WEIGHT_TOLERANCE_KG = 0.1;
const WEIGHT_COMPARISON_EPSILON_KG = 1e-6;

export interface ExistingInBodyRecordSummary {
  readonly id: string;
  readonly measuredAtMs: number;
  readonly weightKg: number;
  readonly deletedAt: number | null;
}

export interface DuplicateInBodyCheckInput<
  TRecord extends ExistingInBodyRecordSummary = ExistingInBodyRecordSummary,
> {
  readonly incomingMeasuredAtMs: number;
  readonly incomingWeightKg: number;
  readonly existingRecords: readonly TRecord[];
  readonly timeToleranceMs?: number;
  readonly weightToleranceKg?: number;
}

/**
 * Detects an active (non-soft-deleted) InBody record within `±60s` of `incomingMeasuredAtMs`
 * AND `±0.1 kg` of `incomingWeightKg` (inclusive, with IEEE-754 float epsilon guard).
 * When multiple active records match, returns the one closest in timestamp.
 */
export function findDuplicateInBodyRecord<
  TRecord extends ExistingInBodyRecordSummary = ExistingInBodyRecordSummary,
>(input: DuplicateInBodyCheckInput<TRecord>): TRecord | null {
  const timeToleranceMs = input.timeToleranceMs ?? DEFAULT_INBODY_DUPLICATE_TIME_TOLERANCE_MS;
  const weightToleranceKg =
    input.weightToleranceKg ?? DEFAULT_INBODY_DUPLICATE_WEIGHT_TOLERANCE_KG;

  let bestMatch: TRecord | null = null;
  let bestTimeDiffMs = Number.POSITIVE_INFINITY;
  let bestWeightDiffKg = Number.POSITIVE_INFINITY;

  for (const record of input.existingRecords) {
    if (record.deletedAt !== null && record.deletedAt !== undefined) {
      continue;
    }

    const timeDiffMs = Math.abs(record.measuredAtMs - input.incomingMeasuredAtMs);
    const weightDiffKg = Math.abs(record.weightKg - input.incomingWeightKg);

    if (
      timeDiffMs <= timeToleranceMs &&
      weightDiffKg <= weightToleranceKg + WEIGHT_COMPARISON_EPSILON_KG
    ) {
      if (
        timeDiffMs < bestTimeDiffMs ||
        (timeDiffMs === bestTimeDiffMs && weightDiffKg < bestWeightDiffKg)
      ) {
        bestMatch = record;
        bestTimeDiffMs = timeDiffMs;
        bestWeightDiffKg = weightDiffKg;
      }
    }
  }

  return bestMatch;
}

export const detectDuplicateInBodyRecord = findDuplicateInBodyRecord;

// ---------------------------------------------------------------------------- History Edit & Soft-Delete Reconciliation (Spec 003 v2 FN-01.2, AC-6)
export interface ReconcileInBodyRecordCandidate {
  readonly id: string;
  readonly measuredAtMs: number;
  readonly weightKg: number;
  readonly deletedAt?: number | null;
}

export interface ReconcileProfileWeightInput {
  readonly profileCurrentWeightKg: number | null;
  readonly profileWeightUpdatedAtMs: number | null;
  readonly remainingRecords: readonly ReconcileInBodyRecordCandidate[];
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

/**
 * Deterministically reconciles `user_profiles.currentWeightKg` and `weightUpdatedAt`
 * after editing or soft-deleting an InBody history record:
 * - Never wipes Profile weight to `null` when 0 active InBody records remain (`preserve_manual`).
 * - Rolls back or updates Profile to the newest active InBody record unless a newer manual
 *   Profile weight exists after both the affected record and all remaining active scans.
 */
export function reconcileProfileWeightAfterInBodyMutation(
  input: ReconcileProfileWeightInput,
): ProfileWeightReconciliationResult {
  const activeRecords = input.remainingRecords.filter(
    (record) => record.deletedAt === null || record.deletedAt === undefined,
  );

  const firstActive = activeRecords[0];
  if (!firstActive) {
    return { action: 'preserve_manual' };
  }

  let newestActive = firstActive;
  for (let i = 1; i < activeRecords.length; i += 1) {
    const candidate = activeRecords[i];
    if (candidate && candidate.measuredAtMs > newestActive.measuredAtMs) {
      newestActive = candidate;
    }
  }

  if (
    input.profileWeightUpdatedAtMs === null ||
    input.profileWeightUpdatedAtMs <= input.affectedRecordPreviousMeasuredAtMs ||
    newestActive.measuredAtMs >= input.profileWeightUpdatedAtMs
  ) {
    return {
      action: 'update_profile',
      currentWeightKg: newestActive.weightKg,
      weightUpdatedAt: newestActive.measuredAtMs,
    };
  }

  return { action: 'preserve_manual' };
}

export const computeProfileWeightReconciliation = reconcileProfileWeightAfterInBodyMutation;

// ---------------------------------------------------------------------------- Image Resize (90° Rotated Safe)
export interface InBodyResizeInput {
  width: number;
  height: number;
  maxDimension?: number;
}

export type InBodyResizeTarget = { width: number } | { height: number } | null;

/**
 * Computes longest-edge resize target for `expo-image-manipulator`.
 * Preserves sharp resolution for both portrait and 90°-rotated landscape sheets and never upscales.
 */
export function computeInBodyResizeTarget(input: InBodyResizeInput): InBodyResizeTarget {
  const maxDimension = input.maxDimension ?? 1280;
  if (input.width <= maxDimension && input.height <= maxDimension) {
    return null;
  }
  if (input.width >= input.height) {
    return { width: maxDimension };
  }
  return { height: maxDimension };
}

// ---------------------------------------------------------------------------- Offline & Extraction Workflow
export type InBodyScanAvailability =
  | { mode: 'ai_scan' }
  | { mode: 'manual_fallback'; reason: 'OFFLINE' };

export function resolveInBodyScanAvailability(input: {
  isOnline: boolean;
}): InBodyScanAvailability {
  if (!input.isOnline) {
    return { mode: 'manual_fallback', reason: 'OFFLINE' };
  }
  return { mode: 'ai_scan' };
}

const REQUIRED_SAVE_KEYS: readonly InBodyMetricKey[] = ['measuredAt', 'weightKg'];

export type InBodyExtractionEvaluation =
  | { status: 'invalid_image'; errorCode: 'INVALID_INBODY_IMAGE' }
  | {
      status: 'ready' | 'partial';
      highlightedFields: InBodyMetricKey[];
      missingRequiredFields: InBodyMetricKey[];
      canSaveDirectly: boolean;
    };

/**
 * Evaluates a Pure-OCR extraction for the human-in-the-loop Review screen:
 * - All 14 fields `null` → `invalid_image` (`INVALID_INBODY_IMAGE`).
 * - Any `null` or `'low'`-confidence field → added to `highlightedFields`.
 * - Only `measuredAt` and `weightKg` are strictly required to save (`canSaveDirectly`).
 */
export interface InBodyExtractionLike {
  readonly metrics: Readonly<InBodyExtractionMetrics>;
  readonly confidence: Readonly<InBodyConfidenceMap>;
  readonly warnings?: readonly string[];
}

export function evaluateInBodyExtraction(
  extraction: InBodyExtractionLike,
): InBodyExtractionEvaluation {
  const hasAnyValue = INBODY_METRIC_KEYS.some((key) => extraction.metrics[key] !== null);
  if (!hasAnyValue) {
    return { status: 'invalid_image', errorCode: 'INVALID_INBODY_IMAGE' };
  }

  const missingRequiredFields: InBodyMetricKey[] = [];
  for (const key of REQUIRED_SAVE_KEYS) {
    if (extraction.metrics[key] === null) {
      missingRequiredFields.push(key);
    }
  }

  const highlightedFields: InBodyMetricKey[] = [];
  for (const key of INBODY_METRIC_KEYS) {
    if (extraction.metrics[key] === null || extraction.confidence[key] === 'low') {
      highlightedFields.push(key);
    }
  }

  const canSaveDirectly = missingRequiredFields.length === 0;
  const status =
    highlightedFields.length === 0 && missingRequiredFields.length === 0 ? 'ready' : 'partial';

  return {
    status,
    highlightedFields,
    missingRequiredFields,
    canSaveDirectly,
  };
}

// ---------------------------------------------------------------------------- Error Mapping (Pure OCR — Spec 003 v2 FN-03.3, AC-9)
export type InBodyScanErrorCode =
  | 'INVALID_INBODY_IMAGE'
  | 'OCR_TIMEOUT'
  | 'CANCELLED'
  | 'OFFLINE'
  | 'OCR_UNAVAILABLE';

export interface MappedInBodyScanError {
  code: InBodyScanErrorCode;
  allowRetake: boolean;
  allowManualEntry: boolean;
}

function readErrorCode(error: unknown): string | null {
  if (typeof error === 'object' && error !== null) {
    const rec = error as Record<string, unknown>;
    if (typeof rec.code === 'string') return rec.code;
    if (typeof rec.response === 'object' && rec.response !== null) {
      const inner = rec.response as Record<string, unknown>;
      if (typeof inner.code === 'string') return inner.code;
    }
  }
  return null;
}

function readErrorName(error: unknown): string | null {
  if (error instanceof Error) return error.name;
  if (typeof error === 'object' && error !== null && 'name' in error) {
    const name = (error as { name?: unknown }).name;
    return typeof name === 'string' ? name : null;
  }
  return null;
}

export function mapInBodyScanError(error: unknown): MappedInBodyScanError {
  const name = readErrorName(error);
  const code = readErrorCode(error);

  if (name === 'AbortError' || code === 'CANCELLED') {
    return { code: 'CANCELLED', allowRetake: false, allowManualEntry: false };
  }

  if (code === 'INVALID_INBODY_IMAGE') {
    return { code: 'INVALID_INBODY_IMAGE', allowRetake: true, allowManualEntry: true };
  }

  if (name === 'TimeoutError' || code === 'OCR_TIMEOUT' || code === 'AI_TIMEOUT') {
    return { code: 'OCR_TIMEOUT', allowRetake: true, allowManualEntry: true };
  }

  if (code === 'OFFLINE') {
    return { code: 'OFFLINE', allowRetake: false, allowManualEntry: true };
  }

  return { code: 'OCR_UNAVAILABLE', allowRetake: true, allowManualEntry: true };
}

// ---------------------------------------------------------------------------- Review Form Unit Conversion & Typed Validation (Spec 003 v2 FN-04.3, AC-7)
export interface InBodyReviewFormValues {
  measuredAt: string;
  weight: string;
  skeletalMuscleMass: string;
  bodyFatPercentage: string;
  bodyFatMass: string;
  visceralFatLevel: string;
  bmrKcal: string;
  inbodyScore: string;
  bmi: string;
  waistHipRatio: string;
  recommendedCalorieKcal: string;
  fatControl: string;
  muscleControl: string;
  deviceModel: string;
}

function normalizeZero(value: number): number {
  return Object.is(value, -0) ? 0 : value;
}

function signedKgToLbs(kg: number): number {
  if (!Number.isFinite(kg)) return 0;
  return normalizeZero(Math.sign(kg) * roundTo(Math.abs(kg) * KG_TO_LBS, 1));
}

function signedLbsToKg(lbs: number): number {
  if (!Number.isFinite(lbs)) return 0;
  return normalizeZero(Math.sign(lbs) * roundTo(Math.abs(lbs) / KG_TO_LBS, 4));
}

function formatMassInput(valueKg: number | null, weightUnit: WeightUnit): string {
  if (valueKg === null || !Number.isFinite(valueKg)) return '';
  if (weightUnit === 'lbs') {
    return String(signedKgToLbs(valueKg));
  }
  return String(normalizeZero(roundTo(valueKg, 2)));
}

function formatPlainNumber(value: number | null, decimals: number): string {
  if (value === null || !Number.isFinite(value)) return '';
  return String(normalizeZero(roundTo(value, decimals)));
}

export function convertInBodyMetricsToDisplay(
  metrics: InBodyExtractionMetrics,
  weightUnit: WeightUnit,
): InBodyReviewFormValues {
  return {
    measuredAt: metrics.measuredAt ?? '',
    weight: formatMassInput(metrics.weightKg, weightUnit),
    skeletalMuscleMass: formatMassInput(metrics.skeletalMuscleMassKg, weightUnit),
    bodyFatPercentage: formatPlainNumber(metrics.bodyFatPercentage, 1),
    bodyFatMass: formatMassInput(metrics.bodyFatMassKg, weightUnit),
    visceralFatLevel: formatPlainNumber(metrics.visceralFatLevel, 0),
    bmrKcal: formatPlainNumber(metrics.bmrKcal, 0),
    inbodyScore: formatPlainNumber(metrics.inbodyScore, 0),
    bmi: formatPlainNumber(metrics.bmi, 1),
    waistHipRatio: formatPlainNumber(metrics.waistHipRatio, 2),
    recommendedCalorieKcal: formatPlainNumber(metrics.recommendedCalorieKcal, 0),
    fatControl: formatMassInput(metrics.fatControlKg, weightUnit),
    muscleControl: formatMassInput(metrics.muscleControlKg, weightUnit),
    deviceModel: metrics.deviceModel ?? '',
  };
}

type NumericParseResult = { ok: true; value: number | null } | { ok: false };

function parseSignedDecimalInput(raw: string): NumericParseResult {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { ok: true, value: null };
  }
  const normalized = trimmed.replace(/[\u2212\u2013\u2014]/g, '-').replace(',', '.');
  if (!/^[+-]?\d+(\.\d+)?$/.test(normalized)) {
    return { ok: false };
  }
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) {
    return { ok: false };
  }
  return { ok: true, value: normalizeZero(parsed) };
}

function toCanonicalMassKg(value: number | null, weightUnit: WeightUnit): number | null {
  if (value === null) return null;
  return weightUnit === 'lbs' ? signedLbsToKg(value) : normalizeZero(roundTo(value, 4));
}

export type InBodyReviewValidationErrorCode =
  | 'INVALID_DATE'
  | 'WEIGHT_REQUIRED'
  | 'INVALID_NUMBER'
  | 'BOUNDS_EXCEEDED'
  | 'PHYSIOLOGICAL_MISMATCH';

export type ParseInBodyReviewFormResult =
  | { ok: true; data: InBodyRecordInput }
  | { ok: false; errorCode: InBodyReviewValidationErrorCode; error: string };

/**
 * Parses Review form string inputs (supporting Vietnamese comma decimals like `74,2` / `-5,4`,
 * Unicode minus signs, signed `lbs` ↔ `kg` conversion, and local wall-clock timezone offsets)
 * and validates against `inbodyRecordInputSchema` with typed localization error codes.
 */
export function parseInBodyReviewFormToMetric(
  form: InBodyReviewFormValues,
  weightUnit: WeightUnit,
  nowMs = Date.now(),
  timezoneOffsetMinutes = 0,
): ParseInBodyReviewFormResult {
  const normalizedMeasuredAt = normalizeInBodyDateString(
    form.measuredAt,
    nowMs,
    timezoneOffsetMinutes,
  );
  if (normalizedMeasuredAt === null) {
    return {
      ok: false,
      errorCode: 'INVALID_DATE',
      error: 'Invalid or missing measuredAt date',
    };
  }

  const weight = parseSignedDecimalInput(form.weight);
  const smm = parseSignedDecimalInput(form.skeletalMuscleMass);
  const pbf = parseSignedDecimalInput(form.bodyFatPercentage);
  const bfm = parseSignedDecimalInput(form.bodyFatMass);
  const visceral = parseSignedDecimalInput(form.visceralFatLevel);
  const bmr = parseSignedDecimalInput(form.bmrKcal);
  const score = parseSignedDecimalInput(form.inbodyScore);
  const bmi = parseSignedDecimalInput(form.bmi);
  const whr = parseSignedDecimalInput(form.waistHipRatio);
  const recCal = parseSignedDecimalInput(form.recommendedCalorieKcal);
  const fatCtrl = parseSignedDecimalInput(form.fatControl);
  const muscleCtrl = parseSignedDecimalInput(form.muscleControl);

  if (
    !weight.ok ||
    !smm.ok ||
    !pbf.ok ||
    !bfm.ok ||
    !visceral.ok ||
    !bmr.ok ||
    !score.ok ||
    !bmi.ok ||
    !whr.ok ||
    !recCal.ok ||
    !fatCtrl.ok ||
    !muscleCtrl.ok
  ) {
    return {
      ok: false,
      errorCode: 'INVALID_NUMBER',
      error: 'One or more numeric fields contain invalid values',
    };
  }

  if (weight.value === null) {
    return {
      ok: false,
      errorCode: 'WEIGHT_REQUIRED',
      error: 'Weight is required',
    };
  }

  const trimmedDevice = form.deviceModel.trim();
  const candidate = {
    measuredAt: normalizedMeasuredAt,
    weightKg: toCanonicalMassKg(weight.value, weightUnit),
    skeletalMuscleMassKg: toCanonicalMassKg(smm.value, weightUnit),
    bodyFatPercentage: pbf.value,
    bodyFatMassKg: toCanonicalMassKg(bfm.value, weightUnit),
    visceralFatLevel: visceral.value,
    bmrKcal: bmr.value,
    inbodyScore: score.value,
    bmi: bmi.value,
    waistHipRatio: whr.value,
    recommendedCalorieKcal: recCal.value,
    fatControlKg: toCanonicalMassKg(fatCtrl.value, weightUnit),
    muscleControlKg: toCanonicalMassKg(muscleCtrl.value, weightUnit),
    deviceModel: trimmedDevice.length > 0 ? trimmedDevice : null,
  };

  const validated = inbodyRecordInputSchema.safeParse(candidate);
  if (!validated.success) {
    const first = validated.error.issues[0];
    const hasDateIssue = validated.error.issues.some((issue) => issue.path[0] === 'measuredAt');
    if (hasDateIssue) {
      return {
        ok: false,
        errorCode: 'INVALID_DATE',
        error: first?.message ?? 'Invalid or missing measuredAt date',
      };
    }

    const hasPhysiologicalMismatch = validated.error.issues.some(
      (issue) =>
        issue.code === 'custom' &&
        (issue.path[0] === 'bodyFatMassKg' || issue.path[0] === 'skeletalMuscleMassKg'),
    );

    return {
      ok: false,
      errorCode: hasPhysiologicalMismatch ? 'PHYSIOLOGICAL_MISMATCH' : 'BOUNDS_EXCEEDED',
      error: first?.message ?? 'Invalid InBody metrics',
    };
  }

  return { ok: true, data: validated.data };
}
