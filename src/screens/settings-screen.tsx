import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { AppText } from '@/components/ui/app-text';
import { SETTING_DEFAULTS, SETTING_RANGES } from '@/data/settings-repository';
import { colors } from '@/theme/colors';

import {
  dailyNewLimitField,
  dailyReviewLimitField,
  FsrsOptimizationSection,
  leechThresholdField,
  learningStepsField,
  LeechActionSection,
  maximumIntervalField,
  MAX_RETENTION_PERCENT,
  MIN_RETENTION_PERCENT,
  relearningStepsField,
  retentionField,
  SettingSection,
  STEPS_VALIDATION_MESSAGE,
} from './settings/setting-sections';
import { useSettingField } from './settings/use-setting-field';

/** Settings root screen. Each section loads its persisted value on mount,
 *  validates locally, and persists through the settings repository — never
 *  the database directly. */
export function SettingsScreen() {
  const retention = useSettingField(retentionField);
  const learningSteps = useSettingField(learningStepsField);
  const relearningSteps = useSettingField(relearningStepsField);
  const maximumInterval = useSettingField(maximumIntervalField);
  const leechThreshold = useSettingField(leechThresholdField);
  const dailyNewLimit = useSettingField(dailyNewLimitField);
  const dailyReviewLimit = useSettingField(dailyReviewLimitField);

  return (
    <SafeAreaView className="flex-1 bg-background">
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        className="flex-1">
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerClassName="gap-4 px-5 pb-10 pt-6">
          <View className="flex-row items-center gap-2">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Go back"
              onPress={() => router.back()}
              className="min-h-11 min-w-11 items-center justify-center rounded-button active:opacity-70">
              <Ionicons name="chevron-back" size={24} color={colors.textPrimary} />
            </Pressable>
            <AppText variant="subtitle">Settings</AppText>
          </View>

          <SettingSection
            title="Desired Retention"
            field={retention}
            formatValue={(value) => `${value}%`}
            inputLabel={`Retention (%${MIN_RETENTION_PERCENT}–${MAX_RETENTION_PERCENT})`}
            placeholder={`${MIN_RETENTION_PERCENT}–${MAX_RETENTION_PERCENT}`}
            keyboardType="number-pad"
            description="Desired retention is the probability of recalling a card when it comes due. Higher values schedule reviews sooner (more reviews, fewer forgotten cards); lower values wait longer (fewer reviews, more risk of forgetting). The scheduler uses this target when computing the next due date."
            validationMessage={`Enter a whole number between ${MIN_RETENTION_PERCENT} and ${MAX_RETENTION_PERCENT}.`}
          />

          <SettingSection
            title="Learning Steps"
            field={learningSteps}
            formatValue={(value) => value}
            inputLabel="Steps (e.g. 1m,10m)"
            placeholder={SETTING_DEFAULTS.learningSteps}
            description="Delays a new card moves through before it graduates to a review card. Comma-separated whole numbers with a unit: m = minutes, h = hours, d = days."
            validationMessage={STEPS_VALIDATION_MESSAGE}
          />

          <SettingSection
            title="Relearning Steps"
            field={relearningSteps}
            formatValue={(value) => value}
            inputLabel="Steps (e.g. 10m)"
            placeholder={SETTING_DEFAULTS.relearningSteps}
            description="Delays a forgotten (lapsed) card moves through before it returns to review. Same format as learning steps."
            validationMessage={STEPS_VALIDATION_MESSAGE}
          />

          <SettingSection
            title="Maximum Interval"
            field={maximumInterval}
            formatValue={(value) => `${value} days`}
            inputLabel={`Maximum interval (days, ${SETTING_RANGES.maximumInterval.min}–${SETTING_RANGES.maximumInterval.max})`}
            placeholder={String(SETTING_DEFAULTS.maximumInterval)}
            keyboardType="number-pad"
            description="The longest interval in days the scheduler will ever assign to a review card, no matter how well it is remembered."
            validationMessage={`Enter a whole number between ${SETTING_RANGES.maximumInterval.min} and ${SETTING_RANGES.maximumInterval.max}.`}
          />

          <SettingSection
            title="Leech Threshold"
            field={leechThreshold}
            formatValue={(value) => `${value} lapses`}
            inputLabel={`Lapses before leech (${SETTING_RANGES.leechThreshold.min}–${SETTING_RANGES.leechThreshold.max})`}
            placeholder={String(SETTING_DEFAULTS.leechThreshold)}
            keyboardType="number-pad"
            description="How many times a card can be forgotten (lapsed) before it is treated as a leech."
            validationMessage={`Enter a whole number between ${SETTING_RANGES.leechThreshold.min} and ${SETTING_RANGES.leechThreshold.max}.`}
          />

          <LeechActionSection />

          <FsrsOptimizationSection />

          <SettingSection
            title="Daily New Limit"
            field={dailyNewLimit}
            formatValue={(value) => `${value} cards`}
            inputLabel={`New cards per day (${SETTING_RANGES.dailyNewLimit.min}–${SETTING_RANGES.dailyNewLimit.max})`}
            placeholder={String(SETTING_DEFAULTS.dailyNewLimit)}
            keyboardType="number-pad"
            description="Maximum number of new cards introduced per day. 0 means no new cards."
            validationMessage={`Enter a whole number between ${SETTING_RANGES.dailyNewLimit.min} and ${SETTING_RANGES.dailyNewLimit.max}.`}
          />

          <SettingSection
            title="Daily Review Limit"
            field={dailyReviewLimit}
            formatValue={(value) => `${value} reviews`}
            inputLabel={`Reviews per day (${SETTING_RANGES.dailyReviewLimit.min}–${SETTING_RANGES.dailyReviewLimit.max})`}
            placeholder={String(SETTING_DEFAULTS.dailyReviewLimit)}
            keyboardType="number-pad"
            description="Maximum number of due review cards studied per day. 0 means no reviews."
            validationMessage={`Enter a whole number between ${SETTING_RANGES.dailyReviewLimit.min} and ${SETTING_RANGES.dailyReviewLimit.max}.`}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
