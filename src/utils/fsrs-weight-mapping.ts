/**
 * FSRS-6 weight vector mapping between ts-fsrs (Recall) and Anki.
 *
 * Pure functions only: no database access, no React, no network, and no
 * mutation of the inputs. Use this to move optimized weights produced by
 * `fsrs-optimizer.ts` into Anki (and back) without hand-editing JSON.
 *
 * ## Format contract
 *
 * Both ecosystems implement FSRS-6 with the same 21-weight vector
 * (w[0]..w[20], decay = w[20]), so the mapping is a straight serialization —
 * no reordering or rescaling is needed. The only difference is the container:
 *
 * - ts-fsrs passes the weights as a plain `number[]` (see `default_w`).
 * - Anki stores them in the deck config as a JSON object:
 *     { "w": [w0, ..., w20], "fsrsVersion": 6 }
 *
 * `weightsFromAnkiFormat` also accepts a bare JSON array (`[w0, ...]`) for
 * hand-pasted vectors, and rejects vectors with a different weight count —
 * older Anki FSRS versions used 17 (FSRS-4.5) or 19 (FSRS-5) weights, which
 * are NOT compatible with FSRS-6 and must be re-optimized, not padded.
 *
 * ## Validation ranges
 *
 * Per-weight bounds mirror `FSRS6ParameterBounds(2, true)` in ts-fsrs v6.0.1
 * (the same table `fsrs-optimizer.ts` clips against). The decay weight
 * w[20] is validated against the tighter 0.1–0.5 window Anki's optimizer
 * emits; ts-fsrs itself clips decay to [0.1, 0.8], so a value in (0.5, 0.8]
 * still schedules correctly in Recall but is flagged here as suspicious for
 * interchange.
 */

import { default_w } from 'ts-fsrs';

/** FSRS-6 weight count in ts-fsrs v6.x (w[0]..w[20]). */
export const TS_FSRS_WEIGHT_COUNT = 21;

/** FSRS-6 weight count in Anki (schedVer=2); identical vector layout. */
export const ANKI_FSRS_WEIGHT_COUNT = 21;

/** Index of the forgetting-curve decay weight in the FSRS-6 weight vector. */
const DECAY_WEIGHT_INDEX = 20;

/** FSRS version tag written into the Anki JSON container. */
const FSRS_VERSION = 6;

/** Accepted decay (w[20]) window for interchange; see module header. */
const DECAY_MIN = 0.1;
const DECAY_MAX = 0.5;

/**
 * A weight vector tagged with its source format version and extracted decay.
 * `decay` is always `weights[20]`; it is carried separately because both
 * ecosystems treat it as the headline forgetting-curve parameter.
 */
export type FsrsWeights = {
  weights: number[];
  version: string;
  decay: number;
};

/** One differing position between two weight vectors, from `weightsDiff`. */
export type WeightDiff = {
  index: number;
  a: number;
  b: number;
  /** `b - a`: positive when `b` is larger. */
  delta: number;
};

/** Result of `validateWeights`: `valid` is true exactly when `errors` is empty. */
export type WeightValidation = {
  valid: boolean;
  errors: string[];
};

/**
 * FSRS-6 parameter bounds, verbatim from `FSRS6ParameterBounds(2, true)` in
 * ts-fsrs v6.0.1. Kept local (as in `fsrs-optimizer.ts`) so this module
 * depends only on ts-fsrs' top-level entry point.
 */
const FSRS6_WEIGHT_BOUNDS: readonly (readonly [number, number])[] = [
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
  [0.1, 0.8], // w20 forgetting-curve decay (ts-fsrs clip range)
];

/** Indices whose lower bound is strictly positive (stability-style weights). */
const POSITIVE_WEIGHT_INDICES = new Set([0, 1, 2, 3, 4, 5, 6, 7, 10, 11, 12, 13, 16, 19, 20]);

/**
 * Validate an FSRS-6 weight vector. Checks, in order: array shape and weight
 * count, finiteness (rejects NaN/Infinity), per-weight parameter bounds
 * (which catches negative stability weights), and the tighter decay window
 * (w[20] in 0.1–0.5). Returns every problem found, not just the first.
 */
