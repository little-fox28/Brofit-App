import type { ResolvedTheme, ThemeMode } from '@brofit/shared';
import {
  softElevation,
  themeColors,
  themeCssVariables,
  type SemanticColors,
  type SoftElevationSet,
} from '@brofit/ui-tokens';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useColorScheme, vars } from 'nativewind';
import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { Appearance, AppState, Platform, View, type ColorSchemeName } from 'react-native';
import { usePreferencesStore } from '@/lib/preferences/preferences.store';

export interface AppThemeContextValue {
  theme: ThemeMode;
  resolvedTheme: ResolvedTheme;
  isDark: boolean;
  colors: SemanticColors;
  elevation: SoftElevationSet;
  themeVariableStyle: ReturnType<typeof vars>;
  setTheme: (theme: ThemeMode) => void;
}

const AppThemeContext = createContext<AppThemeContextValue | null>(null);

function resolveThemeMode(theme: ThemeMode, osScheme: ColorSchemeName | null): ResolvedTheme {
  if (theme === 'light' || theme === 'dark') {
    return theme;
  }
  if (osScheme === 'light' || osScheme === 'dark') {
    return osScheme;
  }
  return 'dark';
}

export function ThemeProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const theme = usePreferencesStore((state) => state.theme);
  const setTheme = usePreferencesStore((state) => state.setTheme);
  const { setColorScheme } = useColorScheme();

  const [osColorScheme, setOsColorScheme] = useState<ColorSchemeName | null>(() =>
    Appearance.getColorScheme(),
  );

  useEffect(() => {
    const appearanceSubscription = Appearance.addChangeListener(({ colorScheme }) => {
      setOsColorScheme(colorScheme);
    });

    const appStateSubscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        setOsColorScheme(Appearance.getColorScheme());
      }
    });

    return () => {
      appearanceSubscription.remove();
      appStateSubscription.remove();
    };
  }, []);

  const resolvedTheme = resolveThemeMode(theme, osColorScheme);
  const activeColors = themeColors[resolvedTheme];
  const activeElevation = softElevation[resolvedTheme];
  const isDark = resolvedTheme === 'dark';

  useEffect(() => {
    setColorScheme(resolvedTheme);
  }, [resolvedTheme, setColorScheme]);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    void SystemUI.setBackgroundColorAsync(activeColors.background.DEFAULT).catch(() => {
      // Ignore transient errors on unsupported platforms/emulators.
    });
  }, [activeColors.background.DEFAULT]);

  const themeVariableStyle = useMemo(
    () => vars(themeCssVariables[resolvedTheme]),
    [resolvedTheme],
  );

  const contextValue = useMemo<AppThemeContextValue>(
    () => ({
      theme,
      resolvedTheme,
      isDark,
      colors: activeColors,
      elevation: activeElevation,
      themeVariableStyle,
      setTheme,
    }),
    [theme, resolvedTheme, isDark, activeColors, activeElevation, themeVariableStyle, setTheme],
  );

  return (
    <AppThemeContext.Provider value={contextValue}>
      <View
        style={[
          { flex: 1, backgroundColor: activeColors.background.DEFAULT },
          themeVariableStyle,
        ]}
      >
        <StatusBar style={isDark ? 'light' : 'dark'} />
        {children}
      </View>
    </AppThemeContext.Provider>
  );
}

export function useAppTheme(): AppThemeContextValue {
  const ctx = useContext(AppThemeContext);
  if (!ctx) {
    throw new Error('useAppTheme must be called inside <ThemeProvider>.');
  }
  return ctx;
}
