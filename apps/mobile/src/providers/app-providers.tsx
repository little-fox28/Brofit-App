import { QueryClientProvider } from '@tanstack/react-query';
import React from 'react';
import { I18nextProvider } from 'react-i18next';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GlobalErrorBoundary } from '@/components/feedback/global-error-boundary';
import { ToastProvider } from '@/components/feedback/toast-provider';
import { i18n } from '@/lib/i18n';
import { queryClient } from '@/lib/query-client';
import { ThemeProvider } from '@/providers/theme-provider';
import { NativeServicesProvider } from '@/services/native';

/**
 * Root provider composition order (Spec 000):
 * GestureHandler → SafeArea → i18n → Theme → GlobalErrorBoundary → QueryClient → NativeServices → Toast.
 */
export function AppProviders({ children }: { children: React.ReactNode }): React.JSX.Element {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <I18nextProvider i18n={i18n}>
          <ThemeProvider>
            <GlobalErrorBoundary>
              <QueryClientProvider client={queryClient}>
                <NativeServicesProvider>
                  <ToastProvider>{children}</ToastProvider>
                </NativeServicesProvider>
              </QueryClientProvider>
            </GlobalErrorBoundary>
          </ThemeProvider>
        </I18nextProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
