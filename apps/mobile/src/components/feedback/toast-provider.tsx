import { spacing } from '@brofit/ui-tokens';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PlatformIcon } from '@/components/ui/platform-icon';
import { hapticError, hapticSuccess } from '@/lib/haptics';
import { useAppTheme } from '@/providers/theme-provider';

export type ToastTone = 'default' | 'success' | 'danger';

export interface ToastOptions {
  title: string;
  message?: string;
  tone?: ToastTone;
  durationMs?: number;
}

interface ActiveToast extends ToastOptions {
  id: number;
}

interface ToastContextValue {
  showToast: (options: ToastOptions) => void;
  hideToast: () => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const { colors, elevation } = useAppTheme();
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState<ActiveToast | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nextIdRef = useRef(1);

  const clearPendingTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const hideToast = useCallback(() => {
    clearPendingTimer();
    setToast(null);
  }, [clearPendingTimer]);

  const showToast = useCallback(
    ({ title, message, tone = 'success', durationMs = 2600 }: ToastOptions) => {
      clearPendingTimer();
      const id = nextIdRef.current++;
      setToast({ id, title, message, tone, durationMs });

      if (tone === 'danger') {
        void hapticError();
      } else {
        void hapticSuccess();
      }

      timerRef.current = setTimeout(() => {
        setToast((current) => (current?.id === id ? null : current));
      }, durationMs);
    },
    [clearPendingTimer],
  );

  useEffect(() => clearPendingTimer, [clearPendingTimer]);

  const value = useMemo<ToastContextValue>(
    () => ({ showToast, hideToast }),
    [showToast, hideToast],
  );

  const iconColor =
    toast?.tone === 'danger'
      ? colors.activity.move
      : toast?.tone === 'success'
        ? colors.activity.completed
        : colors.primary.DEFAULT;

  const iconName =
    toast?.tone === 'danger' ? 'warning' : toast?.tone === 'success' ? 'check' : 'bell';

  return (
    <ToastContext.Provider value={value}>
      {children}
      {toast ? (
        <Animated.View
          key={toast.id}
          entering={FadeInUp.duration(220)}
          exiting={FadeOutUp.duration(160)}
          pointerEvents="none"
          style={{ top: insets.top + spacing.sm }}
          className="absolute left-4 right-4"
        >
          <View
            style={elevation.toast}
            className="bg-surface rounded-tile p-4 flex-row items-center gap-4"
          >
            <View
              className={`h-chip w-chip rounded-pill items-center justify-center ${
                toast.tone === 'danger'
                  ? 'bg-activity-move/15'
                  : toast.tone === 'success'
                    ? 'bg-activity-completed/15'
                    : 'bg-primary-muted'
              }`}
            >
              <PlatformIcon name={iconName} size="sm" color={iconColor} weight="bold" />
            </View>
            <View className="flex-1 gap-0.5">
              <Text className="font-semibold text-subhead text-label">{toast.title}</Text>
              {toast.message ? (
                <Text className="font-normal text-caption text-label-secondary">{toast.message}</Text>
              ) : null}
            </View>
          </View>
        </Animated.View>
      ) : null}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be called inside <ToastProvider>.');
  }
  return ctx;
}
