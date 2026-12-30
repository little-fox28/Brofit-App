import {
  InBodyExtractionSchema,
  evaluateInBodyExtraction,
  normalizeInBodyDateString,
  type InBodyExtractionDto,
  type InBodyScanRequest,
} from '@brofit/shared';
import {
  GatewayTimeoutException,
  HttpException,
  Inject,
  Injectable,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  INBODY_OCR_EXTRACTOR,
  InBodyOcrTimeoutError,
  type InBodyOcrExtractionResult,
  type InBodyOcrExtractor,
} from './inbody-ocr.port.js';

@Injectable()
export class InBodyService {
  constructor(
    @Inject(INBODY_OCR_EXTRACTOR)
    private readonly ocrExtractor: InBodyOcrExtractor,
  ) { }

  async scan(request: InBodyScanRequest): Promise<InBodyExtractionDto> {
    const result = await this.invokeOcrExtractor(request);

    if (!result.isValidInBodySheet) {
      throw new UnprocessableEntityException({
        code: 'INVALID_INBODY_IMAGE',
        message: result.reason ?? 'Could not detect a readable InBody composition sheet.',
      });
    }

    const normalized = this.normalizeExtraction(result.extraction, request);
    const evaluation = evaluateInBodyExtraction(normalized);
    if (evaluation.status === 'invalid_image') {
      throw new UnprocessableEntityException({
        code: 'INVALID_INBODY_IMAGE',
        message: 'No readable InBody metrics could be extracted from this image.',
      });
    }

    const validated = InBodyExtractionSchema.safeParse(normalized);
    if (!validated.success) {
      throw new UnprocessableEntityException({
        code: 'INVALID_INBODY_IMAGE',
        message:
          validated.error.issues[0]?.message ??
          'Extracted InBody metrics failed physiological validation.',
      });
    }

    return validated.data;
  }

  private async invokeOcrExtractor(request: InBodyScanRequest): Promise<InBodyOcrExtractionResult> {
    try {
      return await this.ocrExtractor.extractFromImage(request);
    } catch (error: unknown) {
      if (error instanceof HttpException) {
        throw error;
      }

      if (this.isTimeoutFailure(error)) {
        throw new GatewayTimeoutException({
          code: 'OCR_TIMEOUT',
          message: 'InBody OCR extraction timed out. Please retry or enter metrics manually.',
        });
      }

      throw new ServiceUnavailableException({
        code: 'OCR_UNAVAILABLE',
        message:
          'InBody OCR service is currently unavailable. Please retry or enter metrics manually.',
      });
    }
  }

  private normalizeExtraction(extraction: InBodyExtractionDto, request: InBodyScanRequest): InBodyExtractionDto {
    const rawMeasuredAt = extraction.metrics.measuredAt;
    if (rawMeasuredAt === null) {
      return extraction;
    }

    const normalizedDate = normalizeInBodyDateString(rawMeasuredAt, Date.now(), request.timezoneOffsetMinutes ?? 0);
    if (normalizedDate === null) {
      return {
        ...extraction,
        metrics: {
          ...extraction.metrics,
          measuredAt: null,
        },
        confidence: {
          ...extraction.confidence,
          measuredAt: 'low',
        },
      };
    }

    return {
      ...extraction,
      metrics: {
        ...extraction.metrics,
        measuredAt: normalizedDate,
      },
    };
  }

  private isTimeoutFailure(error: unknown): boolean {
    if (error instanceof InBodyOcrTimeoutError) {
      return true;
    }
    if (error instanceof Error) {
      return error.name === 'TimeoutError' || error.name === 'AbortError';
    }
    return false;
  }
}
