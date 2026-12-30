export type SeedDeck = {
  id: string;
  name: string;
};

/** Decks inserted once by the v1 database migration (only when the
 *  database is first created — deleting all decks later won't resurrect
 *  them). Total/New/Due on Home are computed from the cards table. */
export const seedDecks: SeedDeck[] = [
  { id: '1', name: 'Stub deck one' },
  { id: '2', name: 'Stub deck two' },
  { id: '3', name: 'Stub deck three' },
];
