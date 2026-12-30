import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated from 'react-native-reanimated';
import { router } from 'expo-router';

import { AppText } from '@/components/ui/app-text';
import { CardInfoDialog } from '@/components/ui/card-info-dialog';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Rating, type ReviewMode } from '@/data/card-repository';
import { useReviewQueue } from '@/hooks/use-review';
import { useDeckStore } from '@/store/deck-store';
import { useNoteStore } from '@/store/note-store';
import { useReviewStore } from '@/store/review-store';

import { ReviewCardContent } from './review/review-card-content';
import { ReviewHeader } from './review/review-header';
import { ReviewKebabMenu } from './review/review-kebab-menu';
import { restoreHistoryEntry, type HistoryEntry } from './review/review-history';
import { ReviewStatusView } from './review/review-status-view';
import { useMutationQueue } from './review/use-mutation-queue';
import { usePreviousSessionUndo } from './review/use-previous-session-undo';
import { useReviewGestures } from './review/use-review-gestures';
import { useReviewKeyboard } from './review/use-review-keyboard';

/** Review screen: one FSRS card at a time from the deck's review queue
 *  (due cards first, then new). Tapping an option locks in the answer,
 *  auto-grades the card (correct = Good/Pass, wrong = Again/Fail),
 *  reschedules via FSRS with fuzz, logs to revlog with duration,
 *  and reveals the explanation. Swipe left (touch) or Space (web/desktop)
 *  advances to the next card. The kebab menu offers Undo rating,
 *  Suspend/Unsuspend, card flag selection, Card info (FSRS state),
 *  Edit note, and Delete note. Finishing the queue navigates to the
 *  congratulations screen with the session stats. Composition root — the
 *  header, card body, overlays, keyboard, and gestures live in ./review/. */
