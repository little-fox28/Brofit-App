import { Injectable } from '@nestjs/common';
import { SyncService } from './sync/sync.service.js';

export interface ApiHealthStatus {
  status: 'ok';
  service: '@brofit/api';
  syncStoreDriver: string;
  timestamp: number;
}

@Injectable()
export class AppService {
  constructor(private readonly syncService: SyncService) {}

  getHealth(): ApiHealthStatus {
    return {
      status: 'ok',
      service: '@brofit/api',
      syncStoreDriver: this.syncService.driverName,
      timestamp: Date.now(),
    };
  }
}
