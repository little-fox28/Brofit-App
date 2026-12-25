import type { InBodyScanRequest } from '@brofit/shared';
import { Module } from '@nestjs/common';
import {
  INBODY_VISION_PROVIDER,
  InBodyVisionUnavailableError,
  type InBodyVisionProvider,
  type VisionExtractionResult,
} from './inbody-vision.port.js';
import { InBodyController } from './inbody.controller.js';
import { InBodyService } from './inbody.service.js';

/**
 * Safe default provider bound until concrete Vision LLM adapters (Gemini / Local AI)
 * are wired via `InBodyVisionProviderFactory` in Wave 3.
 */
class UnconfiguredInBodyVisionProvider implements InBodyVisionProvider {
  extractFromImage(_request: InBodyScanRequest): Promise<VisionExtractionResult> {
    return Promise.reject(
      new InBodyVisionUnavailableError(
        'InBody Vision provider is not configured. Configure INBODY_VISION_DRIVER in apps/api.',
      ),
    );
  }
}

@Module({
  controllers: [InBodyController],
  providers: [
    {
      provide: INBODY_VISION_PROVIDER,
      useClass: UnconfiguredInBodyVisionProvider,
    },
    InBodyService,
  ],
  exports: [InBodyService, INBODY_VISION_PROVIDER],
})
export class InBodyModule {}
