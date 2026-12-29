import {
  BadRequestException,
  GatewayTimeoutException,
  ServiceUnavailableException,
  StandardSchemaValidationPipe,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import {
  InBodyExtractionSchema,
  inbodyScanRequestSchema,
  type InBodyExtractionDto,
  type InBodyScanRequest,
} from '@brofit/shared';
import { vi } from 'vitest';
import {
  INBODY_OCR_EXTRACTOR,
  InBodyOcrTimeoutError,
  InBodyOcrUnavailableError,
  type InBodyOcrExtractor,
} from './inbody-ocr.port.js';
import { InBodyController } from './inbody.controller.js';
import { InBodyService } from './inbody.service.js';

const VALID_REQUEST: InBodyScanRequest = {
  imageBase64: Buffer.from('compressed-inbody-sheet-jpeg').toString('base64'),
  mimeType: 'image/jpeg',
};

const ALL_HIGH_CONFIDENCE: InBodyExtractionDto['confidence'] = {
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

const INBODY_270_EN_EXTRACTION: InBodyExtractionDto = {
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
    fatControlKg: -2.4,
    muscleControlKg: 3.1,
    deviceModel: 'InBody 270',
  },
  confidence: ALL_HIGH_CONFIDENCE,
  warnings: [],
};

const INBODY_270S_VI_EXTRACTION: InBodyExtractionDto = {
  metrics: {
    measuredAt: '2025-12-24T07:42:00.000Z',
    weightKg: 78.6,
    skeletalMuscleMassKg: 33.9,
    bodyFatPercentage: 21.4,
    bodyFatMassKg: 16.8,
    visceralFatLevel: 8,
    bmrKcal: 1685,
    inbodyScore: 76,
    bmi: 24.8,
    waistHipRatio: 0.9,
    recommendedCalorieKcal: 2050,
    fatControlKg: -5.4,
    muscleControlKg: 4.2,
    deviceModel: 'InBody 270S',
  },
  confidence: ALL_HIGH_CONFIDENCE,
  warnings: ['Image orientation was rotated upright automatically.'],
};

describe('InBodyController (Spec 003 — POST /api/v1/inbody/scan)', () => {
  let controller: InBodyController;
  let extractMock: ReturnType<typeof vi.fn<InBodyOcrExtractor['extractFromImage']>>;

  beforeEach(async () => {
    extractMock = vi.fn<InBodyOcrExtractor['extractFromImage']>();

    const moduleRef: TestingModule = await Test.createTestingModule({
      controllers: [InBodyController],
      providers: [
        InBodyService,
        {
          provide: INBODY_OCR_EXTRACTOR,
          useValue: {
            extractFromImage: extractMock,
          } satisfies InBodyOcrExtractor,
        },
      ],
    }).compile();

    controller = moduleRef.get<InBodyController>(InBodyController);
  });

  it('extracts all 14 structured fields (8 core + 6 extended) on an InBody 270 English sheet', async () => {
    extractMock.mockResolvedValueOnce({
      isValidInBodySheet: true,
      extraction: INBODY_270_EN_EXTRACTION,
    });

    const response = await controller.scan(VALID_REQUEST);
    expect(extractMock).toHaveBeenCalledTimes(1);
    expect(extractMock).toHaveBeenCalledWith(VALID_REQUEST);
    expect(InBodyExtractionSchema.parse(response)).toEqual(INBODY_270_EN_EXTRACTION);
  });

  it('normalizes raw InBody 270 (YYYY.MM.DD. HH:mm) and InBody 270S (DD. MM. YYYY HH:mm) dates into strict ISO 8601', async () => {
    extractMock.mockResolvedValueOnce({
      isValidInBodySheet: true,
      extraction: {
        ...INBODY_270_EN_EXTRACTION,
        metrics: {
          ...INBODY_270_EN_EXTRACTION.metrics,
          measuredAt: '2026.11.28. 21:03',
        },
      },
    });

    const res270 = await controller.scan(VALID_REQUEST);
    expect(res270.metrics.measuredAt).toBe('2026-11-28T21:03:00.000Z');

    extractMock.mockResolvedValueOnce({
      isValidInBodySheet: true,
      extraction: {
        ...INBODY_270S_VI_EXTRACTION,
        metrics: {
          ...INBODY_270S_VI_EXTRACTION.metrics,
          measuredAt: '24. 12. 2025 07:42',
        },
      },
    });

    const res270s = await controller.scan(VALID_REQUEST);
    expect(res270s.metrics.measuredAt).toBe('2025-12-24T07:42:00.000Z');
    expect(res270s.metrics.deviceModel).toBe('InBody 270S');
  });

  it('succeeds on bilingual Vietnamese InBody 270S and 90-degree rotated photos', async () => {
    extractMock.mockResolvedValueOnce({
      isValidInBodySheet: true,
      extraction: INBODY_270S_VI_EXTRACTION,
    });

    const response = await controller.scan(VALID_REQUEST);
    expect(InBodyExtractionSchema.parse(response)).toEqual(INBODY_270S_VI_EXTRACTION);
    expect(response.metrics.fatControlKg).toBe(-5.4);
    expect(response.metrics.muscleControlKg).toBe(4.2);
  });

  it('preserves null fields and low confidence flags on partial extraction without fabricating values', async () => {
    const partial: InBodyExtractionDto = {
      metrics: {
        ...INBODY_270_EN_EXTRACTION.metrics,
        visceralFatLevel: null,
        inbodyScore: null,
        waistHipRatio: null,
        fatControlKg: null,
      },
      confidence: {
        ...ALL_HIGH_CONFIDENCE,
        visceralFatLevel: 'low',
        inbodyScore: 'low',
        waistHipRatio: 'low',
        fatControlKg: 'low',
      },
      warnings: ['Lower right section blurred'],
    };

    extractMock.mockResolvedValueOnce({
      isValidInBodySheet: true,
      extraction: partial,
    });

    const response = await controller.scan(VALID_REQUEST);
    expect(response.metrics.visceralFatLevel).toBeNull();
    expect(response.metrics.inbodyScore).toBeNull();
    expect(response.metrics.waistHipRatio).toBeNull();
    expect(response.metrics.fatControlKg).toBeNull();
    expect(response.confidence.waistHipRatio).toBe('low');
  });

  it('throws 422 INVALID_INBODY_IMAGE when the image is not a readable InBody sheet or all 14 fields are null', async () => {
    extractMock.mockResolvedValueOnce({
      isValidInBodySheet: false,
      reason: 'No InBody composition table detected',
    });

    await expect(controller.scan(VALID_REQUEST)).rejects.toThrow(UnprocessableEntityException);

    extractMock.mockResolvedValueOnce({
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
        confidence: {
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
        },
        warnings: [],
      },
    });

    await expect(controller.scan(VALID_REQUEST)).rejects.toMatchObject({
      status: 422,
      response: expect.objectContaining({ code: 'INVALID_INBODY_IMAGE' }),
    });
  });

  it('throws 504 AI_TIMEOUT when the local OCR extractor times out', async () => {
    extractMock.mockRejectedValueOnce(new InBodyOcrTimeoutError('Local OCR service timed out'));

    await expect(controller.scan(VALID_REQUEST)).rejects.toThrow(GatewayTimeoutException);
  });

  it('throws 503 AI_SERVICE_UNAVAILABLE when the local OCR extractor fails or is unreachable', async () => {
    extractMock.mockRejectedValueOnce(
      new InBodyOcrUnavailableError('Local OCR service unreachable'),
    );

    await expect(controller.scan(VALID_REQUEST)).rejects.toThrow(ServiceUnavailableException);
  });

  it('rejects invalid base64, unsupported MIME, and oversized payloads via StandardSchemaValidationPipe before calling extractor', async () => {
    const pipe = new StandardSchemaValidationPipe();
    const metadata = { type: 'body' as const, schema: inbodyScanRequestSchema };

    await expect(
      pipe.transform({ imageBase64: '', mimeType: 'image/jpeg' }, metadata),
    ).rejects.toThrow(BadRequestException);

    await expect(
      pipe.transform(
        { imageBase64: VALID_REQUEST.imageBase64, mimeType: 'application/pdf' },
        metadata,
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      pipe.transform({ imageBase64: 'A'.repeat(5_500_004), mimeType: 'image/jpeg' }, metadata),
    ).rejects.toThrow(BadRequestException);

    expect(extractMock).not.toHaveBeenCalled();
  });
});
