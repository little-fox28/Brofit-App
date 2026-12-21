import { motionTokens } from '@brofit/ui-tokens';
import React, { useEffect } from 'react';
import { Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { SoftCard } from './soft-card';

export type ProgressBarHeight = 'md' | 'lg';

export interface HeroCardProps {
  label: string;
  value: string | number;
  unit?: string;
  subtitle?: string;
  progress: number;
  progressSize?: ProgressBarHeight;
  className?: string;
  testID?: string;
}

function clampProgress(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function HeroCardComponent({
  label,
  value,
  unit,
  subtitle,
  progress,
  progressSize = 'lg',
  className = '',
  testID,
}: HeroCardProps): React.JSX.Element {
  const clamped = clampProgress(progress);
  const animatedProgress = useSharedValue(clamped);

  useEffect(() => {
    animatedProgress.value = withTiming(clamped, {
      duration: motionTokens.progressDurationMs,
      easing: Easing.out(Easing.cubic),
    });
  }, [animatedProgress, clamped]);

  const fillStyle = useAnimatedStyle(() => ({
    transform: [{ scaleX: animatedProgress.value }],
  }));

  const barHeightClass = progressSize === 'lg' ? 'h-progress-lg' : 'h-progress';

  return (
    <SoftCard testID={testID} className={`p-6 gap-4 ${className}`}>
      <View className="gap-1.5">
        <Text className="font-medium text-section uppercase text-label-secondary">
          {label}
        </Text>

        <View className="flex-row items-baseline gap-2">
          <Text className="font-bold text-headline tracking-tight text-label">
            {String(value)}
          </Text>
          {unit ? (
            <Text className="font-medium text-caption uppercase text-label-secondary">
              {unit}
            </Text>
          ) : null}
        </View>

        {subtitle ? (
          <Text className="font-normal text-caption text-label-secondary">{subtitle}</Text>
        ) : null}
      </View>

      <View
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: 100, now: Math.round(clamped * 100) }}
        className={`w-full rounded-pill bg-surface-secondary overflow-hidden ${barHeightClass}`}
      >
        <Animated.View
          style={[fillStyle, { transformOrigin: 'left' }]}
          className="w-full h-full rounded-pill bg-primary"
        />
      </View>
    </SoftCard>
  );
}

export const HeroCard = React.memo(HeroCardComponent);
HeroCard.displayName = 'HeroCard';
