import { TAB_CONTENT_FADE_IN, TAB_PILL_LAYOUT_TRANSITION } from '@/lib/animations/transitions';
import { hapticLight } from '@/lib/haptics';
import { useAppTheme } from '@/providers/theme-provider';
import { floatingNavbar, touchTarget } from '@brofit/ui-tokens';
import { BlurView } from 'expo-blur';
import type { Tabs } from 'expo-router';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import regularWeight from 'expo-symbols/androidWeights/regular';
import React, { useCallback } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

const IS_IOS = Platform.OS === 'ios';
const INACTIVE_ICON_SIZE = 27;

type PlatformSymbolSpec = Exclude<SymbolViewProps['name'], string>;
type NavbarIconName = 'home' | 'workout' | 'progress' | 'profile';

const NAVBAR_SYMBOLS: Record<NavbarIconName, PlatformSymbolSpec> = {
  home: { ios: 'house', android: 'home', web: 'home' },
  workout: { ios: 'dumbbell', android: 'fitness_center', web: 'fitness_center' },
  progress: { ios: 'chart.bar', android: 'bar_chart', web: 'bar_chart' },
  profile: { ios: 'person', android: 'person', web: 'person' },
};

const INACTIVE_SYMBOL_WEIGHT: NonNullable<SymbolViewProps['weight']> = {
  ios: 'regular',
  android: regularWeight,
};

const ROUTE_ICON_MAP: Record<string, NavbarIconName> = {
  index: 'home',
  workout: 'workout',
  progress: 'progress',
  profile: 'profile',
};

interface NavbarTabItemProps {
  routeKey: string;
  label: string;
  iconName: NavbarIconName;
  isFocused: boolean;
  accessibilityLabel?: string;
  testID?: string;
  onPress: (routeKey: string, currentlyFocused: boolean) => void;
  onLongPress: (routeKey: string) => void;
}

const NavbarTabItem = React.memo(function NavbarTabItem({
  routeKey,
  label,
  iconName,
  isFocused,
  accessibilityLabel,
  testID,
  onPress,
  onLongPress,
}: NavbarTabItemProps): React.JSX.Element {
  const { colors } = useAppTheme();

  const handlePress = useCallback(() => {
    onPress(routeKey, isFocused);
    void hapticLight();
  }, [isFocused, onPress, routeKey]);

  const handleLongPress = useCallback(() => {
    onLongPress(routeKey);
  }, [onLongPress, routeKey]);

  const activeLabelColor = colors.primary.on;

  return (
    <Pressable
      accessible
      accessibilityRole="tab"
      accessibilityState={isFocused ? { selected: true } : {}}
      accessibilityLabel={accessibilityLabel ?? label}
      testID={testID}
      hitSlop={4}
      onPress={handlePress}
      onLongPress={handleLongPress}
      style={({ pressed }) => [styles.tabTouchTarget, pressed ? styles.tabPressed : null]}
      className="flex-1 h-tab-pill rounded-pill px-3 items-center justify-center"
    >
      {isFocused ? (
        <Animated.View
          key="active-label"
          entering={TAB_CONTENT_FADE_IN}
          className="w-full items-center justify-center"
        >
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.78}
            style={{ color: activeLabelColor }}
            className="font-semibold text-subhead text-center"
          >
            {label}
          </Text>
        </Animated.View>
      ) : (
        <Animated.View
          key="inactive-icon"
          entering={TAB_CONTENT_FADE_IN}
          className="items-center justify-center"
        >
          <SymbolView
            name={NAVBAR_SYMBOLS[iconName]}
            size={INACTIVE_ICON_SIZE}
            tintColor={colors.label.secondary}
            weight={INACTIVE_SYMBOL_WEIGHT}
            resizeMode="scaleAspectFit"
          />
        </Animated.View>
      )}
    </Pressable>
  );
});

NavbarTabItem.displayName = 'NavbarTabItem';

export type NavbarProps = Parameters<
  NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>
>[0];

