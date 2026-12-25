import {
  inbodyScanRequestSchema,
  type InBodyExtractionDto,
  type InBodyScanRequest,
} from '@brofit/shared';
import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { InBodyService } from './inbody.service.js';

@Controller('inbody')
export class InBodyController {
  constructor(private readonly inBodyService: InBodyService) {}

  @Post('scan')
  @HttpCode(HttpStatus.OK)
  scan(
    @Body({ schema: inbodyScanRequestSchema }) body: InBodyScanRequest,
  ): Promise<InBodyExtractionDto> {
    return this.inBodyService.scan(body);
  }
}
