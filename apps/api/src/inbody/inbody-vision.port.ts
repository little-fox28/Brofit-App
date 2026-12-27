import type { InBodyExtractionDto, InBodyScanRequest } from '@brofit/shared';

/**
 * Unified NestJS Dependency Injection token decoupling `InBodyService` from concrete
 * extraction providers (`LocalTwoStepExtractorProvider` in local dev, `GeminiInBodyVisionAdapter`
 * in production).
 */
export const INBODY_EXTRACTOR_PROVIDER = Symbol('INBODY_EXTRACTOR_PROVIDER');

/** Backward-compatible DI token alias referencing the exact same symbol. */
export const INBODY_VISION_PROVIDER = INBODY_EXTRACTOR_PROVIDER;

export type VisionExtractionResult =
  | { isValidInBodySheet: true; extraction: InBodyExtractionDto }
  | { isValidInBodySheet: false; reason?: string };

export interface InBodyExtractorProvider {
  extractFromImage(request: InBodyScanRequest): Promise<VisionExtractionResult>;
}

/** Backward-compatible interface alias for existing Vision provider consumers. */
export type InBodyVisionProvider = InBodyExtractorProvider;

// ---------------------------------------------------------------------------- 2-Step Local Contracts
/** 4-point clockwise polygon bounding box returned by RapidOCR (`[[x1,y1], [x2,y2], [x3,y3], [x4,y4]]`). */
export type OcrBoundingBox = readonly [
  readonly [number, number],
  readonly [number, number],
  readonly [number, number],
  readonly [number, number],
];

export interface OcrDetectedLine {
  readonly text: string;
  readonly confidence: number;
  readonly box: OcrBoundingBox;
}

/** HTTP POST `/ocr` request payload sent to `services/ocr-local`. */
export interface OcrServiceRequest {
  readonly imageBase64: string;
  readonly mimeType: InBodyScanRequest['mimeType'];
}

/** HTTP POST `/ocr` response payload returned by `services/ocr-local` in `(y, x)` reading order. */
export interface OcrServiceResponse {
  readonly text: string;
  readonly lines: readonly OcrDetectedLine[];
}

export interface LocalTwoStepExtractorOptions {
  /** Base URL of the local CPU RapidOCR FastAPI service (default `'http://localhost:8001'`). */
  readonly ocrServiceUrl?: string;
  /** Base URL of the local Ollama server (default `'http://localhost:11434'`). */
  readonly ollamaBaseUrl?: string;
  /** Text-only Ollama model name (default `'qwen2.5:3b'`). */
  readonly ollamaModel?: string;
  /** Ollama `keep_alive` duration keeping the model warm in VRAM (default `'30m'`). */
  readonly ollamaKeepAlive?: string;
  /** Minimum trimmed OCR character count required before invoking Ollama (default `20`). */
  readonly minOcrChars?: number;
  /** Step 1 RapidOCR HTTP timeout in milliseconds (default `10_000`). */
  readonly ocrTimeoutMs?: number;
  /** Step 2 Ollama `/api/chat` HTTP timeout in milliseconds (default `20_000`). */
  readonly ollamaTimeoutMs?: number;
  /**
   * Optional fetch override for dependency injection.
   * Implementations MUST fall back to `globalThis.fetch` at call time so Vitest
   * `vi.stubGlobal('fetch', ...)` mocks work seamlessly.
   */
  readonly fetchFn?: typeof fetch;
}

/** Raised when an upstream Vision / OCR / LLM request exceeds its timeout or is aborted. */
export class InBodyVisionTimeoutError extends Error {
  constructor(message = 'InBody Vision provider timed out', options?: ErrorOptions) {
    super(message, options);
    this.name = 'InBodyVisionTimeoutError';
  }
}

/** Raised when an extraction provider is unconfigured, unreachable, or returns malformed output. */
export class InBodyVisionUnavailableError extends Error {
  constructor(message = 'InBody Vision provider is unavailable', options?: ErrorOptions) {
    super(message, options);
    this.name = 'InBodyVisionUnavailableError';
  }
}
