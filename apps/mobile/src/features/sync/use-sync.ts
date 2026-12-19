import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/lib/query-client';
import {
  getSyncQueueSummary,
  requeueFailedSyncRows,
  runExplicitSync,
} from './sync-queue.service';

export function useSyncSummaryQuery() {
  return useQuery({
    queryKey: queryKeys.syncSummary,
    queryFn: getSyncQueueSummary,
  });
}

export function useRunSyncMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (overrideApiUrl?: string) => runExplicitSync(overrideApiUrl),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: queryKeys.syncSummary }),
        qc.invalidateQueries({ queryKey: queryKeys.exercises }),
        qc.invalidateQueries({ queryKey: queryKeys.programs }),
        qc.invalidateQueries({ queryKey: queryKeys.workoutHistory }),
      ]);
    },
  });
}

export function useRequeueFailedMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => requeueFailedSyncRows(),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: queryKeys.syncSummary });
    },
  });
}
