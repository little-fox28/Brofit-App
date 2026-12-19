import { Controller, Get } from '@nestjs/common';
import { AppService, type ApiHealthStatus } from './app.service.js';

@Controller('health')
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  getHealth(): ApiHealthStatus {
    return this.appService.getHealth();
  }
}
