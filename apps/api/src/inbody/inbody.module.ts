import { Module } from '@nestjs/common';
import { getApiEnv } from '../config/env.js';
import { INBODY_OCR_EXTRACTOR, type InBodyOcrExtractor } from './inbody-ocr.port.js';
import { InBodyController } from './inbody.controller.js';
import { InBodyService } from './inbody.service.js';
import { LocalOcrInBodyExtractor } from './providers/local-ocr.extractor.js';

@Module({
  controllers: [InBodyController],
  providers: [
    {
      provide: INBODY_OCR_EXTRACTOR,
      useFactory: (): InBodyOcrExtractor =>
        new LocalOcrInBodyExtractor({
          ocrServiceUrl: getApiEnv().ocrServiceUrl,
        }),
    },
    InBodyService,
  ],
  exports: [InBodyService, INBODY_OCR_EXTRACTOR],
})
export class InBodyModule {}
