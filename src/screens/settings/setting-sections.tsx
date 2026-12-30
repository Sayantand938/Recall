import { useEffect, useState } from 'react';
import { Pressable, View, type KeyboardTypeOptions } from 'react-native';

import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { LabeledInput } from '@/components/ui/labeled-input';
import { revlogRepository } from '@/data/revlog-repository';
import {
  normalizeSteps,
  SETTING_DEFAULTS,
  SETTING_RANGES,
  type LeechAction,
} from '@/data/settings-repository';
import { useSettingsStore } from '@/store/settings-store';
import {
  canOptimize,
  MIN_REVIEWS_FOR_OPTIMIZATION,
  optimizeWeights,
  type OptimizableReview,
  type OptimizationResult,
} from '@/utils/fsrs-optimizer';

import {
  parseWholeNumber,
  type SettingField,
  type SettingFieldOptions,
} from './use-setting-field';

export const MIN_RETENTION_PERCENT = 70;
export const MAX_RETENTION_PERCENT = 97;

/** Field adapters binding each setting to the generic edit cycle. Kept at
 *  module scope so their function identities stay stable across renders. */
export const retentionField: SettingFieldOptions<number> = {
  load: async () =>
    Math.round((await useSettingsStore.getState().getDesiredRetention()) * 100),
  save: (percent) => useSettingsStore.getState().setDesiredRetention(percent / 100),
  toInput: (percent) => String(percent),
  fromInput: (input) => parseWholeNumber(input, MIN_RETENTION_PERCENT, MAX_RETENTION_PERCENT),
};

export const learningStepsField: SettingFieldOptions<string> = {
  load: () => useSettingsStore.getState().getLearningSteps(),
  save: (steps) => useSettingsStore.getState().setLearningSteps(steps),
  toInput: (steps) => steps,
  fromInput: (input) => normalizeSteps(input),
};

export const relearningStepsField: SettingFieldOptions<string> = {
  load: () => useSettingsStore.getState().getRelearningSteps(),
  save: (steps) => useSettingsStore.getState().setRelearningSteps(steps),
  toInput: (steps) => steps,
  fromInput: (input) => normalizeSteps(input),
};

export const maximumIntervalField: SettingFieldOptions<number> = {
  load: () => useSettingsStore.getState().getMaximumInterval(),
  save: (days) => useSettingsStore.getState().setMaximumInterval(days),
  toInput: (days) => String(days),
  fromInput: (input) =>
    parseWholeNumber(input, SETTING_RANGES.maximumInterval.min, SETTING_RANGES.maximumInterval.max),
};

export const leechThresholdField: SettingFieldOptions<number> = {
  load: () => useSettingsStore.getState().getLeechThreshold(),
  save: (n) => useSettingsStore.getState().setLeechThreshold(n),
  toInput: (n) => String(n),
  fromInput: (input) =>
    parseWholeNumber(input, SETTING_RANGES.leechThreshold.min, SETTING_RANGES.leechThreshold.max),
};

export const dailyNewLimitField: SettingFieldOptions<number> = {
  load: () => useSettingsStore.getState().getDailyNewLimit(),
  save: (n) => useSettingsStore.getState().setDailyNewLimit(n),
  toInput: (n) => String(n),
  fromInput: (input) =>
    parseWholeNumber(input, SETTING_RANGES.dailyNewLimit.min, SETTING_RANGES.dailyNewLimit.max),
};

export const dailyReviewLimitField: SettingFieldOptions<number> = {
  load: () => useSettingsStore.getState().getDailyReviewLimit(),
  save: (n) => useSettingsStore.getState().setDailyReviewLimit(n),
  toInput: (n) => String(n),
  fromInput: (input) =>
    parseWholeNumber(input, SETTING_RANGES.dailyReviewLimit.min, SETTING_RANGES.dailyReviewLimit.max),
};

export const STEPS_VALIDATION_MESSAGE =
  'Use comma-separated steps like "1m,10m" — whole numbers with m (minutes), h (hours), or d (days).';

export type SettingSectionProps<T> = {
  title: string;
  field: SettingField<T>;
  formatValue: (value: T) => string;
  inputLabel: string;
  placeholder?: string;
  keyboardType?: KeyboardTypeOptions;
  description: string;
  validationMessage: string;
};

/** One settings card — label, current value, input, description, save button.
 *  The desired-retention pattern shared by every text/number setting. */
