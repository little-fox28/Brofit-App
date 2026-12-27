import {
  convertInBodyMetricsToDisplay,
  evaluateInBodyExtraction,
  parseInBodyReviewFormToMetric,
  type InBodyMetricKey,
  type InBodyReviewFormValues,
} from '@brofit/shared';
import { spacing } from '@brofit/ui-tokens';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  TextInput,
  View,
  type KeyboardTypeOptions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useToast } from '@/components/feedback/toast-provider';
import { Button, InsetDivider, InsetSection, PlatformIcon, SoftCard } from '@/components/ui';
import { usePreferencesStore } from '@/lib/preferences/preferences.store';
import { useAppTheme } from '@/providers/theme-provider';
import { useInBodyDraftStore } from '../inbody-draft.store';
import { useSaveInBodyRecordMutation } from '../use-inbody';

type FormFieldKey = keyof InBodyReviewFormValues;

function buildEmptyManualForm(): InBodyReviewFormValues {
  const nowIso = new Date().toISOString().slice(0, 16) + ':00.000Z';
  return {
    measuredAt: nowIso,
    weight: '',
    skeletalMuscleMass: '',
    bodyFatPercentage: '',
    bodyFatMass: '',
    visceralFatLevel: '',
    bmrKcal: '',
    inbodyScore: '',
    bmi: '',
    waistHipRatio: '',
    recommendedCalorieKcal: '',
    fatControl: '',
    muscleControl: '',
    deviceModel: '',
  };
}

interface MetricInputRowProps {
  fieldKey: FormFieldKey;
  label: string;
  value: string;
  placeholder?: string;
  keyboardType?: KeyboardTypeOptions;
  highlighted?: boolean;
  required?: boolean;
  badgeText?: string;
  onChangeValue: (fieldKey: FormFieldKey, nextValue: string) => void;
}

const MetricInputRow = React.memo(function MetricInputRow({
  fieldKey,
  label,
  value,
  placeholder = '—',
  keyboardType = 'decimal-pad',
  highlighted = false,
  required = false,
  badgeText,
  onChangeValue,
}: MetricInputRowProps): React.JSX.Element {
  const { colors } = useAppTheme();

  const handleChangeText = useCallback(
    (next: string) => {
      onChangeValue(fieldKey, next);
    },
    [fieldKey, onChangeValue],
  );

  const isEmpty = value.trim().length === 0;
  const showHighlight = highlighted && isEmpty;
  const showReviewChip = highlighted && Boolean(badgeText);

  return (
    <View
      className={`min-h-touch px-4 py-2 flex-row items-center justify-between gap-4 ${
        showHighlight ? 'bg-activity-strength/10' : ''
      }`}
    >
      <View className="flex-1 min-w-0 flex-row items-center gap-2">
        <Text numberOfLines={2} className="shrink font-normal text-body text-label">
          {label}
        </Text>
        {showReviewChip && badgeText ? (
          <View className="shrink-0 rounded-chip bg-activity-strength/15 px-2 py-0.5">
            <Text className="font-medium text-section text-activity-strength">
              {badgeText}
            </Text>
          </View>
        ) : required && isEmpty && badgeText ? (
          <View className="shrink-0 rounded-chip bg-primary-muted px-2 py-0.5">
            <Text className="font-medium text-section text-primary">{badgeText}</Text>
          </View>
        ) : null}
      </View>

      <TextInput
        value={value}
        onChangeText={handleChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.label.secondary}
        keyboardType={keyboardType}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="done"
        textAlign="right"
        accessibilityLabel={label}
        className="min-w-28 max-w-44 min-h-touch rounded-chip bg-surface-secondary px-3 font-medium text-body text-label"
      />
    </View>
  );
});

MetricInputRow.displayName = 'MetricInputRow';

const SIGNED_NUMBER_KEYBOARD: KeyboardTypeOptions =
  Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'default';

const DATE_INPUT_KEYBOARD: KeyboardTypeOptions =
  Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'default';

