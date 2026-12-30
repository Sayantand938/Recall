import { create } from 'zustand';

import {
  cardRepository,
  Rating,
  type Card,
  type ReviewCard,
  type ReviewMode,
} from '@/data/card-repository';
import { revlogRepository, type RevlogEntry } from '@/data/revlog-repository';

type ReviewStore = {
  getReviewQueue: (deckId: string, mode: ReviewMode) => Promise<ReviewCard[]>;
  review: (cardId: string, rating: Rating, now?: Date, durationMs?: number) => Promise<Card | null>;
  restore: (card: Card) => Promise<void>;
  deleteRevlogById: (id: number) => Promise<RevlogEntry | null>;
  deleteLastRevlogByCard: (cardId: string) => Promise<RevlogEntry | null>;
  listRecentGlobal: (limit: number) => Promise<RevlogEntry[]>;
  listByCard: (cardId: string) => Promise<RevlogEntry[]>;
  setSuspended: (cardId: string, suspended: boolean) => Promise<void>;
  buryCard: (cardId: string, buriedUntil: number) => Promise<void>;
  setFlags: (cardId: string, flags: number) => Promise<void>;
  getById: (cardId: string) => Promise<Card | null>;
  getByNoteId: (noteId: string) => Promise<Card | null>;
};

/** Review + card data gateway — screens call these actions, never the
 *  repository directly (optica pattern). Stateless: every action awaits
 *  the repository. The review screen's useMutationQueue serializes calls
 *  through these actions to prevent write races. */
export const useReviewStore = create<ReviewStore>(() => ({
  getReviewQueue: (deckId, mode) => cardRepository.getReviewQueue(deckId, mode),
  review: (cardId, rating, now, durationMs) =>
    cardRepository.review(cardId, rating, now, durationMs),
  restore: (card) => cardRepository.restore(card),
  deleteRevlogById: (id) => revlogRepository.deleteById(id),
  deleteLastRevlogByCard: (cardId) => revlogRepository.deleteLastByCard(cardId),
  listRecentGlobal: (limit) => revlogRepository.listRecentGlobal(limit),
  listByCard: (cardId) => revlogRepository.listByCard(cardId),
  setSuspended: (cardId, suspended) => cardRepository.setSuspended(cardId, suspended),
  buryCard: (cardId, buriedUntil) => cardRepository.buryCard(cardId, buriedUntil),
  setFlags: (cardId, flags) => cardRepository.setFlags(cardId, flags),
  getById: (cardId) => cardRepository.getById(cardId),
  getByNoteId: (noteId) => cardRepository.getByNoteId(noteId),
}));
