import { State } from 'ts-fsrs';

/** One parsed term of an Anki-style search query. All terms are ANDed;
 *  `negated` inverts the term's match (the `-` prefix). */
export type SearchTerm =
  | { type: 'text'; value: string; negated: boolean }
  | { type: 'subject'; value: string; negated: boolean }
  | { type: 'flag'; value: number; negated: boolean }
  | {
      type: 'state';
      value: 'new' | 'due' | 'review' | 'learning' | 'suspended';
      negated: boolean;
    }
  | { type: 'tag'; value: string; negated: boolean };

const STATE_VALUES = ['new', 'due', 'review', 'learning', 'suspended'] as const;

type StateValue = (typeof STATE_VALUES)[number];

function isStateValue(value: string): value is StateValue {
  return (STATE_VALUES as readonly string[]).includes(value);
}

/**
 * Parse a raw Anki-style query string into structured terms.
 *
 * Supported syntax:
 * - Plain words: full-text terms, ANDed (`foo bar` = foo AND bar).
 * - `"quoted phrase"`: a single multi-word text term.
 * - `subject:MATH`, `flag:0`-`flag:7`, `is:new|due|review|learning|suspended`,
 *   `tag:NAME` — field filters; values may be quoted (`tag:"my tag"`).
 * - `-` prefix negates any term (`-subject:MATH`, `-"exact phrase"`).
 *
 * Unrecognized or malformed `key:value` tokens (unknown key, bad flag
 * number, unknown `is:` value, empty value) degrade to plain text terms
 * searching for the literal token, so a typo never silently drops a
 * condition. Keys are case-insensitive; matching semantics live in
 * `matchesSearchTerms`.
 */
export function parseSearchQuery(raw: string): SearchTerm[] {
  const terms: SearchTerm[] = [];
  let i = 0;
  const n = raw.length;

  while (i < n) {
    while (i < n && /\s/.test(raw[i])) i++;
    if (i >= n) break;

    let negated = false;
    if (raw[i] === '-') {
      negated = true;
      i++;
      while (i < n && /\s/.test(raw[i])) i++;
      if (i >= n) break;
    }

    // Read one token: a run of non-whitespace, where quoted sections
    // (including their spaces) stay inside the token. This keeps
    // `subject:"current affairs"` and `"exact phrase"` as single tokens.
    const start = i;
    while (i < n) {
      const char = raw[i];
      if (char === '"') {
        const close = raw.indexOf('"', i + 1);
        i = close === -1 ? n : close + 1;
      } else if (/\s/.test(char)) {
        break;
      } else {
        i++;
      }
    }
    const token = raw.slice(start, i);
    if (token.length === 0) continue;

    const term = termFromToken(token, negated);
    if (term !== null) terms.push(term);
  }

  return terms;
}

/** Convert one raw token (already stripped of any `-` prefix) into a term.
 *  Returns null for tokens that carry no condition (e.g. an empty `""`). */
function termFromToken(token: string, negated: boolean): SearchTerm | null {
  // Quoted phrase: "..." as the whole token.
  if (token.length >= 2 && token.startsWith('"') && token.endsWith('"')) {
    const phrase = token.slice(1, -1).trim();
    return phrase.length > 0 ? { type: 'text', value: phrase, negated } : null;
  }

  const colon = token.indexOf(':');
  if (colon > 0) {
    const key = token.slice(0, colon).toLowerCase();
    let value = token.slice(colon + 1);
    if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
      value = value.slice(1, -1);
    }

    if (value.trim().length > 0) {
      switch (key) {
        case 'subject':
          return { type: 'subject', value: value.trim(), negated };
        case 'tag':
          return { type: 'tag', value: value.trim(), negated };
        case 'flag': {
          const flag = Number(value);
          if (Number.isInteger(flag) && flag >= 0 && flag <= 7) {
            return { type: 'flag', value: flag, negated };
          }
          break;
        }
        case 'is': {
          const state = value.trim().toLowerCase();
          if (isStateValue(state)) {
            return { type: 'state', value: state, negated };
          }
          break;
        }
      }
    }
  }

  // Plain word, or a malformed/unknown key:value token: literal text search.
  return { type: 'text', value: token, negated };
}

/** Minimal note shape the matcher needs — structural, so a `Note` from
 *  the data layer satisfies it without this util importing the data layer. */
export type SearchableNote = {
  subject: string;
  question: string;
  options: readonly string[];
  explanation: string;
};

/** Minimal card shape the matcher needs (`Card` satisfies it). Null when
 *  the note has no card (or card data has not loaded yet). */
export type SearchableCard = {
  state: number;
  due: number;
  suspended: boolean;
  flags: number;
  buriedUntil: number | null;
};

export type SearchMatchContext = {
  note: SearchableNote;
  card: SearchableCard | null;
  /** Tag names attached to the note. */
  tags: readonly string[];
  /** Epoch ms used for `is:due` comparisons. */
  now: number;
};

/** True when the note matches every term (negated terms inverted). */
export function matchesSearchTerms(terms: SearchTerm[], ctx: SearchMatchContext): boolean {
  return terms.every((term) => {
    const matched = matchTerm(term, ctx);
    return term.negated ? !matched : matched;
  });
}

function matchTerm(term: SearchTerm, ctx: SearchMatchContext): boolean {
  switch (term.type) {
    case 'text': {
      const needle = term.value.toLowerCase();
      const haystack = [ctx.note.question, ...ctx.note.options, ctx.note.explanation]
        .join(' ')
        .toLowerCase();
      return haystack.includes(needle);
    }
    case 'subject':
      return ctx.note.subject.toLowerCase() === term.value.toLowerCase();
    case 'flag':
      return (ctx.card?.flags ?? 0) === term.value;
    case 'tag':
      return ctx.tags.some((name) => name.toLowerCase() === term.value.toLowerCase());
    case 'state':
      return matchState(term.value, ctx.card, ctx.now);
  }
}

/** Card-state semantics, mirroring the app's review-queue modes:
 *  - new: never reviewed (FSRS New)
 *  - learning: Learning or Relearning
 *  - review: Review
 *  - due: not new, past its due time, not suspended or buried (actionable now)
 *  - suspended: explicitly suspended
 *  A missing card matches nothing (so `-is:…` still matches it). */
function matchState(value: StateValue, card: SearchableCard | null, now: number): boolean {
  if (value === 'suspended') return card?.suspended ?? false;
  if (card === null) return false;
  switch (value) {
    case 'new':
      return card.state === State.New;
    case 'learning':
      return card.state === State.Learning || card.state === State.Relearning;
    case 'review':
      return card.state === State.Review;
    case 'due':
      return (
        !card.suspended &&
        (card.buriedUntil === null || card.buriedUntil <= now) &&
        card.state !== State.New &&
        card.due <= now
      );
  }
}
