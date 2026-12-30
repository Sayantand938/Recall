import { useLocalSearchParams } from 'expo-router';

import { NoteFormScreen } from '@/screens/note-form-screen';

/** Edit mode of the shared note form — same screen as add-note, prefilled
 *  from the note identified by the serializable `noteId` param. */
export default function EditNoteRoute() {
  const { id, noteId } = useLocalSearchParams<{ id: string; noteId: string }>();
  return <NoteFormScreen deckId={id} noteId={noteId} />;
}
