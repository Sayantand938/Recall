import { create } from 'zustand';

import { notesRepository, type NewNote, type Note } from '@/data/notes-repository';
import { tagsRepository, type Tag } from '@/data/tags-repository';

type NoteStore = {
  getById: (id: string) => Promise<Note | null>;
  add: (note: NewNote) => Promise<Note>;
  update: (id: string, note: NewNote) => Promise<void>;
  remove: (id: string) => Promise<void>;
  listByDeck: (deckId: string) => Promise<Note[]>;
  findDuplicates: (deckId: string) => Promise<{ csum: number; notes: Note[] }[]>;
  setTagsForNote: (noteId: string, tags: string[]) => Promise<void>;
  listTagsByNote: (noteId: string) => Promise<Tag[]>;
};

/** Note data gateway — screens call these actions, never the repository
 *  directly (optica pattern: store is the only UI-layer file that imports
 *  the repository). Stateless: every action awaits the repository and
 *  returns the result; no mirrored state since notes are read-on-demand. */
export const useNoteStore = create<NoteStore>(() => ({
  getById: (id) => notesRepository.getById(id),
  add: (note) => notesRepository.add(note),
  update: (id, note) => notesRepository.update(id, note),
  remove: (id) => notesRepository.remove(id),
  listByDeck: (deckId) => notesRepository.listByDeck(deckId),
  findDuplicates: (deckId) => notesRepository.findDuplicates(deckId),
  setTagsForNote: (noteId, tags) => tagsRepository.setTagsForNote(noteId, tags),
  listTagsByNote: (noteId) => tagsRepository.listByNote(noteId),
}));
