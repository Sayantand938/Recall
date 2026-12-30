import { useCallback, useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Share,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { LabeledInput } from '@/components/ui/labeled-input';
import { PreviewWidget } from '@/components/ui/preview-widget';
import { type SyncState } from '@/data/sync-repository';
import { useSyncStore } from '@/store/sync-store';
import { colors } from '@/theme/colors';
import { parseChangeset, serializeChangeset } from '@/utils/sync-engine';

function formatDateTime(ms: number | null): string {
  if (ms === null || ms <= 0) return 'Never';
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(ms));
}

function truncateId(id: string): string {
  return id.length > 12 ? `${id.slice(0, 8)}…` : id;
}

type ImportResult = { applied: number; conflicts: number };

/** Manual file-based sync screen: export a changeset JSON to share with
 *  another device, import one pasted from another device (merged
 *  last-write-wins), and reset sync state. Route registration and the
 *  sync_state schema migration are handled by the parent agent. */
export function SyncScreen() {
  const [syncState, setSyncState] = useState<SyncState | null>(null);
  const [pendingCount, setPendingCount] = useState<number | null>(null);
  const [loadError, setLoadError] = useState(false);

  const [exporting, setExporting] = useState(false);
  const [exportedJson, setExportedJson] = useState<string | null>(null);
  const [exportedRowCount, setExportedRowCount] = useState(0);
  const [exportError, setExportError] = useState<string | null>(null);

  const [importText, setImportText] = useState('');
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const [resetFlash, setResetFlash] = useState(false);
  const [resetConfirmVisible, setResetConfirmVisible] = useState(false);

  const loadState = useCallback(async (): Promise<{
    state: SyncState;
    pending: number;
  } | null> => {
    try {
      const state = await useSyncStore.getState().getSyncState();
      const changes = await useSyncStore.getState().getChangesSince(state.lastSyncAt ?? 0);
      return { state, pending: changes.length };
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void loadState().then((result) => {
      if (cancelled) return;
      if (result === null) {
        setLoadError(true);
        return;
      }
      setSyncState(result.state);
      setPendingCount(result.pending);
    });
    return () => {
      cancelled = true;
    };
  }, [loadState]);

  const refresh = useCallback(async () => {
    const result = await loadState();
    if (result === null) {
      setLoadError(true);
      return;
    }
    setSyncState(result.state);
    setPendingCount(result.pending);
    setLoadError(false);
  }, [loadState]);

  const handleExport = useCallback(async () => {
    setExporting(true);
    setExportError(null);
    try {
      // sinceUsn = 0 → full export of every syncable row.
      const changeset = await useSyncStore.getState().exportChangeset(0);
      setExportedJson(serializeChangeset(changeset));
      setExportedRowCount(changeset.rows.length);
    } catch (error) {
      setExportError(error instanceof Error ? error.message : 'Export failed.');
    } finally {
      setExporting(false);
    }
  }, []);

  const handleShare = useCallback(async () => {
    if (exportedJson === null) return;
    try {
      await Share.share({ message: exportedJson });
    } catch (error) {
      setExportError(error instanceof Error ? error.message : 'Share failed.');
    }
  }, [exportedJson]);

  const handleImport = useCallback(async () => {
    setImporting(true);
    setImportError(null);
    setImportResult(null);
    try {
      const changeset = parseChangeset(importText);
      const result = await useSyncStore.getState().applyChangeset(changeset);
      await useSyncStore.getState().setLastSyncAt(Date.now());
      setImportResult(result);
      setImportText('');
      await refresh();
    } catch (error) {
      setImportError(error instanceof Error ? error.message : 'Import failed.');
    } finally {
      setImporting(false);
    }
  }, [importText, refresh]);

  const handleReset = useCallback(() => {
    setResetConfirmVisible(true);
  }, []);

  const confirmReset = useCallback(async () => {
    setResetConfirmVisible(false);
    await useSyncStore.getState().resetSyncState();
    setResetFlash(true);
    await refresh();
  }, [refresh]);

  return (
    <SafeAreaView className="flex-1 bg-background">
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        className="flex-1">
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerClassName="gap-4 px-5 pb-10 pt-6">
          <View className="flex-row items-center gap-2">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Go back"
              onPress={() => router.back()}
              className="min-h-11 min-w-11 items-center justify-center rounded-button active:opacity-70">
              <Ionicons name="chevron-back" size={24} color={colors.textPrimary} />
            </Pressable>
            <AppText variant="subtitle">Sync</AppText>
          </View>

          <PreviewWidget title="Sync Status">
            {syncState === null ? (
              <AppText variant="muted">
                {loadError ? 'Could not load sync state.' : 'Loading…'}
              </AppText>
            ) : (
              <View className="gap-1">
                <AppText variant="small">Device ID: {truncateId(syncState.deviceId)}</AppText>
                <AppText variant="small">Last sync: {formatDateTime(syncState.lastSyncAt)}</AppText>
                <AppText variant="small">
                  Pending changes: {pendingCount === null ? '—' : pendingCount}
                </AppText>
              </View>
            )}
          </PreviewWidget>

          <View className="gap-4 rounded-card border border-border bg-surface px-4 py-4">
            <View className="gap-1">
              <AppText variant="label">Export</AppText>
              <AppText variant="small">
                Generate a changeset file with all decks, notes, cards, tags, and settings, then
                share it with another device to merge.
              </AppText>
            </View>

            <AppButton
              label={exporting ? 'Exporting…' : 'Export changeset'}
              variant="primary"
              disabled={exporting}
              onPress={() => {
                void handleExport();
              }}
            />
            {exportError !== null ? <AppText variant="muted">{exportError}</AppText> : null}

            {exportedJson !== null ? (
              <View className="gap-2">
                <AppText variant="label">Changeset JSON ({exportedRowCount} rows)</AppText>
                <View className="rounded-button border border-border bg-surface-elevated px-3 py-2">
                  <AppText variant="muted" selectable numberOfLines={6}>
                    {exportedJson}
                  </AppText>
                </View>
                <AppText variant="muted">
                  The preview is truncated — use Share to send or copy the full JSON.
                </AppText>
                <AppButton
                  label="Share changeset"
                  variant="secondary"
                  onPress={() => {
                    void handleShare();
                  }}
                />
              </View>
            ) : null}
          </View>

          <View className="gap-4 rounded-card border border-border bg-surface px-4 py-4">
            <View className="gap-1">
              <AppText variant="label">Import</AppText>
              <AppText variant="small">
                Paste a changeset JSON from another device. Rows merge last-write-wins by update
                time; deletions win ties.
              </AppText>
            </View>

            <LabeledInput
              label="Changeset JSON"
              value={importText}
              onChangeText={(value) => {
                setImportText(value);
                setImportResult(null);
                setImportError(null);
              }}
              placeholder='{"deviceId":"…","timestamp":0,"usn":1,"rows":[]}'
              multiline
            />

            <AppButton
              label={importing ? 'Importing…' : 'Import changeset'}
              variant="primary"
              disabled={importing || importText.trim().length === 0}
              onPress={() => {
                void handleImport();
              }}
            />
            {importError !== null ? <AppText variant="muted">{importError}</AppText> : null}
            {importResult !== null ? (
              <AppText variant="small">
                Applied {importResult.applied} rows · {importResult.conflicts} conflicts.
              </AppText>
            ) : null}
          </View>

          <View className="gap-4 rounded-card border border-border bg-surface px-4 py-4">
            <View className="gap-1">
              <AppText variant="label">Danger Zone</AppText>
              <AppText variant="small">
                Reset sync state clears the last-sync timestamp, forcing a full re-sync on the next
                export or import. Your decks, notes, and cards are not deleted.
              </AppText>
            </View>

            <AppButton label="Reset sync state" variant="secondary" onPress={handleReset} />
            {resetFlash ? <AppText variant="muted">Sync state reset.</AppText> : null}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <ConfirmDialog
        visible={resetConfirmVisible}
        title="Reset sync state?"
        message="Clears the last-sync timestamp so the next export or import is a full re-sync. Decks, notes, and cards are not deleted."
        confirmLabel="Reset"
        destructive
        onConfirm={() => {
          void confirmReset();
        }}
        onCancel={() => setResetConfirmVisible(false)}
      />
    </SafeAreaView>
  );
}
