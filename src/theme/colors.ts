import tokens from './tokens.json';

/** Runtime view of the single token source (see tokens.json). Use for icon
 *  colors, placeholder colors, and navigation options — never in className. */
export const colors = tokens.colors;
export const radius = tokens.radius;
/** Anki-style flag colors (semantic indicators, not theme colors).
 *  Keyed by name; map flag numbers to names in the component. */
export const flagColors = tokens.flags;
