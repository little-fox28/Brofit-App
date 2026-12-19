import {
  syncPullQuerySchema,
  syncPushRequestSchema,
  type SyncPullQuery,
  type SyncPullResponse,
  type SyncPushRequest,
  type SyncPushResponse,
} from '@brofit/shared';
import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query } from '@nestjs/common';
import { SyncService } from './sync.service.js';

@Controller('sync')
export class SyncController {
  constructor(private readonly syncService: SyncService) {}

  @Post('push')
  @HttpCode(HttpStatus.OK)
  push(
    @Body({ schema: syncPushRequestSchema }) body: SyncPushRequest,
  ): Promise<SyncPushResponse> {
    return this.syncService.push(body);
  }

  @Get('pull')
  pull(
    @Query({ schema: syncPullQuerySchema }) query: SyncPullQuery,
  ): Promise<SyncPullResponse> {
    return this.syncService.pull(query);
  }
}