export function SettingSection<T>({
  title,
  field,
  formatValue,
  inputLabel,
  placeholder,
  keyboardType,
  description,
  validationMessage,
}: SettingSectionProps<T>) {
  const showValidation = field.input.trim().length > 0 && field.parsed === null;
  return (
    <View className="gap-4 rounded-card border border-border bg-surface px-4 py-4">
      <View className="gap-1">
        <AppText variant="label">{title}</AppText>
        {field.persisted === null ? (
          <AppText variant="muted">
            {field.loadError ? 'Could not load settings.' : 'Loading…'}
          </AppText>
        ) : (
          <AppText variant="title">{formatValue(field.persisted)}</AppText>
        )}
      </View>

      <LabeledInput
        label={inputLabel}
        value={field.input}
        onChangeText={field.handleChangeText}
        placeholder={placeholder}
        keyboardType={keyboardType}
      />

      <AppText variant="small">{description}</AppText>

      {showValidation ? <AppText variant="muted">{validationMessage}</AppText> : null}

      <AppButton
        label={field.saving ? 'Saving…' : 'Save'}
        variant="primary"
        disabled={!field.isDirty || field.saving}
        onPress={field.handleSave}
      />
      {field.savedFlash ? <AppText variant="muted">Saved.</AppText> : null}
    </View>
  );
}

const LEECH_ACTION_LABELS: Record<LeechAction, string> = {
  none: 'None',
  tag: 'Tag',
  suspend: 'Suspend',
};

const LEECH_ACTIONS: readonly LeechAction[] = ['none', 'tag', 'suspend'];

/** Leech-action card: radio-style selector with its own load → select → save
 *  cycle, since it edits an enum rather than a text/number field. */
