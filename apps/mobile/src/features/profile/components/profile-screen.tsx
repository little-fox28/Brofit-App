import { useToast } from '@/components/feedback/toast-provider';
import {
  BottomSheetModal,
  Button,
  InsetDivider,
  InsetRow,
  InsetSection,
  PlatformIcon,
  SegmentedControl,
  SoftCard,
} from '@/components/ui';
import { InBodyScanOverlay } from '@/features/inbody/components/inbody-scan-overlay';
import { useInBodyScanner } from '@/features/inbody/use-inbody-scanner';
import { hapticLight } from '@/lib/haptics';
import { usePreferencesStore } from '@/lib/preferences/preferences.store';
import { useAppTheme } from '@/providers/theme-provider';
import {
  EXPERIENCE_LEVELS,
  FITNESS_GOALS,
  SESSION_DURATION_OPTIONS,
  TRAINING_EQUIPMENTS,
  WEEKLY_TARGET_DAYS_OPTIONS,
  cmToFeetInches,
  createDefaultUserProfileFields,
  feetInchesToCm,
  formatHeight,
  formatWeight,
  kgToLbs,
  parseWeightInput,
  roundTo,
  userProfileFieldsSchema,
  type ExperienceLevel,
  type FitnessGoal,
  type TrainingEquipment,
} from '@brofit/shared';
import { floatingNavbar, motionTokens } from '@brofit/ui-tokens';
import { useRouter } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { useUpdateUserProfileMutation, useUserProfileQuery } from '../use-profile';

const PRESS_SCALE = motionTokens.pressScale;
const PRESS_SPRING = motionTokens.spring;

type ActiveSheet =
  | null
  | 'identity'
  | 'goal'
  | 'metrics'
  | 'experience'
  | 'weeklyTarget'
  | 'equipment';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'B';
  if (parts.length === 1) return (parts[0]?.[0] ?? 'B').toUpperCase();
  return `${parts[0]?.[0] ?? ''}${parts[parts.length - 1]?.[0] ?? ''}`.toUpperCase();
}

function parseNumericInput(raw: string): number | null {
  const normalized = raw.trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(normalized)) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

interface TactileCircleButtonProps {
  onPress: () => void;
  accessibilityLabel: string;
  surface?: 'primary' | 'secondary';
  children: React.ReactNode;
}

const TactileCircleButton = React.memo(function TactileCircleButton({
  onPress,
  accessibilityLabel,
  surface = 'primary',
  children,
}: TactileCircleButtonProps): React.JSX.Element {
  const pressScale = useSharedValue(1);

  const triggerPress = useCallback(() => {
    void hapticLight();
    onPress();
  }, [onPress]);

  const tapGesture = useMemo(
    () =>
      Gesture.Tap()
        .maxDistance(10)
        .onBegin(() => {
          'worklet';
          pressScale.value = withSpring(PRESS_SCALE, PRESS_SPRING);
        })
        .onEnd((_event, success) => {
          'worklet';
          if (success) {
            scheduleOnRN(triggerPress);
          }
        })
        .onFinalize(() => {
          'worklet';
          pressScale.value = withSpring(1, PRESS_SPRING);
        }),
    [pressScale, triggerPress],
  );

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pressScale.value }],
  }));

  return (
    <GestureDetector gesture={tapGesture}>
      <Animated.View
        accessible
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        style={animatedStyle}
        className={`h-11 w-11 rounded-pill items-center justify-center ${
          surface === 'secondary' ? 'bg-surface-secondary' : 'bg-surface'
        }`}
      >
        {children}
      </Animated.View>
    </GestureDetector>
  );
});

TactileCircleButton.displayName = 'TactileCircleButton';

interface TactileScanTriggerProps {
  label: string;
  accessibilityLabel: string;
  disabled?: boolean;
  onPress: () => void;
}

/**
 * Trailing `BODY METRICS` section action (`[Scan Icon] Scan InBody`).
 * UI-thread `scale: 0.97` tactile feedback, `hitSlop` >= 44x44pt touch target, zero drop shadow.
 */
