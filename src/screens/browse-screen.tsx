import { useCallback, useEffect, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';

import { AppText } from '@/components/ui/app-text';
import { FlagIcon, type CardFlag } from '@/components/ui/card-flag-picker';
import { NoteCardView } from '@/components/ui/note-card';
import { SearchBar } from '@/components/ui/search-bar';
import type { Card } from '@/data/card-repository';
import type { Note } from '@/data/notes-repository';
import { SUBJECTS, type Subject } from '@/data/subjects';
import { useDeckNotes } from '@/hooks/use-notes';
import { useDeckStore } from '@/store/deck-store';
import { useNoteStore } from '@/store/note-store';
import { useReviewStore } from '@/store/review-store';
import { matchesSearchTerms, parseSearchQuery } from '@/utils/search-query';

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

/** Debounce ms before a keystroke changes the applied search terms. */
const SEARCH_DEBOUNCE_MS = 300;

/** Card + tag data for the given notes, keyed by note id, reloaded on focus
 *  so flag/state edits made elsewhere show up here. Uses the stores'
 *  getByNoteId()/listTagsByNote() since card IDs are independent UUIDs (not
 *  derived from note IDs). Tags are only fetched when `includeTags` is true
 *  (i.e. the query has a tag: term) to avoid doubling the per-note queries.
 *  `cardsLoaded`/`tagsLoaded` are only false before the first load of that
 *  dimension, so refocus never blanks already-shown data. Local to this
 *  screen because screens may only call hooks/store, and this file is the
 *  one place the search filters live. */
function useNoteSearchData(notes: Note[], includeTags: boolean) {
  const [cardsByNoteId, setCardsByNoteId] = useState<Record<string, Card | null>>({});
  const [tagsByNoteId, setTagsByNoteId] = useState<Record<string, string[]>>({});
  const [cardsLoaded, setCardsLoaded] = useState(false);
  const [tagsLoaded, setTagsLoaded] = useState(false);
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
              const tags = includeTags
                ? (await useNoteStore.getState().listTagsByNote(note.id)).map((tag) => tag.name)
                : [];
              return [note.id, card, tags] as const;
            }),
          );
          if (cancelled) return;
          setCardsByNoteId(Object.fromEntries(entries.map(([id, card]) => [id, card])));
          setCardsLoaded(true);
          if (includeTags) {
            setTagsByNoteId(Object.fromEntries(entries.map(([id, , tags]) => [id, tags])));
            setTagsLoaded(true);
          }
        } catch {
          if (!cancelled) setError('Could not load card data.');
        }
      };
      void load();
      return () => {
        cancelled = true;
      };
    }, [notes, includeTags]),
  );

  return { cardsByNoteId, tagsByNoteId, cardsLoaded, tagsLoaded, error };
}

/** Browse screen for one deck: Anki-style DSL search bar + subject/flag
 *  filter bars + tappable note cards. The search supports plain text,
 *  "quoted phrases", subject:/flag:/is:/tag: terms, -negation, and ANDs
 *  multiple terms (see src/utils/search-query.ts). Tapping a card opens the
 *  read-only card preview; long-pressing a card opens the note preview
 *  (edit/delete) as the secondary action. Notes and card data reload on
 *  focus, so changes elsewhere are reflected here automatically. Filtering
 *  is client-side (deck sizes are small): the subject chip, flag chip, and
 *  parsed search terms all compose with AND. */
export function BrowseScreen({ deckId }: { deckId: string }) {
  const deck = useDeckStore((state) => state.decks.find((entry) => entry.id === deckId));
  const { notes, loading } = useDeckNotes(deckId);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  /** Timestamp for `is:due` comparisons. Kept in state (refreshed by the
   *  debounce timer and on focus) because Date.now() is impure and must
   *  not be called during render. */
  const [now, setNow] = useState(0);
  const [flagFilter, setFlagFilter] = useState<CardFlag | null>(null);
  const [subjectFilter, setSubjectFilter] = useState<Subject | null>(null);

  // Debounce the raw input before parsing/applying, so filtering doesn't
  // re-run (and tag data doesn't refetch) on every keystroke.
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query);
      setNow(Date.now());
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query]);

  // Refresh the `is:due` reference time whenever the screen regains focus.
  useFocusEffect(
    useCallback(() => {
      setNow(Date.now());
    }, []),
  );

  const searchTerms = useMemo(() => parseSearchQuery(debouncedQuery), [debouncedQuery]);
  const hasTagTerm = useMemo(
    () => searchTerms.some((term) => term.type === 'tag'),
    [searchTerms],
  );
  const needsCardData = useMemo(
    () =>
      flagFilter !== null ||
      searchTerms.some((term) => term.type === 'flag' || term.type === 'state'),
    [flagFilter, searchTerms],
  );

  const { cardsByNoteId, tagsByNoteId, cardsLoaded, tagsLoaded, error } = useNoteSearchData(
    notes,
    hasTagTerm,
  );

  const filtered = useMemo(() => {
    return notes.filter((note) => {
      if (subjectFilter !== null && note.subject !== subjectFilter) return false;
      const card = cardsByNoteId[note.id] ?? null;
      if (flagFilter !== null && (card?.flags ?? 0) !== flagFilter) return false;
      if (searchTerms.length === 0) return true;
      return matchesSearchTerms(searchTerms, {
        note,
        card,
        tags: tagsByNoteId[note.id] ?? [],
        now,
      });
    });
  }, [notes, subjectFilter, flagFilter, searchTerms, cardsByNoteId, tagsByNoteId, now]);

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
    debouncedQuery.trim().length > 0 || flagFilter !== null || subjectFilter !== null;
  const listLoading =
    loading || (needsCardData && !cardsLoaded) || (hasTagTerm && !tagsLoaded);

  return (
    <SafeAreaView className="flex-1 bg-background">
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        className="flex-1">
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerClassName="gap-4 px-5 pb-10 pt-6">
          {deck ? <AppText variant="subtitle">{deck.name}</AppText> : null}

          <SearchBar
            value={query}
            onChangeText={setQuery}
            placeholder="Search notes — e.g. subject:MATH is:due"
          />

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

          {error ? <AppText variant="muted">{error}</AppText> : null}

          {filtersActive && !listLoading ? (
            <AppText variant="muted" accessibilityLiveRegion="polite">
              Showing {filtered.length} of {notes.length}{' '}
              {notes.length === 1 ? 'note' : 'notes'}
            </AppText>
          ) : null}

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
