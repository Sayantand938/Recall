import { Modal, Pressable, ScrollView, View } from 'react-native';
import { fsrs, State } from 'ts-fsrs';

import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import type { Card } from '@/data/card-repository';
import { toFsrsCard } from '@/data/card-types';

export type CardInfoDialogProps = {
  visible: boolean;
  card: Card | null;
  onClose: () => void;
};

const stateLabels: Record<number, string> = {
  [State.New]: 'New',
  [State.Learning]: 'Learning',
  [State.Review]: 'Review',
  [State.Relearning]: 'Relearning',
};

/** Default-parameter scheduler used only for the retrievability readout;
 *  the stored card's own stability/difficulty carry the real history. */
const scheduler = fsrs();

function formatDateTime(ms: number | null): string {
  if (ms === null) return '—';
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(ms));
}

/** Read-only FSRS state inspector for the current review card, presented
 *  as a centered Modal dialog (reverted from @gorhom/bottom-sheet, which
 *  never rendered on this app's stack). Follows the ConfirmDialog pattern:
 *  transparent fade Modal, backdrop Pressable as sibling of the card.
 *
 *  Retrievability is the model's predicted recall probability right now;
 *  it is undefined for never-reviewed (New) cards. The rows list scrolls
 *  on short screens. */
export function CardInfoDialog({ visible, card, onClose }: CardInfoDialogProps) {
  const retrievability =
    card !== null && card.state !== State.New
      ? scheduler.retrievability(toFsrsCard(card), new Date())
      : null;

  const rows: { label: string; value: string }[] =
    card === null
      ? []
      : [
          { label: 'State', value: stateLabels[card.state] ?? 'Unknown' },
          { label: 'Stability', value: `${card.stability.toFixed(2)} days` },
          { label: 'Difficulty', value: card.difficulty.toFixed(3) },
          {
            label: 'Retrievability',
            value: retrievability === null ? '—' : `${(retrievability * 100).toFixed(1)}%`,
          },
          { label: 'Reps / Lapses', value: `${card.reps} / ${card.lapses}` },
          { label: 'Last review', value: formatDateTime(card.lastReview) },
          { label: 'Scheduled', value: `${card.scheduledDays} days` },
          { label: 'Due', value: formatDateTime(card.due) },
        ];

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}>
      <View className="flex-1 items-center justify-center px-8">
        <Pressable
          accessibilityLabel="Dismiss dialog"
          onPress={onClose}
          className="absolute inset-0 bg-background opacity-70"
        />
        <View className="max-h-[80%] w-full max-w-sm gap-3 rounded-card border border-border bg-surface-elevated p-5">
          <AppText variant="subtitle">Card info</AppText>
          <ScrollView className="gap-2" bounces={false}>
            <View className="gap-2">
              {rows.map((row) => (
                <View key={row.label} className="flex-row items-center justify-between gap-4">
                  <AppText variant="muted">{row.label}</AppText>
                  <AppText>{row.value}</AppText>
                </View>
              ))}
            </View>
          </ScrollView>
          <View className="pt-2">
            <AppButton label="Close" variant="secondary" onPress={onClose} />
          </View>
        </View>
      </View>
    </Modal>
  );
}
