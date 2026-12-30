import { useCallback, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';

import { AppText } from '@/components/ui/app-text';
import { FlagIcon, type CardFlag } from '@/components/ui/card-flag-picker';
import { NoteCardView } from '@/components/ui/note-card';
import { SearchBar } from '@/components/ui/search-bar';
import type { Note } from '@/data/notes-repository';
import { SUBJECTS, type Subject } from '@/data/subjects';
import { useDeckNotes } from '@/hooks/use-notes';
import { useDeckStore } from '@/store/deck-store';
import { useReviewStore } from '@/store/review-store';

/** Flag filter chips: `null` = All (no flag filter), 0-7 = card flag values
 *  (0 = no flag, 1-7 = red … purple, same numbering as CardFlagPicker). */
const FLAG_FILTERS: { flag: CardFlag | null; label: string }[] = [
  { flag: null, label: 'All' },
  { flag: 0, label: 'None' },
  { flag: 1, label: 'Red' },
  { flag: 2, label: 'Orange' },
  { flag: 3, label: 'Green' },
  { flag: 4, label: 'Blue' },
  { flag: 5, label: 'Pink' },
  { flag: 6, label: 'Turquoise' },
  { flag: 7, label: 'Purple' },
];

const SUBJECT_FILTERS: { subject: Subject | null; label: string }[] = [
  { subject: null, label: 'All' },
  ...SUBJECTS.map((subject) => ({ subject, label: subject })),
];

/** Card flags for the given notes, keyed by note id, reloaded on focus so
 *  flag edits made on the note preview show up here. Uses getByNoteId()
 *  since card IDs are independent UUIDs (not derived from note IDs).
 *  `loaded` is only false before the first load, so refocus never blanks
 *  already-shown flags. Local to this screen because screens may only call
 *  hooks/store, and this file is the one place the flag filter lives. */
function useNoteFlags(notes: Note[]) {
  const [flagsByNoteId, setFlagsByNoteId] = useState<Record<string, number>>({});
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      const load = async () => {
        setError(null);
        try {
          const entries = await Promise.all(
            notes.map(async (note) => {
              const card = await useReviewStore.getState().getByNoteId(note.id);
              return [note.id, card?.flags ?? 0] as const;
            }),
          );
          if (!cancelled) {
            setFlagsByNoteId(Object.fromEntries(entries));
            setLoaded(true);
          }
        } catch {
          if (!cancelled) setError('Could not load card flags.');
        }
      };
      void load();
      return () => {
        cancelled = true;
      };
    }, [notes]),
  );

  return { flagsByNoteId, loaded, error };
}

/** Browse screen for one deck: search bar + subject/flag filter bars +
 *  tappable note cards. Tapping a card opens the read-only card preview;
 *  long-pressing a card opens the note preview (edit/delete) as the secondary
 *  action. Notes and flags reload on focus, so changes elsewhere are reflected
 *  here automatically. Filtering is client-side (single active subject/flag,
 *  or All = no filter for that dimension). */
