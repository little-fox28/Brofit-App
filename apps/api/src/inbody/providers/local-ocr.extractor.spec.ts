import {
  InBodyExtractionSchema,
  type InBodyConfidenceMap,
  type InBodyScanRequest,
} from '@brofit/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  InBodyOcrTimeoutError,
  InBodyOcrUnavailableError,
  type InBodyOcrExtractor,
} from '../inbody-ocr.port.js';
import { LocalOcrInBodyExtractor } from './local-ocr.extractor.js';

const OCR_SERVICE_URL = 'http://127.0.0.1:8001';

const SAMPLE_SCAN_REQUEST: InBodyScanRequest = {
  imageBase64: Buffer.from('compressed-1280px-inbody-sheet-jpeg').toString('base64'),
  mimeType: 'image/jpeg',
};

const ALL_HIGH_CONFIDENCE: InBodyConfidenceMap = {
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
};

const ALL_LOW_CONFIDENCE: InBodyConfidenceMap = {
  measuredAt: 'low',
  weightKg: 'low',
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
};

function buildExtractJsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function resolveRequestUrl(input: Parameters<typeof fetch>[0]): string {
  if (typeof input === 'string') {
    return input;
  }
  if (input instanceof URL) {
    return input.toString();
  }
  return input.url;
}

function createNamedError(name: string, message: string): Error {
  const err = new Error(message);
  err.name = name;
  return err;
}

