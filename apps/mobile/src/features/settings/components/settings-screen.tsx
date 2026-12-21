import {
  HEIGHT_UNITS,
  LANGUAGES,
  REST_TIMER_PRESETS,
  THEME_MODES,
  WATER_UNITS,
  WEIGHT_UNITS,
  type HeightUnit,
  type Language,
  type ThemeMode,
  type WaterUnit,
  type WeightUnit,
} from '@brofit/shared';
import { palette, spacing } from '@brofit/ui-tokens';
import React, { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, ScrollView, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  BottomSheetModal,
  InsetDivider,
  InsetRow,
  InsetSection,
  PlatformIcon,
  SegmentedControl,
} from '@/components/ui';
import { i18n } from '@/lib/i18n';
import { hapticLight } from '@/lib/haptics';
import { usePreferencesStore } from '@/lib/preferences/preferences.store';
import { useAppTheme } from '@/providers/theme-provider';

type SettingsSheet = null | 'restTimer' | 'language';

export function SettingsScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { theme, colors, setTheme } = useAppTheme();

  const language = usePreferencesStore((s) => s.language);
  const weightUnit = usePreferencesStore((s) => s.weightUnit);
  const heightUnit = usePreferencesStore((s) => s.heightUnit);
  const waterUnit = usePreferencesStore((s) => s.waterUnit);
  const defaultRestTimerSec = usePreferencesStore((s) => s.defaultRestTimerSec);
  const hapticsEnabled = usePreferencesStore((s) => s.hapticsEnabled);

  const setLanguage = usePreferencesStore((s) => s.setLanguage);
  const setWeightUnit = usePreferencesStore((s) => s.setWeightUnit);
  const setHeightUnit = usePreferencesStore((s) => s.setHeightUnit);
  const setWaterUnit = usePreferencesStore((s) => s.setWaterUnit);
  const setDefaultRestTimerSec = usePreferencesStore((s) => s.setDefaultRestTimerSec);
  const setHapticsEnabled = usePreferencesStore((s) => s.setHapticsEnabled);

  const [activeSheet, setActiveSheet] = useState<SettingsSheet>(null);

  const closeSheet = useCallback(() => setActiveSheet(null), []);

  const handleThemeChange = useCallback(
    (index: number) => {
      const next: ThemeMode | undefined = THEME_MODES[index];
      if (next) setTheme(next);
    },
    [setTheme],
  );

  const handleWeightUnitChange = useCallback(
    (index: number) => {
      const next: WeightUnit | undefined = WEIGHT_UNITS[index];
      if (next) setWeightUnit(next);
    },
    [setWeightUnit],
  );

  const handleHeightUnitChange = useCallback(
    (index: number) => {
      const next: HeightUnit | undefined = HEIGHT_UNITS[index];
      if (next) setHeightUnit(next);
    },
    [setHeightUnit],
  );

  const handleWaterUnitChange = useCallback(
    (index: number) => {
      const next: WaterUnit | undefined = WATER_UNITS[index];
      if (next) setWaterUnit(next);
    },
    [setWaterUnit],
  );

  const handleToggleHaptics = useCallback(
    (next: boolean) => {
      setHapticsEnabled(next);
      if (next) {
        void hapticLight();
      }
    },
    [setHapticsEnabled],
  );

  const handleSelectRestTimer = useCallback(
    (seconds: number) => {
      setDefaultRestTimerSec(seconds);
      closeSheet();
    },
    [closeSheet, setDefaultRestTimerSec],
  );

  const handleSelectLanguage = useCallback(
    (next: Language) => {
      setLanguage(next);
      void i18n.changeLanguage(next);
      closeSheet();
    },
    [closeSheet, setLanguage],
  );

  return (
    <View className="flex-1 bg-background">
      <ScrollView
        className="flex-1 bg-background"
        contentContainerClassName="px-4 pt-4 gap-6"
        contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xl }}
      >
        {/* Group 1 — Workout Preferences */}
        <InsetSection header={t('settings.workoutGroup.title')}>
          <InsetRow
            label={t('settings.workoutGroup.defaultRestTimer')}
            value={t('settings.workoutGroup.secondsFormat', { seconds: defaultRestTimerSec })}
            showChevron
            onPress={() => setActiveSheet('restTimer')}
          />
          <InsetDivider />
          <InsetRow
            label={t('settings.workoutGroup.timerSoundHaptics')}
            rightAccessory={
              <Switch
                value={hapticsEnabled}
                onValueChange={handleToggleHaptics}
                trackColor={{
                  false: colors.surface.secondary,
                  true: colors.primary.DEFAULT,
                }}
                thumbColor={Platform.OS === 'android' ? palette.neutral.white : undefined}
                accessibilityLabel={t('settings.workoutGroup.timerSoundHaptics')}
              />
            }
          />
        </InsetSection>

        {/* Group 2 — App Preferences */}
        <InsetSection header={t('settings.appGroup.title')}>
          <View className="px-4 py-3.5 gap-2.5">
            <Text className="font-normal text-body text-label">
              {t('settings.appGroup.appearance')}
            </Text>
            <SegmentedControl
              values={[
                t('preferences.theme.system'),
                t('preferences.theme.light'),
                t('preferences.theme.dark'),
              ]}
              selectedIndex={THEME_MODES.indexOf(theme)}
              onChange={handleThemeChange}
              accessibilityLabel={t('settings.appGroup.appearance')}
            />
          </View>
          <InsetDivider />
          <InsetRow
            label={t('settings.appGroup.language')}
            value={t(`preferences.language.${language}`)}
            showChevron
            onPress={() => setActiveSheet('language')}
          />
          <InsetDivider />
          <InsetRow
            label={t('settings.appGroup.weight')}
            rightAccessory={
              <SegmentedControl
                size="sm"
                values={['kg', 'lbs']}
                selectedIndex={WEIGHT_UNITS.indexOf(weightUnit)}
                onChange={handleWeightUnitChange}
                accessibilityLabel={t('settings.appGroup.weight')}
              />
            }
          />
          <InsetDivider />
          <InsetRow
            label={t('settings.appGroup.height')}
            rightAccessory={
              <SegmentedControl
                size="sm"
                values={['cm', 'ft']}
                selectedIndex={HEIGHT_UNITS.indexOf(heightUnit)}
                onChange={handleHeightUnitChange}
                accessibilityLabel={t('settings.appGroup.height')}
              />
            }
          />
          <InsetDivider />
          <InsetRow
            label={t('settings.appGroup.water')}
            rightAccessory={
              <SegmentedControl
                size="sm"
                values={['L', 'oz']}
                selectedIndex={WATER_UNITS.indexOf(waterUnit)}
                onChange={handleWaterUnitChange}
                accessibilityLabel={t('settings.appGroup.water')}
              />
            }
          />
        </InsetSection>

        {/* Footer */}
        <Text className="font-normal text-caption text-label-secondary text-center pt-2">
          {t('settings.footerVersion')}
        </Text>
      </ScrollView>

      {/* Rest Timer Picker Sheet */}
      <BottomSheetModal
        visible={activeSheet === 'restTimer'}
        title={t('settings.workoutGroup.restTimerSheetTitle')}
        closeAccessibilityLabel={t('common.close')}
        onClose={closeSheet}
      >
        <View className="rounded-tile bg-surface-secondary overflow-hidden">
          {REST_TIMER_PRESETS.map((seconds, idx) => (
            <React.Fragment key={seconds}>
              {idx > 0 ? <InsetDivider /> : null}
              <InsetRow
                label={t('settings.workoutGroup.secondsFormat', { seconds })}
                onPress={() => handleSelectRestTimer(seconds)}
                rightAccessory={
                  defaultRestTimerSec === seconds ? (
                    <PlatformIcon
                      name="check"
                      size="sm"
                      color={colors.primary.DEFAULT}
                      weight="bold"
                    />
                  ) : null
                }
              />
            </React.Fragment>
          ))}
        </View>
      </BottomSheetModal>

      {/* Language Picker Sheet */}
      <BottomSheetModal
        visible={activeSheet === 'language'}
        title={t('settings.appGroup.languageSheetTitle')}
        closeAccessibilityLabel={t('common.close')}
        onClose={closeSheet}
      >
        <View className="rounded-tile bg-surface-secondary overflow-hidden">
          {LANGUAGES.map((lang, idx) => (
            <React.Fragment key={lang}>
              {idx > 0 ? <InsetDivider /> : null}
              <InsetRow
                label={t(`preferences.language.${lang}`)}
                onPress={() => handleSelectLanguage(lang)}
                rightAccessory={
                  language === lang ? (
                    <PlatformIcon
                      name="check"
                      size="sm"
                      color={colors.primary.DEFAULT}
                      weight="bold"
                    />
                  ) : null
                }
              />
            </React.Fragment>
          ))}
        </View>
      </BottomSheetModal>
    </View>
  );
}
