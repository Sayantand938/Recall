import { create } from 'zustand';

import { deckRepository, type Deck } from '@/data/deck-repository';

type DeckStore = {
  decks: Deck[];
  loaded: boolean;
  load: () => Promise<void>;
  addDeck: (name: string) => Promise<void>;
  renameDeck: (id: string, name: string) => Promise<void>;
  deleteDeck: (id: string) => Promise<void>;
};

/** Cross-screen state lives here (never in route params): the new-deck form
 *  writes through this store, so Home updates the moment it regains focus. */
export const useDeckStore = create<DeckStore>((set, get) => ({
  decks: [],
  loaded: false,
  load: async () => {
    if (get().loaded) return;
    const decks = await deckRepository.list();
    set({ decks, loaded: true });
  },
  addDeck: async (name) => {
    const deck = await deckRepository.create(name);
    set((state) => ({ decks: [...state.decks, deck] }));
  },
  renameDeck: async (id, name) => {
    await deckRepository.rename(id, name);
    set((state) => ({
      decks: state.decks.map((deck) => (deck.id === id ? { ...deck, name } : deck)),
    }));
  },
  deleteDeck: async (id) => {
    await deckRepository.remove(id);
    set((state) => ({ decks: state.decks.filter((deck) => deck.id !== id) }));
  },
}));
