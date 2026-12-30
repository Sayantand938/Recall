import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';

import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import { LabeledInput } from '@/components/ui/labeled-input';
import type { Note } from '@/data/notes-repository';
import { DEFAULT_SUBJECT, SUBJECTS, type Subject } from '@/data/subjects';
import { useNoteStore } from '@/store/note-store';

const optionLabels = ['Option 1', 'Option 2', 'Option 3', 'Option 4'] as const;

function parseAnswer(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return value >= 1 && value <= 4 ? value : null;
}

type NoteFormProps = {
  deckId: string;
  note?: Note;
};

/** Shared note form for BOTH add-note and edit-note: with no `note` it
 *  creates one; with one it edits it in place. Note schema: Subject, Question,
 *  Option 1–4, Answer (integer 1–4), Explanation. In-session stub storage. */
function NoteForm({ deckId, note }: NoteFormProps) {
  const [subject, setSubject] = useState<Subject>(note?.subject ?? DEFAULT_SUBJECT);
  const [question, setQuestion] = useState(note?.question ?? '');
  const [options, setOptions] = useState<string[]>(note?.options ?? ['', '', '', '']);
  const [answerText, setAnswerText] = useState(note ? String(note.answer) : '');
  const [explanation, setExplanation] = useState(note?.explanation ?? '');
  const [saveError, setSaveError] = useState<string | null>(null);

  const answer = parseAnswer(answerText);
  const canSave =
    question.trim().length > 0 &&
    answer !== null &&
    options.every((option) => option.trim().length > 0);

  const setOption = (index: number, value: string) => {
    setOptions((current) => current.map((entry, i) => (i === index ? value : entry)));
  };

  const handleSave = async () => {
    if (!canSave) return;
    const tuple: [string, string, string, string] = [
      options[0] ?? '',
      options[1] ?? '',
      options[2] ?? '',
      options[3] ?? '',
    ];
    const draft = {
      deckId,
      subject,
      question: question.trim(),
      options: tuple,
      answer,
      explanation: explanation.trim(),
    };
    setSaveError(null);
    try {
      if (note) {
        await useNoteStore.getState().update(note.id, draft);
      } else {
        await useNoteStore.getState().add(draft);
      }
      router.back();
    } catch {
      setSaveError('Could not save the note. Please try again.');
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-background">
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        className="flex-1">
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerClassName="gap-4 px-5 pb-10 pt-6">
          <AppText variant="small">Markdown is supported in the text fields below.</AppText>
          <AppText variant="muted">Saved notes get an FSRS card automatically.</AppText>

          <View className="gap-2">
            <AppText variant="label">Subject</AppText>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerClassName="gap-2">
              {SUBJECTS.map((subjectOption) => {
                const isSelected = subject === subjectOption;
                return (
                  <Pressable
                    key={subjectOption}
                    accessibilityRole="button"
                    accessibilityLabel={`Select ${subjectOption.toLowerCase()} subject`}
                    accessibilityState={{ selected: isSelected }}
                    onPress={() => setSubject(subjectOption)}
                    className={`min-h-11 min-w-11 items-center justify-center rounded-chip border px-3 active:opacity-70 ${
                      isSelected ? 'border-primary bg-primary' : 'border-border bg-surface'
                    }`}>
                    <AppText
                      variant="small"
                      className={isSelected ? 'text-on-primary' : 'text-text-muted'}>
                      {subjectOption}
                    </AppText>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          <LabeledInput
            label="Question"
            value={question}
            onChangeText={setQuestion}
            placeholder="Question"
            multiline
          />

          {optionLabels.map((label, index) => (
            <LabeledInput
              key={label}
              label={label}
              value={options[index] ?? ''}
              onChangeText={(value) => setOption(index, value)}
              placeholder={label}
            />
          ))}

          <LabeledInput
            label="Answer"
            value={answerText}
            onChangeText={setAnswerText}
            placeholder="1, 2, 3 or 4"
            keyboardType="number-pad"
          />
          {answerText.trim().length > 0 && answer === null ? (
            <AppText variant="muted">Answer must be a whole number from 1 to 4.</AppText>
          ) : null}

          <LabeledInput
            label="Explanation"
            value={explanation}
            onChangeText={setExplanation}
            placeholder="Explanation"
            multiline
          />

          {saveError ? <AppText variant="muted">{saveError}</AppText> : null}
          <AppButton
            label={note ? 'Save changes' : 'Save note'}
            variant="primary"
            disabled={!canSave}
            onPress={handleSave}
          />
          <AppButton label="Cancel" onPress={() => router.back()} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** Route-facing screen. `noteId` absent → add mode; present → loads the
 *  note and mounts the same form in edit mode. */
export function NoteFormScreen({ deckId, noteId }: { deckId: string; noteId?: string }) {
  const [note, setNote] = useState<Note | null | undefined>(undefined);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    if (!noteId) return;
    let cancelled = false;
    const load = async () => {
      try {
        const found = await useNoteStore.getState().getById(noteId);
        if (!cancelled) setNote(found);
      } catch {
        if (!cancelled) {
          setLoadError(true);
          setNote(null);
        }
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [noteId]);

  if (!noteId) {
    return <NoteForm deckId={deckId} />;
  }

  if (note === undefined) {
    return (
      <SafeAreaView className="flex-1 bg-background px-5 pt-6">
        <AppText variant="muted">Loading stub note…</AppText>
      </SafeAreaView>
    );
  }

  if (loadError) {
    return (
      <SafeAreaView className="flex-1 bg-background px-5 pt-6">
        <AppText variant="muted">Could not load the note. Go back and try again.</AppText>
      </SafeAreaView>
    );
  }

  if (note === null) {
    return (
      <SafeAreaView className="flex-1 bg-background px-5 pt-6">
        <AppText variant="muted">Note not found.</AppText>
      </SafeAreaView>
    );
  }

  return <NoteForm key={note.id} deckId={deckId} note={note} />;
}
