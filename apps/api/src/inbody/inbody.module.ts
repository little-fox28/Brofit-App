import type { InBodyScanRequest } from '@brofit/shared';
import { Module } from '@nestjs/common';
import { InBodyVisionProviderFactory } from './inbody-vision.factory.js';
import {
  INBODY_VISION_PROVIDER,
  InBodyVisionUnavailableError,
  type InBodyVisionProvider,
  type VisionExtractionResult,
} from './inbody-vision.port.js';
import { InBodyController } from './inbody.controller.js';
import { InBodyService } from './inbody.service.js';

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
      useFactory: (): InBodyVisionProvider => InBodyVisionProviderFactory.create(process.env),
    },
    InBodyService,
  ],
  exports: [InBodyService, INBODY_VISION_PROVIDER],
})
export class InBodyModule { }