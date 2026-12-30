import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';

import { notesRepository, type Note } from '@/data/notes-repository';

/** Notes for one deck, reloaded whenever the screen regains focus (e.g.
 *  after add/edit/delete elsewhere). `loading` is only true before the
 *  first load, so refocus never blanks already-shown notes. */
export function useDeckNotes(deckId: string) {
  const [notes, setNotes] = useState<Note[]>([]);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(() => {
    let cancelled = false;
    notesRepository.listByDeck(deckId).then((loaded) => {
      if (!cancelled) {
        setNotes(loaded);
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [deckId]);

  useFocusEffect(reload);

  return { notes, loading };
}

/** One note by id, reloaded on focus so returning from the edit form
 *  shows the saved changes. */
export function useNote(noteId: string) {
  const [note, setNote] = useState<Note | null>(null);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(() => {
    let cancelled = false;
    notesRepository.getById(noteId).then((loaded) => {
      if (!cancelled) {
        setNote(loaded);
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [noteId]);

  useFocusEffect(reload);

  return { note, loading };
}
