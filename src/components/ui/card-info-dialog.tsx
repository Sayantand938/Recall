import { useEffect, useRef } from 'react';
import { View } from 'react-native';
import {
  BottomSheet,
  BottomSheetView,
  type BottomSheetMethods,
} from '@expo/ui/community/bottom-sheet';
import { fsrs, State } from 'ts-fsrs';

import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import type { Card } from '@/data/card-repository';
import { toFsrsCard } from '@/data/card-types';
import { colors } from '@/theme/colors';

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
 *  as a native bottom sheet (@expo/ui community BottomSheet — SwiftUI
 *  sheet on iOS, Material3 ModalBottomSheet on Android) instead of an RN
 *  Modal. The sheet always starts closed (index -1) and the `visible` prop
 *  drives the imperative present()/close() ref methods; a swipe-down
 *  dismiss fires onClose so the parent state stays in sync.
 *
 *  Two snap points because Android maps a single snap point to a
 *  full-height sheet: it presents partial (~50%) and can expand.
 *  Retrievability is the model's predicted recall probability right now;
 *  it is undefined for never-reviewed (New) cards. BottomSheetView takes
 *  plain style (it is not registered in theme/interop.ts), while the
 *  project's own primitives inside keep their className styling. */
export function CardInfoDialog({ visible, card, onClose }: CardInfoDialogProps) {
  const sheetRef = useRef<BottomSheetMethods>(null);

  useEffect(() => {
    if (visible) {
      sheetRef.current?.present();
    } else {
      sheetRef.current?.close();
    }
  }, [visible]);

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
    <BottomSheet
      ref={sheetRef}
      index={-1}
      snapPoints={['50%', '90%']}
      enablePanDownToClose
      onClose={onClose}
      backgroundStyle={{ backgroundColor: colors.surfaceElevated }}>
      <BottomSheetView style={{ paddingHorizontal: 20, paddingBottom: 24, gap: 12 }}>
        <AppText variant="subtitle">Card info</AppText>
        <View className="gap-2">
          {rows.map((row) => (
            <View key={row.label} className="flex-row items-center justify-between gap-4">
              <AppText variant="muted">{row.label}</AppText>
              <AppText>{row.value}</AppText>
            </View>
          ))}
        </View>
        <View className="pt-2">
          <AppButton label="Close" variant="secondary" onPress={onClose} />
        </View>
      </BottomSheetView>
    </BottomSheet>
  );
}
