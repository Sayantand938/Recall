import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';

import { cardRepository, type ReviewCard } from '@/data/card-repository';

/** The FSRS review queue for one deck (due cards first, then new),
 *  reloaded whenever the review screen regains focus. The screen works
 *  from this snapshot; grading persists through the card repository. */
export function useReviewQueue(deckId: string) {
  const [queue, setQueue] = useState<ReviewCard[]>([]);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(() => {
    let cancelled = false;
    cardRepository.getReviewQueue(deckId).then((loaded) => {
      if (!cancelled) {
        setQueue(loaded);
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [deckId]);

  useFocusEffect(reload);

  return { queue, loading };
}
