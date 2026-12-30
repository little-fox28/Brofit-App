import { InBodyExtractionSchema, type InBodyConfidenceMap } from '@brofit/shared';
import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { configureApp } from '../bootstrap.js';
import { InBodyModule } from './inbody.module.js';

/**
 * Spec-First NestJS Black-Box HTTP Test Suite for Spec 003 v2 (`.ai/specs/003-inbody-scan-v2.md`).
 *
 * Exercises the real `POST /api/v1/inbody/scan` HTTP stack (Express 6mb body parser,
 * `StandardSchemaValidationPipe`, `InBodyController`, `InBodyService`, and local OCR HTTP client)
 * while stubbing only outbound `globalThis.fetch` to `services/ocr-local` (`POST /extract`).
 */

const MOCK_OCR_SERVICE_URL = 'http://127.0.0.1:8001';

const VALID_CONFIDENCE: InBodyConfidenceMap = {
  measuredAt: 'high',
  weightKg: 'high',
  skeletalMuscleMassKg: 'high',
  bodyFatPercentage: 'high',
  bodyFatMassKg: 'high',
  visceralFatLevel: 'medium',
  bmrKcal: 'medium',
  inbodyScore: 'medium',
  bmi: 'high',
  waistHipRatio: 'medium',
  recommendedCalorieKcal: 'medium',
  fatControlKg: 'medium',
  muscleControlKg: 'medium',
  deviceModel: 'medium',
};

function buildMockOcrExtractResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function resolveFetchUrl(input: Parameters<typeof fetch>[0]): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.toString();
  return input.url;
}

