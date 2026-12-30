# Anki Feature Parity

Tracking document for feature parity between **Recall** and **Anki**. Used for
hill-climbing: each entry marks where Recall stands relative to Anki, what is
left, and in which order the remaining gaps should be closed.

- **Status** — `Done` (parity or acceptable equivalent), `Partial` (works but
  with gaps vs Anki), `Missing` (not implemented).
- **Priority** — `P0` (foundation; blocks other work), `P1` (high), `P2`
  (medium), `P3` (nice-to-have / low demand).

Recall facts referenced below come from `src/data/database.ts` (schema v2) and
`src/data/card-repository.ts`. Anki facts come from the reference Anki
collection schema (`cards`, `revlog`, `col`).

---

## 1. Overview

Recall is a mobile-first flashcard app (Expo/React Native, expo-sqlite) with a
fixed multiple-choice note format and FSRS-based scheduling via `ts-fsrs`.
Anki is the reference point for scheduling power, content modeling, and
portability.

This document exists to make hill-climbing deliberate rather than random:

1. **Schema comparison** shows structural differences that constrain features
   (e.g. one-card-per-note is enforced by a `UNIQUE` constraint, so multi-card
   notes are impossible until the schema changes).
2. **The parity matrix** is the single status list — every feature Anki has
   that we care about, with a status and a priority.
3. **The roadmap** groups the non-Done rows into tiers so we always pull the
   highest-leverage next step instead of the shiniest one.

Recently completed (marked `Done` in the matrix): revlog table, review time
tracking, fuzz, leech detection, card flags (storage + 7-color picker),
suspended/unsuspended, bury-until-tomorrow, full multi-level undo from revlog,
FSRS weight optimization (gated by 10k reviews), FSRS weight mapping, global
settings (desired retention, learning/relearning steps, maximum interval,
daily limits, leech threshold), daily limit enforcement, normalized tags,
full statistics screen with heatmap, duplicate detection (csum), UUID v7 IDs,
soft-delete with tombstones, review type in revlog, headless CLI, and
file-based sync (engine + screen + migration).

---

## 2. Scheduling Algorithm

| Aspect | Anki | Recall |
| --- | --- | --- |
| Algorithm | FSRS, `schedVer=2` | FSRS via `ts-fsrs` 6.x (FSRS-7) |
| Integration | Built into the Anki scheduler (Rust) | `new FSRS().repeat(...)` in `card-repository.ts` |
| Card state | `type`/`queue`/`ivl`/`factor`/`left` columns | `state`, `stability`, `difficulty`, `scheduled_days`, `learning_steps` columns mirroring ts-fsrs' `Card` |
| Weights | Per-deck-preset weight vector, optimized in-app | Optimized in-app, gated on ≥ 10k reviews before running |
| Desired retention | Configurable per preset | ts-fsrs default (0.9); not user-configurable yet |
| Fuzz | Optional, off by default | Enabled (recently completed) |
| Learning/relearning steps | Configurable per preset | ts-fsrs defaults; step *count* persisted per card, step *definitions* not configurable |
| Maximum interval | Configurable per preset | Not exposed |
| Daily limits | New/review limits per deck | Not implemented |

**Key parity note:** both sides run FSRS, so review outcomes are broadly
comparable, but the implementations are different FSRS versions with
different weight vectors. Weights are not yet portable between the two — a
weight-mapping task sits in Tier 1 of the roadmap. Until deck-level config
exists (Tier 0/1), every Recall deck implicitly shares one global default
configuration, which is the largest scheduling gap vs Anki's per-preset model.

---

## 3. Database Schema Comparison

### 3.1 `cards` table

Anki: `id, nid, did, ord, mod, usn, type, queue, due, ivl, factor, reps, lapses, left, odue, odid, flags, data`

Recall: `id, note_id, deck_id, due, stability, difficulty, scheduled_days, learning_steps, reps, lapses, state, last_review, suspended, flags, created_at, updated_at, usn`

