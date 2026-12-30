import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';

import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import { colors } from '@/theme/colors';

export type CongratulationsScreenProps = {
  deckId: string | null;
  reviewed: number;
  passed: number;
  failed: number;
  totalDurationMs: number;
};

function formatDuration(ms: number): string {
  const totalSeconds = Math.round(ms / 1000);
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}m ${seconds}s`;
}

/** End-of-session celebration: big checkmark plus a stats grid computed
 *  from the params the review screen passes (reviewed / passed / failed /
 *  totalDurationMs). Done pops back to the deck preview that started the
 *  session (dismissTo replaces the screen if the preview is no longer in
 *  the stack). Monochrome per DESIGN.md — the checkmark uses the theme's
 *  primary text color, no raw hex. */
export function CongratulationsScreen({
  deckId,
  reviewed,
  passed,
  failed,
  totalDurationMs,
}: CongratulationsScreenProps) {
  const passRate = reviewed > 0 ? Math.round((passed / reviewed) * 100) : 0;
  const averageMs = reviewed > 0 ? totalDurationMs / reviewed : 0;

  const stats: { label: string; value: string }[] = [
    { label: 'Reviewed', value: String(reviewed) },
    { label: 'Passed', value: String(passed) },
    { label: 'Failed', value: String(failed) },
    { label: 'Pass rate', value: `${passRate}%` },
    { label: 'Avg per card', value: formatDuration(averageMs) },
    { label: 'Total time', value: formatDuration(totalDurationMs) },
  ];
  const rows: { label: string; value: string }[][] = [];
  for (let i = 0; i < stats.length; i += 2) {
    rows.push(stats.slice(i, i + 2));
  }

  const handleDone = () => {
    if (deckId !== null) {
      router.dismissTo({ pathname: '/deck/[id]', params: { id: deckId } });
    } else {
      router.back();
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-background">
      <View className="flex-1 items-center justify-center gap-8 px-5">
        <View className="items-center gap-3">
          <Ionicons name="checkmark-circle" size={96} color={colors.textPrimary} />
          <AppText variant="title">Session complete</AppText>
          <AppText variant="muted" className="text-center">
            {reviewed === 1 ? '1 card reviewed' : `${reviewed} cards reviewed`}
          </AppText>
        </View>

        <View className="w-full max-w-sm gap-3">
          {rows.map((row, rowIndex) => (
            <View key={rowIndex} className="flex-row gap-3">
              {row.map((stat) => (
                <View
                  key={stat.label}
                  className="flex-1 items-center gap-1 rounded-card border border-border bg-surface-elevated px-3 py-4">
                  <AppText variant="title">{stat.value}</AppText>
                  <AppText variant="label">{stat.label}</AppText>
                </View>
              ))}
            </View>
          ))}
        </View>

        <View className="w-full max-w-sm">
          <AppButton label="Done" variant="primary" onPress={handleDone} />
        </View>
      </View>
    </SafeAreaView>
  );
}
