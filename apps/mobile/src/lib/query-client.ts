import { onlineManager, QueryClient } from '@tanstack/react-query';
import * as Network from 'expo-network';

// Keep TanStack Query aware of OS connectivity changes without blocking offline SQLite reads.
onlineManager.setEventListener((setOnline) => {
  void Network.getNetworkStateAsync()
    .then((state) => {
      setOnline(Boolean(state.isConnected && state.isInternetReachable !== false));
    })
    .catch(() => {
      // Leave current state untouched if platform probe fails.
    });

  const subscription = Network.addNetworkStateListener((state) => {
    setOnline(Boolean(state.isConnected && state.isInternetReachable !== false));
  });

  return () => {
    subscription.remove();
  };
});

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      networkMode: 'offlineFirst',
      staleTime: 30_000,
      gcTime: 1000 * 60 * 30,
      retry: 1,
    },
    mutations: {
      networkMode: 'offlineFirst',
      retry: 0,
    },
  },
});

export const queryKeys = {
  exercises: ['exercises'] as const,
  programs: ['programs'] as const,
  workoutHistory: ['workouts', 'history'] as const,
  syncSummary: ['sync', 'summary'] as const,
  profile: ['profile'] as const,
  inbodyRecords: ['inbody', 'records'] as const,
} as const;
