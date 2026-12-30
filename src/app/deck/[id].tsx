import { useLocalSearchParams } from 'expo-router';

import { DeckPreviewScreen } from '@/screens/deck-preview-screen';

export default function DeckPreviewRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <DeckPreviewScreen id={id} />;
}
