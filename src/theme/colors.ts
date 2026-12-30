import tokens from './tokens.json';

/** Runtime view of the single token source (see tokens.json). Use for icon
 *  colors, placeholder colors, and navigation options — never in className. */
export const colors = tokens.colors;
export const radius = tokens.radius;
/** Font family names as registered by useFonts in the root layout.
 *  One file per weight — weight comes from fontFamily, never fontWeight
 *  (custom fonts don't synthesize weights reliably on Android). */
export const fonts = tokens.fontFamily;
/** Anki-style flag colors (semantic indicators, not theme colors).
 *  Keyed by name; map flag numbers to names in the component. */
export const flagColors = tokens.flags;
