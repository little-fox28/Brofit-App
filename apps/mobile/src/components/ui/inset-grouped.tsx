import { motionTokens, spacing } from '@brofit/ui-tokens';
import React, { useCallback, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { hapticLight } from '@/lib/haptics';
import { useAppTheme } from '@/providers/theme-provider';
import { PlatformIcon } from './platform-icon';
import { SoftCard } from './soft-card';

const ROW_PRESS_SCALE = motionTokens.rowPressScale;
const ROW_PRESS_SPRING = motionTokens.spring;

export interface InsetSectionProps {
  header?: string;
  footer?: string;
  children: React.ReactNode;
  className?: string;
  testID?: string;
}

/**
 * Apple HIG Inset Grouped Section:
 * - Uppercase 13pt header sits outside the card (`marginLeft: 16`, `marginBottom: 8`).
 * - Content wraps inside a Soft UI surface container.
 * - Optional caption footer sits outside below the card.
 */
function InsetSectionComponent({
  header,
  footer,
  children,
  className = '',
  testID,
}: InsetSectionProps): React.JSX.Element {
  return (
    <View testID={testID} className={className}>
      {header ? (
        <Text className="ml-4 mb-2 font-medium text-section uppercase text-label-secondary">
          {header}
        </Text>
      ) : null}

      <SoftCard className="overflow-hidden">{children}</SoftCard>

      {footer ? (
        <Text className="ml-4 mr-4 mt-2 font-normal text-caption text-label-secondary">
          {footer}
        </Text>
      ) : null}
    </View>
  );
}

export const InsetSection = React.memo(InsetSectionComponent);
InsetSection.displayName = 'InsetSection';

export interface InsetDividerProps {
  insetLeft?: number;
}

/**
 * Apple HIG hairline separator inset 16px from the leading edge.
 */
function InsetDividerComponent({ insetLeft = spacing.md }: InsetDividerProps): React.JSX.Element {
  const { elevation } = useAppTheme();

  return (
    <View
      style={[
        elevation.hairlineDivider,
        {
          height: StyleSheet.hairlineWidth,
          marginLeft: insetLeft,
        },
      ]}
    />
  );
}

export const InsetDivider = React.memo(InsetDividerComponent);
InsetDivider.displayName = 'InsetDivider';

export interface InsetRowProps {
  label: string;
  subtitle?: string;
  value?: string;
  showChevron?: boolean;
  rightAccessory?: React.ReactNode;
  onPress?: () => void;
  accessibilityLabel?: string;
  testID?: string;
  className?: string;
}

interface PressableInsetRowProps extends Omit<InsetRowProps, 'onPress'> {
  onPress: () => void;
  children: React.ReactNode;
}

function PressableInsetRow({
  onPress,
  accessibilityLabel,
  label,
  value,
  testID,
  className = '',
  children,
}: PressableInsetRowProps): React.JSX.Element {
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
          pressScale.value = withSpring(ROW_PRESS_SCALE, ROW_PRESS_SPRING);
        })
        .onEnd((_event, success) => {
          'worklet';
          if (success) {
            scheduleOnRN(handlePress);
          }
        })
        .onFinalize(() => {
          'worklet';
          pressScale.value = withSpring(1, ROW_PRESS_SPRING);
        }),
    [handlePress, pressScale],
  );

  return (
    <GestureDetector gesture={tapGesture}>
      <Animated.View
        accessible
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? (value ? `${label}, ${value}` : label)}
        testID={testID}
        style={animatedStyle}
        className={`min-h-touch px-4 py-2 flex-row items-center justify-between gap-4 ${className}`}
      >
        {children}
      </Animated.View>
    </GestureDetector>
  );
}

/**
 * Apple HIG Inset Grouped Row:
 * - Minimum 48px height (exceeds 44pt HIG minimum touch target).
 * - Flexible left label (`flex-1 min-w-0`) so Vietnamese strings wrap cleanly without colliding.
 * - UI-thread `scale: 0.98` feedback when pressable; plain `View` when static.
 */
function InsetRowComponent({
  label,
  subtitle,
  value,
  showChevron = false,
  rightAccessory,
  onPress,
  accessibilityLabel,
  testID,
  className = '',
}: InsetRowProps): React.JSX.Element {
  const { colors } = useAppTheme();

  const content = (
    <>
      <View className="flex-1 min-w-0 gap-0">
        <Text numberOfLines={2} className="font-normal text-body text-label">
          {label}
        </Text>
        {subtitle ? (
          <Text numberOfLines={2} className="font-normal text-caption text-label-secondary">
            {subtitle}
          </Text>
        ) : null}
      </View>

      <View className="shrink-0 flex-row items-center gap-2">
        {value ? (
          <Text numberOfLines={1} className="font-normal text-body text-label-secondary">
            {value}
          </Text>
        ) : null}
        {rightAccessory ?? null}
        {showChevron ? (
          <PlatformIcon
            name="chevron-right"
            size="sm"
            color={colors.label.secondary}
            weight="medium"
          />
        ) : null}
      </View>
    </>
  );

  if (!onPress) {
    return (
      <View
        testID={testID}
        className={`min-h-touch px-4 py-2 flex-row items-center justify-between gap-4 ${className}`}
      >
        {content}
      </View>
    );
  }

  return (
    <PressableInsetRow
      label={label}
      value={value}
      onPress={onPress}
      accessibilityLabel={accessibilityLabel}
      testID={testID}
      className={className}
    >
      {content}
    </PressableInsetRow>
  );
}

export const InsetRow = React.memo(InsetRowComponent);
InsetRow.displayName = 'InsetRow';
