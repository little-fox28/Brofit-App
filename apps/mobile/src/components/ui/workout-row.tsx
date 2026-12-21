import React from 'react';
import { Text, View } from 'react-native';
import { useAppTheme } from '@/providers/theme-provider';
import { PlatformIcon } from './platform-icon';
import { SoftCard } from './soft-card';

export interface WorkoutRowProps {
  order: number;
  name: string;
  meta: string;
  completed?: boolean;
  doneLabel?: string;
  onPress?: () => void;
  accessibilityLabel?: string;
  testID?: string;
  className?: string;
}

function WorkoutRowComponent({
  order,
  name,
  meta,
  completed = false,
  doneLabel = 'DONE',
  onPress,
  accessibilityLabel,
  testID,
  className = '',
}: WorkoutRowProps): React.JSX.Element {
  const { colors } = useAppTheme();

  return (
    <SoftCard
      onPress={onPress}
      testID={testID}
      accessibilityLabel={accessibilityLabel ?? `${name}, ${meta}`}
      className={`p-4 flex-row items-center gap-4 ${className}`}
    >
      <View
        className={`h-chip w-chip rounded-chip items-center justify-center ${
          completed ? 'bg-activity-completed/15' : 'bg-surface-secondary'
        }`}
      >
        <Text
          className={`font-semibold text-caption ${
            completed ? 'text-activity-completed' : 'text-label'
          }`}
        >
          {order}
        </Text>
      </View>

      <View className="flex-1 gap-0.5">
        <Text numberOfLines={1} className="font-semibold text-body text-label">
          {name}
        </Text>
        <Text numberOfLines={1} className="font-normal text-caption text-label-secondary">
          {meta}
        </Text>
      </View>

      {completed ? (
        <View className="rounded-chip bg-activity-completed/15 px-2.5 py-0.5">
          <Text className="font-semibold text-section uppercase text-activity-completed">
            {doneLabel}
          </Text>
        </View>
      ) : (
        <PlatformIcon
          name="chevron-right"
          size="sm"
          color={colors.label.secondary}
          weight="medium"
        />
      )}
    </SoftCard>
  );
}

export const WorkoutRow = React.memo(WorkoutRowComponent);
WorkoutRow.displayName = 'WorkoutRow';
