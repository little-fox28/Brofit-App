import {
  INBODY_CONFIDENCE_LEVELS,
  INBODY_METRIC_KEYS,
  type InBodyConfidenceMap,
  type InBodyExtractionDto,
  type InBodyExtractionMetrics,
  type InBodyFieldConfidence,
  type InBodyMetricKey,
  type InBodyScanRequest,
} from '@brofit/shared';
import {
  InBodyVisionTimeoutError,
  InBodyVisionUnavailableError,
  type InBodyVisionProvider,
  type VisionExtractionResult,
} from '../inbody-vision.port.js';

const DEFAULT_TIMEOUT_MS = 25_000;
const CONFIDENCE_SET: ReadonlySet<string> = new Set(INBODY_CONFIDENCE_LEVELS);

/**
 * Abstract Template Method base class for all InBody Vision LLM adapters (Gemini, Ollama,
 * LM Studio, vLLM, etc.).
 *
 * Centralizes bilingual prompt engineering, 14-field JSON schema definition, timeout handling,
 * markdown fence stripping, and defensive JSON parsing so concrete subclasses only implement
 * `assertConfigured()` and `callModel()`.
 */
export abstract class BaseInBodyVisionAdapter implements InBodyVisionProvider {
  protected abstract readonly providerName: string;
  protected readonly timeoutMs: number;

  constructor(timeoutMs = DEFAULT_TIMEOUT_MS) {
    this.timeoutMs = timeoutMs;
  }

  protected abstract assertConfigured(): void;

  protected abstract callModel(request: InBodyScanRequest, signal: AbortSignal): Promise<string>;

  public async extractFromImage(request: InBodyScanRequest): Promise<VisionExtractionResult> {
    this.assertConfigured();
    const signal = AbortSignal.timeout(this.timeoutMs);

    try {
      const rawText = await this.callModel(request, signal);
      return this.parseRawResponse(rawText);
    } catch (error: unknown) {
      if (
        error instanceof InBodyVisionTimeoutError ||
        error instanceof InBodyVisionUnavailableError
      ) {
        throw error;
      }

      if (this.isTimeoutError(error, signal)) {
        throw new InBodyVisionTimeoutError(
          `${this.providerName} timed out after ${this.timeoutMs}ms`,
          { cause: error },
        );
      }

      const detail = error instanceof Error ? error.message : 'Unknown upstream failure';
      throw new InBodyVisionUnavailableError(
        `${this.providerName} extraction failed: ${detail}`,
        { cause: error },
      );
    }
  }