export function ReviewScreen({ deckId, mode = 'all' }: { deckId: string; mode?: ReviewMode }) {
  const deck = useDeckStore((state) => state.decks.find((entry) => entry.id === deckId));
  const { queue, loading } = useReviewQueue(deckId, mode);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [undoCount, setUndoCount] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [flagPickerOpen, setFlagPickerOpen] = useState(false);
  const [cardInfoOpen, setCardInfoOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [finished, setFinished] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const cardShownAtRef = useRef<number>(0);
  /** Per-card session record keyed by card id, so an undo that removes the
   *  answer also removes its stats — the congratulations summary is always
   *  computed from what currently stands. */
  const sessionRef = useRef<Map<string, { passed: boolean; durationMs: number }>>(new Map());

  const reportError = useCallback((message: string) => {
    setErrorMessage(message);
  }, []);

  const { previousSessionUndo, clearPreviousSessionUndo } = usePreviousSessionUndo(reportError);

  // Every card write — review, restore, suspend, bury, flags — goes through
  // this one queue so an undo can never overtake the write it inverts.
  const enqueueMutation = useMutationQueue();

  const currentReview = queue.length > 0 ? queue[Math.min(index, queue.length - 1)] : null;
  const currentCard = currentReview?.card ?? null;
  const currentNote = currentReview?.note ?? null;
  const selectedAnswer = currentCard ? (answers[currentCard.id] ?? null) : null;

  // Reset the timer whenever the visible card changes.
  useEffect(() => {
    cardShownAtRef.current = Date.now();
  }, [currentCard?.id, index]);

  const summary = useMemo(() => {
    const answered = queue.filter((entry) => answers[entry.card.id] !== undefined);
    return {
      graded: answered.length,
      correct: answered.filter((entry) => answers[entry.card.id] === entry.note.answer).length,
    };
  }, [answers, queue]);

  const advanceFrom = useCallback(
    (from: number) => {
      if (finished || queue.length === 0) return;
      if (from >= queue.length - 1) {
        setFinished(true);
        const entries = [...sessionRef.current.values()];
        if (entries.length > 0) {
          const reviewed = entries.length;
          const passed = entries.filter((entry) => entry.passed).length;
          const totalDurationMs = entries.reduce((sum, entry) => sum + entry.durationMs, 0);
          router.push({
            pathname: '/congratulations',
            params: {
              deckId,
              reviewed: String(reviewed),
              passed: String(passed),
              failed: String(reviewed - passed),
              totalDurationMs: String(totalDurationMs),
            },
          });
        }
        return;
      }
      setIndex(from + 1);
    },
    [finished, queue.length, deckId],
  );

  const goNext = useCallback(() => {
    advanceFrom(index);
  }, [advanceFrom, index]);

  const selectOption = useCallback(
    async (optionNumber: number) => {
      if (
        loading ||
        finished ||
        !currentCard ||
        !currentNote ||
        selectedAnswer !== null ||
        optionNumber < 1 ||
        optionNumber > currentNote.options.length
      ) {
        return;
      }
      const durationMs = Date.now() - cardShownAtRef.current;
      setHistory((prev) => [...prev, { card: currentCard, answer: optionNumber, index }]);
      setUndoCount((prev) => prev + 1);
      setAnswers((previous) =>
        previous[currentCard.id] === undefined
          ? { ...previous, [currentCard.id]: optionNumber }
          : previous,
      );
      const rating = optionNumber === currentNote.answer ? Rating.Good : Rating.Again;
      sessionRef.current.set(currentCard.id, {
        passed: rating === Rating.Good,
        durationMs,
      });
      const reviewedAt = new Date();
      try {
        await enqueueMutation(async () => {
          await useReviewStore.getState().review(currentCard.id, rating, reviewedAt, durationMs);
        });
      } catch {
        reportError('Could not save the rating. Undo and try again.');
      }
    },
    [
      currentCard,
      currentNote,
      selectedAnswer,
      index,
      finished,
      loading,
      enqueueMutation,
      reportError,
    ],
  );

  const handleUndo = useCallback(async () => {
    if (history.length === 0) return;
    const last = history[history.length - 1];
    setHistory((prev) => prev.slice(0, -1));
    setUndoCount((prev) => Math.max(0, prev - 1));
    sessionRef.current.delete(last.card.id);
    setAnswers((prev) => {
      const next = { ...prev };
      delete next[last.card.id];
      return next;
    });
    setIndex(last.index);
    setFinished(false);
    setMenuOpen(false);
    try {
      await enqueueMutation(() => restoreHistoryEntry(last));
    } catch {
      reportError('Could not undo the rating. Please try again.');
    }
  }, [enqueueMutation, history, reportError]);

  const handleUndoAll = useCallback(async () => {
    if (history.length === 0) return;
    const entries = [...history].reverse();
    setHistory([]);
    setUndoCount(0);
    for (const entry of entries) sessionRef.current.delete(entry.card.id);
    setAnswers((prev) => {
      const next = { ...prev };
      for (const entry of entries) delete next[entry.card.id];
      return next;
    });
    setIndex(history[0].index);
    setFinished(false);
    setMenuOpen(false);
    try {
      await enqueueMutation(async () => {
        for (const entry of entries) {
          await restoreHistoryEntry(entry);
        }
      });
    } catch {
      reportError('Could not undo the ratings. Please try again.');
    }
  }, [enqueueMutation, history, reportError]);

  const handleUndoLastSession = useCallback(async () => {
    if (!previousSessionUndo || undoCount > 0) return;
    const { entry, card } = previousSessionUndo;
    clearPreviousSessionUndo();
    setMenuOpen(false);
    try {
      await enqueueMutation(async () => {
        await useReviewStore.getState().restore(card);
        await useReviewStore.getState().deleteRevlogById(entry.id);
      });
    } catch {
      reportError('Could not undo the last session. Please try again.');
    }
  }, [enqueueMutation, previousSessionUndo, undoCount, clearPreviousSessionUndo, reportError]);

  const handleToggleSuspend = useCallback(async () => {
    if (!currentCard) return;
    const { id, suspended } = currentCard;
    setMenuOpen(false);
    try {
      await enqueueMutation(async () => {
        await useReviewStore.getState().setSuspended(id, !suspended);
      });
    } catch {
      reportError('Could not update the suspension. Please try again.');
    }
  }, [currentCard, enqueueMutation, reportError]);

  const handleBury = useCallback(async () => {
    if (!currentCard) return;
    // Bury until end of today (next day rollover at local midnight).
    const tomorrow = new Date();
    tomorrow.setHours(24, 0, 0, 0);
    const cardId = currentCard.id;
    setMenuOpen(false);
    goNext();
    try {
      await enqueueMutation(async () => {
        await useReviewStore.getState().buryCard(cardId, tomorrow.getTime());
      });
    } catch {
      reportError('Could not bury the card. Please try again.');
    }
  }, [currentCard, goNext, enqueueMutation, reportError]);

  const handleFlagChange = useCallback(
    async (flag: number) => {
      if (!currentCard) return;
      const cardId = currentCard.id;
      setFlagPickerOpen(false);
      try {
        await enqueueMutation(async () => {
          await useReviewStore.getState().setFlags(cardId, flag);
        });
      } catch {
        reportError('Could not save the flag. Please try again.');
      }
    },
    [currentCard, enqueueMutation, reportError],
  );

  const openFlagPicker = useCallback(() => {
    if (!currentCard) return;
    setMenuOpen(false);
    setFlagPickerOpen(true);
  }, [currentCard]);

  const openCardInfo = useCallback(() => {
    if (!currentCard) return;
    setMenuOpen(false);
    setCardInfoOpen(true);
  }, [currentCard]);

  const handleEditNote = useCallback(() => {
    if (!currentNote) return;
    setMenuOpen(false);
    router.push({
      pathname: '/deck/[id]/edit-note',
      params: { id: deckId, noteId: currentNote.id },
    });
  }, [currentNote, deckId]);

  const requestDeleteNote = useCallback(() => {
    if (!currentNote) return;
    setMenuOpen(false);
    setDeleteConfirmOpen(true);
  }, [currentNote]);

  const handleDeleteNote = useCallback(async () => {
    if (!currentNote) return;
    const noteId = currentNote.id;
    setDeleteConfirmOpen(false);
    try {
      // remove() soft-deletes the note's cards with tombstones, so no
      // separate card cleanup is needed.
      await useNoteStore.getState().remove(noteId);
      router.back();
    } catch {
      reportError('Could not delete the note. Please try again.');
    }
  }, [currentNote, reportError]);

  const closeOverlays = useCallback(() => {
    setMenuOpen(false);
    setFlagPickerOpen(false);
    setCardInfoOpen(false);
    setDeleteConfirmOpen(false);
  }, []);

  useReviewKeyboard({
    onNext: goNext,
    onSelectOption: selectOption,
    onUndo: handleUndo,
    onToggleSuspend: handleToggleSuspend,
    onOpenFlagPicker: openFlagPicker,
    onCloseOverlays: closeOverlays,
  });

  const { panGesture, cardStyle } = useReviewGestures(goNext);

  const goBack = useCallback(() => {
    router.back();
  }, []);

  return (
    <SafeAreaView className="flex-1 bg-background">
      <View className="flex-1 gap-4 px-5 pt-6">
        <ReviewHeader
          mode={mode}
          deckName={deck?.name ?? null}
          positionLabel={
            currentNote && !finished ? `Card ${index + 1} of ${queue.length}` : null
          }
          card={currentCard}
          menuButtonVisible={!loading && (queue.length > 0 || previousSessionUndo !== null)}
          onToggleMenu={() => setMenuOpen((prev) => !prev)}
        />

        {errorMessage ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Dismiss error message"
            onPress={() => setErrorMessage(null)}
            className="rounded-widget border border-border bg-surface-elevated px-4 py-3">
            <AppText variant="small">{errorMessage}</AppText>
          </Pressable>
        ) : null}

        {loading ? (
          <AppText variant="muted">Loading review queue…</AppText>
        ) : queue.length === 0 ? (
          <ReviewStatusView state="empty" mode={mode} onBack={goBack} />
        ) : finished || !currentNote || !currentCard ? (
          <ReviewStatusView
            state="complete"
            graded={summary.graded}
            correct={summary.correct}
            queueLength={queue.length}
            onBack={goBack}
          />
        ) : (
          <GestureDetector gesture={panGesture}>
            <Animated.View style={cardStyle} className="flex-1">
              <ReviewCardContent
                note={currentNote}
                cardId={currentCard.id}
                selectedAnswer={selectedAnswer}
                onSelectOption={selectOption}
              />
            </Animated.View>
          </GestureDetector>
        )}

        {currentNote && !finished ? (
          <AppText variant="muted" className="pb-4 text-center">
            {selectedAnswer === null
              ? 'Swipe left — or press Space on desktop — to skip this card.'
              : 'Swipe left or press Space for the next card.'}
          </AppText>
        ) : null}

        {Platform.OS === 'web' ? (
          <AppText variant="muted" className="pb-4 text-center text-xs">
            1-4: answer · Space: next · U: undo · S: suspend · F: flag
          </AppText>
        ) : null}
      </View>

      <ReviewKebabMenu
        menuOpen={menuOpen}
        flagPickerOpen={flagPickerOpen}
        undoCount={undoCount}
        canUndoLastSession={previousSessionUndo !== null}
        card={currentCard}
        onCloseMenu={() => setMenuOpen(false)}
        onUndo={handleUndo}
        onUndoAll={handleUndoAll}
        onUndoLastSession={handleUndoLastSession}
        onToggleSuspend={handleToggleSuspend}
        onBury={handleBury}
        onOpenFlagPicker={openFlagPicker}
        onCloseFlagPicker={() => setFlagPickerOpen(false)}
        onFlagChange={handleFlagChange}
        onOpenCardInfo={openCardInfo}
        onEditNote={handleEditNote}
        onDeleteNote={requestDeleteNote}
      />

      <CardInfoDialog
        visible={cardInfoOpen}
        card={currentCard}
        onClose={() => setCardInfoOpen(false)}
      />

      <ConfirmDialog
        visible={deleteConfirmOpen}
        title="Delete note?"
        message="This note and its card will be removed, and the review session will end."
        confirmLabel="Delete"
        cancelLabel="Cancel"
        destructive
        onConfirm={handleDeleteNote}
        onCancel={() => setDeleteConfirmOpen(false)}
      />
    </SafeAreaView>
  );
}
