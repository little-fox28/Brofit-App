import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/lib/query-client';
import { useNativeServices } from '@/services/native';
import {
  commitActiveWorkoutToSqlite,
  listRecentWorkoutHistory,
  softDeleteWorkoutSession,
} from '../services/commit-workout';
import { useActiveWorkoutStore, type ActiveWorkoutDraft } from '../store/active-workout.store';

export function useWorkoutHistoryQuery() {
  return useQuery({
    queryKey: queryKeys.workoutHistory,
    queryFn: () => listRecentWorkoutHistory(25),
  });
}

export function useFinishWorkoutMutation() {
  const qc = useQueryClient();
  const { health, backgroundTimer } = useNativeServices();
  const clearDraft = useActiveWorkoutStore((s) => s.clearDraft);

  return useMutation({
    mutationFn: async (draft: ActiveWorkoutDraft) => {
      const result = await commitActiveWorkoutToSqlite(draft, health);
      await backgroundTimer.cancelRestTimer();
      clearDraft();
      return result;
    },
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: queryKeys.workoutHistory }),
        qc.invalidateQueries({ queryKey: queryKeys.syncSummary }),
      ]);
    },
  });
}

export function useDeleteWorkoutMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (sessionId: string) => softDeleteWorkoutSession(sessionId),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: queryKeys.workoutHistory }),
        qc.invalidateQueries({ queryKey: queryKeys.syncSummary }),
      ]);
    },
  });
}
