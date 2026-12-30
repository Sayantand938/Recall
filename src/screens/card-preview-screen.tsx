import { useCallback, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { State } from 'ts-fsrs';

import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import { MarkdownText } from '@/components/ui/markdown-text';
import { PreviewWidget } from '@/components/ui/preview-widget';
import type { Card } from '@/data/card-repository';
import type { Note } from '@/data/notes-repository';
import { useNoteStore } from '@/store/note-store';
import { useReviewStore } from '@/store/review-store';
import { colors } from '@/theme/colors';

const STATE_LABELS: Record<State, string> = {
  [State.New]: 'New',
  [State.Learning]: 'Learning',
  [State.Review]: 'Review',
  [State.Relearning]: 'Relearning',
};

function formatDateTime(ms: number): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(ms));
}

/** Subject badge text, or null when there is nothing to show. The subject
 *  field is owned by another workstream and may be absent at runtime
 *  (older rows, sync imports), so read it through an `in` check instead of
 *  assuming the Note type guarantees it — this compiles whether
 *  `note.subject` ends up required, optional, or not yet declared. */
function noteSubject(note: Note): string | null {
  const subject: unknown = 'subject' in note ? note.subject : undefined;
  return typeof subject === 'string' && subject.trim().length > 0 ? subject : null;
}

function StateRow({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-row items-center justify-between gap-2">
      <AppText variant="muted">{label}</AppText>
      <AppText variant="small">{value}</AppText>
    </View>
  );
}

/** Read-only card preview: subject badge, question, all four options with
 *  the correct one highlighted, the explanation when present, and the
 *  card's current scheduling info (state, due, stability, reps/lapses).
 *  Loads through the stores' getById/getByNoteId reads only — nothing here
 *  mutates the card, so opening a preview never affects its schedule.
 *  Reloads on focus so a review done elsewhere shows fresh scheduling. */
export function CardPreviewScreen({ noteId }: { noteId: string }) {
  const [note, setNote] = useState<Note | null>(null);
  const [card, setCard] = useState<Card | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      const load = async () => {
        setLoadError(null);
        try {
          const [loadedNote, loadedCard] = await Promise.all([
            useNoteStore.getState().getById(noteId),
            useReviewStore.getState().getByNoteId(noteId),
          ]);
          if (cancelled) return;
          setNote(loadedNote);
          setCard(loadedCard);
        } catch {
          if (!cancelled) setLoadError('Could not load the card preview. Please try again.');
        } finally {
          if (!cancelled) setLoading(false);
        }
      };
      void load();
      return () => {
        cancelled = true;
      };
    }, [noteId]),
  );

  const goBack = useCallback(() => {
    router.back();
  }, []);

  const subject = note ? noteSubject(note) : null;

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView contentContainerClassName="gap-4 px-5 pb-10 pt-6">
        {loading ? (
          <AppText variant="muted">Loading card…</AppText>
        ) : loadError ? (
          <AppText variant="muted">{loadError}</AppText>
        ) : note ? (
          <>
            {subject ? (
              <View className="self-start rounded-chip border border-border bg-surface-elevated px-2 py-1">
                <AppText variant="label">{subject}</AppText>
              </View>
            ) : null}

            <PreviewWidget title="Question">
              <MarkdownText>{note.question}</MarkdownText>
            </PreviewWidget>

            <PreviewWidget title="Options">
              <View className="gap-2">
                {note.options.map((option, index) => {
                  const isAnswer = index + 1 === note.answer;
                  return (
                    <View
                      key={`${note.id}-option-${index}`}
                      className={`flex-row items-start gap-2 rounded-button border px-3 py-2 ${
                        isAnswer ? 'border-text-primary bg-surface-elevated' : 'border-border'
                      }`}>
                      <AppText variant="small">{`${index + 1}.`}</AppText>
                      <View className="flex-1">
                        <MarkdownText small>
                          {option.trim().length > 0 ? option : '—'}
                        </MarkdownText>
                      </View>
                      {isAnswer ? (
                        <Ionicons
                          name="checkmark-circle"
                          size={18}
                          color={colors.textPrimary}
                        />
                      ) : null}
                    </View>
                  );
                })}
              </View>
              <AppText variant="muted">{`Correct option: ${note.answer}`}</AppText>
            </PreviewWidget>

            {note.explanation.trim().length > 0 ? (
              <PreviewWidget title="Explanation">
                <MarkdownText small>{note.explanation}</MarkdownText>
              </PreviewWidget>
            ) : null}

            <PreviewWidget title="Scheduling">
              {card ? (
                <View className="gap-1">
                  <StateRow label="State" value={STATE_LABELS[card.state]} />
                  <StateRow label="Due" value={formatDateTime(card.due)} />
                  <StateRow label="Stability" value={card.stability.toFixed(2)} />
                  <StateRow label="Reps" value={`${card.reps}`} />
                  <StateRow label="Lapses" value={`${card.lapses}`} />
                </View>
              ) : (
                <AppText variant="small">No card found for this note.</AppText>
              )}
            </PreviewWidget>
          </>
        ) : (
          <View className="gap-2">
            <AppText variant="subtitle">Note not found</AppText>
            <AppText variant="small">This note does not exist. Head back and pick another.</AppText>
          </View>
        )}
      </ScrollView>

      <View className="px-5 pb-4">
        <AppButton label="Close" onPress={goBack} variant="secondary" />
      </View>
    </SafeAreaView>
  );
}
