# Recall — design language

Dark-only companion design. Read this and `src/theme/tokens.json` before
creating or changing UI.

## Theme

- **OLED black background** (`background: #000000`) — the app never renders
  a light theme; `userInterfaceStyle` is `dark` in `app.json`.
- **Gray/white only.** Surfaces step up in gray (`surface` → 
  `surfaceElevated`), borders are `border`, text steps
  `textPrimary` (white) → `textSecondary` → `textMuted`. Primary actions are
  white-on-black (`primary` / `onPrimary`).
- No other hues. Accent colors need a token added to `tokens.json` first.

## Tokens (single source of truth)

`src/theme/tokens.json` feeds both consumers, which can never drift:

- `tailwind.config.js` — build-time classes (`bg-background`, `text-text-muted`…).
- `src/theme/colors.ts` — typed runtime re-export for icon/placeholder
  colors and navigation options.

Raw hex is banned in components, including arbitrary values
(`bg-[#101010]` is wrong; `bg-surface` is correct).

## Shape & components

- Radii: `rounded-card` / `rounded-widget` (16), `rounded-button` (12),
  `rounded-chip` (pill) — all from tokens.
- Project-owned primitives live in `src/components/ui/` with
  `variant`/`size`-style props (`AppText`, `AppButton`, `AppFab`, `SearchBar`,
  `DeckCardView`, `PreviewWidget`, `LabeledInput`). No pre-styled UI kits.
- Pressed feedback via `active:` classes — never function-valued `style`
  props alongside `className`. Shadows/gradients are plain-style/native
  concerns, not classes (see dev-dna `docs/ui-styling.md` §5).
- Minimum 44pt touch targets (`min-h-11`).
