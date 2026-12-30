export type SeedDeck = {
  name: string;
};

/** Decks inserted once when the database is first created (deleting all
 *  decks later won't resurrect them). IDs are generated as UUID v7 at
 *  insert time. Total/New/Due on Home are computed from the cards table. */
export const seedDecks: SeedDeck[] = [
  { name: 'Stub deck one' },
  { name: 'Stub deck two' },
  { name: 'Stub deck three' },
];