  protected buildSystemPrompt(): string {
    return [
      'You are a high-precision medical & fitness OCR extraction engine specialized in InBody body composition result sheets, including English "InBody 270" and Vietnamese "InBody 270S" sheets.',
      'Your task is to inspect the provided image and return ONLY a single valid JSON object matching the required schema (no markdown fences, no commentary).',
      '',
      'Rules:',
      '1. Sheet Validation: If the image is NOT an InBody body composition sheet or is completely unreadable, return {"isValidInBodySheet": false, "reason": "<brief explanation>"}.',
      '2. Rotation Handling: Photos may be rotated 90° or 270° sideways. Read them accurately regardless of orientation and include a brief note in "warnings" if the photo was rotated.',
      '3. Bilingual Labels (Extract all 14 metrics — 8 core + 6 extended):',
      '   - measuredAt: Test Date / Time (e.g. "2026.11.28. 21:03" on InBody 270 or "24. 12. 2025 07:42" on InBody 270S). Prefer ISO 8601 UTC ("YYYY-MM-DDTHH:mm:ss.sssZ") or preserve the exact printed timestamp.',
      '   - weightKg: Weight / Cân nặng (kg).',
      '   - skeletalMuscleMassKg: SMM / Skeletal Muscle Mass / Khối lượng cơ xương (kg).',
      '   - bodyFatPercentage: PBF / Percent Body Fat / Phần trăm mỡ cơ thể (%).',
      '   - bodyFatMassKg: BFM / Body Fat Mass / Khối lượng mỡ cơ thể (kg).',
      '   - visceralFatLevel: Visceral Fat Level / Cấp độ mỡ nội tạng (integer).',
      '   - bmrKcal: Basal Metabolic Rate / Tỷ lệ trao đổi chất cơ bản (integer kcal).',
      '   - inbodyScore: InBody Score / Điểm InBody (integer 0-100).',
      '   - bmi: BMI / Chỉ số khối cơ thể (kg/m²).',
      '   - waistHipRatio: WHR / Waist-Hip Ratio / Tỷ lệ eo-hông.',
      '   - recommendedCalorieKcal: Recommended calorie intake / Lượng calo khuyến nghị (integer kcal).',
      '   - fatControlKg: Fat Control / Kiểm soát mỡ (signed kg; keep minus/plus sign e.g. -5.4, 0, +2.1).',
      '   - muscleControlKg: Muscle Control / Kiểm soát cơ (signed kg; keep minus/plus sign e.g. +4.2, 0).',
      '   - deviceModel: Printed InBody model name (e.g. "InBody 270", "InBody 270S").',
      '4. Decimals & Unit Normalization: Convert Vietnamese comma decimals (e.g. "74,2", "-5,4") to standard JSON numbers (74.2, -5.4). If mass values are printed in imperial pounds (lbs), convert all mass fields (including signed fatControlKg and muscleControlKg) to kilograms (1 lb = 0.45359237 kg) and add a note to "warnings".',
      '5. Zero Hallucination: If any field is missing, obscured, cropped, or blurry, set its value to null and its confidence to "low". Never guess or fabricate numbers.',
      '6. Confidence: Provide a confidence rating ("high" | "medium" | "low") for every single one of the 14 metric keys.',
    ].join('\n');
  }

  protected buildJsonSchema(): Record<string, unknown> {
    const confidenceProperty = {
      type: 'string',
      enum: [...INBODY_CONFIDENCE_LEVELS],
    };

    const confidenceProperties: Record<string, unknown> = {};
    for (const key of INBODY_METRIC_KEYS) {
      confidenceProperties[key] = confidenceProperty;
    }

    return {
      type: 'object',
      properties: {
        isValidInBodySheet: { type: 'boolean' },
        reason: { type: 'string', nullable: true },
        extraction: {
          type: 'object',
          nullable: true,
          properties: {
            metrics: {
              type: 'object',
              properties: {
                measuredAt: { type: 'string', nullable: true },
                weightKg: { type: 'number', nullable: true },
                skeletalMuscleMassKg: { type: 'number', nullable: true },
                bodyFatPercentage: { type: 'number', nullable: true },
                bodyFatMassKg: { type: 'number', nullable: true },
                visceralFatLevel: { type: 'integer', nullable: true },
                bmrKcal: { type: 'integer', nullable: true },
                inbodyScore: { type: 'integer', nullable: true },
                bmi: { type: 'number', nullable: true },
                waistHipRatio: { type: 'number', nullable: true },
                recommendedCalorieKcal: { type: 'integer', nullable: true },
                fatControlKg: { type: 'number', nullable: true },
                muscleControlKg: { type: 'number', nullable: true },
                deviceModel: { type: 'string', nullable: true },
              },
              required: [...INBODY_METRIC_KEYS],
            },
            confidence: {
              type: 'object',
              properties: confidenceProperties,
              required: [...INBODY_METRIC_KEYS],
            },
            warnings: {
              type: 'array',
              items: { type: 'string' },
            },
          },
          required: ['metrics', 'confidence', 'warnings'],
        },
      },
      required: ['isValidInBodySheet'],
    };
  }

  protected stripMarkdownFences(rawText: string): string {
    const trimmed = rawText.trim();
    const fenceMatch = /^```(?:json)?\s*\r?\n?([\s\S]*?)\r?\n?```$/i.exec(trimmed);
    return fenceMatch?.[1]?.trim() ?? trimmed;
  }

