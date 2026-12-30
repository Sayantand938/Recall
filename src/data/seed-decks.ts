import type { Deck } from './deck-repository';

/** Stub seed decks. Total/New/Due are stub values for now — keep apart from
 *  the repository implementation so this can become a migration script. */
export const seedDecks: Deck[] = [
  { id: '1', name: 'Stub deck one', total: 24, newCount: 6, due: 4 },
  { id: '2', name: 'Stub deck two', total: 12, newCount: 0, due: 3 },
  { id: '3', name: 'Stub deck three', total: 0, newCount: 0, due: 0 },
];
