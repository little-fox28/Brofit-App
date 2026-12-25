import { Module } from '@nestjs/common';
import { getApiEnv } from '../config/env.js';
import { DRIZZLE_DB, type ApiDatabase } from '../db/database.module.js';
import { InMemorySyncStore } from './in-memory-sync.store.js';
import { PostgresDrizzleSyncStore } from './postgres-drizzle-sync.store.js';
import { SYNC_STORE, type ISyncStore } from './sync-store.port.js';
import { SyncController } from './sync.controller.js';
import { SyncService } from './sync.service.js';

@Module({
  controllers: [SyncController],
  providers: [
    {
      provide: SYNC_STORE,
      inject: [DRIZZLE_DB],
      useFactory: (db: ApiDatabase | null): ISyncStore => {
        if (getApiEnv().syncStoreDriver === 'memory' || !db) {
          return new InMemorySyncStore();
        }
        return new PostgresDrizzleSyncStore(db);
      },
    },
    SyncService,
  ],
  exports: [SyncService, SYNC_STORE],
})
export class SyncModule {}