  protected parseRawResponse(rawText: string): VisionExtractionResult {
    const cleaned = this.stripMarkdownFences(rawText);
    let parsed: unknown;
    try {
      parsed = JSON.parse(cleaned);
    } catch (error: unknown) {
      throw new InBodyVisionUnavailableError(
        `${this.providerName} returned non-JSON output`,
        { cause: error },
      );
    }

    if (!this.isRecord(parsed) || typeof parsed.isValidInBodySheet !== 'boolean') {
      throw new InBodyVisionUnavailableError(
        `${this.providerName} response is missing boolean isValidInBodySheet`,
      );
    }

    if (!parsed.isValidInBodySheet) {
      const reason = typeof parsed.reason === 'string' ? parsed.reason : undefined;
      return reason ? { isValidInBodySheet: false, reason } : { isValidInBodySheet: false };
    }

    if (!this.isRecord(parsed.extraction) || !this.isRecord(parsed.extraction.metrics)) {
      throw new InBodyVisionUnavailableError(
        `${this.providerName} response is missing extraction.metrics`,
      );
    }

    const rawMetrics = parsed.extraction.metrics;
    const rawConfidence = this.isRecord(parsed.extraction.confidence)
      ? parsed.extraction.confidence
      : {};
    const rawWarnings = Array.isArray(parsed.extraction.warnings)
      ? parsed.extraction.warnings.filter((item): item is string => typeof item === 'string')
      : [];

    const metrics: InBodyExtractionMetrics = {
      measuredAt: this.readNullableString(rawMetrics.measuredAt),
      weightKg: this.readNullableNumber(rawMetrics.weightKg),
      skeletalMuscleMassKg: this.readNullableNumber(rawMetrics.skeletalMuscleMassKg),
      bodyFatPercentage: this.readNullableNumber(rawMetrics.bodyFatPercentage),
      bodyFatMassKg: this.readNullableNumber(rawMetrics.bodyFatMassKg),
      visceralFatLevel: this.readNullableNumber(rawMetrics.visceralFatLevel),
      bmrKcal: this.readNullableNumber(rawMetrics.bmrKcal),
      inbodyScore: this.readNullableNumber(rawMetrics.inbodyScore),
      bmi: this.readNullableNumber(rawMetrics.bmi),
      waistHipRatio: this.readNullableNumber(rawMetrics.waistHipRatio),
      recommendedCalorieKcal: this.readNullableNumber(rawMetrics.recommendedCalorieKcal),
      fatControlKg: this.readNullableNumber(rawMetrics.fatControlKg),
      muscleControlKg: this.readNullableNumber(rawMetrics.muscleControlKg),
      deviceModel: this.readNullableString(rawMetrics.deviceModel),
    };

    const confidence = this.readConfidenceMap(rawConfidence, metrics);

    const extraction: InBodyExtractionDto = {
      metrics,
      confidence,
      warnings: rawWarnings,
    };

    return {
      isValidInBodySheet: true,
      extraction,
    };
  }

  private isTimeoutError(error: unknown, signal: AbortSignal): boolean {
    if (signal.aborted) {
      return true;
    }
    if (error instanceof Error) {
      return error.name === 'TimeoutError' || error.name === 'AbortError';
    }
    if (this.isRecord(error) && typeof error.name === 'string') {
      return error.name === 'TimeoutError' || error.name === 'AbortError';
    }
    return false;
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }

  private readNullableString(value: unknown): string | null {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }

  private readNullableNumber(value: unknown): number | null {
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value;
    }
    if (typeof value === 'string') {
      const normalized = value.trim().replace(',', '.');
      if (/^[+-]?\d+(\.\d+)?$/.test(normalized)) {
        const parsed = Number(normalized);
        return Number.isFinite(parsed) ? parsed : null;
      }
    }
    return null;
  }

  private readConfidenceMap(
    raw: Record<string, unknown>,
    metrics: InBodyExtractionMetrics,
  ): InBodyConfidenceMap {
    const out = {} as Record<InBodyMetricKey, InBodyFieldConfidence>;
    for (const key of INBODY_METRIC_KEYS) {
      const candidate = raw[key];
      if (typeof candidate === 'string' && CONFIDENCE_SET.has(candidate)) {
        out[key] = candidate as InBodyFieldConfidence;
      } else {
        out[key] = metrics[key] === null ? 'low' : 'medium';
      }
    }
    return out;
  }
}
