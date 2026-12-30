import { useLocalSearchParams } from 'expo-router';

import { NotePreviewScreen } from '@/screens/note-preview-screen';

export default function NotePreviewRoute() {
  const { id, noteId } = useLocalSearchParams<{ id: string; noteId: string }>();
  return <NotePreviewScreen deckId={id} noteId={noteId} />;
}
