import { useLocalSearchParams } from 'expo-router';

import type { ReviewMode } from '@/data/card-repository';
import { ReviewScreen } from '@/screens/review-screen';

export default function ReviewRoute() {
  const { id, mode } = useLocalSearchParams<{ id: string; mode?: string }>();
  const reviewMode: ReviewMode = mode === 'new' || mode === 'due' ? mode : 'all';
  return <ReviewScreen deckId={id} mode={reviewMode} />;
}
