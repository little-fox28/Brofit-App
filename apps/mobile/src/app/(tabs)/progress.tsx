import { floatingNavbar } from '@brofit/ui-tokens';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { SoftCard } from '@/components/ui';

export default function ProgressTabPlaceholder(): React.JSX.Element {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'left', 'right']}>
      <View
        style={{ paddingBottom: insets.bottom + floatingNavbar.contentClearance }}
        className="flex-1 items-center justify-center p-6"
      >
        <SoftCard className="w-full p-6 gap-1.5 items-center">
          <Text className="font-bold text-2xl tracking-tight text-label">
            {t('navigation.progress')}
          </Text>
          <Text className="font-normal text-caption text-label-secondary text-center">
            {t('navigation.placeholderHint')}
          </Text>
        </SoftCard>
      </View>
    </SafeAreaView>
  );
}
