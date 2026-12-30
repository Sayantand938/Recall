import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';

import { notesRepository, type Note } from '@/data/notes-repository';

/** Notes for one deck, reloaded whenever the preview screen regains focus
 *  (e.g. after the add-note form saves and goes back). */
export function useDeckNotes(deckId: string) {
  const [notes, setNotes] = useState<Note[]>([]);

  const reload = useCallback(() => {
    let cancelled = false;
    notesRepository.listByDeck(deckId).then((loaded) => {
      if (!cancelled) setNotes(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, [deckId]);

  useFocusEffect(reload);

  return { notes };
}
