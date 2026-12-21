import React, { useMemo } from 'react';
import { Text, View } from 'react-native';
import { SoftCard } from './soft-card';

export interface BarChartDatum {
  id: string;
  label: string;
  value: number;
  highlighted?: boolean;
}

export type BarChartTone = 'move' | 'primary';

export interface BarChartProps {
  data: readonly BarChartDatum[];
  tone?: BarChartTone;
  maxValue?: number;
  title?: string;
  subtitle?: string;
  gridLines?: number;
  emptyLabel?: string;
  className?: string;
  testID?: string;
}

function BarChartComponent({
  data,
  tone = 'move',
  maxValue,
  title,
  subtitle,
  gridLines = 3,
  emptyLabel = 'NO DATA',
  className = '',
  testID,
}: BarChartProps): React.JSX.Element {
  const safeMax = useMemo(() => {
    if (typeof maxValue === 'number' && Number.isFinite(maxValue) && maxValue > 0) {
      return maxValue;
    }
    let highest = 0;
    for (const item of data) {
      if (Number.isFinite(item.value) && item.value > highest) {
        highest = item.value;
      }
    }
    return highest;
  }, [data, maxValue]);

  const defaultBarClass = tone === 'primary' ? 'bg-primary' : 'bg-activity-move';
  const gridIndices = useMemo(
    () => Array.from({ length: Math.max(2, gridLines) }, (_, idx) => idx),
    [gridLines],
  );

  return (
    <SoftCard testID={testID} className={`p-6 gap-4 ${className}`}>
      {title || subtitle ? (
        <View className="gap-0.5">
          {title ? (
            <Text className="font-medium text-section uppercase text-label-secondary">
              {title}
            </Text>
          ) : null}
          {subtitle ? (
            <Text className="font-normal text-caption text-label-secondary">{subtitle}</Text>
          ) : null}
        </View>
      ) : null}

      {data.length === 0 ? (
        <View className="h-chart-area items-center justify-center rounded-chip bg-surface-secondary">
          <Text className="font-medium text-section uppercase text-label-secondary">
            {emptyLabel}
          </Text>
        </View>
      ) : (
        <View className="gap-2">
          <View className="h-chart-area relative justify-end">
            <View pointerEvents="none" className="absolute inset-0 justify-between">
              {gridIndices.map((line) => (
                <View key={line} className="w-full border-b border-border-subtle" />
              ))}
            </View>

            <View className="flex-1 flex-row items-end justify-between gap-2 pt-2">
              {data.map((item) => {
                const clampedValue =
                  Number.isFinite(item.value) && item.value > 0 ? item.value : 0;
                const ratio = safeMax > 0 ? Math.min(1, clampedValue / safeMax) : 0;
                const barFillClass = item.highlighted ? 'bg-primary' : defaultBarClass;

                return (
                  <View key={item.id} className="flex-1 h-full items-center justify-end">
                    <View
                      style={{ height: `${Math.round(ratio * 100)}%` }}
                      className={`w-chart-bar min-h-chart-bar rounded-sm ${
                        clampedValue > 0 ? barFillClass : 'bg-surface-secondary'
                      }`}
                    />
                  </View>
                );
              })}
            </View>
          </View>

          <View className="flex-row items-center justify-between gap-2">
            {data.map((item) => (
              <View key={item.id} className="flex-1 items-center">
                <Text
                  numberOfLines={1}
                  className="font-medium text-section uppercase text-label-secondary"
                >
                  {item.label}
                </Text>
              </View>
            ))}
          </View>
        </View>
      )}
    </SoftCard>
  );
}

export const BarChart = React.memo(BarChartComponent);
BarChart.displayName = 'BarChart';
