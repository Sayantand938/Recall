import { useLocalSearchParams } from 'expo-router';

import { NoteFormScreen } from '@/screens/note-form-screen';

export default function AddNoteRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <NoteFormScreen deckId={id} />;
}
