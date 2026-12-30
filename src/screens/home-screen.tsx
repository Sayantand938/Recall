import { useCallback, useEffect, useMemo, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';

import { AppFab } from '@/components/ui/app-fab';
import { AppText } from '@/components/ui/app-text';
import { DeckCardView } from '@/components/ui/deck-card';
import { DeckNameBottomSheet } from '@/components/ui/deck-name-bottom-sheet';
import { SearchBar } from '@/components/ui/search-bar';
import { useDeckStore } from '@/store/deck-store';
import { colors } from '@/theme/colors';

export function HomeScreen() {
  const decks = useDeckStore((state) => state.decks);
  const loaded = useDeckStore((state) => state.loaded);
  const load = useDeckStore((state) => state.load);
  const addDeck = useDeckStore((state) => state.addDeck);
  const [query, setQuery] = useState('');
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [newDeckSheetVisible, setNewDeckSheetVisible] = useState(false);

  const reloadDecks = useCallback(() => {
    void load();
  }, [load]);

  useFocusEffect(reloadDecks);

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardVisible(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardVisible(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return needle.length > 0
      ? decks.filter((deck) => deck.name.toLowerCase().includes(needle))
      : decks;
  }, [decks, query]);

  const openDeck = useCallback((id: string) => {
    router.push({ pathname: '/deck/[id]', params: { id } });
  }, []);

  const openNewDeck = useCallback(() => {
    setNewDeckSheetVisible(true);
  }, []);

  const handleCreateDeck = useCallback(
    (name: string) => {
      void addDeck(name);
    },
    [addDeck],
  );

  const closeNewDeckSheet = useCallback(() => {
    setNewDeckSheetVisible(false);
  }, []);

  return (
    <SafeAreaView className="flex-1 bg-background">
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        className="flex-1">
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerClassName="gap-4 px-5 pb-24 pt-6">
          <View className="gap-1">
            <AppText variant="title">Recall</AppText>
            <AppText variant="small">Your flashcard decks</AppText>
          </View>

          <SearchBar value={query} onChangeText={setQuery} placeholder="Search decks" />

          {!loaded ? (
            <AppText variant="muted">Loading decks…</AppText>
          ) : filtered.length > 0 ? (
            filtered.map((deck) => (
              <DeckCardView key={deck.id} deck={deck} onPress={() => openDeck(deck.id)} />
            ))
          ) : (
            <View className="items-center gap-3 py-12">
              <Ionicons
                name={query.trim().length > 0 ? 'search-outline' : 'albums-outline'}
                size={48}
                color={colors.textMuted}
              />
              <AppText variant="small" className="text-center">
                {query.trim().length > 0
                  ? 'No decks match your search.'
                  : 'No decks yet. Tap + to create your first deck.'}
              </AppText>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      {keyboardVisible ? null : <AppFab accessibilityLabel="Add deck" onPress={openNewDeck} />}

      <DeckNameBottomSheet
        visible={newDeckSheetVisible}
        submitLabel="Create deck"
        onSave={handleCreateDeck}
        onClose={closeNewDeckSheet}
      />
    </SafeAreaView>
  );
}
