/**
 * Shared types, constants, and FSRS-6 parameter bounds for the Recall weight
 * optimizer (`fsrs-optimizer.ts`).
 *
 * ## Data contract
 *
 * The app schedules with FSRS-6 (21 weights) through ts-fsrs' legacy `FSRS`
 * class at the default desired retention of 0.9. `OptimizableReview` mirrors
 * a revlog row with these semantics:
 *
 * - `previousDays` — days elapsed since the card's previous review (deltaT).
 * - `scheduledDays` — the interval (in days) scheduled at that previous review.
 *
 * At a desired retention of 0.9, ts-fsrs schedules `interval = round(stability)`
 * (verified against ts-fsrs v6.0.1: `next_interval(S, 0.9) === round(S)`), so
 * `scheduledDays` approximates the card's stability going into this review.
 *
 * `OptimizableReview` carries no `cardId`, so reviews cannot be grouped into
 * per-card histories; `reviewedAt` and `durationMs` are carried for the
 * caller's convenience but are not needed by the optimizer's loss.
 */

/** Minimum number of stored reviews before weight optimization is allowed. */
export const MIN_REVIEWS_FOR_OPTIMIZATION = 10000;

/**
 * One review, stripped to what weight optimization needs. `rating` uses the
 * FSRS scale (1 = Again ... 4 = Easy); intervals are in days; `reviewedAt`
 * is epoch milliseconds.
 */
export type OptimizableReview = {
  rating: number;
  scheduledDays: number;
  previousDays: number;
  reviewedAt: number;
  durationMs: number;
};

/** Outcome of a single `optimizeWeights` run. */
export type OptimizationResult = {
  /** Optimized FSRS-6 weights (21 values, clipped to parameter bounds). */
  weights: number[];
  /** The weights the run started from (`currentWeights` or ts-fsrs defaults). */
  previousWeights: number[];
  /** Total reviews passed in (including rows unusable for the loss). */
  reviewCount: number;
  /** Root mean squared error of recall predictions at the optimized weights. */
  rmse: number;
  /** True when the optimized weights fit the history better than the starting ones. */
  improved: boolean;
};

/** FSRS-6 uses exactly 21 weights (ts-fsrs v6.0.1, legacy `FSRS` class). */
export const FSRS6_WEIGHT_COUNT = 21;

/** Index of the forgetting-curve decay weight in the FSRS-6 weight vector. */
export const DECAY_WEIGHT_INDEX = 20;

/** Desired retention the app schedules at (ts-fsrs default, `new FSRS()`). */
export const DESIRED_RETENTION = 0.9;

/**
 * FSRS-6 parameter bounds, verbatim from `FSRS6ParameterBounds(2, true)` in
 * ts-fsrs v6.0.1. Kept local so this module depends only on ts-fsrs' top-level
 * entry point.
 */
export const FSRS6_WEIGHT_BOUNDS: readonly (readonly [number, number])[] = [
  [0.001, 100], // w0  initial stability (Again)
  [0.001, 100], // w1  initial stability (Hard)
  [0.001, 100], // w2  initial stability (Good)
  [0.001, 100], // w3  initial stability (Easy)
  [1, 10], // w4  initial difficulty offset
  [0.001, 4], // w5  initial difficulty slope
  [0.001, 4], // w6  difficulty update rate
  [0.001, 0.75], // w7  difficulty mean reversion
  [0, 4.5], // w8  recall stability: exp scale
  [0, 0.8], // w9  recall stability: stability power
  [0.001, 3.5], // w10 recall stability: retrievability term
  [0.001, 5], // w11 forget stability: scale
  [0.001, 0.25], // w12 forget stability: difficulty power
  [0.001, 0.9], // w13 forget stability: stability power
  [0, 4], // w14 forget stability: retrievability term
  [0, 1], // w15 Hard penalty
  [1, 6], // w16 Easy bound
  [0, 2], // w17 short-term stability scale
  [0, 2], // w18 short-term stability shift
  [0.01, 0.8], // w19 short-term stability power
  [0.1, 0.8], // w20 forgetting-curve decay
];

/** Maximum coordinate-descent sweeps before the optimizer stops. */
export const MAX_SWEEPS = 100;

/** Minimum loss improvement that counts as a real move during the search. */
export const IMPROVEMENT_EPS = 1e-12;

/** Probabilities are clamped away from 0 and 1 so the log loss stays finite. */
export const PROBABILITY_EPS = 1e-9;
