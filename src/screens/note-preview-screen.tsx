import { useCallback, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';

import { AppText } from '@/components/ui/app-text';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { MarkdownText } from '@/components/ui/markdown-text';
import { PreviewWidget } from '@/components/ui/preview-widget';
import { useNoteStore } from '@/store/note-store';
import { useNote } from '@/hooks/use-notes';
import { colors } from '@/theme/colors';

/** Note preview: rendered Question / Options / Answer / Explanation, with
 *  a top-right kebab menu (Edit / Delete). Edit reuses the shared note
 *  form in edit mode; Delete confirms, removes, and goes back to Browse. */
export function NotePreviewScreen({ deckId, noteId }: { deckId: string; noteId: string }) {
  const { note, loading } = useNote(noteId);
  const [menuOpen, setMenuOpen] = useState(false);
  const [deleteConfirmVisible, setDeleteConfirmVisible] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const openEdit = useCallback(() => {
    setMenuOpen(false);
    router.push({ pathname: '/deck/[id]/edit-note', params: { id: deckId, noteId } });
  }, [deckId, noteId]);

  const requestDelete = useCallback(() => {
    setMenuOpen(false);
    setDeleteConfirmVisible(true);
  }, []);

  const handleDelete = useCallback(async () => {
    setDeleteConfirmVisible(false);
    setDeleteError(null);
    try {
      await useNoteStore.getState().remove(noteId);
      router.back();
    } catch {
      setDeleteError('Could not delete the note. Please try again.');
    }
  }, [noteId]);

  const cancelDelete = useCallback(() => {
    setDeleteConfirmVisible(false);
  }, []);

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
        <AppText variant="label">Note</AppText>
        {note ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Note actions"
            accessibilityState={{ expanded: menuOpen }}
            onPress={() => setMenuOpen((open) => !open)}
            className="min-h-11 min-w-11 items-center justify-center active:opacity-70">
            <Ionicons name="ellipsis-vertical" size={22} color={colors.textPrimary} />
          </Pressable>
        ) : null}
        {menuOpen && note ? (
          <View className="absolute right-5 top-16 z-30 w-48 gap-1 rounded-card border border-border bg-surface-elevated p-2">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Edit note"
              onPress={openEdit}
              className="min-h-11 flex-row items-center gap-3 rounded-button px-3 active:opacity-70">
              <Ionicons name="create-outline" size={20} color={colors.textPrimary} />
              <AppText variant="body">Edit</AppText>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Delete note"
              onPress={requestDelete}
              className="min-h-11 flex-row items-center gap-3 rounded-button px-3 active:opacity-70">
              <Ionicons name="trash-outline" size={20} color={colors.textPrimary} />
              <AppText variant="body">Delete</AppText>
            </Pressable>
          </View>
        ) : null}
      </View>

      {deleteError ? (
        <AppText variant="muted" className="px-5 pt-2">
          {deleteError}
        </AppText>
      ) : null}

      <ScrollView contentContainerClassName="gap-4 px-5 pb-10 pt-4">
        {loading ? (
          <AppText variant="muted">Loading stub note…</AppText>
        ) : note ? (
          <>
            <View className="self-start rounded-chip border border-border px-2 py-0.5">
              <AppText variant="label">{note.subject}</AppText>
            </View>

            <PreviewWidget title="Question">
              <MarkdownText>{note.question}</MarkdownText>
            </PreviewWidget>

            <PreviewWidget title="Options">
              {note.options.map((option, index) => {
                const isAnswer = index + 1 === note.answer;
                return (
                  <View key={`${note.id}-option-${index}`} className="flex-row items-start gap-2">
                    <AppText variant="small">{`${index + 1}.`}</AppText>
                    <View className="flex-1">
                      <MarkdownText small>
                        {option.trim().length > 0 ? option : '—'}
                      </MarkdownText>
                    </View>
                    {isAnswer ? (
                      <Ionicons name="checkmark-circle" size={18} color={colors.textPrimary} />
                    ) : null}
                  </View>
                );
              })}
              <AppText variant="muted">{`Correct option: ${note.answer}`}</AppText>
            </PreviewWidget>

            <PreviewWidget title="Explanation">
              {note.explanation.trim().length > 0 ? (
                <MarkdownText small>{note.explanation}</MarkdownText>
              ) : (
                <AppText variant="small">No explanation.</AppText>
              )}
            </PreviewWidget>
          </>
        ) : (
          <View className="gap-2">
            <AppText variant="subtitle">Note not found</AppText>
            <AppText variant="small">This stub note does not exist. Head back and pick another.</AppText>
          </View>
        )}
      </ScrollView>

      <ConfirmDialog
        visible={deleteConfirmVisible}
        title="Delete note?"
        message="This note will be removed."
        confirmLabel="Delete"
        cancelLabel="Cancel"
        destructive
        onConfirm={handleDelete}
        onCancel={cancelDelete}
      />
    </SafeAreaView>
  );
}
