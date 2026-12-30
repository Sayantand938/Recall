import { create } from 'zustand';

import { settingsRepository, type LeechAction } from '@/data/settings-repository';

type SettingsStore = {
  getDesiredRetention: () => Promise<number>;
  setDesiredRetention: (value: number) => Promise<void>;
  getLearningSteps: () => Promise<string>;
  setLearningSteps: (value: string) => Promise<void>;
  getRelearningSteps: () => Promise<string>;
  setRelearningSteps: (value: string) => Promise<void>;
  getMaximumInterval: () => Promise<number>;
  setMaximumInterval: (value: number) => Promise<void>;
  getLeechThreshold: () => Promise<number>;
  setLeechThreshold: (value: number) => Promise<void>;
  getLeechAction: () => Promise<LeechAction>;
  setLeechAction: (action: LeechAction) => Promise<void>;
  getDailyNewLimit: () => Promise<number>;
  setDailyNewLimit: (value: number) => Promise<void>;
  getDailyReviewLimit: () => Promise<number>;
  setDailyReviewLimit: (value: number) => Promise<void>;
  getWeights: () => Promise<number[] | null>;
  setWeights: (weights: number[]) => Promise<void>;
  clearWeights: () => Promise<void>;
};

/** Settings data gateway — screens call these actions, never the
 *  repository directly (optica pattern). Stateless passthrough. */
export const useSettingsStore = create<SettingsStore>(() => ({
  getDesiredRetention: () => settingsRepository.getDesiredRetention(),
  setDesiredRetention: (value) => settingsRepository.setDesiredRetention(value),
  getLearningSteps: () => settingsRepository.getLearningSteps(),
  setLearningSteps: (value) => settingsRepository.setLearningSteps(value),
  getRelearningSteps: () => settingsRepository.getRelearningSteps(),
  setRelearningSteps: (value) => settingsRepository.setRelearningSteps(value),
  getMaximumInterval: () => settingsRepository.getMaximumInterval(),
  setMaximumInterval: (value) => settingsRepository.setMaximumInterval(value),
  getLeechThreshold: () => settingsRepository.getLeechThreshold(),
  setLeechThreshold: (value) => settingsRepository.setLeechThreshold(value),
  getLeechAction: () => settingsRepository.getLeechAction(),
  setLeechAction: (action) => settingsRepository.setLeechAction(action),
  getDailyNewLimit: () => settingsRepository.getDailyNewLimit(),
  setDailyNewLimit: (value) => settingsRepository.setDailyNewLimit(value),
  getDailyReviewLimit: () => settingsRepository.getDailyReviewLimit(),
  setDailyReviewLimit: (value) => settingsRepository.setDailyReviewLimit(value),
  getWeights: () => settingsRepository.getWeights(),
  setWeights: (weights) => settingsRepository.setWeights(weights),
  clearWeights: () => settingsRepository.clearWeights(),
}));
