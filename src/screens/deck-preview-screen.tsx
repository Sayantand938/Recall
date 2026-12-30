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
import { ActivityRow, StatCard } from '@/components/ui/detail-parts';
import { MarkdownText } from '@/components/ui/markdown-text';
import { PreviewWidget } from '@/components/ui/preview-widget';
import { useDeckActivity } from '@/hooks/use-deck-activity';
import { useDeckNotes } from '@/hooks/use-notes';
import { useDeckStore } from '@/store/deck-store';
import { colors } from '@/theme/colors';

function formatDateTime(ms: number | null): string {
  if (ms === null) return '—';
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(ms));
}

/** Deck detail screen — borderless elevated design language (same as home
 *  deck cards). Custom header row (back + kebab, headerShown: false in
 *  _layout), hero deck name below, stat card row (Total/New/Due with icons,
 *  Due highlighted when actionable), icon action buttons (Study / Browse),
 *  recent note preview with "View all" link, and an activity section with
 *  icon+label rows. No wireframe borders anywhere — elevation comes from
 *  surface contrast against the OLED background. */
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

  const openStudy = useCallback(() => {
    if (!deck) return;
    const mode = deck.due > 0 ? 'due' : 'new';
    router.push({ pathname: '/deck/[id]/review', params: { id, mode } });
  }, [id, deck]);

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
  const canStudy = deck ? deck.due > 0 || deck.newCount > 0 : false;

  return (
    <SafeAreaView className="flex-1 bg-background">
      {menuOpen ? (
        <Pressable
          accessibilityLabel="Close menu"
          onPress={() => setMenuOpen(false)}
          className="absolute inset-0 z-10"
        />
      ) : null}

      {/* Custom header: back button + kebab menu */}
      <View className="flex-row items-center justify-between px-5 pt-2 pb-2">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => router.back()}
          className="min-h-11 min-w-11 items-center justify-center rounded-button active:bg-surface-high">
          <Ionicons name="chevron-back" size={24} color={colors.textPrimary} />
        </Pressable>
        {deck ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Deck actions"
            accessibilityState={{ expanded: menuOpen }}
            onPress={() => setMenuOpen((open) => !open)}
            className="min-h-11 min-w-11 items-center justify-center rounded-button active:bg-surface-high">
            <Ionicons name="ellipsis-vertical" size={22} color={colors.textPrimary} />
          </Pressable>
        ) : null}
      </View>

      {/* Kebab dropdown — higher elevation (surfaceHigh) to float above
          content cards. Destructive action spatially separated by a
          hairline divider (project is monochrome — no red allowed). */}
      {menuOpen && deck ? (
        <View className="absolute right-5 top-14 z-30 w-48 rounded-widget bg-surface-high p-2">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Rename ${deck.name}`}
            onPress={openRename}
            className="min-h-11 flex-row items-center gap-3 rounded-button px-3 active:bg-surface-elevated">
            <Ionicons name="create-outline" size={20} color={colors.textPrimary} />
            <AppText variant="body">Rename</AppText>
          </Pressable>
          <View className="mx-3 my-1 h-px bg-border" />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Delete ${deck.name}`}
            onPress={requestDelete}
            className="min-h-11 flex-row items-center gap-3 rounded-button px-3 active:bg-surface-elevated">
            <Ionicons name="trash" size={20} color={colors.textPrimary} />
            <AppText variant="body" className="font-semibold">Delete</AppText>
          </Pressable>
        </View>
      ) : null}

      <ScrollView contentContainerClassName="gap-5 px-5 pb-24 pt-2">
        {!loaded ? (
          <AppText variant="muted">Loading deck…</AppText>
        ) : deck ? (
          <>
            {/* Hero: deck name */}
            <AppText variant="title" numberOfLines={2}>
              {deck.name}
            </AppText>

            {/* Stat cards row */}
            <View className="flex-row gap-3">
              <StatCard icon="albums-outline" label="Total" value={deck.total} />
              <StatCard icon="sparkles-outline" label="New" value={deck.newCount} />
              <StatCard icon="time-outline" label="Due" value={deck.due} highlight />
            </View>

            {/* Action buttons */}
            <View className="flex-row gap-3">
              <View className="flex-1">
                <AppButton
                  label={deck.due > 0 ? `Study Due (${deck.due})` : deck.newCount > 0 ? `Learn New (${deck.newCount})` : 'Study'}
                  variant="primary"
                  disabled={!canStudy}
                  onPress={openStudy}
                  icon={<Ionicons name="play" size={16} color={colors.onPrimary} />}
                />
              </View>
              <View className="flex-1">
                <AppButton
                  label="Browse"
                  variant="secondary"
                  onPress={openBrowse}
                  icon={<Ionicons name="list" size={16} color={colors.textPrimary} />}
                />
              </View>
            </View>

            {/* Recent note preview */}
            <PreviewWidget
              title="Recent Note"
              action={
                notes.length > 0 ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="View all notes"
                    onPress={openBrowse}
                    className="flex-row items-center gap-1 rounded-button px-2 py-1 active:bg-surface-high">
                    <AppText variant="small" className="text-text-secondary">
                      View all
                    </AppText>
                    <Ionicons name="chevron-forward" size={14} color={colors.textMuted} />
                  </Pressable>
                ) : undefined
              }>
              {lastNote ? (
                <View className="gap-2">
                  <MarkdownText small>{lastNote.question}</MarkdownText>
                  <View className="flex-row items-center gap-2">
                    <View className="rounded-chip bg-surface-high px-2 py-1">
                      <AppText variant="label">{`Answer ${lastNote.answer}`}</AppText>
                    </View>
                    <AppText variant="muted">{`${notes.length} note${notes.length === 1 ? '' : 's'}`}</AppText>
                  </View>
                </View>
              ) : (
                <View className="items-center gap-2 py-4">
                  <Ionicons name="document-text-outline" size={32} color={colors.textMuted} />
                  <AppText variant="small">No notes yet — tap + to add one.</AppText>
                </View>
              )}
            </PreviewWidget>

            {/* Activity */}
            <PreviewWidget title="Activity">
              {activity ? (
                <View className="gap-3">
                  <ActivityRow
                    icon="stats-chart-outline"
                    label="Reviews"
                    value={`${activity.totalReps} reps · ${activity.totalLapses} lapses`}
                  />
                  <ActivityRow
                    icon="time-outline"
                    label="Last reviewed"
                    value={formatDateTime(activity.lastReviewAt)}
                  />
                  <ActivityRow
                    icon="calendar-outline"
                    label="Next due"
                    value={formatDateTime(activity.nextDueAt)}
                  />
                </View>
              ) : (
                <AppText variant="muted">Loading activity…</AppText>
              )}
            </PreviewWidget>
          </>
        ) : (
          <View className="gap-2">
            <AppText variant="subtitle">Deck not found</AppText>
            <AppText variant="small">This deck does not exist. Head back and pick another.</AppText>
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
