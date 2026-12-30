import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';

import { AppText } from '@/components/ui/app-text';
import { PreviewWidget } from '@/components/ui/preview-widget';
import { ReviewHeatmap } from '@/components/ui/review-heatmap';
import {
  ACTIVITY_DAYS,
  FORECAST_DAYS,
  MATURE_SCHEDULED_DAYS,
  type DayCount,
  type StatsSummary,
} from '@/data/stats-repository';
import { useDeckStore } from '@/store/deck-store';
import { useStatsStore } from '@/store/stats-store';
import { colors } from '@/theme/colors';

const RATING_ROWS = [
  { key: 'again', label: 'Again' },
  { key: 'hard', label: 'Hard' },
  { key: 'good', label: 'Good' },
  { key: 'easy', label: 'Easy' },
] as const;

/** Formats a millisecond duration as "4.2s" or "1m 05s"; "—" when unknown. */
function formatDuration(ms: number): string {
  if (ms <= 0) return '—';
  const totalSeconds = ms / 1000;
  if (totalSeconds < 60) return `${totalSeconds.toFixed(1)}s`;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = Math.round(totalSeconds % 60);
  return `${minutes}m ${seconds.toString().padStart(2, '0')}s`;
}

/** Formats a YYYY-MM-DD local day key as a short localized date. */
function formatDay(day: string): string {
  const [year, month, date] = day.split('-').map(Number);
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(new Date(year, month - 1, date));
}

function DayRow({ label, count }: { label: string; count: number }) {
  return (
    <View className="flex-row items-center justify-between">
      <AppText variant="small">{label}</AppText>
      <AppText variant="small">{count}</AppText>
    </View>
  );
}

type StatsResult = { scope: string; stats: StatsSummary };

/** Statistics screen: overview cards (card states, reviews + retention,
 *  average review time, mature cards), a reviews-by-rating bar chart, a
 *  7/30-day review activity list, and an upcoming-due forecast. Shows one
 *  deck when deckId is given, otherwise all decks. Data loads on mount
 *  from the stats store. */
