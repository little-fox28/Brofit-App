import {
  INBODY_METRIC_KEYS,
  InBodyExtractionSchema,
  type InBodyConfidenceMap,
  type InBodyExtractionDto,
  type InBodyScanRequest,
} from '@brofit/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  InBodyVisionTimeoutError,
  InBodyVisionUnavailableError,
  type InBodyVisionProvider,
  type VisionExtractionResult,
} from '../inbody-vision.port.js';
import { LocalTwoStepExtractorProvider } from './local-two-step.extractor.js';

const OCR_SERVICE_URL = 'http://localhost:8001';
const OLLAMA_BASE_URL = 'http://localhost:11434';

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

interface MockOcrLine {
  readonly text: string;
  readonly confidence: number;
  readonly box: readonly [
    readonly [number, number],
    readonly [number, number],
    readonly [number, number],
    readonly [number, number],
  ];
}

interface ParsedOllamaChatRequest {
  readonly model?: unknown;
  readonly stream?: unknown;
  readonly keep_alive?: unknown;
  readonly options?: {
    readonly temperature?: unknown;
  };
  readonly format?: unknown;
  readonly messages?: ReadonlyArray<{
    readonly role?: unknown;
    readonly content?: unknown;
  }>;
}

function buildMockOcrResponse(lines: readonly string[]): Response {
  const structuredLines: MockOcrLine[] = lines.map((text, index) => {
    const y0 = 20 + index * 28;
    const y1 = y0 + 20;
    return {
      text,
      confidence: 0.96,
      box: [
        [16, y0],
        [420, y0],
        [420, y1],
        [16, y1],
      ],
    };
  });

  return new Response(
    JSON.stringify({
      text: lines.join('\n'),
      lines: structuredLines,
    }),
    {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    },
  );
}

function buildMockOllamaChatResponse(contentPayload: unknown): Response {
  const serializedContent =
    typeof contentPayload === 'string' ? contentPayload : JSON.stringify(contentPayload);

  return new Response(
    JSON.stringify({
      model: 'qwen2.5:3b',
      created_at: '2026-12-27T07:45:00.000Z',
      message: {
        role: 'assistant',
        content: serializedContent,
      },
      done: true,
    }),
    {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    },
  );
}

