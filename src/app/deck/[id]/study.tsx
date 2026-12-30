import { useLocalSearchParams } from 'expo-router';

import { StudyScreen } from '@/screens/study-screen';

export default function StudyRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <StudyScreen deckId={id} />;
}
