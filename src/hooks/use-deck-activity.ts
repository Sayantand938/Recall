import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';

import { cardRepository, type DeckActivity } from '@/data/card-repository';

/** Real card aggregates for a deck (state breakdown, reps/lapses, last
 *  review, next due), reloaded on focus so returning from review shows
 *  fresh numbers. Null until the first load lands. */
export function useDeckActivity(deckId: string) {
  const [activity, setActivity] = useState<DeckActivity | null>(null);

  const reload = useCallback(() => {
    let cancelled = false;
    cardRepository.getDeckActivity(deckId).then((loaded) => {
      if (!cancelled) setActivity(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, [deckId]);

  useFocusEffect(reload);

  return activity;
}
