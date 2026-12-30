import { View } from 'react-native';

import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import type { ReviewMode } from '@/data/card-repository';

export type ReviewStatusViewProps =
  | { state: 'empty'; mode: ReviewMode; onBack: () => void }
  | {
      state: 'complete';
      graded: number;
      correct: number;
      queueLength: number;
      onBack: () => void;
    };

/** Full-area status shown when there is no card to present: either the
 *  queue is empty (copy depends on the review mode) or the session is
 *  finished (shows the graded/correct summary). */
export function ReviewStatusView(props: ReviewStatusViewProps) {
  if (props.state === 'empty') {
    const { mode, onBack } = props;
    return (
      <View className="gap-3">
        <AppText variant="subtitle">
          {mode === 'new'
            ? 'No new cards'
            : mode === 'due'
              ? 'Nothing due right now'
              : 'No cards to review'}
        </AppText>
        <AppText variant="small">
          {mode === 'new'
            ? 'Every note in this deck has been introduced. Add a note, or review due cards.'
            : mode === 'due'
              ? 'No learning or review cards are due. New cards are under Now on the deck preview.'
              : 'Add a note from the deck preview — its card will appear here as new.'}
        </AppText>
        <AppButton label="Back to deck" variant="primary" onPress={onBack} />
      </View>
    );
  }

  const { graded, correct, queueLength, onBack } = props;
  return (
    <View className="gap-3">
      <AppText variant="subtitle">Session complete</AppText>
      <AppText variant="small">
        {`Graded ${graded} of ${queueLength} — correct ${correct}.`}
      </AppText>
      <AppText variant="muted">Graded cards are rescheduled with FSRS.</AppText>
      <AppButton label="Back to deck" variant="primary" onPress={onBack} />
    </View>
  );
}