export function BrowseScreen({ deckId }: { deckId: string }) {
  const deck = useDeckStore((state) => state.decks.find((entry) => entry.id === deckId));
  const { notes, loading } = useDeckNotes(deckId);
  const { flagsByNoteId, loaded: flagsLoaded, error: flagsError } = useNoteFlags(notes);
  const [query, setQuery] = useState('');
  const [flagFilter, setFlagFilter] = useState<CardFlag | null>(null);
  const [subjectFilter, setSubjectFilter] = useState<Subject | null>(null);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return notes.filter((note) => {
      if (subjectFilter !== null && note.subject !== subjectFilter) return false;
      if (flagFilter !== null && (flagsByNoteId[note.id] ?? 0) !== flagFilter) return false;
      if (needle.length === 0) return true;
      return [note.question, ...note.options, note.explanation, String(note.answer)]
        .join(' ')
        .toLowerCase()
        .includes(needle);
    });
  }, [notes, query, subjectFilter, flagFilter, flagsByNoteId]);

  /** Tapping the active chip clears the filter back to All; tapping another
   *  chip switches to it — only one flag filter is ever active. */
  const toggleFlagFilter = useCallback((flag: CardFlag | null) => {
    setFlagFilter((current) => (current === flag ? null : flag));
  }, []);

  const openCardPreview = useCallback(
    (noteId: string) => {
      router.push({ pathname: '/deck/[id]/preview/[noteId]', params: { id: deckId, noteId } });
    },
    [deckId],
  );

  const openNote = useCallback(
    (noteId: string) => {
      router.push({ pathname: '/deck/[id]/note/[noteId]', params: { id: deckId, noteId } });
    },
    [deckId],
  );

  const filtersActive =
    query.trim().length > 0 || flagFilter !== null || subjectFilter !== null;
  const listLoading = loading || (flagFilter !== null && !flagsLoaded);

  return (
    <SafeAreaView className="flex-1 bg-background">
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        className="flex-1">
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerClassName="gap-4 px-5 pb-10 pt-6">
          {deck ? <AppText variant="subtitle">{deck.name}</AppText> : null}

          <SearchBar value={query} onChangeText={setQuery} placeholder="Search notes" />

          {notes.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerClassName="gap-2">
              {SUBJECT_FILTERS.map(({ subject, label }) => {
                const isSelected = subjectFilter === subject;
                return (
                  <Pressable
                    key={subject ?? 'all'}
                    accessibilityRole="button"
                    accessibilityLabel={
                      subject === null
                        ? 'Show all subjects'
                        : `Filter by ${label.toLowerCase()} subject`
                    }
                    accessibilityState={{ selected: isSelected }}
                    onPress={() => setSubjectFilter(subject)}
                    className={`min-h-11 min-w-11 items-center justify-center rounded-chip border px-3 active:opacity-70 ${
                      isSelected ? 'border-primary bg-primary' : 'border-border bg-surface'
                    }`}>
                    <AppText
                      variant="small"
                      className={isSelected ? 'text-on-primary' : 'text-text-muted'}>
                      {label}
                    </AppText>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : null}

          {notes.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerClassName="gap-2">
              {FLAG_FILTERS.map(({ flag, label }) => {
                const isSelected = flagFilter === flag;
                return (
                  <Pressable
                    key={flag === null ? 'all' : flag}
                    accessibilityRole="button"
                    accessibilityLabel={
                      flag === null ? 'Show all notes' : `Filter by ${label.toLowerCase()} flag`
                    }
                    accessibilityState={{ selected: isSelected }}
                    onPress={() => toggleFlagFilter(flag)}
                    className={`min-h-11 flex-row items-center gap-1.5 rounded-chip border px-3 active:opacity-70 ${
                      isSelected ? 'border-border bg-surface-elevated' : 'border-border bg-surface'
                    }`}>
                    {flag !== null ? <FlagIcon flag={flag} size={14} /> : null}
                    <AppText variant={isSelected ? 'small' : 'muted'}>{label}</AppText>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : null}

          {flagsError ? <AppText variant="muted">{flagsError}</AppText> : null}

          {listLoading ? (
            <AppText variant="muted">Loading notes…</AppText>
          ) : filtered.length > 0 ? (
            <View className="gap-4">
              {filtered.map((note) => (
                <Pressable
                  key={note.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${note.subject}: ${note.question}`}
                  accessibilityHint="Opens the card preview. Long press opens the note."
                  onPress={() => openCardPreview(note.id)}
                  onLongPress={() => openNote(note.id)}
                  className="rounded-card active:opacity-70">
                  {/* pointerEvents="none" keeps NoteCardView's own Pressable
                      from winning the touch responder, so this outer
                      Pressable owns both gestures: tap = card preview,
                      long press = note preview. The wrapper also hides the
                      inner Pressable from screen readers (no duplicate
                      stop) — this Pressable is the accessible element. */}
                  <View
                    pointerEvents="none"
                    importantForAccessibility="no-hide-descendants"
                    accessibilityElementsHidden
                    className="gap-2">
                    <View className="self-start rounded-chip border border-border px-2 py-0.5">
                      <AppText variant="label">{note.subject}</AppText>
                    </View>
                    <NoteCardView note={note} onPress={() => openCardPreview(note.id)} />
                  </View>
                </Pressable>
              ))}
            </View>
          ) : (
            <AppText variant="muted">
              {filtersActive
                ? 'No notes match the current search and filters.'
                : 'No notes in this deck yet. Use + on the deck preview to add one.'}
            </AppText>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
