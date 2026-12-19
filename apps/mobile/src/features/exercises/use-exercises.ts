import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/lib/query-client';
import {
  createCustomExercise,
  listActiveExercises,
  softDeleteExercise,
  type CreateExerciseInput,
} from './exercises.repository';

export function useExercisesQuery() {
  return useQuery({
    queryKey: queryKeys.exercises,
    queryFn: listActiveExercises,
  });
}

export function useCreateExerciseMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateExerciseInput) => createCustomExercise(input),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: queryKeys.exercises }),
        qc.invalidateQueries({ queryKey: queryKeys.syncSummary }),
      ]);
    },
  });
}

export function useDeleteExerciseMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => softDeleteExercise(id),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: queryKeys.exercises }),
        qc.invalidateQueries({ queryKey: queryKeys.syncSummary }),
      ]);
    },
  });
}
