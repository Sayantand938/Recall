import { useCallback, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';

import { AppText } from '@/components/ui/app-text';
import { NoteCardView } from '@/components/ui/note-card';
import { SearchBar } from '@/components/ui/search-bar';
import { useDeckNotes } from '@/hooks/use-notes';
import { useDeckStore } from '@/store/deck-store';

/** Browse screen for one deck: search bar + tappable note cards.
 *  Tapping a card opens the note preview. Notes reload on focus, so
 *  add/edit/delete elsewhere is reflected here automatically. */
export function BrowseScreen({ deckId }: { deckId: string }) {
  const deck = useDeckStore((state) => state.decks.find((entry) => entry.id === deckId));
  const { notes, loading } = useDeckNotes(deckId);
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (needle.length === 0) return notes;
    return notes.filter((note) =>
      [note.question, ...note.options, note.explanation, String(note.answer)]
        .join(' ')
        .toLowerCase()
        .includes(needle),
    );
  }, [notes, query]);

  const openNote = useCallback(
    (noteId: string) => {
      router.push({ pathname: '/deck/[id]/note/[noteId]', params: { id: deckId, noteId } });
    },
    [deckId],
  );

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

          {loading ? (
            <AppText variant="muted">Loading notes…</AppText>
          ) : filtered.length > 0 ? (
            <View className="gap-4">
              {filtered.map((note) => (
                <NoteCardView key={note.id} note={note} onPress={() => openNote(note.id)} />
              ))}
            </View>
          ) : (
            <AppText variant="muted">
              {query.trim().length > 0
                ? 'No notes match your search.'
                : 'No notes in this deck yet. Use + on the deck preview to add one.'}
            </AppText>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
