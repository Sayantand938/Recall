import { useCallback, useEffect, useState } from 'react';

import { useReviewStore } from '@/store/review-store';
import { parseCardSnapshot, type PreviousSessionUndo } from './review-history';

/** Finds the most recent review from before this screen session opened and
 *  offers it as a one-shot undo. Load failures are surfaced through onError
 *  instead of being swallowed. */
export function usePreviousSessionUndo(onError: (message: string) => void) {
  const [previousSessionUndo, setPreviousSessionUndo] = useState<PreviousSessionUndo | null>(null);

  useEffect(() => {
    const sessionStartedAt = Date.now();
    let cancelled = false;
    const load = async () => {
      try {
        const entries = await useReviewStore.getState().listRecentGlobal(50);
        if (cancelled) return;
        for (const entry of entries) {
          if (entry.reviewedAt >= sessionStartedAt) continue;
          const card = parseCardSnapshot(entry);
          if (!card) continue;
          setPreviousSessionUndo({ entry, card });
          return;
        }
        setPreviousSessionUndo(null);
      } catch {
        if (!cancelled) onError('Could not load your previous session for undo.');
      }
    };
    // Fire-and-forget by design: an effect cannot be async. load() catches
    // its own errors and reports them via onError, so nothing is swallowed.
    void load();
    return () => {
      cancelled = true;
    };
  }, [onError]);

  const clearPreviousSessionUndo = useCallback(() => {
    setPreviousSessionUndo(null);
  }, []);

  return { previousSessionUndo, clearPreviousSessionUndo };
}
