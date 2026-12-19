import type {
  SyncPullResponse,
  SyncPushRequest,
  SyncPushResponse,
} from '@brofit/shared';

export const SYNC_STORE = Symbol('SYNC_STORE');

export interface ISyncStore {
  readonly driverName: 'postgres-drizzle' | 'in-memory';
  pushChanges(request: SyncPushRequest): Promise<SyncPushResponse>;
  pullChanges(since: number): Promise<SyncPullResponse>;
}
