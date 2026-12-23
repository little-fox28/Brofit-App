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
  INBODY_VISION_PROVIDER,
  InBodyVisionTimeoutError,
  type InBodyVisionProvider,
  type VisionExtractionResult,
} from './inbody-vision.port.js';

@Injectable()
export class InBodyService {
  constructor(
    @Inject(INBODY_VISION_PROVIDER)
    private readonly visionProvider: InBodyVisionProvider,
  ) {}

  async scan(request: InBodyScanRequest): Promise<InBodyExtractionDto> {
    const result = await this.invokeVisionProvider(request);

    if (!result.isValidInBodySheet) {
      throw new UnprocessableEntityException({
        code: 'INVALID_INBODY_IMAGE',
        message: result.reason ?? 'Could not detect a readable InBody composition sheet.',
      });
    }

    const normalized = this.normalizeExtraction(result.extraction);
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

  private async invokeVisionProvider(
    request: InBodyScanRequest,
  ): Promise<VisionExtractionResult> {
    try {
      return await this.visionProvider.extractFromImage(request);
    } catch (error: unknown) {
      if (error instanceof HttpException) {
        throw error;
      }

      if (this.isTimeoutFailure(error)) {
        throw new GatewayTimeoutException({
          code: 'AI_TIMEOUT',
          message: 'InBody AI extraction timed out. Please retry or enter metrics manually.',
        });
      }

      throw new ServiceUnavailableException({
        code: 'AI_SERVICE_UNAVAILABLE',
        message:
          'InBody AI service is currently unavailable. Please retry or enter metrics manually.',
      });
    }
  }

  private normalizeExtraction(extraction: InBodyExtractionDto): InBodyExtractionDto {
    const rawMeasuredAt = extraction.metrics.measuredAt;
    if (rawMeasuredAt === null) {
      return extraction;
    }

    const normalizedDate = normalizeInBodyDateString(rawMeasuredAt);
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
    if (error instanceof InBodyVisionTimeoutError) {
      return true;
    }
    if (error instanceof Error) {
      return error.name === 'TimeoutError' || error.name === 'AbortError';
    }
    return false;
  }
}