/**
 * Floating Glass 4-Tab Bottom Navigation Bar (`Navbar`).
 * - Smooth sliding pink pill driven purely by Flexbox spacer slots + Reanimated `LinearTransition`
 *   (zero `onLayout`, zero width division, zero `translateX` formulas).
 * - Active tab renders only its semibold system-font label inside the pink pill.
 * - Inactive tabs render only a 27px platform symbol with >= 44x44 touch target.
 */
export function Navbar({
  state,
  descriptors,
  emitter,
  navigateToTab,
  insets,
}: NavbarProps): React.JSX.Element {
  const { colors, isDark, elevation } = useAppTheme();

  const handleTabPress = useCallback(
    (routeKey: string, currentlyFocused: boolean) => {
      const event = emitter.emit({
        type: 'tabPress',
        target: routeKey,
        canPreventDefault: true,
      });

      if (!currentlyFocused && !event.defaultPrevented) {
        navigateToTab(routeKey);
      }
    },
    [emitter, navigateToTab],
  );

  const handleTabLongPress = useCallback(
    (routeKey: string) => {
      emitter.emit({
        type: 'tabLongPress',
        target: routeKey,
      });
    },
    [emitter],
  );

  const bottomOffset = IS_IOS ? Math.max(insets.bottom - 8, 8) : insets.bottom + 10;

  return (
    <View
      pointerEvents="box-none"
      style={[
        elevation.floatingNavShadow,
        {
          position: 'absolute',
          bottom: bottomOffset,
          left: floatingNavbar.horizontalMargin,
          right: floatingNavbar.horizontalMargin,
        },
      ]}
      className="rounded-pill"
    >
      <View
        style={IS_IOS ? elevation.floatingNavGlass : elevation.floatingNavAndroid}
        className="rounded-pill overflow-hidden"
      >
        {IS_IOS ? (
          <BlurView
            intensity={65}
            tint={isDark ? 'dark' : 'light'}
            style={StyleSheet.absoluteFill}
          />
        ) : null}

        <View className="relative flex-row items-center p-2">
          {/* Pure Flexbox sliding pill track: no onLayout, no width math, no translateX */}
          <View pointerEvents="none" className="absolute inset-2 flex-row">
            {state.routes.map((route, index) => (
              <View
                key={`lead-${route.key}`}
                style={index < state.index ? styles.flexSlot : styles.zeroSlot}
              />
            ))}

            <Animated.View
              layout={TAB_PILL_LAYOUT_TRANSITION}
              style={[
                styles.flexSlot,
                elevation.primaryGlow,
                { backgroundColor: colors.primary.DEFAULT },
              ]}
              className="h-full rounded-pill bg-primary"
            />

            {state.routes.map((route, index) => (
              <View
                key={`trail-${route.key}`}
                style={index > state.index ? styles.flexSlot : styles.zeroSlot}
              />
            ))}
          </View>

          {state.routes.map((route, index) => {
            const descriptor = descriptors[route.key];
            const options = descriptor?.options;
            const isFocused = state.index === index;

            const label =
              typeof options?.tabBarLabel === 'string'
                ? options.tabBarLabel
                : typeof options?.title === 'string'
                  ? options.title
                  : route.name;

            const iconName: NavbarIconName = ROUTE_ICON_MAP[route.name] ?? 'home';

            return (
              <NavbarTabItem
                key={route.key}
                routeKey={route.key}
                label={label}
                iconName={iconName}
                isFocused={isFocused}
                accessibilityLabel={options?.tabBarAccessibilityLabel}
                testID={options?.tabBarButtonTestID}
                onPress={handleTabPress}
                onLongPress={handleTabLongPress}
              />
            );
          })}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flexSlot: {
    flex: 1,
  },
  zeroSlot: {
    flex: 0,
    width: 0,
  },
  tabTouchTarget: {
    minWidth: touchTarget.min,
    minHeight: floatingNavbar.pillHeight,
  },
  tabPressed: {
    opacity: 0.82,
    transform: [{ scale: 0.97 }],
  },
});
