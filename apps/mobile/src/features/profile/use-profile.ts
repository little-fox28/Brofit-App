import type { UserProfileFields } from '@brofit/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/lib/query-client';
import { getActiveUserProfile, updateUserProfile } from './profile.repository';

export function useUserProfileQuery() {
  return useQuery({
    queryKey: queryKeys.profile,
    queryFn: getActiveUserProfile,
    staleTime: Number.POSITIVE_INFINITY,
  });
}

export function useUpdateUserProfileMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (patch: Partial<UserProfileFields>) => updateUserProfile(patch),
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.profile, updated);
      void queryClient.invalidateQueries({ queryKey: queryKeys.profile });
    },
  });
}