export function InBodyReviewScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const router = useRouter();
  const navigation = useNavigation();
  const params = useLocalSearchParams<{ mode?: string }>();
  const insets = useSafeAreaInsets();
  const { colors } = useAppTheme();
  const { showToast } = useToast();

  const weightUnit = usePreferencesStore((s) => s.weightUnit);
  const draftMode = useInBodyDraftStore((s) => s.mode);
  const extraction = useInBodyDraftStore((s) => s.extraction);
  const clearDraft = useInBodyDraftStore((s) => s.clearDraft);
  const saveMutation = useSaveInBodyRecordMutation();

  const isManualMode = params.mode === 'manual' || draftMode === 'manual' || extraction === null;

  useEffect(() => {
    navigation.setOptions({
      title: isManualMode ? t('inbody.review.manualTitle') : t('inbody.review.title'),
    });
  }, [isManualMode, navigation, t]);

  useEffect(() => {
    return () => {
      clearDraft();
    };
  }, [clearDraft]);

  const initialForm = useMemo<InBodyReviewFormValues>(() => {
    if (extraction && !isManualMode) {
      return convertInBodyMetricsToDisplay(extraction.metrics, weightUnit);
    }
    return buildEmptyManualForm();
  }, [extraction, isManualMode, weightUnit]);

  const [form, setForm] = useState<InBodyReviewFormValues>(initialForm);
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    setForm(initialForm);
    setValidationError(null);
  }, [initialForm]);

  const highlightedSet = useMemo<ReadonlySet<InBodyMetricKey>>(() => {
    if (!extraction || isManualMode) {
      return new Set<InBodyMetricKey>();
    }
    const evaluation = evaluateInBodyExtraction(extraction);
    if (evaluation.status === 'invalid_image') {
      return new Set<InBodyMetricKey>();
    }
    return new Set(evaluation.highlightedFields);
  }, [extraction, isManualMode]);

  const warnings = useMemo(
    () => (extraction && !isManualMode ? extraction.warnings : []),
    [extraction, isManualMode],
  );

  const handleFieldChange = useCallback((fieldKey: FormFieldKey, nextValue: string) => {
    setForm((prev) => ({ ...prev, [fieldKey]: nextValue }));
    setValidationError(null);
  }, []);

  const handleCancelOrRetake = useCallback(() => {
    clearDraft();
    router.back();
  }, [clearDraft, router]);

  const handleSave = useCallback(async () => {
    const parsed = parseInBodyReviewFormToMetric(form, weightUnit);
    if (!parsed.ok) {
      setValidationError(parsed.error);
      return;
    }

    try {
      const result = await saveMutation.mutateAsync(parsed.data);
      clearDraft();
      showToast({
        title: t('inbody.review.savedToastTitle'),
        message: result.profileSynced
          ? t('inbody.review.savedSyncedMessage')
          : t('inbody.review.savedHistoryOnlyMessage'),
        tone: 'success',
      });
      router.back();
    } catch {
      showToast({
        title: t('inbody.review.saveErrorTitle'),
        message: t('inbody.review.saveErrorMessage'),
        tone: 'danger',
      });
    }
  }, [clearDraft, form, router, saveMutation, showToast, t, weightUnit]);

  const reviewBadge = t('inbody.review.needsReviewBadge');
  const requiredBadge = t('inbody.review.requiredBadge');

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      className="flex-1 bg-background"
    >
      <ScrollView
        className="flex-1 bg-background"
        keyboardShouldPersistTaps="handled"
        contentContainerClassName="px-4 pt-4 gap-6"
        contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xl }}
      >
        {/* Partial Extraction / Warnings Banner */}
        {highlightedSet.size > 0 || warnings.length > 0 ? (
          <SoftCard className="p-4 gap-2">
            <View className="flex-row items-center gap-2">
              <PlatformIcon
                name="warning"
                size="sm"
                color={colors.activity.strength}
                weight="medium"
              />
              <Text className="font-semibold text-sm text-label">
                {t('inbody.review.warningsTitle')}
              </Text>
            </View>

            {highlightedSet.size > 0 ? (
              <Text className="font-normal text-caption text-label-secondary">
                {t('inbody.review.partialNotice')}
              </Text>
            ) : null}

            {warnings.map((note, idx) => (
              <Text key={`${note}-${idx}`} className="font-normal text-caption text-label-secondary">
                • {note}
              </Text>
            ))}
          </SoftCard>
        ) : null}

        {/* Core Metrics (8 fields) */}
        <InsetSection header={t('inbody.review.coreSectionTitle')}>
          <MetricInputRow
            fieldKey="measuredAt"
            label={t('inbody.review.fields.measuredAt')}
            value={form.measuredAt}
            placeholder={t('inbody.review.fields.measuredAtPlaceholder')}
            keyboardType={DATE_INPUT_KEYBOARD}
            highlighted={highlightedSet.has('measuredAt')}
            required
            badgeText={highlightedSet.has('measuredAt') ? reviewBadge : requiredBadge}
            onChangeValue={handleFieldChange}
          />
          <InsetDivider />
          <MetricInputRow
            fieldKey="weight"
            label={t('inbody.review.fields.weightKg', { unit: weightUnit })}
            value={form.weight}
            keyboardType="decimal-pad"
            highlighted={highlightedSet.has('weightKg')}
            required
            badgeText={highlightedSet.has('weightKg') ? reviewBadge : requiredBadge}
            onChangeValue={handleFieldChange}
          />
          <InsetDivider />
          <MetricInputRow
            fieldKey="skeletalMuscleMass"
            label={t('inbody.review.fields.skeletalMuscleMassKg', { unit: weightUnit })}
            value={form.skeletalMuscleMass}
            keyboardType="decimal-pad"
            highlighted={highlightedSet.has('skeletalMuscleMassKg')}
            badgeText={reviewBadge}
            onChangeValue={handleFieldChange}
          />
          <InsetDivider />
          <MetricInputRow
            fieldKey="bodyFatPercentage"
            label={t('inbody.review.fields.bodyFatPercentage')}
            value={form.bodyFatPercentage}
            keyboardType="decimal-pad"
            highlighted={highlightedSet.has('bodyFatPercentage')}
            badgeText={reviewBadge}
            onChangeValue={handleFieldChange}
          />
          <InsetDivider />
          <MetricInputRow
            fieldKey="bodyFatMass"
            label={t('inbody.review.fields.bodyFatMassKg', { unit: weightUnit })}
            value={form.bodyFatMass}
            keyboardType="decimal-pad"
            highlighted={highlightedSet.has('bodyFatMassKg')}
            badgeText={reviewBadge}
            onChangeValue={handleFieldChange}
          />
          <InsetDivider />
          <MetricInputRow
            fieldKey="visceralFatLevel"
            label={t('inbody.review.fields.visceralFatLevel')}
            value={form.visceralFatLevel}
            keyboardType="number-pad"
            highlighted={highlightedSet.has('visceralFatLevel')}
            badgeText={reviewBadge}
            onChangeValue={handleFieldChange}
          />
          <InsetDivider />
          <MetricInputRow
            fieldKey="bmrKcal"
            label={t('inbody.review.fields.bmrKcal')}
            value={form.bmrKcal}
            keyboardType="number-pad"
            highlighted={highlightedSet.has('bmrKcal')}
            badgeText={reviewBadge}
            onChangeValue={handleFieldChange}
          />
          <InsetDivider />
          <MetricInputRow
            fieldKey="inbodyScore"
            label={t('inbody.review.fields.inbodyScore')}
            value={form.inbodyScore}
            keyboardType="number-pad"
            highlighted={highlightedSet.has('inbodyScore')}
            badgeText={reviewBadge}
            onChangeValue={handleFieldChange}
          />
        </InsetSection>

        {/* Extended Optional Metrics (6 fields) */}
        <InsetSection header={t('inbody.review.extendedSectionTitle')}>
          <MetricInputRow
            fieldKey="bmi"
            label={t('inbody.review.fields.bmi')}
            value={form.bmi}
            keyboardType="decimal-pad"
            highlighted={highlightedSet.has('bmi')}
            badgeText={reviewBadge}
            onChangeValue={handleFieldChange}
          />
          <InsetDivider />
          <MetricInputRow
            fieldKey="waistHipRatio"
            label={t('inbody.review.fields.waistHipRatio')}
            value={form.waistHipRatio}
            keyboardType="decimal-pad"
            highlighted={highlightedSet.has('waistHipRatio')}
            badgeText={reviewBadge}
            onChangeValue={handleFieldChange}
          />
          <InsetDivider />
          <MetricInputRow
            fieldKey="recommendedCalorieKcal"
            label={t('inbody.review.fields.recommendedCalorieKcal')}
            value={form.recommendedCalorieKcal}
            keyboardType="number-pad"
            highlighted={highlightedSet.has('recommendedCalorieKcal')}
            badgeText={reviewBadge}
            onChangeValue={handleFieldChange}
          />
          <InsetDivider />
          <MetricInputRow
            fieldKey="fatControl"
            label={t('inbody.review.fields.fatControlKg', { unit: weightUnit })}
            value={form.fatControl}
            keyboardType={SIGNED_NUMBER_KEYBOARD}
            highlighted={highlightedSet.has('fatControlKg')}
            badgeText={reviewBadge}
            onChangeValue={handleFieldChange}
          />
          <InsetDivider />
          <MetricInputRow
            fieldKey="muscleControl"
            label={t('inbody.review.fields.muscleControlKg', { unit: weightUnit })}
            value={form.muscleControl}
            keyboardType={SIGNED_NUMBER_KEYBOARD}
            highlighted={highlightedSet.has('muscleControlKg')}
            badgeText={reviewBadge}
            onChangeValue={handleFieldChange}
          />
          <InsetDivider />
          <MetricInputRow
            fieldKey="deviceModel"
            label={t('inbody.review.fields.deviceModel')}
            value={form.deviceModel}
            placeholder={t('inbody.review.fields.deviceModelPlaceholder')}
            keyboardType="default"
            highlighted={highlightedSet.has('deviceModel')}
            badgeText={reviewBadge}
            onChangeValue={handleFieldChange}
          />
        </InsetSection>

        {validationError ? (
          <Text className="px-2 font-normal text-caption text-activity-move">
            {validationError}
          </Text>
        ) : null}

        {/* Flat Shadow-Free Action Buttons */}
        <View className="gap-3 pt-2">
          <Button
            label={t('common.save')}
            variant="primary"
            disabled={saveMutation.isPending}
            onPress={() => {
              void handleSave();
            }}
          />
          <Button
            label={isManualMode ? t('common.cancel') : t('inbody.actions.retake')}
            variant="secondary"
            disabled={saveMutation.isPending}
            onPress={handleCancelOrRetake}
          />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
