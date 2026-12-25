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
import { vars } from 'nativewind';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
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

/**
 * Releases any native window/activity color-scheme lock (`UIUserInterfaceStyleUnspecified` on iOS,
 * `MODE_NIGHT_FOLLOW_SYSTEM` on Android) and queries the real OS appearance.
 *
 * Crucial React Native 0.88 detail:
 * Calling `Appearance.setColorScheme('light' | 'dark')` (including via NativeWind's `setColorScheme`)
 * locks the native `UIWindow` / `AppCompatDelegate` AND overwrites `Appearance.getColorScheme()`,
 * preventing the app from seeing the real device theme when `theme === 'system'`.
 * Instead, Brofit keeps native `Appearance` permanently `'unspecified'` and applies Light/Dark
 * deterministically through `vars(themeCssVariables[resolvedTheme])`, `StatusBar`, and `SystemUI`.
 */
function readDeviceColorScheme(): ColorSchemeName | null {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    return Appearance.getColorScheme();
  }

  try {
    Appearance.setColorScheme('unspecified');
  } catch {
    // Ignore on runtimes that do not implement Appearance.setColorScheme.
  }

  return Appearance.getColorScheme();
}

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

  const [osColorScheme, setOsColorScheme] = useState<ColorSchemeName | null>(() =>
    readDeviceColorScheme(),
  );

  const syncDeviceColorScheme = useCallback(() => {
    const next = readDeviceColorScheme();
    if (next === 'light' || next === 'dark') {
      setOsColorScheme(next);
    }
  }, []);

  // Subscribe to live OS theme changes (iOS Control Center, Android Quick Settings, Web media query)
  // and foreground resumes.
  useEffect(() => {
    syncDeviceColorScheme();

    // Native `setColorScheme('unspecified')` applies on the UI thread asynchronously; re-read once
    // the UI frame settles so any stale override from a previous session is cleared immediately.
    const rafId = requestAnimationFrame(syncDeviceColorScheme);
    const timerId = setTimeout(syncDeviceColorScheme, 100);

    const appearanceSubscription = Appearance.addChangeListener(({ colorScheme }) => {
      if (colorScheme === 'light' || colorScheme === 'dark') {
        setOsColorScheme(colorScheme);
      }
    });

    const appStateSubscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        syncDeviceColorScheme();
      }
    });

    let mediaQuery: MediaQueryList | null = null;
    const handleMediaChange = (event: MediaQueryListEvent) => {
      setOsColorScheme(event.matches ? 'dark' : 'light');
    };

    if (
      Platform.OS === 'web' &&
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function'
    ) {
      mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
      mediaQuery.addEventListener('change', handleMediaChange);
    }

    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(timerId);
      appearanceSubscription.remove();
      appStateSubscription.remove();
      mediaQuery?.removeEventListener('change', handleMediaChange);
    };
  }, [syncDeviceColorScheme]);

  // Whenever the user switches back to `system`, immediately re-verify the live OS color scheme.
  useEffect(() => {
    if (theme !== 'system') return;
    syncDeviceColorScheme();
    const timerId = setTimeout(syncDeviceColorScheme, 80);
    return () => clearTimeout(timerId);
  }, [theme, syncDeviceColorScheme]);

  const resolvedTheme = resolveThemeMode(theme, osColorScheme);
  const activeColors = themeColors[resolvedTheme];
  const activeElevation = softElevation[resolvedTheme];
  const isDark = resolvedTheme === 'dark';

  // Sync `.dark` root class on Web without calling native `Appearance.setColorScheme('light' | 'dark')`.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    document.documentElement.classList.toggle('dark', isDark);
  }, [isDark]);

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
