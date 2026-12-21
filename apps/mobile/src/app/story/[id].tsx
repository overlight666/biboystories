import { useLocalSearchParams } from 'expo-router';

import { StoryDetailScreen } from '@/screens/StoryDetailScreen';

export default function StoryRoute() {
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const rawId = params.id;
  const storyId = Array.isArray(rawId) ? (rawId[0] ?? '') : (rawId ?? '');
  return <StoryDetailScreen storyId={storyId} />;
}
