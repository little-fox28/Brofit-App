import { motionTokens } from '@brofit/ui-tokens';
import React, { useCallback, useMemo } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { hapticLight } from '@/lib/haptics';
import { useAppTheme } from '@/providers/theme-provider';

const PRESS_SCALE = motionTokens.pressScale;
const PRESS_SPRING = motionTokens.spring;

export interface SoftCardProps {
  children: React.ReactNode;
  onPress?: () => void;
  variant?: 'card' | 'tile';
  className?: string;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  testID?: string;
}

interface PressableSoftCardProps extends Omit<SoftCardProps, 'onPress'> {
  onPress: () => void;
  radiusClass: string;
}

function PressableSoftCard({
  children,
  onPress,
  radiusClass,
  className = '',
  style,
  accessibilityLabel,
  testID,
}: PressableSoftCardProps): React.JSX.Element {
  const { elevation } = useAppTheme();
  const pressScale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pressScale.value }],
  }));

  const handlePress = useCallback(() => {
    void hapticLight();
    onPress();
  }, [onPress]);

  const tapGesture = useMemo(
    () =>
      Gesture.Tap()
        .maxDistance(10)
        .onBegin(() => {
          'worklet';
          pressScale.value = withSpring(PRESS_SCALE, PRESS_SPRING);
        })
        .onEnd((_event, success) => {
          'worklet';
          if (success) {
            scheduleOnRN(handlePress);
          }
        })
        .onFinalize(() => {
          'worklet';
          pressScale.value = withSpring(1, PRESS_SPRING);
        }),
    [handlePress, pressScale],
  );

  return (
    <GestureDetector gesture={tapGesture}>
      <Animated.View
        accessible
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        testID={testID}
        style={[elevation.card, animatedStyle, style]}
        className={`bg-surface ${radiusClass} ${className}`}
      >
        {children}
      </Animated.View>
    </GestureDetector>
  );
}

/**
 * Brofit Soft UI Surface Container:
 *  - Light mode: soft diffused shadow (`elevation.card`), NO harsh solid border.
 *  - Dark mode: tonal surface layered over background + ultra-subtle translucent highlight border.
 *  - When `onPress` is provided, scales smoothly to `0.97` on the UI thread via Gesture Handler
 *    + Reanimated and triggers async `expo-haptics` light impact. Static cards render a plain `View`.
 */
function SoftCardComponent({
  children,
  onPress,
  variant = 'card',
  className = '',
  style,
  accessibilityLabel,
  testID,
}: SoftCardProps): React.JSX.Element {
  const { elevation } = useAppTheme();

  const radiusClass =
    variant === 'tile'
      ? 'rounded-tile'
      : 'ios:rounded-card-ios android:rounded-card-android';

  if (!onPress) {
    return (
      <View
        testID={testID}
        style={[elevation.card, style]}
        className={`bg-surface ${radiusClass} ${className}`}
      >
        {children}
      </View>
    );
  }

  return (
    <PressableSoftCard
      onPress={onPress}
      radiusClass={radiusClass}
      className={className}
      style={style}
      accessibilityLabel={accessibilityLabel}
      testID={testID}
    >
      {children}
    </PressableSoftCard>
  );
}

export const SoftCard = React.memo(SoftCardComponent);
SoftCard.displayName = 'SoftCard';
