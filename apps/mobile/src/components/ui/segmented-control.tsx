import React, { useCallback } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { TAB_PILL_LAYOUT_TRANSITION } from '@/lib/animations/transitions';
import { hapticLight } from '@/lib/haptics';
import { useAppTheme } from '@/providers/theme-provider';

const TRACK_PADDING = 3;

export type SegmentedControlSize = 'md' | 'sm';

export interface SegmentedControlProps {
  values: readonly string[];
  selectedIndex: number;
  onChange: (index: number) => void;
  size?: SegmentedControlSize;
  accessibilityLabel?: string;
  testID?: string;
  className?: string;
}

interface SegmentOptionProps {
  label: string;
  index: number;
  isSelected: boolean;
  onSelect: (index: number) => void;
  size: SegmentedControlSize;
}

const SegmentOption = React.memo(function SegmentOption({
  label,
  index,
  isSelected,
  onSelect,
  size,
}: SegmentOptionProps): React.JSX.Element {
  const { colors } = useAppTheme();

  const handlePress = useCallback(() => {
    void hapticLight();
    onSelect(index);
  }, [index, onSelect]);

  const textColor = isSelected ? colors.label.DEFAULT : colors.label.secondary;
  const textClass = size === 'sm' ? 'text-caption' : 'text-sm';

  return (
    <Pressable
      accessible
      accessibilityRole="button"
      accessibilityState={{ selected: isSelected }}
      accessibilityLabel={label}
      onPress={handlePress}
      style={({ pressed }) => (pressed ? styles.optionPressed : null)}
      className="flex-1 h-full items-center justify-center px-2"
    >
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.8}
        style={{ color: textColor }}
        className={`${isSelected ? 'font-semibold' : 'font-normal'} ${textClass}`}
      >
        {label}
      </Text>
    </Pressable>
  );
});

SegmentOption.displayName = 'SegmentOption';

/**
 * Apple HIG Neutral Segmented Control:
 * - Light mode: elevated white thumb on subtle neutral gray track.
 * - Dark mode: elevated mid-gray thumb on dark surface track with ultra-subtle border.
 * - Shares the exact Flexbox spacer slot + `TAB_PILL_LAYOUT_TRANSITION` animation with `Navbar`.
 */
function SegmentedControlComponent({
  values,
  selectedIndex,
  onChange,
  size = 'md',
  accessibilityLabel,
  testID,
  className = '',
}: SegmentedControlProps): React.JSX.Element {
  const { elevation } = useAppTheme();

  const count = Math.max(1, values.length);
  const safeIndex = Math.min(count - 1, Math.max(0, selectedIndex));

  const handleSelect = useCallback(
    (index: number) => {
      if (index !== safeIndex) {
        onChange(index);
      }
    },
    [onChange, safeIndex],
  );

  const heightClass = size === 'sm' ? 'h-9' : 'h-11';
  const widthClass = size === 'sm' ? 'w-28' : 'w-full';

  return (
    <View
      testID={testID}
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
      style={[elevation.segmentedTrack, styles.track]}
      className={`relative flex-row items-center rounded-chip ${heightClass} ${widthClass} ${className}`}
    >
      <View pointerEvents="none" style={styles.trackOverlay}>
        {values.map((_, index) => (
          <View
            key={`lead-${index}`}
            style={index < safeIndex ? styles.flexSlot : styles.zeroSlot}
          />
        ))}

        <Animated.View
          layout={TAB_PILL_LAYOUT_TRANSITION}
          style={[styles.flexSlot, elevation.segmentedThumb]}
          className="h-full rounded-chip"
        />

        {values.map((_, index) => (
          <View
            key={`trail-${index}`}
            style={index > safeIndex ? styles.flexSlot : styles.zeroSlot}
          />
        ))}
      </View>

      {values.map((label, index) => (
        <SegmentOption
          key={`${label}-${index}`}
          label={label}
          index={index}
          isSelected={index === safeIndex}
          onSelect={handleSelect}
          size={size}
        />
      ))}
    </View>
  );
}

export const SegmentedControl = React.memo(SegmentedControlComponent);
SegmentedControl.displayName = 'SegmentedControl';

const styles = StyleSheet.create({
  track: {
    padding: TRACK_PADDING,
  },
  trackOverlay: {
    position: 'absolute',
    top: TRACK_PADDING,
    bottom: TRACK_PADDING,
    left: TRACK_PADDING,
    right: TRACK_PADDING,
    flexDirection: 'row',
  },
  flexSlot: {
    flex: 1,
  },
  zeroSlot: {
    flex: 0,
    width: 0,
  },
  optionPressed: {
    opacity: 0.82,
    transform: [{ scale: 0.97 }],
  },
});
