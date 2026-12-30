/**
 * FSRS-6 weight optimization for the Recall app.
 *
 * Pure functions only: no database access, no React, no network, and no
 * mutation of the inputs. The caller fetches revlog rows, passes them in,
 * and persists the returned weights wherever it likes. Types, constants, and
 * the FSRS-6 bounds table live in `fsrs-optimizer-types.ts` (re-exported here).
 *
 * ## Why this module exists
 *
 * ts-fsrs v6.0.1 (the version this app uses) exposes no optimizer: its
 * exports cover scheduling (`FSRS`, `fsrs`, `default_w`, `generatorParameters`)
 * and parameter clipping (`ts-fsrs/models/fsrs-6`), but nothing that fits
 * weights to review history. `optimizeWeights` below implements that fit.
 * ## Method
 *
 * For each usable review, the FSRS-6 forgetting curve predicts the probability
 * of recalling the card:
 *
 *   R = (1 + factor * previousDays / scheduledDays) ^ decay
 *   decay = -w[20],  factor = 0.9 ^ (1 / decay) - 1
 *
 * (mirrors `computeDecayFactor` / `forgetting_curve` in ts-fsrs; R is exactly
 * 0.9 when a card is reviewed exactly when due). The loss is the mean binary
 * cross-entropy ("log loss") between R and the observed outcome
 * (`rating === Again ? 0 : 1`), minimized with gradient-free coordinate
 * descent over the weight vector, clipped to the FSRS-6 parameter bounds.
 * ## Limitation: flat reviews identify only the decay weight
 *
 * Because `OptimizableReview` carries no `cardId`, the log loss above
 * identifies only the decay weight `w[20]`; the other 20 weights pass through
 * unchanged. Full 21-weight optimization (as in rs-fsrs) requires replaying
 * each card's review sequence through the FSRS-6 state machine — add `cardId`
 * and group by card to unlock that.
 *
 * Cost is O(usable reviews x loss evaluations); callers with very large
 * histories may want to subsample (e.g. most recent N rows) before calling.
 */

import { default_w, Rating } from 'ts-fsrs';

import {
  DECAY_WEIGHT_INDEX,
  DESIRED_RETENTION,
  FSRS6_WEIGHT_BOUNDS,
  FSRS6_WEIGHT_COUNT,
  IMPROVEMENT_EPS,
  MAX_SWEEPS,
  MIN_REVIEWS_FOR_OPTIMIZATION,
  PROBABILITY_EPS,
} from './fsrs-optimizer-types';
import type { OptimizableReview, OptimizationResult } from './fsrs-optimizer-types';

export { MIN_REVIEWS_FOR_OPTIMIZATION };
export type { OptimizableReview, OptimizationResult };