export function StatisticsScreen({ deckId }: { deckId?: string }) {
  const deck = useDeckStore((state) => state.decks.find((entry) => entry.id === deckId));
  const scope = deckId ?? '';
  const [result, setResult] = useState<StatsResult | null>(null);
  const [failedScope, setFailedScope] = useState<string | null>(null);
  const [activityDays, setActivityDays] = useState<7 | typeof ACTIVITY_DAYS>(7);

  useEffect(() => {
    let cancelled = false;
    useStatsStore
      .getState()
      .getStats(deckId)
      .then((loaded) => {
        if (!cancelled) setResult({ scope, stats: loaded });
      })
      .catch(() => {
        if (!cancelled) setFailedScope(scope);
      });
    return () => {
      cancelled = true;
    };
  }, [deckId, scope]);

  // Keyed by scope so a previous deck's stats never show while reloading.
  const stats = result?.scope === scope ? result.stats : null;
  const failed = stats === null && failedScope === scope;

  const maxRating = stats
    ? Math.max(1, stats.ratings.again, stats.ratings.hard, stats.ratings.good, stats.ratings.easy)
    : 1;
  const visibleActivity: DayCount[] = stats ? stats.activity.slice(-activityDays).reverse() : [];
  const hasActivity = visibleActivity.some((entry) => entry.count > 0);
  const hasForecast = stats ? stats.forecast.some((entry) => entry.count > 0) : false;
  const isEmpty = stats ? stats.totalCards === 0 && stats.totalReviews === 0 : false;

  return (
    <SafeAreaView className="flex-1 bg-background">
      <View className="flex-row items-center gap-2 px-5 pt-4">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => router.back()}
          className="min-h-11 min-w-11 items-center justify-center active:opacity-70">
          <Ionicons name="chevron-back" size={24} color={colors.textPrimary} />
        </Pressable>
        <AppText variant="title">Statistics</AppText>
      </View>

      <ScrollView contentContainerClassName="gap-4 px-5 pb-24 pt-4">
        <AppText variant="muted">{deckId ? (deck?.name ?? 'Deck') : 'All decks'}</AppText>

        {failed ? (
          <AppText variant="muted">Could not load statistics.</AppText>
        ) : !stats ? (
          <AppText variant="muted">Loading statistics…</AppText>
        ) : isEmpty ? (
          <AppText variant="small">
            No cards or reviews yet — statistics appear once you add notes and review them.
          </AppText>
        ) : (
          <>
            <View className="flex-row gap-4">
              <View className="flex-1">
                <PreviewWidget title="Cards">
                  <AppText variant="title">{stats.totalCards}</AppText>
                  <AppText variant="muted">{`New ${stats.newCount} · Learning ${stats.learningCount}`}</AppText>
                  <AppText variant="muted">{`Review ${stats.reviewCount} · Relearning ${stats.relearningCount}`}</AppText>
                </PreviewWidget>
              </View>
              <View className="flex-1">
                <PreviewWidget title="Reviews">
                  <AppText variant="title">{stats.totalReviews}</AppText>
                  <AppText variant="muted">
                    {stats.retentionRate === null
                      ? 'No retention data yet'
                      : `${Math.round(stats.retentionRate * 100)}% retention`}
                  </AppText>
                </PreviewWidget>
              </View>
            </View>

            <View className="flex-row gap-4">
              <View className="flex-1">
                <PreviewWidget title="Avg review time">
                  <AppText variant="title">{formatDuration(stats.averageReviewMs)}</AppText>
                  <AppText variant="muted">Per reviewed card</AppText>
                </PreviewWidget>
              </View>
              <View className="flex-1">
                <PreviewWidget title="Mature cards">
                  <AppText variant="title">{stats.matureCount}</AppText>
                  <AppText variant="muted">{`Interval ${MATURE_SCHEDULED_DAYS}+ days`}</AppText>
                </PreviewWidget>
              </View>
            </View>

            <PreviewWidget title="Reviews by rating">
              {RATING_ROWS.map((row) => {
                const count = stats.ratings[row.key];
                return (
                  <View
                    key={row.key}
                    accessible
                    accessibilityLabel={`${row.label}: ${count} reviews`}
                    className="flex-row items-center gap-3">
                    <View className="w-12">
                      <AppText variant="small">{row.label}</AppText>
                    </View>
                    <View className="h-2 flex-1 overflow-hidden rounded-full bg-surface-elevated">
                      <View
                        className="h-2 rounded-full bg-primary"
                        style={{ width: `${(count / maxRating) * 100}%` }}
                      />
                    </View>
                    <View className="w-8 items-end">
                      <AppText variant="small">{count}</AppText>
                    </View>
                  </View>
                );
              })}
            </PreviewWidget>

            <PreviewWidget title="Review activity">
              {stats && stats.activity.length > 0 ? (
                <ReviewHeatmap data={stats.activity} weeks={Math.min(12, Math.ceil(stats.activity.length / 7))} />
              ) : null}
              <View className="flex-row gap-2">
                {([7, ACTIVITY_DAYS] as const).map((days) => {
                  const selected = activityDays === days;
                  return (
                    <Pressable
                      key={days}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      accessibilityLabel={`Show ${days} days`}
                      onPress={() => setActivityDays(days)}
                      className={`min-h-11 justify-center rounded-button border px-4 active:opacity-70 ${
                        selected ? 'border-text-primary' : 'border-border'
                      }`}>
                      <AppText variant="small">{`${days} days`}</AppText>
                    </Pressable>
                  );
                })}
              </View>
              {hasActivity ? (
                visibleActivity.map((entry) => (
                  <DayRow key={entry.day} label={formatDay(entry.day)} count={entry.count} />
                ))
              ) : (
                <AppText variant="muted">{`No reviews in the last ${activityDays} days.`}</AppText>
              )}
            </PreviewWidget>

            <PreviewWidget title="Forecast">
              {hasForecast ? (
                stats.forecast.map((entry, index) => (
                  <DayRow
                    key={entry.day}
                    label={
                      index === 0 ? 'Today' : index === 1 ? 'Tomorrow' : formatDay(entry.day)
                    }
                    count={entry.count}
                  />
                ))
              ) : (
                <AppText variant="muted">{`Nothing due in the next ${FORECAST_DAYS} days.`}</AppText>
              )}
            </PreviewWidget>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
