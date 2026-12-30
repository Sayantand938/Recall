import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { AppText } from '@/components/ui/app-text';
import { FlagIcon } from '@/components/ui/card-flag-picker';
import { isLeech, type Card, type ReviewMode } from '@/data/card-repository';
import { colors } from '@/theme/colors';

export type ReviewHeaderProps = {
  mode: ReviewMode;
  deckName: string | null;
  positionLabel: string | null;
  card: Card | null;
  menuButtonVisible: boolean;
  onToggleMenu: () => void;
};

/** Title row above the card: mode label, flag + leech indicators, deck
 *  name, queue position, and the kebab menu trigger. */
export function ReviewHeader({
  mode,
  deckName,
  positionLabel,
  card,
  menuButtonVisible,
  onToggleMenu,
}: ReviewHeaderProps) {
  const cardIsLeech = card ? isLeech(card) : false;

  return (
    <View className="flex-row items-start justify-between">
      <View className="flex-1 gap-1">
        <View className="flex-row items-center gap-2">
          <AppText variant="label">
            {mode === 'new' ? 'Review · New cards' : mode === 'due' ? 'Review · Due cards' : 'Review'}
          </AppText>
          {card && card.flags > 0 ? <FlagIcon flag={card.flags} size={14} /> : null}
          {cardIsLeech ? (
            <View className="rounded-widget border border-border px-2 py-0.5">
              <AppText variant="muted" className="text-xs">
                leech
              </AppText>
            </View>
          ) : null}
        </View>
        {deckName ? <AppText variant="subtitle">{deckName}</AppText> : null}
        {positionLabel ? <AppText variant="muted">{positionLabel}</AppText> : null}
      </View>

      {menuButtonVisible ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Review options"
          onPress={onToggleMenu}
          className="p-2">
          <Ionicons name="ellipsis-vertical" size={22} color={colors.textPrimary} />
        </Pressable>
      ) : null}
    </View>
  );
}
