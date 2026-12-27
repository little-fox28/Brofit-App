import React from 'react';
import { ActivityIndicator, Modal, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { Button, SoftCard } from '@/components/ui';
import { useAppTheme } from '@/providers/theme-provider';

export interface InBodyScanOverlayProps {
  visible: boolean;
  title: string;
  subtitle: string;
  cancelLabel: string;
  onCancel: () => void;
}

/**
 * Clean GPU-only fade loading overlay shown while Vision AI extracts InBody metrics.
 * Includes a flat shadow-free Cancel button wired directly to `AbortController`.
 */
function InBodyScanOverlayComponent({
  visible,
  title,
  subtitle,
  cancelLabel,
  onCancel,
}: InBodyScanOverlayProps): React.JSX.Element {
  const { colors, elevation, themeVariableStyle } = useAppTheme();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onCancel}
    >
      <GestureHandlerRootView style={[{ flex: 1 }, themeVariableStyle]}>
        <Animated.View
          entering={FadeIn.duration(180)}
          exiting={FadeOut.duration(140)}
          style={[elevation.modalBackdrop, { flex: 1 }]}
          className="items-center justify-center px-6"
        >
          <SoftCard className="w-full p-6 items-center gap-4">
            <ActivityIndicator size="large" color={colors.primary.DEFAULT} />

            <View className="items-center gap-1">
              <Text className="font-semibold text-card-title text-label text-center">
                {title}
              </Text>
              <Text className="font-normal text-caption text-label-secondary text-center">
                {subtitle}
              </Text>
            </View>

            <Button
              label={cancelLabel}
              variant="secondary"
              onPress={onCancel}
              accessibilityLabel={cancelLabel}
            />
          </SoftCard>
        </Animated.View>
      </GestureHandlerRootView>
    </Modal>
  );
}

export const InBodyScanOverlay = React.memo(InBodyScanOverlayComponent);
InBodyScanOverlay.displayName = 'InBodyScanOverlay';
