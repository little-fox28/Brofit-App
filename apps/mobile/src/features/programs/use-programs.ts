import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/lib/query-client';
import {
  createProgramWithExercises,
  listProgramsWithSlots,
  type CreateProgramInput,
} from './programs.repository';

export function useProgramsQuery() {
  return useQuery({
    queryKey: queryKeys.programs,
    queryFn: listProgramsWithSlots,
  });
}

export function useCreateProgramMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateProgramInput) => createProgramWithExercises(input),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: queryKeys.programs }),
        qc.invalidateQueries({ queryKey: queryKeys.syncSummary }),
      ]);
    },
  });
}
