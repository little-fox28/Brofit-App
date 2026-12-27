import '../../global.css';
import '@/lib/i18n';

import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import React, { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { enableFreeze } from 'react-native-screens';
import { PlatformIcon, SoftCard } from '@/components/ui';
import { useDatabaseInit } from '@/db/client';
import { AppProviders } from '@/providers/app-providers';
import { useAppTheme } from '@/providers/theme-provider';

enableFreeze(true);
void SplashScreen.preventAutoHideAsync();

function RootNavigator(): React.JSX.Element | null {
  const { t } = useTranslation();
  const { status } = useDatabaseInit();
  const { colors } = useAppTheme();

  const bootComplete = status !== 'INITIALIZING';

  useEffect(() => {
    if (bootComplete) {
      void SplashScreen.hideAsync();
    }
  }, [bootComplete]);

  if (!bootComplete) {
    return null;
  }

  if (status === 'ERROR') {
    return (
      <SafeAreaView className="flex-1 bg-background" edges={['top', 'bottom', 'left', 'right']}>
        <View className="flex-1 items-center justify-center p-6">
          <SoftCard className="w-full p-6 gap-4 items-center">
            <PlatformIcon name="warning" size="lg" color={colors.activity.move} weight="bold" />
            <Text className="font-bold text-2xl tracking-tight text-label text-center">
              {t('common.startupErrorTitle')}
            </Text>
            <Text className="font-normal text-body text-label-secondary text-center">
              {t('common.startupErrorSubtitle')}
            </Text>
          </SoftCard>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.background.DEFAULT },
      }}
    >
      <Stack.Screen name="(tabs)" />
      <Stack.Screen
        name="settings"
        options={{
          headerShown: true,
          title: t('settings.title'),
          headerBackTitle: t('navigation.profile'),
          headerTintColor: colors.primary.DEFAULT,
          headerTitleStyle: {
            fontSize: 17,
            fontWeight: '600',
            color: colors.label.DEFAULT,
          },
          headerStyle: {
            backgroundColor: colors.background.DEFAULT,
          },
          headerShadowVisible: false,
          headerTitleAlign: 'center',
        }}
      />
      <Stack.Screen
        name="inbody-review"
        options={{
          headerShown: true,
          title: t('inbody.review.title'),
          headerBackTitle: t('navigation.profile'),
          headerTintColor: colors.primary.DEFAULT,
          headerTitleStyle: {
            fontSize: 17,
            fontWeight: '600',
            color: colors.label.DEFAULT,
          },
          headerStyle: {
            backgroundColor: colors.background.DEFAULT,
          },
          headerShadowVisible: false,
          headerTitleAlign: 'center',
        }}
      />
    </Stack>
  );
}

export default function RootLayout(): React.JSX.Element {
  return (
    <AppProviders>
      <RootNavigator />
    </AppProviders>
  );
}