const TactileScanTrigger = React.memo(function TactileScanTrigger({
  label,
  accessibilityLabel,
  disabled = false,
  onPress,
}: TactileScanTriggerProps): React.JSX.Element {
  const { colors } = useAppTheme();
  const pressScale = useSharedValue(1);

  const triggerPress = useCallback(() => {
    if (disabled) return;
    void hapticLight();
    onPress();
  }, [disabled, onPress]);

  const tapGesture = useMemo(
    () =>
      Gesture.Tap()
        .enabled(!disabled)
        .maxDistance(10)
        .hitSlop({ top: 12, bottom: 12, left: 12, right: 12 })
        .onBegin(() => {
          'worklet';
          pressScale.value = withSpring(PRESS_SCALE, PRESS_SPRING);
        })
        .onEnd((_event, success) => {
          'worklet';
          if (success) {
            scheduleOnRN(triggerPress);
          }
        })
        .onFinalize(() => {
          'worklet';
          pressScale.value = withSpring(1, PRESS_SPRING);
        }),
    [disabled, pressScale, triggerPress],
  );

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pressScale.value }],
  }));

  return (
    <GestureDetector gesture={tapGesture}>
      <Animated.View
        accessible
        accessibilityRole="button"
        accessibilityState={{ disabled }}
        accessibilityLabel={accessibilityLabel}
        hitSlop={12}
        style={animatedStyle}
        className="flex-row items-center gap-1.5 py-1 px-2"
      >
        <PlatformIcon name="scan" size="sm" color={colors.primary.DEFAULT} weight="medium" />
        <Text className="font-medium text-sm text-primary">{label}</Text>
      </Animated.View>
    </GestureDetector>
  );
});

TactileScanTrigger.displayName = 'TactileScanTrigger';

interface MetricStatProps {
  label: string;
  value: string;
}

const MetricStat = React.memo(function MetricStat({
  label,
  value,
}: MetricStatProps): React.JSX.Element {
  return (
    <View className="flex-1 items-center gap-0.5 px-2">
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.75}
        className="font-semibold text-card-title text-label"
      >
        {value}
      </Text>
      <Text numberOfLines={1} className="font-normal text-caption text-label-secondary">
        {label}
      </Text>
    </View>
  );
});

MetricStat.displayName = 'MetricStat';