describe('Spec 003 v2 — POST /api/v1/inbody/scan Black-Box Contract (Zero LLM)', () => {
  let app: INestApplication<App>;
  let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;
  const originalOcrServiceUrl = process.env.OCR_SERVICE_URL;

  beforeEach(async () => {
    process.env.OCR_SERVICE_URL = MOCK_OCR_SERVICE_URL;
    fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', fetchMock);

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [InBodyModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterEach(async () => {
    await app.close();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    if (originalOcrServiceUrl === undefined) {
      delete process.env.OCR_SERVICE_URL;
    } else {
      process.env.OCR_SERVICE_URL = originalOcrServiceUrl;
    }
  });

  it('TC-V2-A01 [MVP]: accepts >100kb base64 JPEG (6mb JSON limit), calls POST /extract once, and returns validated 14-field JSON', async () => {
    const largeBase64 = Buffer.alloc(160_000, 0x62).toString('base64');

    fetchMock.mockResolvedValueOnce(
      buildMockOcrExtractResponse({
        isValidInBodySheet: true,
        extraction: {
          metrics: {
            measuredAt: '2026-11-28T14:03:00.000Z',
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
          confidence: VALID_CONFIDENCE,
          warnings: [],
        },
      }),
    );

    const response = await request(app.getHttpServer())
      .post('/api/v1/inbody/scan')
      .send({
        imageBase64: largeBase64,
        mimeType: 'image/jpeg',
      })
      .expect(200);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledInput] = fetchMock.mock.calls[0] ?? [];
    expect(calledInput).toBeDefined();
    if (calledInput !== undefined) {
      expect(resolveFetchUrl(calledInput)).toBe(`${MOCK_OCR_SERVICE_URL}/extract`);
    }

    const parsed = InBodyExtractionSchema.safeParse(response.body);
    expect(parsed.success).toBe(true);
  });

  it('TC-V2-A02 [MVP]: returns 400 INVALID_REQUEST on empty base64, invalid base64 syntax, or unsupported MIME without calling OCR service', async () => {
    const emptyRes = await request(app.getHttpServer())
      .post('/api/v1/inbody/scan')
      .send({ imageBase64: '', mimeType: 'image/jpeg' })
      .expect(400);
    expect(emptyRes.body).toBeDefined();

    await request(app.getHttpServer())
      .post('/api/v1/inbody/scan')
      .send({
        imageBase64: Buffer.from('pdf-bytes').toString('base64'),
        mimeType: 'application/pdf',
      })
      .expect(400);

    await request(app.getHttpServer())
      .post('/api/v1/inbody/scan')
      .send({
        imageBase64: '%%%not-valid-base64%%%',
        mimeType: 'image/png',
      })
      .expect(400);

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('TC-V2-A03 [MVP]: returns 422 INVALID_INBODY_IMAGE when OCR service detects < 20 chars or 0/14 valid metrics', async () => {
    const validBase64 = Buffer.from('blank-photo').toString('base64');

    fetchMock.mockResolvedValueOnce(
      buildMockOcrExtractResponse({
        isValidInBodySheet: false,
        reason: 'Insufficient OCR text (< 20 characters)',
      }),
    );

    const res422 = await request(app.getHttpServer())
      .post('/api/v1/inbody/scan')
      .send({ imageBase64: validBase64, mimeType: 'image/jpeg' })
      .expect(422);

    expect(res422.body).toEqual(
      expect.objectContaining({
        code: 'INVALID_INBODY_IMAGE',
      }),
    );
  });

  it('TC-V2-A04 [Hardening — FN-03.3, AC-9, R7.1]: returns 503 with code OCR_UNAVAILABLE (never legacy AI_SERVICE_UNAVAILABLE) when OCR service is unreachable or unhealthy', async () => {
    const validBase64 = Buffer.from('inbody-photo').toString('base64');

    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed: ECONNREFUSED'));

    const resConnRefused = await request(app.getHttpServer())
      .post('/api/v1/inbody/scan')
      .send({ imageBase64: validBase64, mimeType: 'image/jpeg' })
      .expect(503);

    expect((resConnRefused.body as { code?: unknown }).code).toBe('OCR_UNAVAILABLE');

    fetchMock.mockResolvedValueOnce(
      new Response('RapidOCR worker crashed', { status: 503 }),
    );

    const resUpstream503 = await request(app.getHttpServer())
      .post('/api/v1/inbody/scan')
      .send({ imageBase64: validBase64, mimeType: 'image/png' })
      .expect(503);

    expect((resUpstream503.body as { code?: unknown }).code).toBe('OCR_UNAVAILABLE');
  });

  it('TC-V2-A05 [Hardening — FN-03.3, AC-9, R7.1]: returns 504 with code OCR_TIMEOUT (never legacy AI_TIMEOUT) when OCR extraction exceeds deadline', async () => {
    const validBase64 = Buffer.from('inbody-photo').toString('base64');

    const timeoutErr = new Error('The operation was aborted due to timeout');
    timeoutErr.name = 'TimeoutError';
    fetchMock.mockRejectedValueOnce(timeoutErr);

    const resTimeout = await request(app.getHttpServer())
      .post('/api/v1/inbody/scan')
      .send({ imageBase64: validBase64, mimeType: 'image/webp' })
      .expect(504);

    expect((resTimeout.body as { code?: unknown }).code).toBe('OCR_TIMEOUT');
  });

  it('TC-V2-A06 [Hardening — Section 4.2, AC-4, R3.7]: accepts optional timezoneOffsetMinutes and normalizes printed wall-clock measuredAt to accurate UTC ISO 8601', async () => {
    const validBase64 = Buffer.from('vietnam-inbody-270s-photo').toString('base64');

    fetchMock.mockResolvedValueOnce(
      buildMockOcrExtractResponse({
        isValidInBodySheet: true,
        extraction: {
          metrics: {
            measuredAt: '24. 12. 2025 07:42',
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
          confidence: VALID_CONFIDENCE,
          warnings: [],
        },
      }),
    );

    // Vietnam gym is UTC+7 -> JS Date.getTimezoneOffset() === -420 minutes.
    // Printed "24. 12. 2025 07:42" local wall-clock MUST normalize to 2025-12-24T00:42:00.000Z.
    const res = await request(app.getHttpServer())
      .post('/api/v1/inbody/scan')
      .send({
        imageBase64: validBase64,
        mimeType: 'image/jpeg',
        timezoneOffsetMinutes: -420,
      })
      .expect(200);

    const parsed = InBodyExtractionSchema.parse(res.body);
    expect(parsed.metrics.measuredAt).toBe('2025-12-24T00:42:00.000Z');
  });

  it('TC-V2-A07 [Hardening — Section 4.4, R6.1, R8.5]: never writes raw imageBase64 or sheet PII to console or stdout/stderr logs on success or error', async () => {
    const sensitiveRawMarker = 'SENSITIVE_BIOMETRIC_INBODY_PHOTO_PAYLOAD_DO_NOT_LOG_987654321';
    const sensitiveBase64 = Buffer.from(sensitiveRawMarker).toString('base64');

    const capturedLogs: string[] = [];
    const recordArgs = (...args: readonly unknown[]) => {
      capturedLogs.push(args.map((item) => String(item)).join(' '));
    };

    vi.spyOn(console, 'log').mockImplementation(recordArgs);
    vi.spyOn(console, 'info').mockImplementation(recordArgs);
    vi.spyOn(console, 'warn').mockImplementation(recordArgs);
    vi.spyOn(console, 'error').mockImplementation(recordArgs);

    fetchMock.mockRejectedValueOnce(new Error('Upstream OCR connection reset'));

    await request(app.getHttpServer())
      .post('/api/v1/inbody/scan')
      .send({
        imageBase64: sensitiveBase64,
        mimeType: 'image/jpeg',
      })
      .expect(503);

    const combinedLogOutput = capturedLogs.join('\n');
    expect(combinedLogOutput).not.toContain(sensitiveBase64);
    expect(combinedLogOutput).not.toContain(sensitiveRawMarker);
  });
});
