import { motionTokens } from '@brofit/ui-tokens';
import React, { useCallback, useMemo } from 'react';
import { Text } from 'react-native';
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

export type ButtonVariant = 'primary' | 'secondary';
export type ButtonSize = 'md' | 'lg';

export interface ButtonProps {
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  disabled?: boolean;
  fullWidth?: boolean;
  accessibilityLabel?: string;
  testID?: string;
  className?: string;
}

/**
 * Brofit Pill Button (Flat Apple HIG style — zero drop shadow / glow):
 *  - Primary: flat pink pill (`bg-primary`), semibold 16pt label.
 *  - Secondary: flat tonal pill (`bg-surface-secondary`), pink label.
 *  - Disabled: muted neutral surface, secondary label.
 *  - Tactile response: UI-thread 0.97 spring press scale via Gesture Handler + async `expo-haptics`.
 */
function ButtonComponent({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  disabled = false,
  fullWidth = true,
  accessibilityLabel,
  testID,
  className = '',
}: ButtonProps): React.JSX.Element {
  const { colors } = useAppTheme();
  const pressScale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pressScale.value }],
  }));

  const handlePress = useCallback(() => {
    if (disabled) return;
    void hapticLight();
    onPress?.();
  }, [disabled, onPress]);

  const tapGesture = useMemo(
    () =>
      Gesture.Tap()
        .enabled(!disabled)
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
    [disabled, handlePress, pressScale],
  );

  const heightClass = size === 'lg' ? 'h-button-lg' : 'h-button';
  const widthClass = fullWidth ? 'w-full' : 'self-start';

  const containerStateClass = disabled
    ? 'bg-surface-secondary'
    : variant === 'primary'
      ? 'bg-primary'
      : 'bg-surface-secondary';

  const labelStateClass = disabled
    ? 'text-label-secondary'
    : variant === 'primary'
      ? 'text-primary-on'
      : 'text-primary';

  const containerBg = disabled
    ? colors.surface.secondary
    : variant === 'primary'
      ? colors.primary.DEFAULT
      : colors.surface.secondary;

  const labelColor = disabled
    ? colors.label.secondary
    : variant === 'primary'
      ? colors.primary.on
      : colors.primary.DEFAULT;

  return (
    <GestureDetector gesture={tapGesture}>
      <Animated.View
        accessible
        accessibilityRole="button"
        accessibilityState={{ disabled }}
        accessibilityLabel={accessibilityLabel ?? label}
        testID={testID}
        style={[{ backgroundColor: containerBg }, animatedStyle]}
        className={`rounded-pill px-6 items-center justify-center ${heightClass} ${widthClass} ${containerStateClass} ${className}`}
      >
        <Text
          numberOfLines={1}
          style={{ color: labelColor }}
          className={`font-semibold text-button ${labelStateClass}`}
        >
          {label}
        </Text>
      </Animated.View>
    </GestureDetector>
  );
}

export const Button = React.memo(ButtonComponent);
Button.displayName = 'Button';
