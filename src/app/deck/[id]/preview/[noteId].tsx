import { useLocalSearchParams } from 'expo-router';

import { CardPreviewScreen } from '@/screens/card-preview-screen';

export default function CardPreviewRoute() {
  const { noteId } = useLocalSearchParams<{ id: string; noteId: string }>();
  return <CardPreviewScreen noteId={noteId} />;
}