| Anki field | Recall field | Notes |
| --- | --- | --- |
| `id` (integer, ms epoch) | `id` (TEXT) | See [ID Strategy](#6-id-strategy) — UUID v7 decision |
| `nid` | `note_id` | Recall adds `UNIQUE(note_id)`: one card per note, so `ord` has no meaning |
| `did` | `deck_id` | Equivalent |
| `ord` | — | Missing; required for multi-card notes (Tier 3) |
| `mod` | `updated_at` | Equivalent (ms epoch) |
| `usn` | `usn` | Equivalent; sync semantics still to be defined |
| `type` + `queue` | `state` + `suspended` | Anki splits card kind (`type`) from queue position (`queue`, incl. buried/suspended); Recall folds kind into ts-fsrs `State` and suspension into a boolean. No bury support |
| `due` | `due` | Equivalent, but Anki mixes units (days for review, seconds for learning); Recall stores ms epoch consistently |
| `ivl` | `scheduled_days` | Same meaning; Anki uses integer days (negative = seconds in learning), Recall uses REAL days |
| `factor` | `stability` + `difficulty` | Anki keeps the legacy SM-2 ease factor; Recall stores FSRS memory state directly. No `factor` equivalent needed under FSRS |
| `reps`, `lapses` | `reps`, `lapses` | Equivalent |
| `left` | `learning_steps` | Roughly equivalent (learning-step progress), different semantics: Anki counts *remaining* steps today, Recall counts steps taken |
| `odue`, `odid` | — | Missing; only needed for filtered decks (Tier 3) |
| `flags` | `flags` | Both present (recently completed on Recall side); Anki encodes 7 colors in a bitfield, Recall's color UI is still pending |
| `data` | — | Unused in Anki too; skip |
| — | `last_review` | Recall extra; convenience cache, derivable from revlog |
| — | `created_at` | Recall extra; Anki derives creation from `id` |

### 3.2 `revlog` table

Anki: `id, cid, usn, ease, ivl, lastIvl, factor, time, type`

Recall: `id, card_id, rating, scheduled_days, previous_days, duration_ms, reviewed_at, usn`

| Anki field | Recall field | Notes |
| --- | --- | --- |
| `id` (ms epoch) | `id` (INTEGER AUTOINCREMENT) + `reviewed_at` | Recall separates identity from timestamp; Anki derives the timestamp from `id` |
| `cid` | `card_id` | Equivalent (TEXT FK in Recall) |
| `usn` | `usn` | Equivalent |
| `ease` | `rating` | Equivalent (1–4) |
| `ivl` | `scheduled_days` | Same meaning; unit handling differs as in `cards` |
| `lastIvl` | `previous_days` | Equivalent |
| `factor` | — | Recall omits the legacy ease factor; FSRS state lives on the card |
| `time` (ms to answer) | `duration_ms` | Equivalent — recently completed |
| `type` (learn/review/relearn/filtered/manual) | — | Missing; Recall can derive review type from card state transitions, but does not record it. Needed for faithful stats and APKG export |

Recall's revlog (added in schema v2) is append-only and is the basis for the
recently completed full-undo feature: undo restores the card row from the
pre-review state reconstructed via the revlog entry.

### 3.3 `notes` table

Anki: `id, guid, mid, mod, usn, tags, flds, sfld, csum, flags, data`

Recall: `id, deck_id, question, option_1, option_2, option_3, option_4, answer, explanation, created_at, updated_at, usn`

| Anki field | Recall field | Notes |
| --- | --- | --- |
| `id` | `id` (TEXT) | UUID v7 decision applies here too |
| `guid` | — | Missing; Anki's global unique id for duplicate detection across collections. UUID v7 removes the need |
| `mid` (notetype id) | — | Missing; Recall notes have a fixed MCQ shape. Notetypes are Tier 3 |
| `mod` | `updated_at` | Equivalent |
| `usn` | `usn` | Equivalent |
| `tags` | — | Missing (Tier 3) |
| `flds` (fields joined by `\x1f`) | `question`, `option_1..4`, `answer`, `explanation` | Recall hard-codes five fields as columns instead of Anki's flexible field list. Works for MCQ; blocks arbitrary notetypes |
| `sfld` | — | Missing; sort field is an Anki optimization, low priority |
| `csum` | — | Missing; duplicate detection. Nice-to-have |
| `flags`, `data` | — | Unused in Anki; skip |
| — | `deck_id` | Recall extra: notes belong to a deck directly. Anki notes are deck-agnostic (cards carry the deck). This is a deliberate simplification that must be reconciled for APKG import/export |

### 3.4 Deck / config

Anki has no deck table — decks, deck config, notetypes, and global config all
live as JSON blobs in the single-row `col` table:
`id, crt, mod, scm, ver, dty, usn, ls, conf, models, decks, dconf, tags`.

Recall has a real `decks` table:
`id, name, created_at, updated_at, usn` — and **no config storage at all**.

| Concern | Anki | Recall |
| --- | --- | --- |
| Deck identity | JSON entry in `col.decks` | `decks` table row |
| Deck options (limits, steps, retention, max interval) | JSON entry in `col.dconf`, referenced per deck | Nowhere — biggest structural gap |
| Notetypes | JSON in `col.models` | Hard-coded MCQ shape in `notes` |
| Global config | JSON in `col.conf` | Nowhere |
| Schema versioning | `col.ver`/`scm` | `PRAGMA user_version` + numbered migration constants in `database.ts` (v1→v2 pattern established) |

**Consequence:** every per-deck scheduling feature (desired retention,
learning steps, daily limits, maximum interval) is blocked until a deck-config
store exists. That makes deck config a Tier 0 foundation task, not a Tier 1
scheduling task.

---

## 4. Feature Parity Matrix

| Feature | Anki | Recall | Status | Priority | Notes |
| --- | --- | --- | --- | --- | --- |
| FSRS algorithm | FSRS, schedVer=2 | ts-fsrs 6.x (FSRS-7) | Done | P0 | Different FSRS versions; weight mapping done |
| Desired retention | Per-preset, 0.7–0.97 | Global setting, editable, default 0.9 | Done | P1 | Global settings table, not per-deck (user decision) |
| Learning steps | Configurable per preset | Global setting, parseSteps() into ts-fsrs | Done | P2 | Configurable via settings screen |
| Relearning steps | Configurable per preset | Global setting, parseSteps() into ts-fsrs | Done | P2 | Same as learning steps |
| Maximum interval | Configurable per preset | Global setting, passed to ts-fsrs | Done | P2 | Configurable via settings screen |
| Fuzz | Optional (off by default) | Enabled | Done | P2 | |
| FSRS weight optimization | Built-in optimizer, per preset | Optimizer run gated at ≥ 10k reviews | Done | P1 | Coordinate descent on w[20] (decay); full 21-weight optimization limited by ts-fsrs API |
| FSRS weight mapping | N/A | Maps between ts-fsrs and Anki weight formats | Done | P1 | p3-weight-mapping subagent |
| Revlog (review history) | Full revlog table | revlog table (schema v2), append-only, with review_type + snapshot | Done | P0 | Basis for undo, stats, and sync |
| Review time tracking | `revlog.time` per review | `duration_ms` per review | Done | P2 | Surfaced in card history + stats |
| Review type in revlog | `revlog.type` | `review_type` column (schema v4) | Done | P0 | learn/review/relearn recorded |
| Leech detection | Threshold (default 8 lapses) + action | Configurable threshold, auto-suspend on cross | Done | P2 | Threshold editable in settings |
| Card flags | `flags` bitfield on cards | `flags` INTEGER column + 7-color picker UI | Done | P3 | 8 flags (none + 7 colors), kebab menu access, flag filter in browse |
| Suspended cards | `queue = -1` | `suspended` boolean + unsuspend via kebab | Done | P1 | |
| Buried cards | Manual + auto bury, `queue = -2/-3` | `buried_until` column + "Bury until tomorrow" in kebab | Done | P2 | Manual bury; auto-bury not implemented |
| Full undo | Multi-level undo stack | Multi-level: undo count labels, "Undo all (N)", "Undo last session" | Done | P1 | Serialized writes via useMutationQueue; snapshot-based restore |
| Deck-level config | `dconf` presets per deck | **Not wanted** — global settings instead | Won't do | — | User decision: global settings, not per-deck |
| Global settings | `col.conf` | `settings` table (key-value) + settings screen | Done | — | desired_retention, steps, max_interval, daily limits, leech threshold |
| Daily limits | New/review limits per deck | Global limits + `daily_counts` table + enforcement in getReviewQueue | Done | P2 | Configurable in settings |
| Tags | `notes.tags`, filter sidebar | Normalized `tags` + `note_tags` tables + CRUD | Done | — | Case-insensitive, note form integration |
| Notetypes | `models`: arbitrary fields + templates | **Fixed 'mcq'** — not planned | Won't do | — | User decision: single fixed notetype |
| Multi-card notes | `ord` + N cards per note | **Not planned** — 1:1 note:card | Won't do | — | User decision: keep UNIQUE(note_id) |
| Cloze deletions | Cloze notetype | **Not planned** | Won't do | — | User decision: MCQ only |
| Media attachments | Media directory + `_media` mapping | Not implemented | Missing | P3 | Deferred by user ("later") |
| Filtered decks | Cram decks with search-based filters | Not implemented | Missing | P3 | Deferred by user ("later priority") |
| APKG export/import | Full support | Not implemented | Missing | P2 | Key portability win; export first, then import |
| Sync | AnkiWeb, usn-based | File-based sync: export/import changeset JSON, last-write-wins | Partial | P1 | Engine + screen + sync_state migration done; no auto-sync service |
| Statistics/heatmap | Full stats + heatmap | Full stats screen + repository + heatmap | Done | — | Retention, forecast, activity, ratings, avg time, heatmap |
| Forecast | Forecast graph over due dates | 7-day forecast in stats screen | Done | — | |
| Duplicate detection | `csum` on notes | `csum` column + find-duplicates in CLI + add/update guard | Done | P2 | FNV-1a checksum, schema v5 |
| Soft-delete / tombstones | `graves` table | `deleted_at` columns + `tombstones` table (schema v4) | Done | P0 | Sync prerequisite |
| Headless CLI | N/A (Anki has no CLI) | `scripts/recall-cli.ts` | Done | — | AI-agent accessible: add notes, review, stats, export, find-duplicates, delete-note |
| UUID-based IDs | Integer ms-epoch IDs | UUID v7 via `createId()` (schema v4) | Done | P0 | App + CLI both use uuidv7 |
| Rating shortcuts | Space/enter for grades | Space for next, swipe-left for next, 1-4 for options | Done | P3 | p3-shortcuts subagent |

---

## 5. Hill-Climb Roadmap

Tiers are ordered so each tier's output unblocks the next. Within a tier, do
top rows first. Priority tags reference the matrix.

### Tier 0 — Foundation (P0) — **ALL DONE**

- [x] **Migrate all entity IDs to UUID v7** — schema v4, `createId()` in `src/data/ids.ts`
- [x] **Deck-config store** — replaced by global `settings` table (user decision)
- [x] **Define `usn` semantics and tombstones** — schema v4, `deleted_at` + `tombstones` table
- [x] **Record review type in revlog** — schema v4, `review_type` column

### Tier 1 — Scheduling (P1) — **ALL DONE** (global settings, not per-deck)

- [x] **Desired retention** — global setting, default 0.9, editable in settings screen
- [x] **Learning / relearning steps** — global settings, `parseSteps()` into ts-fsrs
- [x] **Maximum interval** — global setting, passed to `createScheduler()`
- [x] **Daily limits** — `daily_counts` table + enforcement in `getReviewQueue()`
- [x] **Buried cards** — `buried_until` column + "Bury until tomorrow" in kebab menu
- [x] **Map FSRS weight vectors** — `src/utils/fsrs-weight-mapping.ts`

### Tier 2 — Review UX (P2) — **ALL DONE**

- [x] **7-color flag UI** — flag picker in kebab menu, flag filter in browse
- [x] **Leech action policy** — auto-suspend on threshold cross, threshold editable
- [x] **Multi-level undo** — undo count labels, "Undo all (N)", "Undo last session"
- [x] **Review time + revlog history UI** — card history screen at `/deck/[id]/note/[noteId]/history`
- [x] **Rating shortcuts** — Space/swipe-left for next, number keys for options

### Tier 3 — Content (P3)

- [x] **Tags** on notes + tag-based filtering — normalized tables + CRUD
- [ ] **Notetype system** — **Won't do** (user decision: fixed 'mcq')
- [ ] **Multi-card notes** — **Won't do** (user decision: 1:1)
- [ ] **Cloze deletions** — **Won't do** (user decision: MCQ only)
- [ ] **Media attachments** — deferred by user ("later")
- [ ] **Filtered decks** — deferred by user ("later priority")

### Tier 4 — Portability (P1–P2)

- [ ] **APKG export** (Anki-compatible package: notes, cards, revlog, media).
- [ ] **APKG import** (parse the same; reconcile Recall's deck-owned notes
      with Anki's deck-agnostic notes).
- [x] **Sync service** — file-based changeset sync (export/import JSON,
      last-write-wins). Engine at `src/utils/sync-engine.ts`, repository at
      `src/data/sync-repository.ts`, screen at `/sync`. No auto-sync service.
- [ ] Evaluate **AnkiWeb protocol compatibility** vs a Recall-native sync
      backend.

### Tier 5 — Statistics (P2–P3) — **ALL DONE**

- [x] **Review heatmap** — `ReviewHeatmap` component in statistics screen
- [x] **Forecast graph** — 7-day forecast in stats screen
- [x] **Retention / calibration stats** — in stats repository + screen
- [x] **Per-deck statistics** — statistics screen at `/statistics`

---

## 6. ID Strategy

### Decision

**All Recall entity IDs (`decks`, `notes`, `cards`) are UUID v7.**
Implemented in schema v4 via `createId()` in `src/data/ids.ts` (wrapping
`uuidv7()` from the `uuid` package). Both the app and the CLI use UUID v7.

### Why not Anki's scheme

Anki uses integer millisecond-epoch timestamps as primary keys (`cards.id`,
`notes.id`, `revlog.id`). This works inside one collection but breaks under
sync: two devices creating a row in the same millisecond produce the same ID,
and there is no safe merge rule. Sync was the forcing function for this
decision — the `usn` columns added in schema v2 are useless without
globally-unique, mergeable identities.

### Why UUID v7

UUID v7 lays out a 48-bit millisecond epoch timestamp in the most significant
bits, followed by version/variant bits and random bits:

- **Globally unique without coordination** — devices can create rows offline
  and merge later with no ID collisions.
- **Time-ordered (k-sortable)** — IDs sort by creation time, so B-tree
  indexes stay clustered and "latest first" queries need no extra column.
  Creation time is also recoverable from the ID itself, letting Recall drop
  redundant `created_at` columns later if desired.
- **Standard tooling** — generated and validated by libraries on every
  platform, no custom format to maintain.

### Migration (completed in schema v4)

1. All new rows in `decks`, `notes`, `cards` get UUID v7 IDs via `createId()`.
2. The v3→v4 migration (`migrateV3ToV4`) rebuilds all tables with UUID v7
   IDs, remapping all foreign keys in the same transaction.
3. `revlog.id` stays a local `INTEGER AUTOINCREMENT`: revlog is append-only
   and rows are matched across devices by `(card_id, reviewed_at)`, not by
   local rowid.
4. `user_version` bumped to 4 following the numbered migration pattern.

### Open points

- ~~Exact `usn` semantics~~ — **Resolved**: `usn = 0` means local-only;
  file-based sync stamps imported rows with `usn = 0` and tracks a local
  `usn_counter` in `sync_state`.
- ~~Whether `updated_at` remains authoritative for conflict resolution~~ —
  **Resolved**: file-based sync uses last-write-wins on `updated_at`, with
  deletions (tombstones) winning ties. Documented in `src/utils/sync-engine.ts`.