function createTimeoutError(message: string): Error {
  const error = new Error(message);
  error.name = 'TimeoutError';
  return error;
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

describe('LocalTwoStepExtractorProvider (Spec 003 — 2-Step RapidOCR + Ollama qwen2.5:3b)', () => {
  let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;

  beforeEach(() => {
    fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('TC-L1: extracts Vietnamese InBody 270S metrics with diacritic OCR noise, normalizes YYYY.MM.DD. HH:mm date, and sends required Ollama /api/chat parameters', async () => {
    const noisyVietnameseOcrLines = [
      'InBody 270S',
      'Ngay do / Gio do: 2026.11.28. 21:03',
      'Can nang 79,2 kg',
      'Khoi luong co xuong 34,5 kg',
      'Khoi luong mo co the 18,4 kg',
      'Phan tram mo co the 23,2 %',
      'Chi so khoi co the BMI 26,5 kg/m2',
      'Ty le eo-hong 0.90',
      'Diem so InBody 77 / 100',
      'Mo noi tang Muc do 7',
      'Ty le trao doi chat co ban BMR 1683 kcal',
      'Luong calo khuyen nghi 2397 kcal',
      'Kiem soat luong mo -7,7 kg',
      'Kiem soat co bap 0,0 kg',
    ];

    const ollamaStructuredOutput = {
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
      confidence: {
        ...ALL_HIGH_CONFIDENCE,
        visceralFatLevel: 'medium',
        recommendedCalorieKcal: 'medium',
      },
      warnings: [],
    };

    fetchMock
      .mockResolvedValueOnce(buildMockOcrResponse(noisyVietnameseOcrLines))
      .mockResolvedValueOnce(buildMockOllamaChatResponse(ollamaStructuredOutput));

    const provider: InBodyVisionProvider = new LocalTwoStepExtractorProvider({
      ocrServiceUrl: OCR_SERVICE_URL,
      ollamaBaseUrl: OLLAMA_BASE_URL,
      ollamaModel: 'qwen2.5:3b',
    });

    const result = await provider.extractFromImage(SAMPLE_SCAN_REQUEST);

    expect(fetchMock).toHaveBeenCalledTimes(2);

    // Verify Step 1: RapidOCR HTTP request
    const [ocrInput, ocrInit] = fetchMock.mock.calls[0] ?? [];
    expect(ocrInput).toBeDefined();
    if (ocrInput !== undefined) {
      expect(resolveRequestUrl(ocrInput)).toBe(`${OCR_SERVICE_URL}/ocr`);
    }
    expect(ocrInit?.method).toBe('POST');

    // Verify Step 2: Ollama /api/chat request contract
    const [ollamaInput, ollamaInit] = fetchMock.mock.calls[1] ?? [];
    expect(ollamaInput).toBeDefined();
    if (ollamaInput !== undefined) {
      expect(resolveRequestUrl(ollamaInput)).toBe(`${OLLAMA_BASE_URL}/api/chat`);
    }
    expect(ollamaInit?.method).toBe('POST');
    expect(typeof ollamaInit?.body).toBe('string');

    const ollamaBody = JSON.parse(
      typeof ollamaInit?.body === 'string' ? ollamaInit.body : '{}',
    ) as ParsedOllamaChatRequest;

    expect(ollamaBody.model).toBe('qwen2.5:3b');
    expect(ollamaBody.stream).toBe(false);
    expect(ollamaBody.keep_alive).toBe('30m');
    expect(ollamaBody.options?.temperature).toBe(0);

    // Assert non-empty JSON Schema in `format` derived from InBodyExtractionSchema
    expect(typeof ollamaBody.format).toBe('object');
    expect(ollamaBody.format).not.toBeNull();
    const formatRecord = ollamaBody.format as Record<string, unknown>;
    expect(formatRecord.type).toBe('object');
    const formatProperties = formatRecord.properties as Record<string, unknown> | undefined;
    expect(formatProperties).toBeDefined();
    expect(Object.keys(formatProperties ?? {}).length).toBeGreaterThan(0);

    const serializedSchema = JSON.stringify(ollamaBody.format);
    for (const metricKey of INBODY_METRIC_KEYS) {
      expect(serializedSchema).toContain(metricKey);
    }

    // Assert OCR lines were forwarded in Ollama prompt messages
    const combinedMessages = (ollamaBody.messages ?? [])
      .map((msg) => (typeof msg.content === 'string' ? msg.content : ''))
      .join('\n');
    expect(combinedMessages).toContain('Can nang 79,2 kg');
    expect(combinedMessages).toContain('Khoi luong co xuong 34,5 kg');
    expect(combinedMessages).toContain('Mo noi tang Muc do 7');

    // Assert normalized extraction output
    expect(result.isValidInBodySheet).toBe(true);
    if (result.isValidInBodySheet) {
      expect(result.extraction.metrics.measuredAt).toBe('2026-11-28T21:03:00.000Z');
      expect(result.extraction.metrics.weightKg).toBe(79.2);
      expect(result.extraction.metrics.skeletalMuscleMassKg).toBe(34.5);
      expect(result.extraction.metrics.visceralFatLevel).toBe(7);
      expect(result.extraction.metrics.fatControlKg).toBe(-7.7);
      expect(result.extraction.metrics.deviceModel).toBe('InBody 270S');

      const parsed = InBodyExtractionSchema.safeParse(result.extraction);
      expect(parsed.success).toBe(true);
    }
  });

  it('TC-L2: extracts English InBody 270 sheet and normalizes DD. MM. YYYY HH:mm into strict ISO 8601 UTC', async () => {
    const englishOcrLines = [
      'InBody 270',
      'Test Date / Time: 24. 12. 2025 07:42',
      'Weight 74.2 kg',
      'SMM (Skeletal Muscle Mass) 34.8 kg',
      'Body Fat Mass 12.2 kg',
      'BMI (Body Mass Index) 23.4 kg/m2',
      'PBF (Percent Body Fat) 16.5 %',
      'InBody Score 84 / 100 Points',
      'Visceral Fat Level Level 6',
      'Basal Metabolic Rate (BMR) 1710 kcal',
      'Waist-Hip Ratio 0.86',
      'Recommended calorie intake 2150 kcal',
      'Fat Control -2.4 kg',
      'Muscle Control +3.1 kg',
    ];

    const ollamaEnglishOutput = {
      metrics: {
        measuredAt: '24. 12. 2025 07:42',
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
      },
      confidence: ALL_HIGH_CONFIDENCE,
      warnings: [],
    };

    fetchMock
      .mockResolvedValueOnce(buildMockOcrResponse(englishOcrLines))
      .mockResolvedValueOnce(buildMockOllamaChatResponse(ollamaEnglishOutput));

    const provider: InBodyVisionProvider = new LocalTwoStepExtractorProvider({
      ocrServiceUrl: OCR_SERVICE_URL,
      ollamaBaseUrl: OLLAMA_BASE_URL,
      ollamaModel: 'qwen2.5:3b',
    });

    const result = await provider.extractFromImage(SAMPLE_SCAN_REQUEST);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.isValidInBodySheet).toBe(true);
    if (result.isValidInBodySheet) {
      expect(result.extraction.metrics.measuredAt).toBe('2025-12-24T07:42:00.000Z');
      expect(result.extraction.metrics.weightKg).toBe(74.2);
      expect(result.extraction.metrics.skeletalMuscleMassKg).toBe(34.8);
      expect(result.extraction.metrics.bodyFatPercentage).toBe(16.5);
      expect(result.extraction.metrics.bodyFatMassKg).toBe(12.2);
      expect(result.extraction.metrics.visceralFatLevel).toBe(6);
      expect(result.extraction.metrics.bmrKcal).toBe(1710);
      expect(result.extraction.metrics.inbodyScore).toBe(84);
      expect(result.extraction.metrics.bmi).toBe(23.4);
      expect(result.extraction.metrics.waistHipRatio).toBe(0.86);
      expect(result.extraction.metrics.recommendedCalorieKcal).toBe(2150);
      expect(result.extraction.metrics.fatControlKg).toBe(-2.4);
      expect(result.extraction.metrics.muscleControlKg).toBe(3.1);
      expect(result.extraction.metrics.deviceModel).toBe('InBody 270');

      const parsed = InBodyExtractionSchema.safeParse(result.extraction);
      expect(parsed.success).toBe(true);
    }
  });

  it('TC-L3: fails fast with isValidInBodySheet=false without calling Ollama when trimmed OCR text is shorter than 20 characters', async () => {
    const provider: InBodyVisionProvider = new LocalTwoStepExtractorProvider({
      ocrServiceUrl: OCR_SERVICE_URL,
      ollamaBaseUrl: OLLAMA_BASE_URL,
      ollamaModel: 'qwen2.5:3b',
    });

    // Sub-case 1: 10 trimmed characters ("InBody 270" < 20)
    fetchMock.mockResolvedValueOnce(buildMockOcrResponse(['InBody 270']));
    const shortResult = await provider.extractFromImage(SAMPLE_SCAN_REQUEST);

    expect(shortResult.isValidInBodySheet).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Sub-case 2: Empty / whitespace-only OCR output (0 trimmed characters < 20)
    fetchMock.mockClear();
    fetchMock.mockResolvedValueOnce(buildMockOcrResponse(['   ']));
    const emptyResult = await provider.extractFromImage(SAMPLE_SCAN_REQUEST);

    expect(emptyResult.isValidInBodySheet).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('TC-L4: preserves null optional fields and low confidence flags on partial extraction without hallucinating values', async () => {
    const partialOcrLines = [
      'InBody 270S',
      '2026.11.28. 21:03',
      'Can nang 79.2 kg',
      'Khoi luong co xuong 34.5 kg',
      'Phan tram mo co the 23.2 %',
      'Khoi luong mo co the 18.4 kg',
    ];

    const partialExtraction: InBodyExtractionDto = {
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
      warnings: ['Right-hand column obscured by shadow'],
    };

    fetchMock
      .mockResolvedValueOnce(buildMockOcrResponse(partialOcrLines))
      .mockResolvedValueOnce(buildMockOllamaChatResponse(partialExtraction));

    const provider: InBodyVisionProvider = new LocalTwoStepExtractorProvider({
      ocrServiceUrl: OCR_SERVICE_URL,
      ollamaBaseUrl: OLLAMA_BASE_URL,
      ollamaModel: 'qwen2.5:3b',
    });

    const result = await provider.extractFromImage(SAMPLE_SCAN_REQUEST);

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
      expect(result.extraction.confidence.waistHipRatio).toBe('low');
      expect(result.extraction.confidence.fatControlKg).toBe('low');

      const parsed = InBodyExtractionSchema.safeParse(result.extraction);
      expect(parsed.success).toBe(true);
    }
  });

  it('TC-L5: maps Step 1 RapidOCR HTTP 503 / network errors to InBodyVisionUnavailableError and timeouts to InBodyVisionTimeoutError', async () => {
    const provider: InBodyVisionProvider = new LocalTwoStepExtractorProvider({
      ocrServiceUrl: OCR_SERVICE_URL,
      ollamaBaseUrl: OLLAMA_BASE_URL,
      ollamaModel: 'qwen2.5:3b',
    });

    // Sub-case A: RapidOCR HTTP 503
    fetchMock.mockResolvedValueOnce(
      new Response('RapidOCR worker starting up', { status: 503 }),
    );
    await expect(provider.extractFromImage(SAMPLE_SCAN_REQUEST)).rejects.toBeInstanceOf(
      InBodyVisionUnavailableError,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Sub-case B: RapidOCR network connection error
    fetchMock.mockClear();
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed: ECONNREFUSED'));
    await expect(provider.extractFromImage(SAMPLE_SCAN_REQUEST)).rejects.toBeInstanceOf(
      InBodyVisionUnavailableError,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Sub-case C: RapidOCR TimeoutError
    fetchMock.mockClear();
    fetchMock.mockRejectedValueOnce(createTimeoutError('RapidOCR request timed out'));
    await expect(provider.extractFromImage(SAMPLE_SCAN_REQUEST)).rejects.toBeInstanceOf(
      InBodyVisionTimeoutError,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('TC-L6: handles Step 2 Ollama HTTP 500, malformed JSON, TimeoutError, and physiologically invalid metrics cleanly', async () => {
    const validOcrLines = [
      'InBody 270',
      'Test Date / Time: 2026.11.28. 21:03',
      'Weight 74.2 kg',
      'Skeletal Muscle Mass 34.8 kg',
    ];

    const provider: InBodyVisionProvider = new LocalTwoStepExtractorProvider({
      ocrServiceUrl: OCR_SERVICE_URL,
      ollamaBaseUrl: OLLAMA_BASE_URL,
      ollamaModel: 'qwen2.5:3b',
    });

    // Sub-case A: Ollama HTTP 500
    fetchMock
      .mockResolvedValueOnce(buildMockOcrResponse(validOcrLines))
      .mockResolvedValueOnce(new Response('Ollama model runner crashed', { status: 500 }));
    await expect(provider.extractFromImage(SAMPLE_SCAN_REQUEST)).rejects.toBeInstanceOf(
      InBodyVisionUnavailableError,
    );

    // Sub-case B: Ollama non-JSON message content
    fetchMock
      .mockResolvedValueOnce(buildMockOcrResponse(validOcrLines))
      .mockResolvedValueOnce(buildMockOllamaChatResponse('Sorry, I could not parse the OCR text.'));
    await expect(provider.extractFromImage(SAMPLE_SCAN_REQUEST)).rejects.toBeInstanceOf(
      InBodyVisionUnavailableError,
    );

    // Sub-case C: Ollama TimeoutError
    fetchMock
      .mockResolvedValueOnce(buildMockOcrResponse(validOcrLines))
      .mockRejectedValueOnce(createTimeoutError('Ollama /api/chat timed out'));
    await expect(provider.extractFromImage(SAMPLE_SCAN_REQUEST)).rejects.toBeInstanceOf(
      InBodyVisionTimeoutError,
    );

    // Sub-case D: Physiologically invalid JSON (weightKg: 999 > 300 max bound)
    const physiologicallyInvalidPayload = {
      metrics: {
        measuredAt: '2026-11-28T21:03:00.000Z',
        weightKg: 999,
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
      },
      confidence: ALL_HIGH_CONFIDENCE,
      warnings: [],
    };

    fetchMock
      .mockResolvedValueOnce(buildMockOcrResponse(validOcrLines))
      .mockResolvedValueOnce(buildMockOllamaChatResponse(physiologicallyInvalidPayload));

    const outcome = await provider
      .extractFromImage(SAMPLE_SCAN_REQUEST)
      .then((value: VisionExtractionResult) => ({ kind: 'resolved' as const, value }))
      .catch((error: unknown) => ({ kind: 'rejected' as const, error }));

    if (outcome.kind === 'resolved') {
      expect(outcome.value.isValidInBodySheet).toBe(false);
    } else {
      expect(outcome.error).toBeInstanceOf(InBodyVisionUnavailableError);
    }
  });
});
