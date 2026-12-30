import { useLocalSearchParams } from 'expo-router';

import { StatisticsScreen } from '@/screens/statistics-screen';

export default function StatisticsRoute() {
  const { deckId } = useLocalSearchParams<{ deckId?: string }>();
  return <StatisticsScreen deckId={deckId} />;
}
