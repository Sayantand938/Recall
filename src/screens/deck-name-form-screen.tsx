import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';

import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import { LabeledInput } from '@/components/ui/labeled-input';
import { useDeckStore } from '@/store/deck-store';

type DeckNameFormProps = {
  initialName: string;
  submitLabel: string;
  onSave: (name: string) => void | Promise<void>;
};

/** Name prompt form: used for both "add deck" (home FAB) and "rename deck"
 *  (preview kebab). The caller owns whether Back lands after save. */
function DeckNameForm({ initialName, submitLabel, onSave }: DeckNameFormProps) {
  const [name, setName] = useState(initialName);
  const canSave = name.trim().length > 0;

  const handleSave = () => {
    if (!canSave) return;
    void onSave(name.trim());
    router.back();
  };

  return (
    <SafeAreaView className="flex-1 bg-background">
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        className="flex-1">
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerClassName="gap-4 px-5 pb-10 pt-6">
          <LabeledInput
            label="Deck name"
            value={name}
            onChangeText={setName}
            placeholder="Deck name"
            autoFocus
          />
          <AppButton label={submitLabel} variant="primary" disabled={!canSave} onPress={handleSave} />
          <AppButton label="Cancel" onPress={() => router.back()} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** Root-stack modal form. Without `deckId` it creates a deck; with one it
 *  renames that deck. Results travel via the deck store, never route params
 *  beyond the serializable deck id. */
export function DeckNameFormScreen({ deckId }: { deckId?: string }) {
  const addDeck = useDeckStore((state) => state.addDeck);
  const renameDeck = useDeckStore((state) => state.renameDeck);
  const loaded = useDeckStore((state) => state.loaded);
  const deck = useDeckStore((state) =>
    deckId ? state.decks.find((entry) => entry.id === deckId) : undefined,
  );

  if (!deckId) {
    return (
      <DeckNameForm initialName="" submitLabel="Save deck" onSave={(name) => addDeck(name)} />
    );
  }

  if (!loaded) {
    return (
      <SafeAreaView className="flex-1 bg-background px-5 pt-6">
        <AppText variant="muted">Loading stub deck…</AppText>
      </SafeAreaView>
    );
  }

  if (!deck) {
    return (
      <SafeAreaView className="flex-1 bg-background px-5 pt-6">
        <AppText variant="muted">Deck not found.</AppText>
      </SafeAreaView>
    );
  }

  return (
    <DeckNameForm
      key={deck.id}
      initialName={deck.name}
      submitLabel="Save name"
      onSave={(name) => renameDeck(deck.id, name)}
    />
  );
}
