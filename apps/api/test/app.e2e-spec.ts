import {
  InBodyExtractionSchema,
  type InBodyExtractionDto,
} from '@brofit/shared';
import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/bootstrap.js';
import {
  INBODY_VISION_PROVIDER,
  InBodyVisionTimeoutError,
  InBodyVisionUnavailableError,
  type InBodyVisionProvider,
} from '../src/inbody/inbody-vision.port.js';
import { InMemorySyncStore } from '../src/sync/in-memory-sync.store.js';
import { SYNC_STORE } from '../src/sync/sync-store.port.js';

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

const BASE_EXTRACTION: InBodyExtractionDto = {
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

describe('Brofit InBody Scan API (e2e)', () => {
  let app: INestApplication<App>;
  let extractMock: ReturnType<typeof vi.fn<InBodyVisionProvider['extractFromImage']>>;

  beforeEach(async () => {
    process.env.SYNC_STORE_DRIVER = 'memory';
    extractMock = vi.fn<InBodyVisionProvider['extractFromImage']>();

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(SYNC_STORE)
      .useClass(InMemorySyncStore)
      .overrideProvider(INBODY_VISION_PROVIDER)
      .useValue({
        extractFromImage: extractMock,
      } satisfies InBodyVisionProvider)
      .compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('accepts valid base64 payloads larger than 100kb (verifies 6mb Express JSON limit)', async () => {
    // 180 KB binary -> 240,000 base64 chars (~240 KB JSON payload, well above Express default 100kb)
    const largeImageBase64 = Buffer.alloc(180_000, 0x61).toString('base64');
    expect(largeImageBase64.length).toBeGreaterThan(100_000);

    extractMock.mockResolvedValueOnce({
      isValidInBodySheet: true,
      extraction: BASE_EXTRACTION,
    });

    const res = await request(app.getHttpServer())
      .post('/api/v1/inbody/scan')
      .send({
        imageBase64: largeImageBase64,
        mimeType: 'image/jpeg',
      })
      .expect(200);

    expect(extractMock).toHaveBeenCalledTimes(1);
    expect(InBodyExtractionSchema.parse(res.body)).toEqual(BASE_EXTRACTION);
  });

  it('rejects invalid MIME types and empty base64 with 400 before invoking Vision provider', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/inbody/scan')
      .send({
        imageBase64: '',
        mimeType: 'image/jpeg',
      })
      .expect(400);

    await request(app.getHttpServer())
      .post('/api/v1/inbody/scan')
      .send({
        imageBase64: Buffer.from('not-an-image').toString('base64'),
        mimeType: 'application/pdf',
      })
      .expect(400);

    expect(extractMock).not.toHaveBeenCalled();
  });

  it('normalizes InBody 270 (2026.11.28. 21:03) and InBody 270S (24. 12. 2025 07:42) dates to strict ISO 8601', async () => {
    const validBase64 = Buffer.from('inbody-photo').toString('base64');

    extractMock.mockResolvedValueOnce({
      isValidInBodySheet: true,
      extraction: {
        ...BASE_EXTRACTION,
        metrics: {
          ...BASE_EXTRACTION.metrics,
          measuredAt: '2026.11.28. 21:03',
          deviceModel: 'InBody 270',
        },
      },
    });

    const res270 = await request(app.getHttpServer())
      .post('/api/v1/inbody/scan')
      .send({ imageBase64: validBase64, mimeType: 'image/jpeg' })
      .expect(200);

    expect(InBodyExtractionSchema.parse(res270.body).metrics.measuredAt).toBe(
      '2026-11-28T21:03:00.000Z',
    );

    extractMock.mockResolvedValueOnce({
      isValidInBodySheet: true,
      extraction: {
        ...BASE_EXTRACTION,
        metrics: {
          ...BASE_EXTRACTION.metrics,
          measuredAt: '24. 12. 2025 07:42',
          deviceModel: 'InBody 270S',
        },
      },
    });

    const res270s = await request(app.getHttpServer())
      .post('/api/v1/inbody/scan')
      .send({ imageBase64: validBase64, mimeType: 'image/png' })
      .expect(200);

    const parsed270s = InBodyExtractionSchema.parse(res270s.body);
    expect(parsed270s.metrics.measuredAt).toBe('2025-12-24T07:42:00.000Z');
    expect(parsed270s.metrics.deviceModel).toBe('InBody 270S');
  });

  it('returns 422 INVALID_INBODY_IMAGE, 504 AI_TIMEOUT, and 503 AI_SERVICE_UNAVAILABLE cleanly', async () => {
    const validPayload = {
      imageBase64: Buffer.from('inbody-photo').toString('base64'),
      mimeType: 'image/webp' as const,
    };

    extractMock.mockResolvedValueOnce({
      isValidInBodySheet: false,
      reason: 'Image does not contain an InBody composition sheet',
    });
    const res422 = await request(app.getHttpServer())
      .post('/api/v1/inbody/scan')
      .send(validPayload)
      .expect(422);
    expect(res422.body).toEqual(expect.objectContaining({ code: 'INVALID_INBODY_IMAGE' }));

    extractMock.mockRejectedValueOnce(new InBodyVisionTimeoutError('Upstream timed out'));
    const res504 = await request(app.getHttpServer())
      .post('/api/v1/inbody/scan')
      .send(validPayload)
      .expect(504);
    expect(res504.body).toEqual(expect.objectContaining({ code: 'AI_TIMEOUT' }));

    extractMock.mockRejectedValueOnce(new InBodyVisionUnavailableError('GEMINI_API_KEY missing'));
    const res503 = await request(app.getHttpServer())
      .post('/api/v1/inbody/scan')
      .send(validPayload)
      .expect(503);
    expect(res503.body).toEqual(expect.objectContaining({ code: 'AI_SERVICE_UNAVAILABLE' }));
  });
});