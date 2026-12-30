import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { router } from 'expo-router';

import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import { MarkdownText } from '@/components/ui/markdown-text';
import { PreviewWidget } from '@/components/ui/preview-widget';
import { ReviewOption, type ReviewOptionState } from '@/components/ui/review-option';
import { cardRepository, Rating, type ReviewMode } from '@/data/card-repository';
import { useReviewQueue } from '@/hooks/use-review';
import { useDeckStore } from '@/store/deck-store';

const SWIPE_THRESHOLD = -80;
const FLING_VELOCITY = -600;

const gradeButtons: { label: string; rating: Rating; variant: 'primary' | 'secondary' }[] = [
  { label: 'Again', rating: Rating.Again, variant: 'secondary' },
  { label: 'Hard', rating: Rating.Hard, variant: 'secondary' },
  { label: 'Good', rating: Rating.Good, variant: 'primary' },
  { label: 'Easy', rating: Rating.Easy, variant: 'secondary' },
];

/** Review screen: one FSRS card at a time from the deck's review queue
 *  (due cards first, then new). Tapping an option locks in instant
 *  feedback and reveals the explanation; grading Again/Hard/Good/Easy
 *  reschedules the card via the FSRS scheduler and advances. Swipe left
 *  (touch) or Space (web/desktop) skips to the next card ungraded. */