export function LeechActionSection() {
  const [persistedAction, setPersistedAction] = useState<LeechAction | null>(null);
  const [selectedAction, setSelectedAction] = useState<LeechAction>(SETTING_DEFAULTS.leechAction);
  const [actionLoadError, setActionLoadError] = useState(false);
  const [actionSaving, setActionSaving] = useState(false);
  const [actionSavedFlash, setActionSavedFlash] = useState(false);

  useEffect(() => {
    let cancelled = false;
    useSettingsStore.getState()
      .getLeechAction()
      .then((value) => {
        if (cancelled) return;
        setPersistedAction(value);
        setSelectedAction(value);
      })
      .catch(() => {
        if (!cancelled) setActionLoadError(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const actionDirty = persistedAction !== null && selectedAction !== persistedAction;

  const handleSelectAction = (action: LeechAction) => {
    setSelectedAction(action);
    setActionSavedFlash(false);
  };

  const handleSaveAction = () => {
    if (!actionDirty || actionSaving) return;
    setActionSaving(true);
    void useSettingsStore.getState()
      .setLeechAction(selectedAction)
      .then(() => {
        setPersistedAction(selectedAction);
        setActionSavedFlash(true);
      })
      .finally(() => setActionSaving(false));
  };

  return (
    <View className="gap-4 rounded-card border border-border bg-surface px-4 py-4">
      <View className="gap-1">
        <AppText variant="label">Leech Action</AppText>
        {persistedAction === null ? (
          <AppText variant="muted">
            {actionLoadError ? 'Could not load settings.' : 'Loading…'}
          </AppText>
        ) : (
          <AppText variant="title">{LEECH_ACTION_LABELS[persistedAction]}</AppText>
        )}
      </View>

      <View className="gap-2">
        <AppText variant="label">Action on leech</AppText>
        <View className="flex-row gap-2">
          {LEECH_ACTIONS.map((action) => {
            const isSelected = selectedAction === action;
            return (
              <Pressable
                key={action}
                accessibilityRole="button"
                accessibilityLabel={LEECH_ACTION_LABELS[action]}
                accessibilityState={{ selected: isSelected, disabled: actionSaving }}
                disabled={actionSaving}
                onPress={() => handleSelectAction(action)}
                className={`min-h-11 flex-1 items-center justify-center rounded-button border active:opacity-70 ${
                  isSelected ? 'border-primary bg-surface-elevated' : 'border-border bg-surface'
                } ${actionSaving ? 'opacity-50' : ''}`}>
                <AppText variant="small">{LEECH_ACTION_LABELS[action]}</AppText>
              </Pressable>
            );
          })}
        </View>
      </View>

      <AppText variant="small">
        What happens when a card reaches the leech threshold: nothing, tag the card as a leech, or
        suspend it so it stops appearing in reviews.
      </AppText>

      <AppButton
        label={actionSaving ? 'Saving…' : 'Save'}
        variant="primary"
        disabled={!actionDirty || actionSaving}
        onPress={handleSaveAction}
      />
      {actionSavedFlash ? <AppText variant="muted">Saved.</AppText> : null}
    </View>
  );
}

/** FSRS weight optimization card: shows review count, optimization availability,
 *  and custom-weights status. Runs replay-based optimization over all 21 FSRS-6
 *  weights. Imports revlogRepository directly — this is a power-user feature
 *  and the settings store doesn't expose listAllForOptimization. */
export function FsrsOptimizationSection() {
  const [reviewCount, setReviewCount] = useState<number | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [customWeightsActive, setCustomWeightsActive] = useState<boolean | null>(null);
  const [optimizeConfirmVisible, setOptimizeConfirmVisible] = useState(false);
  const [resetConfirmVisible, setResetConfirmVisible] = useState(false);
  const [optimizing, setOptimizing] = useState(false);
  const [result, setResult] = useState<OptimizationResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([revlogRepository.getReviewCount(), useSettingsStore.getState().getWeights()])
      .then(([count, weights]) => {
        if (cancelled) return;
        setReviewCount(count);
        setCustomWeightsActive(weights !== null);
      })
      .catch(() => {
        if (!cancelled) setLoadError(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const optimizationAvailable = reviewCount !== null && canOptimize(reviewCount);

  const handleOptimize = async () => {
    setOptimizeConfirmVisible(false);
    setOptimizing(true);
    setError(null);
    setResult(null);
    try {
      const allReviews = await revlogRepository.listAllForOptimization();
      const reviews: OptimizableReview[] = allReviews.map((entry) => ({
        cardId: entry.cardId,
        rating: entry.rating,
        scheduledDays: entry.scheduledDays,
        previousDays: entry.previousDays,
        reviewedAt: entry.reviewedAt,
        durationMs: entry.durationMs,
      }));
      const currentWeights = await useSettingsStore.getState().getWeights();
      const optimizationResult = await optimizeWeights(reviews, currentWeights ?? undefined);
      if (optimizationResult.improved) {
        await useSettingsStore.getState().setWeights(optimizationResult.weights);
        setCustomWeightsActive(true);
      }
      setResult(optimizationResult);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Optimization failed.');
    } finally {
      setOptimizing(false);
    }
  };

  const handleReset = async () => {
    setResetConfirmVisible(false);
    setError(null);
    try {
      await useSettingsStore.getState().clearWeights();
      setCustomWeightsActive(false);
      setResult(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to reset weights.');
    }
  };

  return (
    <View className="gap-4 rounded-card border border-border bg-surface px-4 py-4">
      <View className="gap-1">
        <AppText variant="label">FSRS Weight Optimization</AppText>
        {reviewCount === null ? (
          <AppText variant="muted">
            {loadError ? 'Could not load review data.' : 'Loading…'}
          </AppText>
        ) : (
          <AppText variant="title">{reviewCount.toLocaleString()} reviews</AppText>
        )}
      </View>

      {reviewCount !== null ? (
        <View className="gap-1">
          <AppText variant="small">
            {optimizationAvailable
              ? `Optimization available (need ${MIN_REVIEWS_FOR_OPTIMIZATION.toLocaleString()}+ reviews).`
              : `Need ${MIN_REVIEWS_FOR_OPTIMIZATION.toLocaleString()} reviews to optimize — ${(MIN_REVIEWS_FOR_OPTIMIZATION - reviewCount).toLocaleString()} more to go.`}
          </AppText>
          <AppText variant="small">
            {customWeightsActive ? 'Custom weights are active.' : 'Using default FSRS-6 weights.'}
          </AppText>
        </View>
      ) : null}

      <AppText variant="small">
        Fits all 21 FSRS-6 weights to your review history by replaying each card&apos;s
        reviews through the scheduler and minimizing prediction error. Takes a few seconds
        on large collections.
      </AppText>

      {result ? (
        <View className="gap-1">
          <AppText variant="label">Last result</AppText>
          <AppText variant="small">
            RMSE {result.rmse.toFixed(4)} · {result.reviewCount.toLocaleString()} reviews ·{' '}
            {result.improved
              ? 'Improved — new weights saved.'
              : 'No improvement — weights unchanged.'}
          </AppText>
        </View>
      ) : null}

      {error ? <AppText variant="muted">{error}</AppText> : null}

      <AppButton
        label={optimizing ? 'Optimizing…' : 'Optimize weights'}
        variant="primary"
        disabled={!optimizationAvailable || optimizing}
        onPress={() => setOptimizeConfirmVisible(true)}
      />

      {customWeightsActive ? (
        <AppButton
          label="Reset to defaults"
          variant="secondary"
          disabled={optimizing}
          onPress={() => setResetConfirmVisible(true)}
        />
      ) : null}

      <ConfirmDialog
        visible={optimizeConfirmVisible}
        title="Optimize FSRS weights?"
        message={`This replays all ${reviewCount?.toLocaleString() ?? ''} reviews through the FSRS-6 scheduler to fit the 21 weights to your history. Takes a few seconds. If the fit improves, your current weights are replaced.`}
        confirmLabel="Optimize"
        onConfirm={() => void handleOptimize()}
        onCancel={() => setOptimizeConfirmVisible(false)}
      />

      <ConfirmDialog
        visible={resetConfirmVisible}
        title="Reset weights to defaults?"
        message="Discards your optimized weights and restores the default FSRS-6 parameters. Your review history is not affected."
        confirmLabel="Reset"
        destructive
        onConfirm={() => void handleReset()}
        onCancel={() => setResetConfirmVisible(false)}
      />
    </View>
  );
}
