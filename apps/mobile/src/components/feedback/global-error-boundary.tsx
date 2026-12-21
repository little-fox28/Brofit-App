import React from 'react';
import { Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, PlatformIcon, SoftCard } from '@/components/ui';
import { i18n } from '@/lib/i18n';
import { useAppTheme } from '@/providers/theme-provider';

interface FallbackProps {
  error: Error;
  onReset: () => void;
}

function ErrorFallbackView({ error, onReset }: FallbackProps): React.JSX.Element {
  const { colors } = useAppTheme();

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'bottom', 'left', 'right']}>
      <View className="flex-1 items-center justify-center p-6">
        <SoftCard className="w-full p-6 gap-4 items-center">
          <View className="h-tab-pill w-tab-pill rounded-pill bg-activity-move/15 items-center justify-center">
            <PlatformIcon name="warning" size="lg" color={colors.activity.move} weight="bold" />
          </View>

          <View className="gap-2 items-center">
            <Text className="font-bold text-2xl tracking-tight text-label text-center">
              {i18n.t('errorBoundary.title')}
            </Text>
            <Text className="font-normal text-body text-label-secondary text-center">
              {i18n.t('errorBoundary.subtitle')}
            </Text>
          </View>

          <View className="w-full rounded-chip bg-surface-secondary p-4">
            <Text numberOfLines={4} className="font-normal text-caption text-label-secondary">
              {error.message}
            </Text>
          </View>

          <Button
            label={i18n.t('errorBoundary.reloadButton')}
            variant="primary"
            onPress={onReset}
          />
        </SoftCard>
      </View>
    </SafeAreaView>
  );
}

interface BoundaryProps {
  children: React.ReactNode;
}

interface BoundaryState {
  error: Error | null;
}

/**
 * Root React Error Boundary catching unexpected render/lifecycle errors and showing a Soft UI
 * recovery screen with a one-tap reset.
 */
export class GlobalErrorBoundary extends React.Component<BoundaryProps, BoundaryState> {
  override state: BoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { error };
  }

  private handleReset = () => {
    this.setState({ error: null });
  };

  override render(): React.ReactNode {
    if (this.state.error) {
      return <ErrorFallbackView error={this.state.error} onReset={this.handleReset} />;
    }
    return this.props.children;
  }
}
