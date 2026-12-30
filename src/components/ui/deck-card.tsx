import { memo } from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import type { Deck } from '@/data/deck-repository';
import { colors } from '@/theme/colors';

import { AppText } from './app-text';

export type DeckCardViewProps = {
  deck: Deck;
  onPress: () => void;
};

function Stat({
  label,
  value,
  highlight = false,
}: {
  label: string;
  value: number;
  highlight?: boolean;
}) {
  return (
    <View className="gap-1.5">
      <AppText variant="label">{label}</AppText>
      <AppText
        className={highlight && value > 0 ? 'text-xl font-jb-bold text-text-primary' : 'text-xl font-jb-semibold text-text-secondary'}
        style={{ fontVariant: ['tabular-nums'] }}
      >
        {value}
      </AppText>
    </View>
  );
}

/** Tappable deck card on Home — borderless elevated design.
 *
 *  Elevation on OLED comes from surface contrast, not borders or shadows
 *  (a shadow on #000 is invisible). The card uses `surfaceElevated` (#1A1A1A)
 *  against the #000 background — Material Dark's "higher elevation = lighter
 *  surface" principle. No `border` class: wireframe borders are native-slop
 *  tell #9. Press feedback brightens the surface to `surfaceHigh` (#242424)
 *  plus a subtle scale, instead of the washed-out opacity flash (tell #13).
 *
 *  The Due count is highlighted white/bold when > 0 — it is the actionable
 *  number (cards waiting for review). Total/New stay secondary. A chevron
 *  on the trailing edge signals tappability. Memoized so search typing does
 *  not re-render unchanged rows. */
export const DeckCardView = memo(function DeckCardView({ deck, onPress }: DeckCardViewProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${deck.name}, ${deck.due} due, ${deck.newCount} new`}
      onPress={onPress}
      className="rounded-card bg-surface-elevated px-5 py-5 active:scale-[0.98] active:bg-surface-high"
    >
      <View className="flex-row items-center justify-between">
        <AppText variant="subtitle" numberOfLines={1} className="flex-1 text-lg">
          {deck.name}
        </AppText>
        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
      </View>

      <View className="mt-5 flex-row gap-10">
        <Stat label="Total" value={deck.total} />
        <Stat label="New" value={deck.newCount} />
        <Stat label="Due" value={deck.due} highlight />
      </View>
    </Pressable>
  );
});
