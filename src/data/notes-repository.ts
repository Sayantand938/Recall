/** Note schema: Question, Option 1–4, Answer (integer 1–4), Explanation. */
export type Note = {
  id: string;
  deckId: string;
  question: string;
  options: [string, string, string, string];
  answer: number;
  explanation: string;
};

export type NewNote = Omit<Note, 'id'>;

/** Async repository interface, mirroring real DB calls. In-memory stub for
 *  now — notes live only for the current app session. */
export interface NotesRepository {
  listByDeck(deckId: string): Promise<Note[]>;
  getById(id: string): Promise<Note | null>;
  add(note: NewNote): Promise<Note>;
  update(id: string, note: NewNote): Promise<void>;
  remove(id: string): Promise<void>;
}

class InMemoryNotesRepository implements NotesRepository {
  private notes: Note[] = [];
  private counter = 0;

  async listByDeck(deckId: string): Promise<Note[]> {
    return this.notes.filter((note) => note.deckId === deckId);
  }

  async getById(id: string): Promise<Note | null> {
    return this.notes.find((note) => note.id === id) ?? null;
  }

  async add(note: NewNote): Promise<Note> {
    this.counter += 1;
    const saved: Note = { ...note, id: `note-${Date.now()}-${this.counter}` };
    this.notes = [...this.notes, saved];
    return saved;
  }

  async update(id: string, note: NewNote): Promise<void> {
    this.notes = this.notes.map((entry) => (entry.id === id ? { ...note, id } : entry));
  }

  async remove(id: string): Promise<void> {
    this.notes = this.notes.filter((entry) => entry.id !== id);
  }
}

export const notesRepository: NotesRepository = new InMemoryNotesRepository();
