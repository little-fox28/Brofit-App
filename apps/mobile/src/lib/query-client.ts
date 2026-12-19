import { QueryClient } from '@tanstack/react-query';

/**
 * Offline-First TanStack Query client.
 *
 * Trade-off: TanStack Query defaults `networkMode` to `'online'`, which pauses queries/mutations
 * whenever the OS reports no internet connection (e.g. basement gym / Airplane Mode). Because our
 * primary reads hit local `expo-sqlite`, we set `networkMode: 'always'` so local reads & local
 * writes execute instantaneously offline, while explicit sync mutations handle HTTP errors directly.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      networkMode: 'always',
      staleTime: 30_000,
      gcTime: 1000 * 60 * 30,
      retry: false,
    },
    mutations: {
      networkMode: 'always',
      retry: 0,
    },
  },
});

export const queryKeys = {
  exercises: ['exercises'] as const,
  programs: ['programs'] as const,
  workoutHistory: ['workouts', 'history'] as const,
  syncSummary: ['sync', 'summary'] as const,
} as const;
