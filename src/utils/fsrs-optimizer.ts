/**
 * FSRS-6 weight optimization for the Recall app — replay-based, all 21 weights.
 *
 * Pure functions only: no database access, no React, no network, and no
 * mutation of the inputs. The caller fetches revlog rows, passes them in,
 * and persists the returned weights wherever it likes. Types, constants, and
 * the FSRS-6 bounds table live in `fsrs-optimizer-types.ts` (re-exported here).
 *
 * ## Method: replay-based log loss over all 21 weights
 *
 * Reviews are grouped by `cardId` into per-card histories, sorted
 * chronologically. For each candidate weight vector:
 *
 *   1. Create a ts-fsrs `FSRS` instance with those weights.
 *   2. For each card, start from `createEmptyCard()` at the first review time.
 *   3. Step through the card's reviews via `f.next(card, reviewedAt, rating)`.
 *   4. Before each review, compute `f.retrievability(card, reviewedAt)` —
 *      the forgetting curve's predicted recall probability.
 *   5. Accumulate binary cross-entropy between the prediction and the
 *      observed outcome (`rating === Again ? 0 : 1`).
 *
 * The total log loss is minimized with gradient-free coordinate descent over
 * all 21 weights, clipped to the FSRS-6 parameter bounds. This mirrors the
 * approach used by rs-fsrs (the Rust reference implementation) and Anki's
 * built-in optimizer.
 *
 * ## Why replay instead of the flat forgetting-curve fit
 *
 * The previous optimizer fit only the decay weight `w[20]` because
 * `OptimizableReview` carried no `cardId` — without per-card grouping, the
 * other 20 weights (initial stability, difficulty dynamics, recall/forget
 * stability terms) are unidentifiable from flat review rows.
 *
 * Replay through the full FSRS-6 state machine makes every weight
 * identifiable: initial stability weights (w0–w3) affect the first review,
 * difficulty weights (w4–w7) affect difficulty evolution, and the
 * recall/forget stability weights (w8–w19) affect interval scheduling at
 * each step. All 21 weights now receive gradient signal.
 *
 * ## Performance
 *
 * Cost is O(cards × reviews-per-card × loss-evaluations × sweeps). Each loss
 * evaluation replays every card's full history through ts-fsrs. For very
 * large histories, callers should subsample cards (not individual reviews —
 * replay needs complete per-card sequences). A typical mobile collection
 * (10k–100k reviews across 1k–10k cards) optimizes in seconds.
 */

import { createEmptyCard, default_w, fsrs, Rating, type Grade } from 'ts-fsrs';

