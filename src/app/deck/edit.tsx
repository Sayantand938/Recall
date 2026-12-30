import { useLocalSearchParams } from 'expo-router';

import { DeckNameFormScreen } from '@/screens/deck-name-form-screen';

export default function RenameDeckRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <DeckNameFormScreen deckId={id} />;
}
