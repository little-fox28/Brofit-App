import {
  INBODY_CONFIDENCE_LEVELS,
  INBODY_METRIC_KEYS,
  InBodyExtractionSchema,
  evaluateInBodyExtraction,
  normalizeInBodyDateString,
  type InBodyFieldConfidence,
  type InBodyMetricKey,
  type InBodyScanRequest,
} from '@brofit/shared';
import {
  InBodyOcrTimeoutError,
  InBodyOcrUnavailableError,
  type InBodyOcrExtractionResult,
  type InBodyOcrExtractor,
  type LocalOcrExtractorOptions,
  type OcrExtractServiceRequest,
} from '../inbody-ocr.port.js';

const DEFAULT_OCR_SERVICE_URL = 'http://127.0.0.1:8001';
const DEFAULT_OCR_TIMEOUT_MS = 60_000;

const INTEGER_METRIC_KEYS: ReadonlySet<InBodyMetricKey> = new Set<InBodyMetricKey>([
  'visceralFatLevel',
  'bmrKcal',
  'inbodyScore',
  'recommendedCalorieKcal',
]);

const VALID_CONFIDENCE_SET: ReadonlySet<string> = new Set<string>(INBODY_CONFIDENCE_LEVELS);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isAbortOrTimeoutError(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }
  return error.name === 'TimeoutError' || error.name === 'AbortError';
}

function coerceNullableNumber(raw: unknown, roundToInteger: boolean): number | null {
  if (raw === null || raw === undefined) {
    return null;
  }
  let parsed: number;
  if (typeof raw === 'number') {
    parsed = raw;
  } else if (typeof raw === 'string') {
    const trimmed = raw.trim().replace(',', '.');
    if (trimmed.length === 0) {
      return null;
    }
    parsed = Number(trimmed);
  } else {
    return null;
  }

  if (!Number.isFinite(parsed)) {
    return null;
  }
  const normalizedZero = Object.is(parsed, -0) ? 0 : parsed;
  return roundToInteger ? Math.round(normalizedZero) : normalizedZero;
}

function coerceConfidence(raw: unknown, isMetricNull: boolean): InBodyFieldConfidence {
  if (isMetricNull) {
    return 'low';
  }
  if (typeof raw === 'string' && VALID_CONFIDENCE_SET.has(raw)) {
    return raw as InBodyFieldConfidence;
  }
  return 'medium';
}

export class LocalOcrInBodyExtractor implements InBodyOcrExtractor {
  private readonly ocrServiceUrl: string;
  private readonly ocrTimeoutMs: number;
  private readonly fetchOverride: typeof fetch | undefined;

  constructor(options: LocalOcrExtractorOptions = {}) {
    const rawUrl = (options.ocrServiceUrl ?? DEFAULT_OCR_SERVICE_URL).trim();
    this.ocrServiceUrl = (rawUrl.length > 0 ? rawUrl : DEFAULT_OCR_SERVICE_URL).replace(/\/+$/, '');
    this.ocrTimeoutMs = options.ocrTimeoutMs ?? DEFAULT_OCR_TIMEOUT_MS;
    this.fetchOverride = options.fetchFn;
  }

  async extractFromImage(request: InBodyScanRequest): Promise<InBodyOcrExtractionResult> {
    const fetchImpl = this.fetchOverride ?? globalThis.fetch;
    const payload: OcrExtractServiceRequest = {
      imageBase64: request.imageBase64,
      mimeType: request.mimeType,
      ...(request.timezoneOffsetMinutes !== undefined
        ? { timezoneOffsetMinutes: request.timezoneOffsetMinutes }
        : {}),
    };

    let response: Response;
    try {
      response = await fetchImpl(`${this.ocrServiceUrl}/extract`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(this.ocrTimeoutMs),
      });
    } catch (error: unknown) {
      if (error instanceof InBodyOcrTimeoutError || error instanceof InBodyOcrUnavailableError) {
        throw error;
      }
      if (isAbortOrTimeoutError(error)) {
        throw new InBodyOcrTimeoutError('Local OCR extraction request timed out.', {
          cause: error,
        });
      }
      throw new InBodyOcrUnavailableError('Local OCR service is unreachable.', {
        cause: error,
      });
    }

    if (response.status === 408 || response.status === 504) {
      throw new InBodyOcrTimeoutError(
        `Local OCR service timed out with HTTP ${String(response.status)}.`,
      );
    }

    if (!response.ok) {
      throw new InBodyOcrUnavailableError(
        `Local OCR service failed with HTTP ${String(response.status)}.`,
      );
    }

    let rawEnvelope: unknown;
    try {
      rawEnvelope = await response.json();
    } catch (error: unknown) {
      throw new InBodyOcrUnavailableError('Local OCR service returned malformed JSON.', {
        cause: error,
      });
    }

    if (!isPlainRecord(rawEnvelope) || typeof rawEnvelope.isValidInBodySheet !== 'boolean') {
      throw new InBodyOcrUnavailableError(
        'Local OCR service returned an invalid response envelope.',
      );
    }

    if (!rawEnvelope.isValidInBodySheet) {
      const reason = typeof rawEnvelope.reason === 'string' ? rawEnvelope.reason : undefined;
      return reason !== undefined
        ? { isValidInBodySheet: false, reason }
        : { isValidInBodySheet: false };
    }

    if (!isPlainRecord(rawEnvelope.extraction) || !isPlainRecord(rawEnvelope.extraction.metrics)) {
      return {
        isValidInBodySheet: false,
        reason: 'OCR service returned missing extraction metrics.',
      };
    }

    const rawMetrics = rawEnvelope.extraction.metrics;
    const rawConfidence = isPlainRecord(rawEnvelope.extraction.confidence)
      ? rawEnvelope.extraction.confidence
      : {};
    const rawWarnings = Array.isArray(rawEnvelope.extraction.warnings)
      ? rawEnvelope.extraction.warnings.filter((item): item is string => typeof item === 'string')
      : [];

    const normalizedMetrics: Record<string, unknown> = {};
    const normalizedConfidence: Record<string, InBodyFieldConfidence> = {};

    for (const key of INBODY_METRIC_KEYS) {
      const rawValue = rawMetrics[key];
      let coercedValue: string | number | null = null;

      if (key === 'measuredAt') {
        if (typeof rawValue === 'string') {
          coercedValue = normalizeInBodyDateString(rawValue, Date.now(), request.timezoneOffsetMinutes ?? 0);
        }
      } else if (key === 'deviceModel') {
        if (typeof rawValue === 'string') {
          const trimmedModel = rawValue.trim();
          coercedValue = trimmedModel.length > 0 ? trimmedModel : null;
        }
      } else {
        coercedValue = coerceNullableNumber(rawValue, INTEGER_METRIC_KEYS.has(key));
      }

      normalizedMetrics[key] = coercedValue;
      normalizedConfidence[key] = coerceConfidence(rawConfidence[key], coercedValue === null);
    }

    const validated = InBodyExtractionSchema.safeParse({
      metrics: normalizedMetrics,
      confidence: normalizedConfidence,
      warnings: rawWarnings,
    });

    if (!validated.success) {
      return {
        isValidInBodySheet: false,
        reason:
          validated.error.issues[0]?.message ??
          'Extracted InBody metrics failed physiological validation.',
      };
    }

    const evaluation = evaluateInBodyExtraction(validated.data);
    if (evaluation.status === 'invalid_image') {
      return {
        isValidInBodySheet: false,
        reason: 'No readable InBody metrics could be extracted from this image.',
      };
    }

    return {
      isValidInBodySheet: true,
      extraction: validated.data,
    };
  }
}
