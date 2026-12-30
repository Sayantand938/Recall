import { ScrollView, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { MarkdownText } from '@/components/ui/markdown-text';
import { PreviewWidget } from '@/components/ui/preview-widget';
import { ReviewOption, type ReviewOptionState } from '@/components/ui/review-option';
import type { Note } from '@/data/notes-repository';

export type ReviewCardContentProps = {
  note: Note;
  cardId: string;
  selectedAnswer: number | null;
  onSelectOption: (optionNumber: number) => void;
};

/** Scrollable card body: question, tappable options, and — once answered —
 *  the verdict plus explanation. Option coloring derives from the note's
 *  correct answer and the user's pick. Content fields render through
 *  MarkdownText (Markdown + KaTeX math via $…$ / $$…$$). */
export function ReviewCardContent({
  note,
  cardId,
  selectedAnswer,
  onSelectOption,
}: ReviewCardContentProps) {
  const optionState = (optionNumber: number): ReviewOptionState => {
    if (selectedAnswer === null) return 'idle';
    if (optionNumber === note.answer) return 'correct';
    if (optionNumber === selectedAnswer) return 'wrong';
    return 'dimmed';
  };

  return (
    <ScrollView contentContainerClassName="gap-4 pb-6" showsVerticalScrollIndicator={false}>
      <PreviewWidget title="Question">
        <MarkdownText>{note.question}</MarkdownText>
      </PreviewWidget>

      <View className="gap-2">
        {note.options.map((option, optionIndex) => {
          const optionNumber = optionIndex + 1;
          return (
            <ReviewOption
              key={`${cardId}-option-${optionIndex}`}
              optionNumber={optionNumber}
              option={option}
              state={optionState(optionNumber)}
              disabled={selectedAnswer !== null}
              onPress={() => onSelectOption(optionNumber)}
            />
          );
        })}
      </View>

      {selectedAnswer !== null ? (
        <>
          <AppText variant="subtitle">
            {selectedAnswer === note.answer
              ? 'Correct'
              : `Incorrect — correct answer is ${note.answer}`}
          </AppText>
          <PreviewWidget title="Explanation">
            {note.explanation.trim().length > 0 ? (
              <MarkdownText small>{note.explanation}</MarkdownText>
            ) : (
              <AppText variant="small">No explanation.</AppText>
            )}
          </PreviewWidget>
        </>
      ) : null}
    </ScrollView>
  );
}
