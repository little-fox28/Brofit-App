import '../../global.css';

import { colors } from '@brofit/ui-tokens';
import { QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useDatabaseInit } from '@/db/client';
import { queryClient } from '@/lib/query-client';
import { NativeServicesProvider } from '@/services/native';

export default function RootLayout(): React.JSX.Element | null {
  const { isReady, error } = useDatabaseInit();

  if (error) {
    throw error;
  }

  if (!isReady) {
    return null;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.background.DEFAULT }}>
      <QueryClientProvider client={queryClient}>
        <NativeServicesProvider>
          <StatusBar style="light" />
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: colors.background.DEFAULT },
            }}
          />
        </NativeServicesProvider>
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}
