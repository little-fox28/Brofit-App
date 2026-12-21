import React from 'react';
import { Text, View } from 'react-native';
import { Button } from './button';
import { SoftCard } from './soft-card';

export interface RestTimerProps {
  remainingSeconds: number;
  label?: string;
  skipLabel?: string;
  onSkip: () => void;
  disabled?: boolean;
  className?: string;
  testID?: string;
}

function formatSeconds(totalSeconds: number): string {
  const safe = Number.isFinite(totalSeconds) ? Math.max(0, Math.floor(totalSeconds)) : 0;
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function RestTimerComponent({
  remainingSeconds,
  label = 'REST TIMER',
  skipLabel = 'SKIP',
  onSkip,
  disabled = false,
  className = '',
  testID,
}: RestTimerProps): React.JSX.Element {
  return (
    <SoftCard
      testID={testID}
      className={`p-6 gap-4 flex-row items-center justify-between ${className}`}
    >
      <View className="flex-1 gap-0.5">
        <Text className="font-medium text-section uppercase text-label-secondary">
          {label}
        </Text>
        <Text
          accessibilityRole="timer"
          className="font-bold text-timer tracking-tight text-label"
        >
          {formatSeconds(remainingSeconds)}
        </Text>
      </View>

      <Button
        label={skipLabel}
        variant="primary"
        fullWidth={false}
        disabled={disabled}
        onPress={onSkip}
        accessibilityLabel={`${skipLabel} ${label}`}
      />
    </SoftCard>
  );
}

export const RestTimer = React.memo(RestTimerComponent);
RestTimer.displayName = 'RestTimer';
