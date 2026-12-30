import { useCallback, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { Rating, State } from 'ts-fsrs';

import { AppText } from '@/components/ui/app-text';
import { MarkdownText } from '@/components/ui/markdown-text';
import { PreviewWidget } from '@/components/ui/preview-widget';
import type { Card } from '@/data/card-repository';
import type { Note } from '@/data/notes-repository';
import type { RevlogEntry } from '@/data/revlog-repository';
import { useNoteStore } from '@/store/note-store';
import { useReviewStore } from '@/store/review-store';
import { colors } from '@/theme/colors';

const STATE_LABELS: Record<State, string> = {
  [State.New]: 'New',
  [State.Learning]: 'Learning',
  [State.Review]: 'Review',
  [State.Relearning]: 'Relearning',
};

/** Revlog `rating` stores the FSRS grade (1=Again … 4=Easy). */
const RATING_LABELS: Record<number, string> = {
  [Rating.Again]: 'Again',
  [Rating.Hard]: 'Hard',
  [Rating.Good]: 'Good',
  [Rating.Easy]: 'Easy',
};

function formatDateTime(ms: number): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(ms));
}

function formatDays(days: number): string {
  return Number.isInteger(days) ? `${days}` : days.toFixed(1);
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}

function StateRow({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-row items-center justify-between gap-2">
      <AppText variant="muted">{label}</AppText>
      <AppText variant="small">{value}</AppText>
    </View>
  );
}

/** Per-card review history: the note's question, the card's current FSRS
 *  state (stability, difficulty, interval, reps, lapses, state), and every
 *  revlog entry for the card, newest first, with rating, interval change
 *  (previous → new days), and duration. Reloads on focus so returning
 *  from a review session shows fresh entries. */
export function CardHistoryScreen({ cardId, noteId }: { cardId: string; noteId: string }) {
  const [note, setNote] = useState<Note | null>(null);
  const [card, setCard] = useState<Card | null>(null);
  const [entries, setEntries] = useState<RevlogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      const load = async () => {
        setLoadError(null);
        try {
          const [loadedNote, loadedCard, loadedEntries] = await Promise.all([
            useNoteStore.getState().getById(noteId),
            useReviewStore.getState().getById(cardId),
            useReviewStore.getState().listByCard(cardId),
          ]);
          if (cancelled) return;
          setNote(loadedNote);
          setCard(loadedCard);
          setEntries(loadedEntries);
        } catch {
          if (!cancelled) setLoadError('Could not load the review history. Please try again.');
        } finally {
          if (!cancelled) setLoading(false);
        }
      };
      void load();
      return () => {
        cancelled = true;
      };
    }, [cardId, noteId]),
  );

  const goBack = useCallback(() => {
    router.back();
  }, []);

  return (
    <SafeAreaView className="flex-1 bg-background">
      <View className="flex-row items-center gap-2 px-5 pt-4">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={goBack}
          className="min-h-11 min-w-11 items-center justify-center active:opacity-70">
          <Ionicons name="arrow-back" size={22} color={colors.textPrimary} />
        </Pressable>
        <AppText variant="subtitle">History</AppText>
      </View>

      <ScrollView contentContainerClassName="gap-4 px-5 pb-10 pt-4">
        {loading ? (
          <AppText variant="muted">Loading history…</AppText>
        ) : loadError ? (
          <AppText variant="muted">{loadError}</AppText>
        ) : (
          <>
            <PreviewWidget title="Question">
              {note ? (
                <MarkdownText>{note.question}</MarkdownText>
              ) : (
                <AppText variant="small">Note not found.</AppText>
              )}
            </PreviewWidget>

            <PreviewWidget title="Current state">
              {card ? (
                <View className="gap-1">
                  <StateRow label="State" value={STATE_LABELS[card.state]} />
                  <StateRow label="Stability" value={card.stability.toFixed(2)} />
                  <StateRow label="Difficulty" value={card.difficulty.toFixed(2)} />
                  <StateRow label="Scheduled" value={`${formatDays(card.scheduledDays)} days`} />
                  <StateRow label="Reps" value={`${card.reps}`} />
                  <StateRow label="Lapses" value={`${card.lapses}`} />
                </View>
              ) : (
                <AppText variant="small">Card not found.</AppText>
              )}
            </PreviewWidget>

            <PreviewWidget
              title={entries.length > 0 ? `Review history (${entries.length})` : 'Review history'}>
              {entries.length === 0 ? (
                <View className="gap-2">
                  <AppText variant="small">No reviews yet.</AppText>
                  <AppText variant="muted">
                    Review this card and its ratings will appear here.
                  </AppText>
                </View>
              ) : (
                <View>
                  {entries.map((entry, index) => (
                    <View
                      key={entry.id}
                      className={`gap-1 py-3 ${index > 0 ? 'border-t border-border' : ''}`}>
                      <View className="flex-row items-center justify-between gap-2">
                        <AppText variant="small" className="flex-1">
                          {formatDateTime(entry.reviewedAt)}
                        </AppText>
                        <AppText variant="small">
                          {RATING_LABELS[entry.rating] ?? `${entry.rating}`}
                        </AppText>
                      </View>
                      <AppText variant="muted">
                        {`${formatDays(entry.previousDays)} → ${formatDays(entry.scheduledDays)} days · ${formatDuration(entry.durationMs)}`}
                      </AppText>
                    </View>
                  ))}
                </View>
              )}
            </PreviewWidget>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