/** True when there is enough review history to attempt optimization. */
export function canOptimize(reviewCount: number): boolean {
  return reviewCount >= MIN_REVIEWS_FOR_OPTIMIZATION;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** Returns a new array with every weight clipped into its FSRS-6 bounds. */
function clipWeights(weights: readonly number[]): number[] {
  return FSRS6_WEIGHT_BOUNDS.map(([lo, hi], index) => clamp(weights[index], lo, hi));
}

type PreparedReview = {
  /** Elapsed days / previous interval — the only per-review model input. */
  ratio: number;
  /** 1 when the card was recalled (any rating above Again), else 0. */
  recalled: number;
};

/**
 * Keep only reviews that carry forgetting-curve signal: a valid grade
 * (Again..Easy — manual or invalid grades are dropped), a positive elapsed
 * time, and a positive previous interval. Same-day reviews (previousDays = 0)
 * are dropped because the curve predicts R = 1 for them regardless of weights.
 */
function prepareReviews(reviews: OptimizableReview[]): PreparedReview[] {
  const prepared: PreparedReview[] = [];
  for (const review of reviews) {
    if (
      !Number.isFinite(review.rating) ||
      review.rating < Rating.Again ||
      review.rating > Rating.Easy ||
      !Number.isFinite(review.previousDays) ||
      review.previousDays <= 0 ||
      !Number.isFinite(review.scheduledDays) ||
      review.scheduledDays <= 0
    ) {
      continue;
    }
    prepared.push({
      ratio: review.previousDays / review.scheduledDays,
      recalled: review.rating === Rating.Again ? 0 : 1,
    });
  }
  return prepared;
}

/**
 * Mean binary cross-entropy between the forgetting curve's predicted
 * retrievability and the observed recall outcome, over the prepared reviews.
 */
function meanLogLoss(weights: readonly number[], prepared: PreparedReview[]): number {
  const decay = -weights[DECAY_WEIGHT_INDEX];
  // Mirrors `computeDecayFactor` in ts-fsrs: factor = 0.9 ^ (1 / decay) - 1.
  const factor = Math.exp(Math.log(DESIRED_RETENTION) / decay) - 1;
  let total = 0;
  for (const { ratio, recalled } of prepared) {
    const p = clamp(Math.pow(1 + factor * ratio, decay), PROBABILITY_EPS, 1 - PROBABILITY_EPS);
    total += recalled === 1 ? -Math.log(p) : -Math.log(1 - p);
  }
  return total / prepared.length;
}

/** Root mean squared error of the recall predictions at the given weights. */
function computeRmse(weights: readonly number[], prepared: PreparedReview[]): number {
  const decay = -weights[DECAY_WEIGHT_INDEX];
  const factor = Math.exp(Math.log(DESIRED_RETENTION) / decay) - 1;
  let total = 0;
  for (const { ratio, recalled } of prepared) {
    const p = clamp(Math.pow(1 + factor * ratio, decay), PROBABILITY_EPS, 1 - PROBABILITY_EPS);
    const error = p - recalled;
    total += error * error;
  }
  return Math.sqrt(total / prepared.length);
}

/**
 * Gradient-free coordinate descent (pattern search) over the weight vector.
 * Each sweep probes every active coordinate at ± its current step; coordinates
 * that improved grow their step, the others halve it and drop out once the
 * step falls below their minimum. Mutates the internal `weights` copy in place
 * and returns the final loss.
 */
function coordinateDescent(weights: number[], prepared: PreparedReview[]): number {
  const steps = FSRS6_WEIGHT_BOUNDS.map(([lo, hi]) => (hi - lo) / 4);
  const minSteps = FSRS6_WEIGHT_BOUNDS.map(([lo, hi]) => Math.max((hi - lo) * 1e-4, 1e-9));
  let active = FSRS6_WEIGHT_BOUNDS.map((_, index) => index);
  let currentLoss = meanLogLoss(weights, prepared);

  const lossAt = (index: number, value: number): number => {
    const original = weights[index];
    weights[index] = value;
    const loss = meanLogLoss(weights, prepared);
    weights[index] = original;
    return loss;
  };

  for (let sweep = 0; sweep < MAX_SWEEPS && active.length > 0; sweep++) {
    const nextActive: number[] = [];
    for (const index of active) {
      const [lo, hi] = FSRS6_WEIGHT_BOUNDS[index];
      let moved = false;
      for (const direction of [1, -1]) {
        const candidate = clamp(weights[index] + direction * steps[index], lo, hi);
        if (candidate === weights[index]) continue;
        const candidateLoss = lossAt(index, candidate);
        if (candidateLoss < currentLoss - IMPROVEMENT_EPS) {
          weights[index] = candidate;
          currentLoss = candidateLoss;
          moved = true;
          break;
        }
      }
      if (moved) {
        steps[index] = Math.min(steps[index] * 1.5, (hi - lo) / 2);
        nextActive.push(index);
      } else {
        steps[index] /= 2;
        if (steps[index] >= minSteps[index]) nextActive.push(index);
      }
    }
    active = nextActive;
  }
  return currentLoss;
}

/**
 * Fit FSRS-6 weights to review history. Throws when fewer than
 * {@link MIN_REVIEWS_FOR_OPTIMIZATION} reviews are provided, when
 * `currentWeights` is not a valid 21-weight FSRS-6 vector, or when no review
 * carries forgetting-curve signal. Pure: inputs are never mutated and nothing
 * outside the returned result is written.
 */
export async function optimizeWeights(
  reviews: OptimizableReview[],
  currentWeights?: number[],
): Promise<OptimizationResult> {
  if (reviews.length < MIN_REVIEWS_FOR_OPTIMIZATION) {
    throw new Error(
      `optimizeWeights needs at least ${MIN_REVIEWS_FOR_OPTIMIZATION} reviews ` +
        `(got ${reviews.length}); collect more history before optimizing.`,
    );
  }
  if (
    currentWeights !== undefined &&
    (!Array.isArray(currentWeights) ||
      currentWeights.length !== FSRS6_WEIGHT_COUNT ||
      currentWeights.some((w) => !Number.isFinite(w)))
  ) {
    throw new Error(
      `optimizeWeights: currentWeights must be an array of ${FSRS6_WEIGHT_COUNT} finite numbers (FSRS-6).`,
    );
  }

  const previousWeights = clipWeights(currentWeights ?? default_w);
  const prepared = prepareReviews(reviews);
  if (prepared.length === 0) {
    throw new Error(
      'optimizeWeights: no usable reviews — need previousDays > 0, scheduledDays > 0 ' +
        'and a rating of Again..Easy (1-4).',
    );
  }

  const weights = [...previousWeights];
  const initialLoss = meanLogLoss(weights, prepared);
  const finalLoss = coordinateDescent(weights, prepared);

  return {
    weights,
    previousWeights,
    reviewCount: reviews.length,
    rmse: computeRmse(weights, prepared),
    improved: finalLoss < initialLoss - IMPROVEMENT_EPS,
  };
}

/**
 * Estimated actual retention: the share of reviews that were not rated Again.
 * Returns a fraction in [0, 1] on the same scale as ts-fsrs' `request_retention`
 * (0.9 = 90%), so the result can be passed straight to the scheduler.
 * Returns 0 when there is no review history.
 */
export function getOptimalRetention(reviews: OptimizableReview[]): number {
  if (reviews.length === 0) return 0;
  let retained = 0;
  for (const review of reviews) {
    if (review.rating !== Rating.Again) retained++;
  }
  return retained / reviews.length;
}