export function ProfileScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, elevation } = useAppTheme();
  const { showToast } = useToast();

  const language = usePreferencesStore((s) => s.language);
  const weightUnit = usePreferencesStore((s) => s.weightUnit);
  const heightUnit = usePreferencesStore((s) => s.heightUnit);

  const { data: profileData } = useUserProfileQuery();
  const updateProfile = useUpdateUserProfileMutation();
  const {
    isScanning,
    sourceSheetVisible,
    openScanEntry,
    closeSourceSheet,
    pickFromSource,
    cancelScan,
  } = useInBodyScanner();

  const handleOpenScan = useCallback(() => {
    void openScanEntry();
  }, [openScanEntry]);

  const handlePickCamera = useCallback(() => {
    void pickFromSource('camera');
  }, [pickFromSource]);

  const handlePickLibrary = useCallback(() => {
    void pickFromSource('library');
  }, [pickFromSource]);

  const profile = useMemo(
    () => profileData ?? createDefaultUserProfileFields(),
    [profileData],
  );

  const [activeSheet, setActiveSheet] = useState<ActiveSheet>(null);

  // Edit Identity draft state
  const [draftName, setDraftName] = useState(profile.displayName);
  const [identityError, setIdentityError] = useState<string | null>(null);

  // Edit Body Metrics draft state
  const [draftHeightCm, setDraftHeightCm] = useState('');
  const [draftFeet, setDraftFeet] = useState('');
  const [draftInches, setDraftInches] = useState('');
  const [draftCurrentWeight, setDraftCurrentWeight] = useState('');
  const [draftTargetWeight, setDraftTargetWeight] = useState('');
  const [metricsError, setMetricsError] = useState<string | null>(null);

  // Edit Weekly Target draft state
  const [draftDays, setDraftDays] = useState(profile.weeklyTargetDays);
  const [draftDuration, setDraftDuration] = useState(profile.sessionDurationMin);

  const closeSheet = useCallback(() => {
    setActiveSheet(null);
    setIdentityError(null);
    setMetricsError(null);
  }, []);

  const openSettings = useCallback(() => {
    router.push('/settings');
  }, [router]);

  const openIdentitySheet = useCallback(() => {
    setDraftName(profile.displayName);
    setIdentityError(null);
    setActiveSheet('identity');
  }, [profile.displayName]);

  const openMetricsSheet = useCallback(() => {
    const { feet, inches } = cmToFeetInches(profile.heightCm);
    setDraftHeightCm(String(roundTo(profile.heightCm, 1)));
    setDraftFeet(String(feet));
    setDraftInches(String(inches));

    const currentVal =
      weightUnit === 'lbs'
        ? kgToLbs(profile.currentWeightKg)
        : roundTo(profile.currentWeightKg, 1);
    const targetVal =
      weightUnit === 'lbs'
        ? kgToLbs(profile.targetWeightKg)
        : roundTo(profile.targetWeightKg, 1);
    setDraftCurrentWeight(String(currentVal));
    setDraftTargetWeight(String(targetVal));
    setMetricsError(null);
    setActiveSheet('metrics');
  }, [profile.currentWeightKg, profile.heightCm, profile.targetWeightKg, weightUnit]);

  const openWeeklyTargetSheet = useCallback(() => {
    setDraftDays(profile.weeklyTargetDays);
    setDraftDuration(profile.sessionDurationMin);
    setActiveSheet('weeklyTarget');
  }, [profile.sessionDurationMin, profile.weeklyTargetDays]);

  const commitPatch = useCallback(
    async (patch: Parameters<typeof updateProfile.mutateAsync>[0]) => {
      try {
        await updateProfile.mutateAsync(patch);
        closeSheet();
        showToast({
          title: t('profile.savedToastTitle'),
          message: t('profile.savedToastMessage'),
          tone: 'success',
        });
      } catch {
        showToast({
          title: t('profile.saveErrorTitle'),
          message: t('profile.saveErrorMessage'),
          tone: 'danger',
        });
      }
    },
    [closeSheet, showToast, t, updateProfile],
  );

  const handleSaveIdentity = useCallback(() => {
    const trimmed = draftName.trim();
    const check = userProfileFieldsSchema.shape.displayName.safeParse(trimmed);
    if (!check.success) {
      setIdentityError(t('profile.bodyMetrics.invalidName'));
      return;
    }
    void commitPatch({ displayName: check.data });
  }, [commitPatch, draftName, t]);

  const handleSelectGoal = useCallback(
    (goal: FitnessGoal) => {
      void commitPatch({ goal });
    },
    [commitPatch],
  );

  const handleSaveMetrics = useCallback(() => {
    let nextHeightCm: number | null = null;
    if (heightUnit === 'ft') {
      const feet = parseNumericInput(draftFeet);
      const inches = parseNumericInput(draftInches);
      if (feet !== null && inches !== null && inches < 12) {
        nextHeightCm = feetInchesToCm(feet, inches);
      }
    } else {
      nextHeightCm = parseNumericInput(draftHeightCm);
    }

    const parsedCurrent = parseWeightInput(draftCurrentWeight, weightUnit);
    const parsedTarget = parseWeightInput(draftTargetWeight, weightUnit);

    if (nextHeightCm === null || !parsedCurrent.ok || !parsedTarget.ok) {
      setMetricsError(t('profile.bodyMetrics.invalidMetrics'));
      return;
    }

    const validHeight = userProfileFieldsSchema.shape.heightCm.safeParse(nextHeightCm);
    const validCurrent = userProfileFieldsSchema.shape.currentWeightKg.safeParse(
      parsedCurrent.canonicalKg,
    );
    const validTarget = userProfileFieldsSchema.shape.targetWeightKg.safeParse(
      parsedTarget.canonicalKg,
    );

    if (!validHeight.success || !validCurrent.success || !validTarget.success) {
      setMetricsError(t('profile.bodyMetrics.invalidMetrics'));
      return;
    }

    void commitPatch({
      heightCm: validHeight.data,
      currentWeightKg: validCurrent.data,
      targetWeightKg: validTarget.data,
    });
  }, [
    commitPatch,
    draftCurrentWeight,
    draftFeet,
    draftHeightCm,
    draftInches,
    draftTargetWeight,
    heightUnit,
    t,
    weightUnit,
  ]);

  const handleSelectExperience = useCallback(
    (level: ExperienceLevel) => {
      void commitPatch({ experienceLevel: level });
    },
    [commitPatch],
  );

  const handleSelectEquipment = useCallback(
    (equipment: TrainingEquipment) => {
      void commitPatch({ equipment });
    },
    [commitPatch],
  );

  const handleSaveWeeklyTarget = useCallback(() => {
    void commitPatch({
      weeklyTargetDays: draftDays,
      sessionDurationMin: draftDuration,
    });
  }, [commitPatch, draftDays, draftDuration]);

  const initials = useMemo(() => getInitials(profile.displayName), [profile.displayName]);
  const formattedHeight = useMemo(
    () => formatHeight(profile.heightCm, heightUnit),
    [heightUnit, profile.heightCm],
  );
  const formattedCurrentWeight = useMemo(
    () => formatWeight(profile.currentWeightKg, weightUnit, language),
    [language, profile.currentWeightKg, weightUnit],
  );
  const formattedTargetWeight = useMemo(
    () => formatWeight(profile.targetWeightKg, weightUnit, language),
    [language, profile.targetWeightKg, weightUnit],
  );

  const bottomClearance = Math.max(120, insets.bottom + floatingNavbar.contentClearance);

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'left', 'right']}>
      <ScrollView
        className="flex-1 bg-background"
        contentContainerClassName="px-4 pt-2 gap-6"
        contentContainerStyle={{ paddingBottom: bottomClearance }}
      >
        {/* Apple HIG Large Title Header */}
        <View className="flex-row items-center justify-between pt-2">
          <Text className="font-bold text-title tracking-tight text-label">
            {t('profile.title')}
          </Text>
          <TactileCircleButton
            onPress={openSettings}
            accessibilityLabel={t('profile.settingsButtonA11y')}
          >
            <PlatformIcon
              name="settings"
              size="md"
              color={colors.label.DEFAULT}
              weight="regular"
            />
          </TactileCircleButton>
        </View>

        {/* Identity & Subscription Card */}
        <SoftCard className="p-4 flex-row items-center gap-4">
          <View className="h-14 w-14 rounded-pill bg-surface-secondary items-center justify-center shrink-0">
            <Text className="font-semibold text-card-title text-label">{initials}</Text>
          </View>

          <View className="flex-1 min-w-0 gap-1.5">
            <Text numberOfLines={1} className="font-semibold text-card-title text-label">
              {profile.displayName}
            </Text>
            <View className="self-start rounded-chip bg-surface-secondary px-2.5 py-0.5">
              <Text numberOfLines={1} className="font-medium text-caption text-label-secondary">
                {t('profile.subscription.freePlan')}
              </Text>
            </View>
          </View>

          <TactileCircleButton
            surface="secondary"
            onPress={openIdentitySheet}
            accessibilityLabel={t('profile.editIdentityTitle')}
          >
            <PlatformIcon
              name="sliders"
              size="md"
              color={colors.label.secondary}
              weight="medium"
            />
          </TactileCircleButton>
        </SoftCard>

        {/* Body Metrics Section */}
        <View>
          <View className="ml-4 mr-2 mb-2 flex-row items-center justify-between gap-2">
            <Text className="font-medium text-section uppercase text-label-secondary">
              {t('profile.bodyMetrics.title')}
            </Text>
            <TactileScanTrigger
              label={t('inbody.scanButton')}
              accessibilityLabel={t('inbody.scanButtonA11y')}
              disabled={isScanning}
              onPress={handleOpenScan}
            />
          </View>

          <SoftCard
            onPress={openMetricsSheet}
            accessibilityLabel={t('profile.bodyMetrics.editTitle')}
            className="py-4 px-2 flex-row items-center"
          >
            <MetricStat label={t('profile.bodyMetrics.height')} value={formattedHeight} />
            <View
              style={[
                elevation.hairlineDivider,
                { width: StyleSheet.hairlineWidth, height: 32 },
              ]}
            />
            <MetricStat
              label={t('profile.bodyMetrics.currentWeight')}
              value={formattedCurrentWeight}
            />
            <View
              style={[
                elevation.hairlineDivider,
                { width: StyleSheet.hairlineWidth, height: 32 },
              ]}
            />
            <MetricStat
              label={t('profile.bodyMetrics.targetWeight')}
              value={formattedTargetWeight}
            />
          </SoftCard>

          <Text className="ml-4 mr-4 mt-2 font-normal text-caption text-label-secondary">
            {t('profile.bodyMetrics.footerHint')}
          </Text>
        </View>

        {/* Training Profile Section */}
        <InsetSection header={t('profile.trainingProfile.title')}>
          <InsetRow
            label={t('profile.goalLabel')}
            value={t(`profile.goals.${profile.goal}`)}
            showChevron
            onPress={() => setActiveSheet('goal')}
          />
          <InsetDivider />
          <InsetRow
            label={t('profile.trainingProfile.experienceLevel')}
            value={t(`profile.trainingProfile.experienceOptions.${profile.experienceLevel}`)}
            showChevron
            onPress={() => setActiveSheet('experience')}
          />
          <InsetDivider />
          <InsetRow
            label={t('profile.trainingProfile.weeklyTarget')}
            value={t('profile.trainingProfile.weeklyTargetFormat', {
              days: profile.weeklyTargetDays,
              min: profile.sessionDurationMin,
            })}
            showChevron
            onPress={openWeeklyTargetSheet}
          />
          <InsetDivider />
          <InsetRow
            label={t('profile.trainingProfile.equipment')}
            value={t(`profile.trainingProfile.equipmentOptions.${profile.equipment}`)}
            showChevron
            onPress={() => setActiveSheet('equipment')}
          />
        </InsetSection>
      </ScrollView>

      {/* Edit Identity Sheet */}
      <BottomSheetModal
        visible={activeSheet === 'identity'}
        title={t('profile.editIdentityTitle')}
        closeAccessibilityLabel={t('common.close')}
        onClose={closeSheet}
      >
        <View className="gap-2">
          <Text className="font-medium text-section uppercase text-label-secondary">
            {t('profile.displayNameLabel')}
          </Text>
          <TextInput
            value={draftName}
            onChangeText={(value) => {
              setDraftName(value);
              setIdentityError(null);
            }}
            placeholder={t('profile.displayNamePlaceholder')}
            placeholderTextColor={colors.label.secondary}
            maxLength={60}
            className="min-h-touch rounded-chip bg-surface-secondary px-4 font-normal text-body text-label"
          />
          {identityError ? (
            <Text className="font-normal text-caption text-activity-move">{identityError}</Text>
          ) : null}
        </View>

        <Button label={t('common.save')} variant="primary" onPress={handleSaveIdentity} />
      </BottomSheetModal>

      {/* Primary Goal Picker Sheet */}
      <BottomSheetModal
        visible={activeSheet === 'goal'}
        title={t('profile.goalSheetTitle')}
        closeAccessibilityLabel={t('common.close')}
        onClose={closeSheet}
      >
        <View className="rounded-tile bg-surface-secondary overflow-hidden">
          {FITNESS_GOALS.map((goal, idx) => (
            <React.Fragment key={goal}>
              {idx > 0 ? <InsetDivider /> : null}
              <InsetRow
                label={t(`profile.goals.${goal}`)}
                onPress={() => handleSelectGoal(goal)}
                rightAccessory={
                  profile.goal === goal ? (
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

      {/* Edit Body Metrics Sheet */}
      <BottomSheetModal
        visible={activeSheet === 'metrics'}
        title={t('profile.bodyMetrics.editTitle')}
        closeAccessibilityLabel={t('common.close')}
        onClose={closeSheet}
      >
        {heightUnit === 'ft' ? (
          <View className="flex-row gap-4">
            <View className="flex-1 gap-2">
              <Text className="font-medium text-section uppercase text-label-secondary">
                {t('profile.bodyMetrics.feetLabel')}
              </Text>
              <TextInput
                value={draftFeet}
                onChangeText={setDraftFeet}
                keyboardType="number-pad"
                className="min-h-touch rounded-chip bg-surface-secondary px-4 font-normal text-body text-label"
              />
            </View>
            <View className="flex-1 gap-2">
              <Text className="font-medium text-section uppercase text-label-secondary">
                {t('profile.bodyMetrics.inchesLabel')}
              </Text>
              <TextInput
                value={draftInches}
                onChangeText={setDraftInches}
                keyboardType="decimal-pad"
                className="min-h-touch rounded-chip bg-surface-secondary px-4 font-normal text-body text-label"
              />
            </View>
          </View>
        ) : (
          <View className="gap-2">
            <Text className="font-medium text-section uppercase text-label-secondary">
              {t('profile.bodyMetrics.heightUnitLabel', { unit: heightUnit })}
            </Text>
            <TextInput
              value={draftHeightCm}
              onChangeText={setDraftHeightCm}
              keyboardType="decimal-pad"
              className="min-h-touch rounded-chip bg-surface-secondary px-4 font-normal text-body text-label"
            />
          </View>
        )}

        <View className="flex-row gap-4">
          <View className="flex-1 gap-2">
            <Text className="font-medium text-section uppercase text-label-secondary">
              {t('profile.bodyMetrics.currentWeightLabel', { unit: weightUnit })}
            </Text>
            <TextInput
              value={draftCurrentWeight}
              onChangeText={setDraftCurrentWeight}
              keyboardType="decimal-pad"
              className="min-h-touch rounded-chip bg-surface-secondary px-4 font-normal text-body text-label"
            />
          </View>
          <View className="flex-1 gap-2">
            <Text className="font-medium text-section uppercase text-label-secondary">
              {t('profile.bodyMetrics.targetWeightLabel', { unit: weightUnit })}
            </Text>
            <TextInput
              value={draftTargetWeight}
              onChangeText={setDraftTargetWeight}
              keyboardType="decimal-pad"
              className="min-h-touch rounded-chip bg-surface-secondary px-4 font-normal text-body text-label"
            />
          </View>
        </View>

        {metricsError ? (
          <Text className="font-normal text-caption text-activity-move">{metricsError}</Text>
        ) : null}

        <Button label={t('common.save')} variant="primary" onPress={handleSaveMetrics} />
      </BottomSheetModal>

      {/* Experience Picker Sheet */}
      <BottomSheetModal
        visible={activeSheet === 'experience'}
        title={t('profile.trainingProfile.experienceSheetTitle')}
        closeAccessibilityLabel={t('common.close')}
        onClose={closeSheet}
      >
        <View className="rounded-tile bg-surface-secondary overflow-hidden">
          {EXPERIENCE_LEVELS.map((level, idx) => (
            <React.Fragment key={level}>
              {idx > 0 ? <InsetDivider /> : null}
              <InsetRow
                label={t(`profile.trainingProfile.experienceOptions.${level}`)}
                onPress={() => handleSelectExperience(level)}
                rightAccessory={
                  profile.experienceLevel === level ? (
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

      {/* Weekly Target Sheet */}
      <BottomSheetModal
        visible={activeSheet === 'weeklyTarget'}
        title={t('profile.trainingProfile.weeklyTargetSheetTitle')}
        closeAccessibilityLabel={t('common.close')}
        onClose={closeSheet}
      >
        <View className="gap-2">
          <Text className="font-medium text-section uppercase text-label-secondary">
            {t('profile.trainingProfile.daysPerWeekLabel')}
          </Text>
          <SegmentedControl
            values={WEEKLY_TARGET_DAYS_OPTIONS.map((days) =>
              t('profile.trainingProfile.daysOption', { days }),
            )}
            selectedIndex={Math.max(
              0,
              WEEKLY_TARGET_DAYS_OPTIONS.findIndex((days) => days === draftDays),
            )}
            onChange={(index) => {
              const next = WEEKLY_TARGET_DAYS_OPTIONS[index];
              if (next !== undefined) setDraftDays(next);
            }}
            accessibilityLabel={t('profile.trainingProfile.daysPerWeekLabel')}
          />
        </View>

        <View className="gap-2">
          <Text className="font-medium text-section uppercase text-label-secondary">
            {t('profile.trainingProfile.sessionDurationLabel')}
          </Text>
          <SegmentedControl
            values={SESSION_DURATION_OPTIONS.map((minutes) =>
              t('profile.trainingProfile.durationOption', { min: minutes }),
            )}
            selectedIndex={Math.max(
              0,
              SESSION_DURATION_OPTIONS.findIndex((minutes) => minutes === draftDuration),
            )}
            onChange={(index) => {
              const next = SESSION_DURATION_OPTIONS[index];
              if (next !== undefined) setDraftDuration(next);
            }}
            accessibilityLabel={t('profile.trainingProfile.sessionDurationLabel')}
          />
        </View>

        <Button label={t('common.save')} variant="primary" onPress={handleSaveWeeklyTarget} />
      </BottomSheetModal>

      {/* Equipment Picker Sheet */}
      <BottomSheetModal
        visible={activeSheet === 'equipment'}
        title={t('profile.trainingProfile.equipmentSheetTitle')}
        closeAccessibilityLabel={t('common.close')}
        onClose={closeSheet}
      >
        <View className="rounded-tile bg-surface-secondary overflow-hidden">
          {TRAINING_EQUIPMENTS.map((equipment, idx) => (
            <React.Fragment key={equipment}>
              {idx > 0 ? <InsetDivider /> : null}
              <InsetRow
                label={t(`profile.trainingProfile.equipmentOptions.${equipment}`)}
                onPress={() => handleSelectEquipment(equipment)}
                rightAccessory={
                  profile.equipment === equipment ? (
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

      {/* Android / Web InBody Source Picker Sheet */}
      <BottomSheetModal
        visible={sourceSheetVisible}
        title={t('inbody.actionSheetTitle')}
        closeAccessibilityLabel={t('common.close')}
        onClose={closeSourceSheet}
      >
        <View className="rounded-tile bg-surface-secondary overflow-hidden">
          <InsetRow
            label={t('inbody.takePhoto')}
            onPress={handlePickCamera}
            rightAccessory={
              <PlatformIcon
                name="camera"
                size="md"
                color={colors.primary.DEFAULT}
                weight="regular"
              />
            }
          />
          <InsetDivider />
          <InsetRow
            label={t('inbody.chooseFromLibrary')}
            onPress={handlePickLibrary}
            rightAccessory={
              <PlatformIcon
                name="photo"
                size="md"
                color={colors.primary.DEFAULT}
                weight="regular"
              />
            }
          />
        </View>
        <Button label={t('common.cancel')} variant="secondary" onPress={closeSourceSheet} />
      </BottomSheetModal>

      {/* In-Flight AI Extraction Loading Overlay */}
      <InBodyScanOverlay
        visible={isScanning}
        title={t('inbody.loadingTitle')}
        subtitle={t('inbody.loadingSubtitle')}
        cancelLabel={t('common.cancel')}
        onCancel={cancelScan}
      />
    </SafeAreaView>
  );
}
