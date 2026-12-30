import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';

import { cardRepository, type ReviewCard, type ReviewMode } from '@/data/card-repository';

/** The FSRS review queue for one deck and mode (`new` / `due` / `all`),
 *  reloaded whenever the review screen regains focus. The screen works
 *  from this snapshot; grading persists through the card repository. */
export function useReviewQueue(deckId: string, mode: ReviewMode = 'all') {
  const [queue, setQueue] = useState<ReviewCard[]>([]);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(() => {
    let cancelled = false;
    cardRepository.getReviewQueue(deckId, mode).then((loaded) => {
      if (!cancelled) {
        setQueue(loaded);
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [deckId, mode]);

  useFocusEffect(reload);

  return { queue, loading };
}
