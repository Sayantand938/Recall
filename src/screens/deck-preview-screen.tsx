import { useCallback, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';

import { AppButton } from '@/components/ui/app-button';
import { AppFab } from '@/components/ui/app-fab';
import { AppText } from '@/components/ui/app-text';
import { ConfirmBottomSheet } from '@/components/ui/confirm-bottom-sheet';
import { DeckNameBottomSheet } from '@/components/ui/deck-name-bottom-sheet';
import { MarkdownText } from '@/components/ui/markdown-text';
import { PreviewWidget } from '@/components/ui/preview-widget';
import { useDeckActivity } from '@/hooks/use-deck-activity';
import { useDeckNotes } from '@/hooks/use-notes';
import { useDeckStore } from '@/store/deck-store';
import { colors } from '@/theme/colors';

const stubButtons = ['Now', 'Due', 'Custom', 'Browse'] as const;

function noop() {}

function formatDateTime(ms: number | null): string {
  if (ms === null) return '—';
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(ms));
}

/** Deck-preview page: kebab menu (Rename / Delete), real-data widgets
 *  (deck counts, latest note, card activity), 4 buttons (Now → new cards,
 *  Due → due cards, Custom stub for later, Browse), and a FAB that opens
 *  the add-note form. */
export function DeckPreviewScreen({ id }: { id: string }) {
  const deck = useDeckStore((state) => state.decks.find((entry) => entry.id === id));
  const loaded = useDeckStore((state) => state.loaded);
  const load = useDeckStore((state) => state.load);
  const deleteDeck = useDeckStore((state) => state.deleteDeck);
  const renameDeck = useDeckStore((state) => state.renameDeck);
  const { notes } = useDeckNotes(id);
  const activity = useDeckActivity(id);
  const [menuOpen, setMenuOpen] = useState(false);
  const [deleteConfirmVisible, setDeleteConfirmVisible] = useState(false);
  const [renameSheetVisible, setRenameSheetVisible] = useState(false);

  const reloadDecks = useCallback(() => {
    void load();
  }, [load]);

  useFocusEffect(reloadDecks);

  const openAddNote = useCallback(() => {
    router.push({ pathname: '/deck/[id]/add-note', params: { id } });
  }, [id]);

  const openBrowse = useCallback(() => {
    router.push({ pathname: '/deck/[id]/browse', params: { id } });
  }, [id]);

  const openNewReview = useCallback(() => {
    router.push({ pathname: '/deck/[id]/review', params: { id, mode: 'new' } });
  }, [id]);

  const openDueReview = useCallback(() => {
    router.push({ pathname: '/deck/[id]/review', params: { id, mode: 'due' } });
  }, [id]);

  const openRename = useCallback(() => {
    setMenuOpen(false);
    setRenameSheetVisible(true);
  }, []);

  const handleRename = useCallback(
    (name: string) => {
      void renameDeck(id, name);
    },
    [renameDeck, id],
  );

  const closeRenameSheet = useCallback(() => {
    setRenameSheetVisible(false);
  }, []);

  const requestDelete = useCallback(() => {
    setMenuOpen(false);
    setDeleteConfirmVisible(true);
  }, []);

  const handleDelete = useCallback(() => {
    setDeleteConfirmVisible(false);
    void deleteDeck(id);
    router.back();
  }, [deleteDeck, id]);

  const cancelDelete = useCallback(() => {
    setDeleteConfirmVisible(false);
  }, []);

  const lastNote = notes.length > 0 ? notes[notes.length - 1] : null;

  return (
    <SafeAreaView className="flex-1 bg-background">
      {menuOpen ? (
        <Pressable
          accessibilityLabel="Close menu"
          onPress={() => setMenuOpen(false)}
          className="absolute inset-0 z-10"
        />
      ) : null}

      <View className="relative z-20 flex-row items-center justify-between px-5 pt-4">
        <AppText variant="label">Deck</AppText>
        {deck ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Deck actions"
            accessibilityState={{ expanded: menuOpen }}
            onPress={() => setMenuOpen((open) => !open)}
            className="min-h-11 min-w-11 items-center justify-center active:opacity-70">
            <Ionicons name="ellipsis-vertical" size={22} color={colors.textPrimary} />
          </Pressable>
        ) : null}
        {menuOpen && deck ? (
          <View className="absolute right-5 top-16 z-30 w-48 gap-1 rounded-card border border-border bg-surface-elevated p-2">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Rename ${deck.name}`}
              onPress={openRename}
              className="min-h-11 flex-row items-center gap-3 rounded-button px-3 active:opacity-70">
              <Ionicons name="create-outline" size={20} color={colors.textPrimary} />
              <AppText variant="body">Rename</AppText>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Delete ${deck.name}`}
              onPress={requestDelete}
              className="min-h-11 flex-row items-center gap-3 rounded-button px-3 active:opacity-70">
              <Ionicons name="trash-outline" size={20} color={colors.textPrimary} />
              <AppText variant="body">Delete</AppText>
            </Pressable>
          </View>
        ) : null}
      </View>

      <ScrollView contentContainerClassName="gap-4 px-5 pb-24 pt-4">
        {!loaded ? (
          <AppText variant="muted">Loading stub deck…</AppText>
        ) : deck ? (
          <>
            <AppText variant="title">{deck.name}</AppText>

            <PreviewWidget title="Deck details">
              <AppText variant="small">{`Total cards: ${deck.total}`}</AppText>
              <AppText variant="small">{`New: ${deck.newCount}`}</AppText>
              <AppText variant="small">{`Due: ${deck.due}`}</AppText>
              <AppText variant="small">{`Notes: ${notes.length}`}</AppText>
            </PreviewWidget>

            <PreviewWidget title="Notes">
              {lastNote ? (
                <>
                  <AppText variant="small">{`${notes.length} note(s) in this deck.`}</AppText>
                  <MarkdownText>{lastNote.question}</MarkdownText>
                  {lastNote.options.map((option, index) =>
                    option.trim().length > 0 ? (
                      <View key={`${lastNote.id}-option-${index}`} className="flex-row gap-2">
                        <AppText variant="small">{`${index + 1}.`}</AppText>
                        <View className="flex-1">
                          <MarkdownText small>{option}</MarkdownText>
                        </View>
                      </View>
                    ) : null,
                  )}
                  <AppText variant="small">{`Answer: ${lastNote.answer}`}</AppText>
                  {lastNote.explanation.trim().length > 0 ? (
                    <MarkdownText small>{lastNote.explanation}</MarkdownText>
                  ) : null}
                </>
              ) : (
                <AppText variant="small">No notes yet — tap + to add one.</AppText>
              )}
            </PreviewWidget>

            <PreviewWidget title="Activity">
              {activity ? (
                <>
                  <AppText variant="small">{`New: ${activity.newCount} · Learning: ${activity.learningCount}`}</AppText>
                  <AppText variant="small">{`Review: ${activity.reviewCount} · Relearning: ${activity.relearningCount}`}</AppText>
                  <AppText variant="small">{`Total reviews: ${activity.totalReps} · Lapses: ${activity.totalLapses}`}</AppText>
                  <AppText variant="small">{`Last reviewed: ${formatDateTime(activity.lastReviewAt)}`}</AppText>
                  <AppText variant="small">{`Next due: ${formatDateTime(activity.nextDueAt)}`}</AppText>
                </>
              ) : (
                <AppText variant="muted">Loading activity…</AppText>
              )}
            </PreviewWidget>

            <View className="flex-row gap-2 pt-2">
              {stubButtons.map((label, index) => (
                <View key={label} className="flex-1">
                  <AppButton
                    label={label}
                    variant={index === 0 ? 'primary' : 'secondary'}
                    onPress={
                      label === 'Now'
                        ? openNewReview
                        : label === 'Due'
                          ? openDueReview
                          : label === 'Browse'
                            ? openBrowse
                            : noop
                    }
                  />
                </View>
              ))}
            </View>
          </>
        ) : (
          <View className="gap-2">
            <AppText variant="subtitle">Deck not found</AppText>
            <AppText variant="small">This stub deck does not exist. Head back and pick another.</AppText>
          </View>
        )}
      </ScrollView>

      {deck ? <AppFab accessibilityLabel="Add note" onPress={openAddNote} /> : null}

      <DeckNameBottomSheet
        visible={renameSheetVisible}
        initialName={deck?.name ?? ''}
        submitLabel="Rename deck"
        onSave={handleRename}
        onClose={closeRenameSheet}
      />

      <ConfirmBottomSheet
        visible={deleteConfirmVisible}
        title="Delete deck?"
        message={deck ? `"${deck.name}" will be removed.` : 'This deck will be removed.'}
        confirmLabel="Delete"
        cancelLabel="Cancel"
        onConfirm={handleDelete}
        onCancel={cancelDelete}
      />
    </SafeAreaView>
  );
}
