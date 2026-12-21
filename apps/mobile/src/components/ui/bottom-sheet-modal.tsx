import { spacing } from '@brofit/ui-tokens';
import React from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '@/providers/theme-provider';
import { PlatformIcon } from './platform-icon';

export interface BottomSheetModalProps {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  closeAccessibilityLabel?: string;
  testID?: string;
}

/**
 * Theme-aware Modal Bottom Sheet (100% Expo Go compatible).
 * Applies `themeVariableStyle` and `GestureHandlerRootView` inside the portal so NativeWind
 * semantic variables and UI-thread `GestureDetector` controls work identically inside sheets.
 */
function BottomSheetModalComponent({
  visible,
  title,
  onClose,
  children,
  closeAccessibilityLabel = 'Close',
  testID,
}: BottomSheetModalProps): React.JSX.Element {
  const { colors, elevation, themeVariableStyle } = useAppTheme();
  const insets = useSafeAreaInsets();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <GestureHandlerRootView style={[{ flex: 1 }, themeVariableStyle]}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          className="flex-1 justify-end"
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={closeAccessibilityLabel}
            onPress={onClose}
            style={[elevation.modalBackdrop, { flex: 1 }]}
          />

          <View
            testID={testID}
            style={[
              elevation.card,
              {
                paddingBottom: Math.max(insets.bottom, spacing.md) + spacing.sm,
                maxHeight: '85%',
              },
            ]}
            className="bg-surface rounded-t-card-ios overflow-hidden"
          >
            <View className="flex-row items-center justify-between px-4 pt-4 pb-2">
              <Text
                numberOfLines={1}
                className="flex-1 font-semibold text-card-title text-label"
              >
                {title}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={closeAccessibilityLabel}
                onPress={onClose}
                className="h-11 w-11 items-center justify-center rounded-pill bg-surface-secondary"
              >
                <PlatformIcon name="close" size="sm" color={colors.label.DEFAULT} weight="bold" />
              </Pressable>
            </View>

            <ScrollView
              bounces={false}
              keyboardShouldPersistTaps="handled"
              contentContainerClassName="px-4 pt-2 pb-2 gap-4"
            >
              {children}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </GestureHandlerRootView>
    </Modal>
  );
}

export const BottomSheetModal = React.memo(BottomSheetModalComponent);
BottomSheetModal.displayName = 'BottomSheetModal';
