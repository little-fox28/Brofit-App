import { iconSize, type IconSize } from '@brofit/ui-tokens';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import boldWeight from 'expo-symbols/androidWeights/bold';
import mediumWeight from 'expo-symbols/androidWeights/medium';
import regularWeight from 'expo-symbols/androidWeights/regular';
import React from 'react';

type PlatformSymbolSpec = Exclude<SymbolViewProps['name'], string>;

/**
 * Curated platform-native outline icon map:
 *  - iOS: SF Symbols
 *  - Android & Web: Material Symbols (via `expo-symbols`, 100% Expo Go compatible)
 * Strictly NO emojis as icons.
 */
const SYMBOL_MAP = {
  home: { ios: 'house', android: 'home', web: 'home' },
  workout: { ios: 'dumbbell', android: 'fitness_center', web: 'fitness_center' },
  progress: { ios: 'chart.bar', android: 'bar_chart', web: 'bar_chart' },
  profile: { ios: 'person', android: 'person', web: 'person' },
  'chevron-right': { ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' },
  'chevron-left': { ios: 'chevron.left', android: 'chevron_left', web: 'chevron_left' },
  check: { ios: 'checkmark', android: 'check', web: 'check' },
  timer: { ios: 'timer', android: 'timer', web: 'timer' },
  warning: { ios: 'exclamationmark.triangle', android: 'warning', web: 'warning' },
  bell: { ios: 'bell', android: 'notifications', web: 'notifications' },
  settings: { ios: 'gearshape', android: 'settings', web: 'settings' },
  close: { ios: 'xmark', android: 'close', web: 'close' },
  sync: { ios: 'arrow.triangle.2.circlepath', android: 'sync', web: 'sync' },
  edit: { ios: 'pencil', android: 'edit', web: 'edit' },
  sliders: { ios: 'slider.vertical.3', android: 'instant_mix', web: 'instant_mix' },
  scan: { ios: 'doc.viewfinder', android: 'document_scanner', web: 'document_scanner' },
  camera: { ios: 'camera', android: 'photo_camera', web: 'photo_camera' },
  photo: { ios: 'photo.on.rectangle', android: 'photo_library', web: 'photo_library' },
} as const satisfies Record<string, PlatformSymbolSpec>;

export type BrofitIconName = keyof typeof SYMBOL_MAP;
export type PlatformIconWeight = 'regular' | 'medium' | 'bold';

const WEIGHT_MAP: Record<PlatformIconWeight, NonNullable<SymbolViewProps['weight']>> = {
  regular: { ios: 'regular', android: regularWeight },
  medium: { ios: 'medium', android: mediumWeight },
  bold: { ios: 'bold', android: boldWeight },
};

export interface PlatformIconProps {
  name: BrofitIconName;
  size?: keyof IconSize;
  color: string;
  weight?: PlatformIconWeight;
}

export function PlatformIcon({
  name,
  size = 'md',
  color,
  weight = 'regular',
}: PlatformIconProps): React.JSX.Element {
  return (
    <SymbolView
      name={SYMBOL_MAP[name]}
      size={iconSize[size]}
      tintColor={color}
      weight={WEIGHT_MAP[weight]}
      resizeMode="scaleAspectFit"
    />
  );
}
