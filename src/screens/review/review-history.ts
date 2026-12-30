import type { Card } from '@/data/card-repository';
import type { RevlogEntry } from '@/data/revlog-repository';
import { useReviewStore } from '@/store/review-store';

/** One graded answer in the current session, kept so it can be undone. */
export type HistoryEntry = {
  card: Card;
  answer: number;
  index: number;
};

/** The most recent revlog entry from before this screen session opened,
 *  with its card snapshot — undoable only while the session is still fresh. */
export type PreviousSessionUndo = {
  entry: RevlogEntry;
  card: Card;
};

/** Rebuild the card from a revlog snapshot; null when the snapshot is
 *  corrupt or belongs to a different card. */
export function parseCardSnapshot(entry: RevlogEntry): Card | null {
  try {
    const card = JSON.parse(entry.snapshot) as Card;
    return card.id === entry.cardId ? card : null;
  } catch {
    return null;
  }
}

/** Inverse of a graded answer: restore the card snapshot and remove the
 *  revlog entry the answer wrote. */
export async function restoreHistoryEntry(entry: HistoryEntry): Promise<void> {
  await useReviewStore.getState().restore(entry.card);
  await useReviewStore.getState().deleteLastRevlogByCard(entry.card.id);
}
