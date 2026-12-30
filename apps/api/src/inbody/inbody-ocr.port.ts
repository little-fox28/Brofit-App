import type { InBodyExtractionDto, InBodyScanRequest } from '@brofit/shared';

/** NestJS Dependency Injection token for the local Pure-OCR InBody extraction service. */
export const INBODY_OCR_EXTRACTOR = Symbol('INBODY_OCR_EXTRACTOR');

/** Canonical HTTP error codes emitted by `POST /api/v1/inbody/scan` (Spec 003 v2 FN-03.3, AC-9). */
export type InBodyApiErrorCode =
  | 'INVALID_REQUEST'
  | 'INVALID_INBODY_IMAGE'
  | 'OCR_UNAVAILABLE'
  | 'OCR_TIMEOUT';

export type InBodyOcrExtractionResult =
  | { readonly isValidInBodySheet: true; readonly extraction: InBodyExtractionDto }
  | { readonly isValidInBodySheet: false; readonly reason?: string };

export interface InBodyOcrExtractor {
  extractFromImage(request: InBodyScanRequest): Promise<InBodyOcrExtractionResult>;
}

/** HTTP `POST /extract` request payload sent to `services/ocr-local`. */
export interface OcrExtractServiceRequest {
  readonly imageBase64: string;
  readonly mimeType: InBodyScanRequest['mimeType'];
  /**
   * Optional client timezone offset in minutes matching JS `new Date().getTimezoneOffset()`
   * (e.g. Vietnam UTC+7 = `-420`, US EST UTC-5 = `+300`).
   */
  readonly timezoneOffsetMinutes?: number | undefined;
}

/** Raw HTTP `POST /extract` response envelope returned by `services/ocr-local` prior to Zod validation. */
export interface OcrExtractServiceResponse {
  readonly isValidInBodySheet: boolean;
  readonly reason?: string;
  readonly extraction?: unknown;
}

export interface LocalOcrExtractorOptions {
  /** Base URL of the CPU-only RapidOCR FastAPI service (default `'http://127.0.0.1:8001'`). */
  readonly ocrServiceUrl?: string;
  /** HTTP request timeout for `POST /extract` in milliseconds (default `60_000`). */
  readonly ocrTimeoutMs?: number;
  /**
   * Optional fetch override for dependency injection.
   * Falls back to `globalThis.fetch` at call time so Vitest `vi.stubGlobal('fetch', ...)` works seamlessly.
   */
  readonly fetchFn?: typeof fetch;
}

/** Raised when the local Pure-OCR microservice request exceeds its timeout or is aborted. */
export class InBodyOcrTimeoutError extends Error {
  constructor(message = 'InBody OCR extraction timed out', options?: ErrorOptions) {
    super(message, options);
    this.name = 'InBodyOcrTimeoutError';
  }
}

/** Raised when the local Pure-OCR microservice is unreachable, returns HTTP 5xx, or produces malformed JSON. */
export class InBodyOcrUnavailableError extends Error {
  constructor(message = 'InBody OCR service is unavailable', options?: ErrorOptions) {
    super(message, options);
    this.name = 'InBodyOcrUnavailableError';
  }
}