export function validateWeights(weights: number[]): WeightValidation {
  const errors: string[] = [];

  if (!Array.isArray(weights)) {
    return { valid: false, errors: ['weights must be an array of numbers'] };
  }
  if (weights.length !== TS_FSRS_WEIGHT_COUNT) {
    errors.push(
      `expected ${TS_FSRS_WEIGHT_COUNT} weights (FSRS-6), got ${weights.length}` +
        (weights.length === 17 || weights.length === 19
          ? ' — older FSRS-4.5/5 vectors are not compatible; re-optimize instead of padding'
          : ''),
    );
  }

  const limit = Math.min(weights.length, TS_FSRS_WEIGHT_COUNT);
  for (let i = 0; i < limit; i++) {
    const w = weights[i];
    if (typeof w !== 'number' || !Number.isFinite(w)) {
      errors.push(`w[${i}] is not a finite number: ${String(w)}`);
      continue;
    }
    const [lo, hi] = FSRS6_WEIGHT_BOUNDS[i];
    if (w < lo || w > hi) {
      errors.push(`w[${i}] = ${w} is outside the FSRS-6 bounds [${lo}, ${hi}]`);
    } else if (w <= 0 && POSITIVE_WEIGHT_INDICES.has(i)) {
      errors.push(`w[${i}] = ${w} must be positive (stability/difficulty weight)`);
    }
  }

  const decay = weights[DECAY_WEIGHT_INDEX];
  if (typeof decay === 'number' && Number.isFinite(decay)) {
    if (decay < DECAY_MIN || decay > DECAY_MAX) {
      errors.push(
        `decay w[${DECAY_WEIGHT_INDEX}] = ${decay} is outside the interchange window ` +
          `[${DECAY_MIN}, ${DECAY_MAX}] (ts-fsrs clips to [0.1, 0.8])`,
      );
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Serialize a ts-fsrs weight vector to Anki's deck-config JSON format:
 * `{ "w": [...], "fsrsVersion": 6 }`. Throws when the vector fails
 * `validateWeights`, so an invalid vector never reaches Anki silently.
 */
export function weightsToAnkiFormat(weights: number[]): string {
  const { valid, errors } = validateWeights(weights);
  if (!valid) {
    throw new Error(`weightsToAnkiFormat: invalid weights:\n- ${errors.join('\n- ')}`);
  }
  return JSON.stringify({ w: [...weights], fsrsVersion: FSRS_VERSION });
}

/**
 * Parse Anki's deck-config JSON back into a ts-fsrs weight vector. Accepts
 * the object form `{ "w": [...], "fsrsVersion": 6 }` (extra keys ignored)
 * and a bare JSON array. Throws on malformed JSON, a missing/non-array `w`,
 * a wrong weight count, or any value failing `validateWeights`.
 */
export function weightsFromAnkiFormat(json: string): number[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error('weightsFromAnkiFormat: input is not valid JSON');
  }

  const candidate = Array.isArray(parsed)
    ? parsed
    : typeof parsed === 'object' && parsed !== null && 'w' in parsed
      ? (parsed as { w: unknown }).w
      : undefined;

  if (!Array.isArray(candidate)) {
    throw new Error(
      'weightsFromAnkiFormat: expected a JSON array or an object with a "w" array',
    );
  }
  if (candidate.some((w) => typeof w !== 'number')) {
    throw new Error('weightsFromAnkiFormat: every weight must be a JSON number');
  }

  const weights = candidate as number[];
  const { valid, errors } = validateWeights(weights);
  if (!valid) {
    throw new Error(`weightsFromAnkiFormat: invalid weights:\n- ${errors.join('\n- ')}`);
  }
  return [...weights];
}

/**
 * Return a fresh copy of ts-fsrs' `default_w` (FSRS-6 defaults). A copy is
 * returned because ts-fsrs freezes the exported array; callers can mutate
 * the result freely.
 */
export function getDefaultWeights(): number[] {
  return [...default_w];
}

/**
 * Wrap a weight vector with its version tag and extracted decay for display
 * or logging. Throws when the vector fails `validateWeights`.
 */
export function describeWeights(weights: number[], version: string): FsrsWeights {
  const { valid, errors } = validateWeights(weights);
  if (!valid) {
    throw new Error(`describeWeights: invalid weights:\n- ${errors.join('\n- ')}`);
  }
  return { weights: [...weights], version, decay: weights[DECAY_WEIGHT_INDEX] };
}

/**
 * Compare two weight vectors position by position and return one entry per
 * differing index, sorted ascending. Vectors of different lengths are
 * compared over their common prefix; extra trailing entries are reported
 * with `undefined` on the shorter side. Comparison is exact — pass rounded
 * values if you want tolerance-based diffs.
 */
export function weightsDiff(a: number[], b: number[]): WeightDiff[] {
  const diffs: WeightDiff[] = [];
  const length = Math.max(a.length, b.length);
  for (let i = 0; i < length; i++) {
    const va = a[i];
    const vb = b[i];
    if (va === vb) continue;
    diffs.push({
      index: i,
      a: va,
      b: vb,
      delta: typeof va === 'number' && typeof vb === 'number' ? vb - va : NaN,
    });
  }
  return diffs;
}
