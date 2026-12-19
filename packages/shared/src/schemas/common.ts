import { z } from 'zod';

/**
 * Local sync lifecycle of a row on the device.
 *  - PENDING: created/edited offline, not yet acknowledged by the API
 *  - SYNCED:  API acknowledged the exact `updatedAt` we sent
 *  - FAILED:  API rejected the row (validation/conflict); needs attention, never auto-retried forever
 *
 * NOTE: `syncStatus` is a *device-only* column. It is never sent over the wire.
 */
export const SYNC_STATUSES = ['PENDING', 'SYNCED', 'FAILED'] as const;
export const syncStatusSchema = z.enum(SYNC_STATUSES);
export type SyncStatus = z.infer<typeof syncStatusSchema>;

export const uuidSchema = z.uuid();

/**
 * All timestamps are Unix epoch milliseconds (UTC).
 * Trade-off: integers are timezone-free, cheap to index/compare in SQLite and Postgres, and make
 * Last-Write-Wins conflict resolution a plain numeric comparison. Format to local time only in UI.
 */
export const epochMsSchema = z.number().int().nonnegative();

/** Columns every syncable (workout-related) entity carries, on device and server. */
export const syncableEntitySchema = z.object({
  id: uuidSchema,
  createdAt: epochMsSchema,
  updatedAt: epochMsSchema,
  /** Soft delete tombstone. `null` = alive. Tombstones are synced so deletes propagate. */
  deletedAt: epochMsSchema.nullable(),
});
export type SyncableEntity = z.infer<typeof syncableEntitySchema>;
