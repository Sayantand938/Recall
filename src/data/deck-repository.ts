import { seedDecks } from './seed-decks';

/** A deck, shown on Home as a card with stub Total / New / Due values. */
export type Deck = {
  id: string;
  name: string;
  total: number;
  newCount: number;
  due: number;
};

/** Async repository interface — method shapes mirror real DB calls, so
 *  callers already `await` everything. Swap the implementation below in one
 *  wiring line when SQLite/Supabase lands; screens never change. */
export interface DeckRepository {
  list(): Promise<Deck[]>;
  create(name: string): Promise<Deck>;
  rename(id: string, name: string): Promise<void>;
  remove(id: string): Promise<void>;
}

class InMemoryDeckRepository implements DeckRepository {
  private decks: Deck[];
  private counter = 0;

  constructor(seed: Deck[]) {
    this.decks = [...seed];
  }

  async list(): Promise<Deck[]> {
    return this.decks;
  }

  async create(name: string): Promise<Deck> {
    this.counter += 1;
    const deck: Deck = {
      id: `deck-${Date.now()}-${this.counter}`,
      name,
      total: 0,
      newCount: 0,
      due: 0,
    };
    this.decks = [...this.decks, deck];
    return deck;
  }

  async rename(id: string, name: string): Promise<void> {
    this.decks = this.decks.map((deck) => (deck.id === id ? { ...deck, name } : deck));
  }

  async remove(id: string): Promise<void> {
    this.decks = this.decks.filter((deck) => deck.id !== id);
  }
}

export const deckRepository: DeckRepository = new InMemoryDeckRepository(seedDecks);