export function ReviewScreen({ deckId, mode = 'all' }: { deckId: string; mode?: ReviewMode }) {
  const deck = useDeckStore((state) => state.decks.find((entry) => entry.id === deckId));
  const { queue, loading } = useReviewQueue(deckId, mode);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [grades, setGrades] = useState<Record<string, Rating>>({});
  const [grading, setGrading] = useState(false);
  const [finished, setFinished] = useState(false);
  const translateX = useSharedValue(0);

  const currentReview = queue.length > 0 ? queue[Math.min(index, queue.length - 1)] : null;
  const currentCard = currentReview?.card ?? null;
  const currentNote = currentReview?.note ?? null;
  const selectedAnswer = currentCard ? (answers[currentCard.id] ?? null) : null;

  const summary = useMemo(() => {
    const graded = queue.filter((entry) => grades[entry.card.id] !== undefined);
    return {
      graded: graded.length,
      correct: graded.filter((entry) => answers[entry.card.id] === entry.note.answer).length,
    };
  }, [answers, grades, queue]);

  const advanceFrom = useCallback(
    (from: number) => {
      if (finished || queue.length === 0) return;
      if (from >= queue.length - 1) {
        setFinished(true);
        return;
      }
      setIndex(from + 1);
    },
    [finished, queue.length],
  );

  const goNext = useCallback(() => {
    if (grading) return;
    advanceFrom(index);
  }, [advanceFrom, grading, index]);

  const goNextRef = useRef(goNext);
  useEffect(() => {
    goNextRef.current = goNext;
  }, [goNext]);

  // Desktop/web: Space advances to the next card.
  useEffect(() => {
    if (Platform.OS !== 'web') return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) return;
      if (event.code === 'Space' || event.key === ' ') {
        event.preventDefault();
        goNextRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const selectOption = useCallback(
    (optionNumber: number) => {
      if (!currentCard || selectedAnswer !== null) return;
      setAnswers((previous) =>
        previous[currentCard.id] === undefined
          ? { ...previous, [currentCard.id]: optionNumber }
          : previous,
      );
    },
    [currentCard, selectedAnswer],
  );

  const applyGrade = useCallback(
    (rating: Rating) => {
      if (!currentCard || selectedAnswer === null || grading) return;
      setGrading(true);
      void cardRepository
        .review(currentCard.id, rating)
        .then((updated) => {
          setGrading(false);
          if (updated) {
            setGrades((previous) => ({ ...previous, [currentCard.id]: rating }));
            advanceFrom(index);
          }
        })
        .catch(() => {
          setGrading(false);
        });
    },
    [advanceFrom, currentCard, grading, index, selectedAnswer],
  );

  const goBack = useCallback(() => {
    router.back();
  }, []);

  const panGesture = Gesture.Pan()
    .activeOffsetX([-12, 12])
    .failOffsetY([-16, 16])
    .onUpdate((event) => {
      translateX.value = event.translationX;
    })
    .onEnd((event) => {
      if (event.translationX < SWIPE_THRESHOLD || event.velocityX < FLING_VELOCITY) {
        runOnJS(goNext)();
      }
      translateX.value = withSpring(0);
    });

  const cardStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  const optionState = (optionNumber: number): ReviewOptionState => {
    if (selectedAnswer === null || !currentNote) return 'idle';
    if (optionNumber === currentNote.answer) return 'correct';
    if (optionNumber === selectedAnswer) return 'wrong';
    return 'dimmed';
  };

  return (
    <SafeAreaView className="flex-1 bg-background">
      <View className="flex-1 gap-4 px-5 pt-6">
        <View className="gap-1">
          <AppText variant="label">
            {mode === 'new' ? 'Review · New cards' : mode === 'due' ? 'Review · Due cards' : 'Review'}
          </AppText>
          {deck ? <AppText variant="subtitle">{deck.name}</AppText> : null}
          {currentNote && !finished ? (
            <AppText variant="muted">{`Card ${index + 1} of ${queue.length}`}</AppText>
          ) : null}
        </View>

        {loading ? (
          <AppText variant="muted">Loading review queue…</AppText>
        ) : queue.length === 0 ? (
          <View className="gap-3">
            <AppText variant="subtitle">
              {mode === 'new'
                ? 'No new cards'
                : mode === 'due'
                  ? 'Nothing due right now'
                  : 'No cards to review'}
            </AppText>
            <AppText variant="small">
              {mode === 'new'
                ? 'Every note in this deck has been introduced. Add a note, or review due cards.'
                : mode === 'due'
                  ? 'No learning or review cards are due. New cards are under Now on the deck preview.'
                  : 'Add a note from the deck preview — its card will appear here as new.'}
            </AppText>
            <AppButton label="Back to deck" variant="primary" onPress={goBack} />
          </View>
        ) : finished || !currentNote ? (
          <View className="gap-3">
            <AppText variant="subtitle">Session complete</AppText>
            <AppText variant="small">
              {`Graded ${summary.graded} of ${queue.length} — correct ${summary.correct}.`}
            </AppText>
            <AppText variant="muted">Graded cards are rescheduled with FSRS.</AppText>
            <AppButton label="Back to deck" variant="primary" onPress={goBack} />
          </View>
        ) : (
          <GestureDetector gesture={panGesture}>
            <Animated.View style={cardStyle} className="flex-1">
              <ScrollView
                contentContainerClassName="gap-4 pb-6"
                showsVerticalScrollIndicator={false}>
                <PreviewWidget title="Question">
                  <MarkdownText>{currentNote.question}</MarkdownText>
                </PreviewWidget>

                <View className="gap-2">
                  {currentNote.options.map((option, optionIndex) => (
                    <ReviewOption
                      key={`${currentCard?.id}-option-${optionIndex}`}
                      optionNumber={optionIndex + 1}
                      option={option}
                      state={optionState(optionIndex + 1)}
                      disabled={selectedAnswer !== null || grading}
                      onPress={() => selectOption(optionIndex + 1)}
                    />
                  ))}
                </View>

                {selectedAnswer !== null ? (
                  <>
                    <AppText variant="subtitle">
                      {selectedAnswer === currentNote.answer
                        ? 'Correct'
                        : `Incorrect — correct answer is ${currentNote.answer}`}
                    </AppText>
                    <PreviewWidget title="Explanation">
                      {currentNote.explanation.trim().length > 0 ? (
                        <MarkdownText small>{currentNote.explanation}</MarkdownText>
                      ) : (
                        <AppText variant="small">No explanation.</AppText>
                      )}
                    </PreviewWidget>
                    <View className="flex-row gap-2">
                      {gradeButtons.map((button) => (
                        <View key={button.label} className="flex-1">
                          <AppButton
                            label={button.label}
                            variant={button.variant}
                            disabled={grading}
                            onPress={() => applyGrade(button.rating)}
                          />
                        </View>
                      ))}
                    </View>
                  </>
                ) : null}
              </ScrollView>
            </Animated.View>
          </GestureDetector>
        )}

        {currentNote && !finished ? (
          <AppText variant="muted" className="pb-4 text-center">
            {selectedAnswer === null
              ? 'Swipe left — or press Space on desktop — to skip this card.'
              : 'Grade to reschedule — or swipe/Space to skip.'}
          </AppText>
        ) : null}
      </View>
    </SafeAreaView>
  );
}
