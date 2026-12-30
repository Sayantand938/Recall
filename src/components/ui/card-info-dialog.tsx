import { useCallback, useEffect, useMemo, useRef } from 'react';
import { View } from 'react-native';
import {
  BottomSheetBackdrop,
  BottomSheetModal,
  BottomSheetView,
  type BottomSheetBackdropProps,
} from '@gorhom/bottom-sheet';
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
 *  as a bottom sheet (@gorhom/bottom-sheet). Switched from @expo/ui
 *  community BottomSheet for consistent API, proper backdrop handling, and
 *  NativeWind className support across all sub-components.
 *
 *  Two snap points because a single snap point maps to full-height on some
 *  Android versions. Retrievability is the model's predicted recall
 *  probability right now; it is undefined for never-reviewed (New) cards. */
export function CardInfoDialog({ visible, card, onClose }: CardInfoDialogProps) {
  const sheetRef = useRef<React.ComponentRef<typeof BottomSheetModal>>(null);

  useEffect(() => {
    if (visible) {
      sheetRef.current?.present();
    } else {
      sheetRef.current?.dismiss();
    }
  }, [visible]);

  const snapPoints = useMemo(() => ['50%', '90%'], []);

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...props}
        disappearsOnIndex={-1}
        appearsOnIndex={0}
        opacity={0.6}
        pressBehavior="close"
      />
    ),
    [],
  );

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
    <BottomSheetModal
      ref={sheetRef}
      snapPoints={snapPoints}
      enablePanDownToClose
      onDismiss={onClose}
      backdropComponent={renderBackdrop}
      backgroundStyle={{ backgroundColor: colors.surfaceElevated }}
      handleIndicatorStyle={{ backgroundColor: colors.textMuted }}
    >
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
    </BottomSheetModal>
  );
}
