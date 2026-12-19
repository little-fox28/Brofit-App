import type {
  SyncPullQuery,
  SyncPullResponse,
  SyncPushRequest,
  SyncPushResponse,
} from '@brofit/shared';
import { Inject, Injectable } from '@nestjs/common';
import { SYNC_STORE, type ISyncStore } from './sync-store.port.js';

@Injectable()
export class SyncService {
  constructor(@Inject(SYNC_STORE) private readonly store: ISyncStore) {}

  get driverName(): ISyncStore['driverName'] {
    return this.store.driverName;
  }

  push(payload: SyncPushRequest): Promise<SyncPushResponse> {
    return this.store.pushChanges(payload);
  }

  pull(query: SyncPullQuery): Promise<SyncPullResponse> {
    return this.store.pullChanges(query.since);
  }
}
