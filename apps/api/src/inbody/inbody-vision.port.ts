import type { InBodyExtractionDto, InBodyScanRequest } from '@brofit/shared';

/** NestJS Dependency Injection token decoupling `InBodyService` from concrete Vision LLM adapters. */
export const INBODY_VISION_PROVIDER = Symbol('INBODY_VISION_PROVIDER');

export type VisionExtractionResult =
  | { isValidInBodySheet: true; extraction: InBodyExtractionDto }
  | { isValidInBodySheet: false; reason?: string };

export interface InBodyVisionProvider {
  extractFromImage(request: InBodyScanRequest): Promise<VisionExtractionResult>;
}

/** Raised when an upstream Vision LLM request exceeds the configured timeout or is aborted. */
export class InBodyVisionTimeoutError extends Error {
  constructor(message = 'InBody Vision provider timed out', options?: ErrorOptions) {
    super(message, options);
    this.name = 'InBodyVisionTimeoutError';
  }
}

/** Raised when a Vision LLM provider is unconfigured, unreachable, or returns malformed output. */
export class InBodyVisionUnavailableError extends Error {
  constructor(message = 'InBody Vision provider is unavailable', options?: ErrorOptions) {
    super(message, options);
    this.name = 'InBodyVisionUnavailableError';
  }
}
