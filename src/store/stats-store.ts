import { create } from 'zustand';

import { statsRepository, type StatsSummary } from '@/data/stats-repository';

type StatsStore = {
  getStats: (deckId?: string, now?: Date) => Promise<StatsSummary>;
};

/** Statistics data gateway — screens call these actions, never the
 *  repository directly (optica pattern). Stateless passthrough. */
export const useStatsStore = create<StatsStore>(() => ({
  getStats: (deckId, now) => statsRepository.getStats(deckId, now),
}));