import {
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

/** One card's review history, sorted chronologically. */
type CardHistory = {
  cardId: string;
  reviews: { rating: Grade; reviewedAt: number }[];
};

/**
 * Group flat reviews by cardId and sort each group chronologically.
 * Reviews with invalid ratings (outside Again..Easy) are dropped.
 * Cards with fewer than 2 reviews are dropped — a single review provides
 * no replay signal beyond initial stability.
 */
function groupByCard(reviews: OptimizableReview[]): CardHistory[] {
  const groups = new Map<string, { rating: Grade; reviewedAt: number }[]>();

  for (const review of reviews) {
    if (
      !Number.isFinite(review.rating) ||
      review.rating < Rating.Again ||
      review.rating > Rating.Easy ||
      !Number.isFinite(review.reviewedAt) ||
      review.reviewedAt <= 0
    ) {
      continue;
    }
    const existing = groups.get(review.cardId);
    const entry = { rating: review.rating as Grade, reviewedAt: review.reviewedAt };
    if (existing) {
      existing.push(entry);
    } else {
      groups.set(review.cardId, [entry]);
    }
  }

  const histories: CardHistory[] = [];
  for (const [cardId, cardReviews] of groups) {
    if (cardReviews.length < 2) continue;
    cardReviews.sort((a, b) => a.reviewedAt - b.reviewedAt);
    histories.push({ cardId, reviews: cardReviews });
  }
  return histories;
}

/**
 * Mean binary cross-entropy between predicted retrievability and observed
 * outcomes, computed by replaying every card's history through the FSRS-6
 * state machine with the given weights.
 *
 * For each card: start from an empty card, then at each review step
 * compute the forgetting curve's predicted recall probability BEFORE
 * applying the review, compare with the observed outcome, then advance
 * the card state via `f.next()`.
 */
function meanLogLoss(weights: readonly number[], histories: CardHistory[]): number {
  const f = fsrs({ w: [...weights] });
  let totalLoss = 0;
  let totalReviews = 0;

  for (const history of histories) {
    const firstReview = history.reviews[0];
    let card = createEmptyCard(new Date(firstReview.reviewedAt));

    for (let i = 0; i < history.reviews.length; i++) {
      const review = history.reviews[i];
      const reviewDate = new Date(review.reviewedAt);

      // Predict retrievability BEFORE this review.
      // For the very first review of a new card, retrievability is 0
      // (no memory state yet) — skip the loss term since there's nothing
      // to predict; the initial stability weights are identified by
      // subsequent reviews on the same card.
      if (i > 0) {
        const predicted = clamp(f.retrievability(card, reviewDate), PROBABILITY_EPS, 1 - PROBABILITY_EPS);
        const recalled = review.rating === Rating.Again ? 0 : 1;
        totalLoss += recalled === 1 ? -Math.log(predicted) : -Math.log(1 - predicted);
        totalReviews++;
      }

      // Advance the card state through this review.
      const result = f.next(card, reviewDate, review.rating);
      card = result.card;
    }
  }

  return totalReviews > 0 ? totalLoss / totalReviews : 0;
}

/** Root mean squared error of recall predictions at the given weights. */
function computeRmse(weights: readonly number[], histories: CardHistory[]): number {
  const f = fsrs({ w: [...weights] });
  let totalSquaredError = 0;
  let totalReviews = 0;

  for (const history of histories) {
    const firstReview = history.reviews[0];
    let card = createEmptyCard(new Date(firstReview.reviewedAt));

    for (let i = 0; i < history.reviews.length; i++) {
      const review = history.reviews[i];
      const reviewDate = new Date(review.reviewedAt);

      if (i > 0) {
        const predicted = clamp(f.retrievability(card, reviewDate), PROBABILITY_EPS, 1 - PROBABILITY_EPS);
        const recalled = review.rating === Rating.Again ? 0 : 1;
        const error = predicted - recalled;
        totalSquaredError += error * error;
        totalReviews++;
      }

      const result = f.next(card, reviewDate, review.rating);
      card = result.card;
    }
  }

  return totalReviews > 0 ? Math.sqrt(totalSquaredError / totalReviews) : 0;
}

/**
 * Gradient-free coordinate descent (pattern search) over all 21 weights.
 * Each sweep probes every active coordinate at ± its current step; coordinates
 * that improved grow their step, the others halve it and drop out once the
 * step falls below their minimum. Mutates the internal `weights` copy in place
 * and returns the final loss.
 */
function coordinateDescent(weights: number[], histories: CardHistory[]): number {
  const steps = FSRS6_WEIGHT_BOUNDS.map(([lo, hi]) => (hi - lo) / 4);
  const minSteps = FSRS6_WEIGHT_BOUNDS.map(([lo, hi]) => Math.max((hi - lo) * 1e-4, 1e-9));
  let active = FSRS6_WEIGHT_BOUNDS.map((_, index) => index);
  let currentLoss = meanLogLoss(weights, histories);

  const lossAt = (index: number, value: number): number => {
    const original = weights[index];
    weights[index] = value;
    const loss = meanLogLoss(weights, histories);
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
 * Fit all 21 FSRS-6 weights to review history via replay-based optimization.
 *
 * Reviews are grouped by `cardId` and each card's history is replayed through
 * the FSRS-6 state machine. The log loss between predicted retrievability and
 * observed outcomes is minimized over all 21 weights via coordinate descent.
 *
 * Throws when fewer than {@link MIN_REVIEWS_FOR_OPTIMIZATION} reviews are
 * provided, when `currentWeights` is not a valid 21-weight FSRS-6 vector, or
 * when no card has enough reviews for replay (need ≥2 reviews per card).
 *
 * Pure: inputs are never mutated and nothing outside the returned result is
 * written.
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
  const histories = groupByCard(reviews);
  if (histories.length === 0) {
    throw new Error(
      'optimizeWeights: no usable card histories — need at least 2 reviews per card ' +
        'with valid ratings (Again..Easy) and timestamps.',
    );
  }

  const weights = [...previousWeights];
  const initialLoss = meanLogLoss(weights, histories);
  const finalLoss = coordinateDescent(weights, histories);

  return {
    weights,
    previousWeights,
    reviewCount: reviews.length,
    rmse: computeRmse(weights, histories),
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
