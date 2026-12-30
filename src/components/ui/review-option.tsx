import { memo } from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { AppText } from './app-text';
import { MarkdownText } from './markdown-text';
import { colors } from '@/theme/colors';

export type ReviewOptionState = 'idle' | 'correct' | 'wrong' | 'dimmed';

export type ReviewOptionProps = {
  optionNumber: number;
  option: string;
  state: ReviewOptionState;
  disabled: boolean;
  onPress: () => void;
};

const stateClasses: Record<ReviewOptionState, string> = {
  idle: 'border-border bg-surface active:opacity-70',
  correct: 'border-text-primary bg-surface-elevated',
  wrong: 'border-border bg-surface opacity-70',
  dimmed: 'border-border bg-surface opacity-50',
};

/** One tappable option row in Review. Instant feedback is visual only:
 *  correct = white border + check, wrong pick = close icon, everything
 *  else dims once answered. Colors come from tokens. */
export const ReviewOption = memo(function ReviewOption({
  optionNumber,
  option,
  state,
  disabled,
  onPress,
}: ReviewOptionProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Option ${optionNumber}`}
      accessibilityState={{ disabled, selected: state === 'correct' || state === 'wrong' }}
      disabled={disabled}
      onPress={onPress}
      className={`min-h-11 flex-row items-start gap-3 rounded-widget border px-4 py-3 ${stateClasses[state]}`}>
      <AppText variant="small">{`${optionNumber}.`}</AppText>
      <View className="flex-1">
        <MarkdownText small>{option.trim().length > 0 ? option : '—'}</MarkdownText>
      </View>
      {state === 'correct' ? (
        <Ionicons name="checkmark-circle" size={20} color={colors.textPrimary} />
      ) : state === 'wrong' ? (
        <Ionicons name="close-circle" size={20} color={colors.textSecondary} />
      ) : null}
    </Pressable>
  );
});
