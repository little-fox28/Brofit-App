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
 * Evaluates a Vision AI extraction for the human-in-the-loop Review screen:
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

// ---------------------------------------------------------------------------- Error Mapping
export type InBodyScanErrorCode =
  | 'INVALID_INBODY_IMAGE'
  | 'AI_TIMEOUT'
  | 'CANCELLED'
  | 'OFFLINE'
  | 'AI_SERVICE_UNAVAILABLE';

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

  if (name === 'TimeoutError' || code === 'AI_TIMEOUT') {
    return { code: 'AI_TIMEOUT', allowRetake: true, allowManualEntry: true };
  }

  if (code === 'OFFLINE') {
    return { code: 'OFFLINE', allowRetake: false, allowManualEntry: true };
  }

  return { code: 'AI_SERVICE_UNAVAILABLE', allowRetake: true, allowManualEntry: true };
}

// ---------------------------------------------------------------------------- Review Form Unit Conversion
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
  const normalized = trimmed.replace(',', '.');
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

export type ParseInBodyReviewFormResult =
  | { ok: true; data: InBodyRecordInput }
  | { ok: false; error: string };

/**
 * Parses Review form string inputs (supporting Vietnamese comma decimals like `74,2` / `-5,4`
 * and signed `lbs` ↔ `kg` conversion) and validates against `inbodyRecordInputSchema`.
 */
export function parseInBodyReviewFormToMetric(
  form: InBodyReviewFormValues,
  weightUnit: WeightUnit,
  nowMs = Date.now(),
): ParseInBodyReviewFormResult {
  const normalizedMeasuredAt = normalizeInBodyDateString(form.measuredAt, nowMs);
  if (normalizedMeasuredAt === null) {
    return { ok: false, error: 'Invalid or missing measuredAt date' };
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
    return { ok: false, error: 'One or more numeric fields contain invalid values' };
  }

  if (weight.value === null) {
    return { ok: false, error: 'Weight is required' };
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
    return { ok: false, error: first?.message ?? 'Invalid InBody metrics' };
  }

  return { ok: true, data: validated.data };
}