describe('LocalOcrInBodyExtractor (Spec 003 — Pure OCR + Deterministic Spatial Parser)', () => {
  let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;

  beforeEach(() => {
    fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('TC-N1: calls POST ${ocrServiceUrl}/extract strictly once, normalizes mixed dates to ISO 8601 UTC, and validates via InBodyExtractionSchema', async () => {
    const extractor: InBodyOcrExtractor = new LocalOcrInBodyExtractor({
      ocrServiceUrl: OCR_SERVICE_URL,
    });

    fetchMock.mockResolvedValueOnce(
      buildExtractJsonResponse({
        isValidInBodySheet: true,
        extraction: {
          metrics: {
            measuredAt: '2026.11.28. 21:03',
            weightKg: 79.2,
            skeletalMuscleMassKg: 34.5,
            bodyFatPercentage: 23.2,
            bodyFatMassKg: 18.4,
            visceralFatLevel: 7,
            bmrKcal: 1683,
            inbodyScore: 77,
            bmi: 26.5,
            waistHipRatio: 0.9,
            recommendedCalorieKcal: 2397,
            fatControlKg: -7.7,
            muscleControlKg: 0,
            deviceModel: 'InBody 270S',
          },
          confidence: ALL_HIGH_CONFIDENCE,
          warnings: [],
        },
      }),
    );

    const viResult = await extractor.extractFromImage(SAMPLE_SCAN_REQUEST);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [reqInput, reqInit] = fetchMock.mock.calls[0] ?? [];
    expect(reqInput).toBeDefined();
    if (reqInput !== undefined) {
      expect(resolveRequestUrl(reqInput)).toBe(`${OCR_SERVICE_URL}/extract`);
    }
    expect(reqInit?.method).toBe('POST');
    expect(typeof reqInit?.body).toBe('string');

    const sentBody = JSON.parse(
      typeof reqInit?.body === 'string' ? reqInit.body : '{}',
    ) as Record<string, unknown>;
    expect(sentBody).toEqual({
      imageBase64: SAMPLE_SCAN_REQUEST.imageBase64,
      mimeType: SAMPLE_SCAN_REQUEST.mimeType,
    });

    expect(viResult.isValidInBodySheet).toBe(true);
    if (viResult.isValidInBodySheet) {
      expect(viResult.extraction.metrics.measuredAt).toBe('2026-11-28T21:03:00.000Z');
      expect(viResult.extraction.metrics.weightKg).toBe(79.2);
      expect(viResult.extraction.metrics.fatControlKg).toBe(-7.7);
      expect(viResult.extraction.metrics.deviceModel).toBe('InBody 270S');
      expect(InBodyExtractionSchema.safeParse(viResult.extraction).success).toBe(true);
    }

    fetchMock.mockClear();
    fetchMock.mockResolvedValueOnce(
      buildExtractJsonResponse({
        isValidInBodySheet: true,
        extraction: {
          metrics: {
            measuredAt: '24. 12. 2025 07:42',
            weightKg: 89.9,
            skeletalMuscleMassKg: 34.5,
            bodyFatPercentage: 32.4,
            bodyFatMassKg: 29.1,
            visceralFatLevel: 13,
            bmrKcal: 1683,
            inbodyScore: 66,
            bmi: 30.0,
            waistHipRatio: 1.01,
            recommendedCalorieKcal: 2595,
            fatControlKg: -18.4,
            muscleControlKg: 0,
            deviceModel: 'InBody 270',
          },
          confidence: ALL_HIGH_CONFIDENCE,
          warnings: [],
        },
      }),
    );

    const enResult = await extractor.extractFromImage(SAMPLE_SCAN_REQUEST);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(enResult.isValidInBodySheet).toBe(true);
    if (enResult.isValidInBodySheet) {
      expect(enResult.extraction.metrics.measuredAt).toBe('2025-12-24T07:42:00.000Z');
      expect(enResult.extraction.metrics.weightKg).toBe(89.9);
      expect(enResult.extraction.metrics.visceralFatLevel).toBe(13);
      expect(enResult.extraction.metrics.deviceModel).toBe('InBody 270');
      expect(InBodyExtractionSchema.safeParse(enResult.extraction).success).toBe(true);
    }
  });

  it('TC-N2: preserves partial extraction with null optional metrics and low confidence flags without fabricating values', async () => {
    const extractor: InBodyOcrExtractor = new LocalOcrInBodyExtractor({
      ocrServiceUrl: OCR_SERVICE_URL,
    });

    fetchMock.mockResolvedValueOnce(
      buildExtractJsonResponse({
        isValidInBodySheet: true,
        extraction: {
          metrics: {
            measuredAt: '2026-11-28T21:03:00.000Z',
            weightKg: 79.2,
            skeletalMuscleMassKg: 34.5,
            bodyFatPercentage: 23.2,
            bodyFatMassKg: 18.4,
            visceralFatLevel: null,
            bmrKcal: null,
            inbodyScore: null,
            bmi: null,
            waistHipRatio: null,
            recommendedCalorieKcal: null,
            fatControlKg: null,
            muscleControlKg: null,
            deviceModel: 'InBody 270S',
          },
          confidence: {
            ...ALL_HIGH_CONFIDENCE,
            visceralFatLevel: 'low',
            bmrKcal: 'low',
            inbodyScore: 'low',
            bmi: 'low',
            waistHipRatio: 'low',
            recommendedCalorieKcal: 'low',
            fatControlKg: 'low',
            muscleControlKg: 'low',
          },
          warnings: ['Right-hand column partially cropped'],
        },
      }),
    );

    const result = await extractor.extractFromImage(SAMPLE_SCAN_REQUEST);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.isValidInBodySheet).toBe(true);
    if (result.isValidInBodySheet) {
      expect(result.extraction.metrics.visceralFatLevel).toBeNull();
      expect(result.extraction.metrics.bmrKcal).toBeNull();
      expect(result.extraction.metrics.inbodyScore).toBeNull();
      expect(result.extraction.metrics.bmi).toBeNull();
      expect(result.extraction.metrics.waistHipRatio).toBeNull();
      expect(result.extraction.metrics.recommendedCalorieKcal).toBeNull();
      expect(result.extraction.metrics.fatControlKg).toBeNull();
      expect(result.extraction.metrics.muscleControlKg).toBeNull();
      expect(result.extraction.confidence.visceralFatLevel).toBe('low');
      expect(result.extraction.confidence.fatControlKg).toBe('low');
      expect(InBodyExtractionSchema.safeParse(result.extraction).success).toBe(true);
    }
  });

  it('TC-N3: maps isValidInBodySheet=false, all-14-null metrics, and physiologically invalid metrics (weightKg: 999) to isValidInBodySheet=false', async () => {
    const extractor: InBodyOcrExtractor = new LocalOcrInBodyExtractor({
      ocrServiceUrl: OCR_SERVICE_URL,
    });

    fetchMock.mockResolvedValueOnce(
      buildExtractJsonResponse({
        isValidInBodySheet: false,
        reason: 'No InBody body composition layout detected',
      }),
    );
    const explicitInvalid = await extractor.extractFromImage(SAMPLE_SCAN_REQUEST);
    expect(explicitInvalid.isValidInBodySheet).toBe(false);

    fetchMock.mockResolvedValueOnce(
      buildExtractJsonResponse({
        isValidInBodySheet: true,
        extraction: {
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
          confidence: ALL_LOW_CONFIDENCE,
          warnings: [],
        },
      }),
    );
    const allNullResult = await extractor.extractFromImage(SAMPLE_SCAN_REQUEST);
    expect(allNullResult.isValidInBodySheet).toBe(false);

    fetchMock.mockResolvedValueOnce(
      buildExtractJsonResponse({
        isValidInBodySheet: true,
        extraction: {
          metrics: {
            measuredAt: '2026-11-28T21:03:00.000Z',
            weightKg: 999,
            skeletalMuscleMassKg: 34.5,
            bodyFatPercentage: 23.2,
            bodyFatMassKg: 18.4,
            visceralFatLevel: 7,
            bmrKcal: 1683,
            inbodyScore: 77,
            bmi: 26.5,
            waistHipRatio: 0.9,
            recommendedCalorieKcal: 2397,
            fatControlKg: -7.7,
            muscleControlKg: 0,
            deviceModel: 'InBody 270S',
          },
          confidence: ALL_HIGH_CONFIDENCE,
          warnings: [],
        },
      }),
    );
    const outOfBoundsResult = await extractor.extractFromImage(SAMPLE_SCAN_REQUEST);
    expect(outOfBoundsResult.isValidInBodySheet).toBe(false);
  });

  it('TC-N4: maps OCR service HTTP 500/503/network failures to InBodyOcrUnavailableError and TimeoutError/AbortError/HTTP 504 to InBodyOcrTimeoutError', async () => {
    const extractor: InBodyOcrExtractor = new LocalOcrInBodyExtractor({
      ocrServiceUrl: OCR_SERVICE_URL,
    });

    const unavailableMocks: ReadonlyArray<() => void> = [
      () => fetchMock.mockResolvedValueOnce(new Response('Internal OCR error', { status: 500 })),
      () => fetchMock.mockResolvedValueOnce(new Response('OCR worker starting', { status: 503 })),
      () => fetchMock.mockRejectedValueOnce(new TypeError('fetch failed: ECONNREFUSED')),
    ];

    for (const setupUnavailable of unavailableMocks) {
      setupUnavailable();
      await expect(extractor.extractFromImage(SAMPLE_SCAN_REQUEST)).rejects.toBeInstanceOf(
        InBodyOcrUnavailableError,
      );
    }

    const timeoutMocks: ReadonlyArray<() => void> = [
      () =>
        fetchMock.mockRejectedValueOnce(
          createNamedError('TimeoutError', 'OCR /extract request timed out'),
        ),
      () =>
        fetchMock.mockRejectedValueOnce(
          createNamedError('AbortError', 'The operation was aborted'),
        ),
      () => fetchMock.mockResolvedValueOnce(new Response('Gateway Timeout', { status: 504 })),
    ];

    for (const setupTimeout of timeoutMocks) {
      setupTimeout();
      await expect(extractor.extractFromImage(SAMPLE_SCAN_REQUEST)).rejects.toBeInstanceOf(
        InBodyOcrTimeoutError,
      );
    }
  });
});
