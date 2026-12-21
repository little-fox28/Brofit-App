import { Tabs } from 'expo-router';
import React, { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Navbar, type NavbarProps } from '@/components/navigation/navbar';
import { useAppTheme } from '@/providers/theme-provider';

export default function TabsLayout(): React.JSX.Element {
  const { t } = useTranslation();
  const { colors } = useAppTheme();

  const renderTabBar = useCallback((props: NavbarProps) => <Navbar {...props} />, []);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        lazy: true,
        freezeOnBlur: true,
        sceneStyle: { backgroundColor: colors.background.DEFAULT },
      }}
      tabBar={renderTabBar}
    >
      <Tabs.Screen name="index" options={{ title: t('navigation.home') }} />
      <Tabs.Screen name="workout" options={{ title: t('navigation.workout') }} />
      <Tabs.Screen name="progress" options={{ title: t('navigation.progress') }} />
      <Tabs.Screen name="profile" options={{ title: t('navigation.profile') }} />
    </Tabs>
  );
}
