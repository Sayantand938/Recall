import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';

import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import { cardRepository, type Card } from '@/data/card-repository';
import { CardHistoryScreen } from '@/screens/card-history-screen';

/** History route for one note's card (/deck/[id]/note/[noteId]/history).
 *  Uses getByNoteId() since card IDs are now independent UUIDs (not derived
 *  from note IDs). If the card is missing (e.g. the note predates card
 *  generation), cards are ensured for the deck once before showing the
 *  empty state. */
export default function CardHistoryRoute() {
  const { id: deckId, noteId } = useLocalSearchParams<{ id: string; noteId: string }>();
  const [card, setCard] = useState<Card | null>(null);
  const [loading, setLoading] = useState(true);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      const load = async () => {
        let loaded = await cardRepository.getByNoteId(noteId);
        if (!loaded) {
          await cardRepository.ensureCardsForDeck(deckId);
          loaded = await cardRepository.getByNoteId(noteId);
        }
        if (!cancelled) {
          setCard(loaded);
          setLoading(false);
        }
      };
      load().catch(() => {
        if (!cancelled) setLoading(false);
      });
      return () => {
        cancelled = true;
      };
    }, [deckId, noteId]),
  );

  const goBack = useCallback(() => {
    router.back();
  }, []);

  if (loading) {
    return (
      <SafeAreaView className="flex-1 bg-background">
        <View className="px-5 pt-4">
          <AppText variant="muted">Loading history…</AppText>
        </View>
      </SafeAreaView>
    );
  }

  if (!card) {
    return (
      <SafeAreaView className="flex-1 bg-background">
        <View className="gap-3 px-5 pt-4">
          <AppText variant="subtitle">No card yet</AppText>
          <AppText variant="small">
            This note has no review card, so there is no history to show. Head back and review it
            first.
          </AppText>
          <AppButton label="Go back" variant="primary" onPress={goBack} />
        </View>
      </SafeAreaView>
    );
  }

  return <CardHistoryScreen cardId={card.id} noteId={noteId} />;
}
