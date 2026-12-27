import type { InBodyScanRequest } from '@brofit/shared';
import { Module } from '@nestjs/common';
import { getApiEnv } from '../config/env.js';
import { InBodyVisionProviderFactory } from './inbody-vision.factory.js';
import {
  INBODY_VISION_PROVIDER,
  type InBodyVisionProvider,
  type VisionExtractionResult,
} from './inbody-vision.port.js';
import { InBodyController } from './inbody.controller.js';
import { InBodyService } from './inbody.service.js';

@Module({
  controllers: [InBodyController],
  providers: [
    {
      provide: INBODY_VISION_PROVIDER,
      useFactory: (): InBodyVisionProvider => ({
        extractFromImage(request: InBodyScanRequest): Promise<VisionExtractionResult> {
          return InBodyVisionProviderFactory.fromApiEnv(getApiEnv()).extractFromImage(request);
        },
      }),
    },
    InBodyService,
  ],
  exports: [InBodyService, INBODY_VISION_PROVIDER],
})
export class InBodyModule {}
