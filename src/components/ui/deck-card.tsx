import { memo } from 'react';
import { Pressable, View } from 'react-native';

import type { Deck } from '@/data/deck-repository';

import { AppText } from './app-text';

export type DeckCardViewProps = {
  deck: Deck;
  onPress: () => void;
};

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <View className="gap-1">
      <AppText variant="label">{label}</AppText>
      <AppText variant="subtitle">{value}</AppText>
    </View>
  );
}

/** Tappable deck card on Home: deck name + stub Total / New / Due values.
 *  Memoized so search typing does not re-render unchanged rows. */
export const DeckCardView = memo(function DeckCardView({ deck, onPress }: DeckCardViewProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={deck.name}
      onPress={onPress}
      className="gap-3 rounded-card border border-border bg-surface px-4 py-4 active:opacity-70">
      <AppText variant="subtitle" numberOfLines={1}>
        {deck.name}
      </AppText>
      <View className="flex-row gap-8">
        <Stat label="Total" value={deck.total} />
        <Stat label="New" value={deck.newCount} />
        <Stat label="Due" value={deck.due} />
      </View>
    </Pressable>
  );
});
