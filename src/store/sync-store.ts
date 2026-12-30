import { create } from 'zustand';

import {
  syncRepository,
  type ChangesetRow,
  type SyncChangeset,
  type SyncState,
} from '@/data/sync-repository';

type SyncStore = {
  getSyncState: () => Promise<SyncState>;
  getChangesSince: (timestamp: number) => Promise<ChangesetRow[]>;
  exportChangeset: (sinceUsn: number) => Promise<SyncChangeset>;
  applyChangeset: (changeset: SyncChangeset) => Promise<{ applied: number; conflicts: number }>;
  setLastSyncAt: (timestamp: number) => Promise<void>;
  resetSyncState: () => Promise<void>;
};

/** Sync data gateway — screens call these actions, never the repository
 *  directly (optica pattern). Stateless passthrough. */
export const useSyncStore = create<SyncStore>(() => ({
  getSyncState: () => syncRepository.getSyncState(),
  getChangesSince: (timestamp) => syncRepository.getChangesSince(timestamp),
  exportChangeset: (sinceUsn) => syncRepository.exportChangeset(sinceUsn),
  applyChangeset: (changeset) => syncRepository.applyChangeset(changeset),
  setLastSyncAt: (timestamp) => syncRepository.setLastSyncAt(timestamp),
  resetSyncState: () => syncRepository.resetSyncState(),
}));
