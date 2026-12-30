import { useLocalSearchParams } from 'expo-router';

import { CongratulationsScreen } from '@/screens/congratulations-screen';

/** Session-stats celebration. The review screen pushes this route with
 *  serializable count params when the queue is finished. */
export default function CongratulationsRoute() {
  const params = useLocalSearchParams<{
    deckId?: string;
    reviewed?: string;
    passed?: string;
    failed?: string;
    totalDurationMs?: string;
  }>();
  return (
    <CongratulationsScreen
      deckId={params.deckId ?? null}
      reviewed={Number(params.reviewed) || 0}
      passed={Number(params.passed) || 0}
      failed={Number(params.failed) || 0}
      totalDurationMs={Number(params.totalDurationMs) || 0}
    />
  );
}
