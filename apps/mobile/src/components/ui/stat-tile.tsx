import type { ActivityAccentColors } from '@brofit/ui-tokens';
import React from 'react';
import { Text, View } from 'react-native';
import { SoftCard } from './soft-card';

export type ActivityAccentKey = keyof ActivityAccentColors;

const ACTIVITY_TAG_BG: Record<ActivityAccentKey, string> = {
  move: 'bg-activity-move/15',
  strength: 'bg-activity-strength/15',
  completed: 'bg-activity-completed/15',
  recovery: 'bg-activity-recovery/15',
  hydration: 'bg-activity-hydration/15',
  sleep: 'bg-activity-sleep/15',
  achievements: 'bg-activity-achievements/15',
};

const ACTIVITY_TAG_TEXT: Record<ActivityAccentKey, string> = {
  move: 'text-activity-move',
  strength: 'text-activity-strength',
  completed: 'text-activity-completed',
  recovery: 'text-activity-recovery',
  hydration: 'text-activity-hydration',
  sleep: 'text-activity-sleep',
  achievements: 'text-activity-achievements',
};

export interface StatTileProps {
  label: string;
  value: string | number;
  unit?: string;
  categoryTag?: string;
  accent?: ActivityAccentKey;
  highlightValue?: boolean;
  onPress?: () => void;
  className?: string;
  testID?: string;
}

function StatTileComponent({
  label,
  value,
  unit,
  categoryTag,
  accent,
  highlightValue = false,
  onPress,
  className = '',
  testID,
}: StatTileProps): React.JSX.Element {
  return (
    <SoftCard
      variant="tile"
      onPress={onPress}
      testID={testID}
      accessibilityLabel={onPress ? `${label}: ${value} ${unit ?? ''}` : undefined}
      className={`p-4 gap-2 ${className}`}
    >
      <View className="flex-row items-center justify-between gap-2">
        <Text
          numberOfLines={1}
          className="flex-1 font-medium text-section uppercase text-label-secondary"
        >
          {label}
        </Text>
        {categoryTag && accent ? (
          <View className={`rounded-chip px-2 py-0.5 ${ACTIVITY_TAG_BG[accent]}`}>
            <Text className={`font-medium text-section uppercase ${ACTIVITY_TAG_TEXT[accent]}`}>
              {categoryTag}
            </Text>
          </View>
        ) : null}
      </View>

      <View className="flex-row items-baseline gap-1.5">
        <Text
          numberOfLines={1}
          className={`font-bold text-metric tracking-tight ${
            highlightValue ? 'text-primary' : 'text-label'
          }`}
        >
          {String(value)}
        </Text>
        {unit ? (
          <Text className="font-medium text-caption text-label-secondary">
            {unit}
          </Text>
        ) : null}
      </View>
    </SoftCard>
  );
}

export const StatTile = React.memo(StatTileComponent);
StatTile.displayName = 'StatTile';
