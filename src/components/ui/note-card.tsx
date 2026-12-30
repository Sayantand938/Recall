import { memo } from 'react';
import { Pressable, View } from 'react-native';

import type { Note } from '@/data/notes-repository';

import { AppText } from './app-text';
import { MarkdownText } from './markdown-text';

export type NoteCardViewProps = {
  note: Note;
  onPress: () => void;
};

/** Tappable note card on the Browse screen: rendered question (Markdown)
 *  plus stub meta. Memoized so search typing skips unchanged rows. */
export const NoteCardView = memo(function NoteCardView({ note, onPress }: NoteCardViewProps) {
  const filledOptions = note.options.filter((option) => option.trim().length > 0).length;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={note.question}
      onPress={onPress}
      className="gap-2 rounded-card border border-border bg-surface px-4 py-4 active:opacity-70">
      <MarkdownText small>{note.question}</MarkdownText>
      <View className="flex-row items-center gap-2 pt-1">
        <View className="rounded-chip border border-border bg-surface-elevated px-2 py-1">
          <AppText variant="label">{`Answer ${note.answer}`}</AppText>
        </View>
        <AppText variant="muted">{`${filledOptions} options`}</AppText>
      </View>
    </Pressable>
  );
});
