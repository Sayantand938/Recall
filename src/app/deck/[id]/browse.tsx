import { useLocalSearchParams } from 'expo-router';

import { BrowseScreen } from '@/screens/browse-screen';

export default function BrowseRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <BrowseScreen deckId={id} />;
}
