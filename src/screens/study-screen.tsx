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
import { StudyOption, type StudyOptionState } from '@/components/ui/study-option';
import { useDeckNotes } from '@/hooks/use-notes';
import { useDeckStore } from '@/store/deck-store';

const SWIPE_THRESHOLD = -80;
const FLING_VELOCITY = -600;

/** Study screen (stub): one note at a time. Tapping an option locks in
 *  instant feedback and reveals the explanation. Swipe left (touch) or
 *  press Space (web/desktop) for the next note. Answers are recorded in
 *  local state per note — FSRS grading attaches here later. */
export function StudyScreen({ deckId }: { deckId: string }) {
  const deck = useDeckStore((state) => state.decks.find((entry) => entry.id === deckId));
  const { notes, loading } = useDeckNotes(deckId);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [finished, setFinished] = useState(false);
  const translateX = useSharedValue(0);

  const currentNote = notes.length > 0 ? notes[Math.min(index, notes.length - 1)] : null;
  const selectedAnswer = currentNote ? (answers[currentNote.id] ?? null) : null;

  const summary = useMemo(() => {
    const answered = notes.filter((note) => answers[note.id] !== undefined);
    return {
      answered: answered.length,
      correct: answered.filter((note) => answers[note.id] === note.answer).length,
    };
  }, [answers, notes]);

  const goNext = useCallback(() => {
    if (finished || notes.length === 0) return;
    if (index >= notes.length - 1) {
      setFinished(true);
      return;
    }
    setIndex((current) => Math.min(current + 1, notes.length - 1));
  }, [finished, index, notes.length]);

  const goNextRef = useRef(goNext);
  useEffect(() => {
    goNextRef.current = goNext;
  }, [goNext]);

  // Desktop/web: Space advances to the next note.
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
      if (!currentNote || selectedAnswer !== null) return;
      setAnswers((previous) =>
        previous[currentNote.id] === undefined
          ? { ...previous, [currentNote.id]: optionNumber }
          : previous,
      );
    },
    [currentNote, selectedAnswer],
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

  const optionState = (optionNumber: number): StudyOptionState => {
    if (selectedAnswer === null || !currentNote) return 'idle';
    if (optionNumber === currentNote.answer) return 'correct';
    if (optionNumber === selectedAnswer) return 'wrong';
    return 'dimmed';
  };

  return (
    <SafeAreaView className="flex-1 bg-background">
      <View className="flex-1 gap-4 px-5 pt-6">
        <View className="gap-1">
          <AppText variant="label">Study</AppText>
          {deck ? <AppText variant="subtitle">{deck.name}</AppText> : null}
          {currentNote && !finished ? (
            <AppText variant="muted">{`Question ${index + 1} of ${notes.length}`}</AppText>
          ) : null}
        </View>

        {loading ? (
          <AppText variant="muted">Loading notes…</AppText>
        ) : notes.length === 0 ? (
          <View className="gap-3">
            <AppText variant="subtitle">No notes to study</AppText>
            <AppText variant="small">Add a note from the deck preview, then come back to study.</AppText>
            <AppButton label="Back to deck" variant="primary" onPress={goBack} />
          </View>
        ) : finished || !currentNote ? (
          <View className="gap-3">
            <AppText variant="subtitle">Session complete</AppText>
            <AppText variant="small">
              {`Answered ${summary.answered} of ${notes.length} — correct ${summary.correct}.`}
            </AppText>
            <AppText variant="muted">Grading (FSRS) is not attached yet.</AppText>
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
                    <StudyOption
                      key={`${currentNote.id}-study-option-${optionIndex}`}
                      optionNumber={optionIndex + 1}
                      option={option}
                      state={optionState(optionIndex + 1)}
                      disabled={selectedAnswer !== null}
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
                  </>
                ) : null}
              </ScrollView>
            </Animated.View>
          </GestureDetector>
        )}

        {currentNote && !finished ? (
          <AppText variant="muted" className="pb-4 text-center">
            Swipe left — or press Space on desktop — for the next note.
          </AppText>
        ) : null}
      </View>
    </SafeAreaView>
  );
}
