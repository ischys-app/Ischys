# Edit exercises (#178) and favourite exercises (#177)

Date: 2026-12-05. Branch: `feat/exercise-edit-favourites` (from main 39ff416, 4.7.6).
Owner asked for an autonomous run ("do the usual procedure, design first"), so the
product calls below are the builder's (Claude's), recorded so the owner can check them.

## Why

- **#178** — a user moved over from another tracker and imported their history from a
  workout CSV. Every imported exercise was created as a custom exercise with
  `primary_muscle_id = NULL`, so their history is full of "Other" and the muscle map
  is incomplete. There is no way to fix an exercise after creating or importing it.
- **#177** — a user who mixes exercises freely (instead of using routines) wants quick
  access to the exercises they like when adding to a workout.

## Today

- `exercises` row: name, kind, equipment, category_id, primary_muscle_id, how_to_steps,
  is_custom (imports set it to 1), plus `exercise_secondary_muscles`.
- `app/exercise/new.tsx` creates a custom exercise (name, category, equipment, kind,
  primary + secondary muscles via `MusclePickerSheet`, how-to).
- `patchExercise` exists but only takes name / how_to_steps / demo_url.
- `app/exercise/[id].tsx` is the Exercise Detail screen, reached from the library.
- `app/exercise-library.tsx` has category chips ("All" + categories), a "Your lifts"
  section (top by usage) above the A–Z list when there's no search/filter.
- One SQLite file per profile, so anything stored in the DB is per profile for free.

## Goals

1. Edit any **custom** exercise (created in the app or imported): name, category,
   equipment, primary muscle, secondary muscles, how-to.
2. Make the "imported with no muscles" case obvious and one tap to fix.
3. Mark any exercise (catalog or custom) as a favourite; reach favourites quickly in the
   Exercise Library, both when browsing and when adding to a workout.
4. Edits apply everywhere immediately: history, summaries, muscle map, routines, an
   active workout, the Watch (names).
5. Fully localized (en, el, es, ru, zh-Hans) and correct in light and dark mode, on
   iOS and Android.

## Non-goals

- Editing **catalog** exercises. Their names are translated per language and their
  data is curated; editing would fork them. (Users who want a variant can create a
  custom exercise.) Catalog exercises get the star only.
- Deleting exercises (merge duplicates already covers cleanup).
- Favourites on the Watch / Wear OS.
- Reordering favourites (they're A–Z).

## Anti-goals

- Changing the **type** (weighted / bodyweight) of an exercise that already has logged
  sets. It changes what the stored numbers mean (PRs, volume) — so it's locked once
  logged, with a one-line explanation.
- Clutter on library rows. No always-visible star outline on every row.

## Decisions (builder's calls)

### Edit (#178)
- **Entry**: Exercise Detail header gets an **Edit** button, shown only when
  `is_custom`. The edit screen is the New Exercise form, prefilled, titled
  "Edit exercise", primary button "Save". Reuse `app/exercise/new.tsx` (or a shared
  form component) — one form, two modes.
- **Missing-muscles prompt**: when a custom exercise has no primary muscle, Exercise
  Detail shows a small inline card: "No muscles set — add them so this exercise counts
  in your muscle map" with an "Add muscles" action that opens the edit screen.
- **Kind**: editable while the exercise has no completed sets; otherwise shown
  read-only with "Type can't change once you've logged sets".
- **Name**: required, trimmed, non-empty. Duplicate names are allowed (same as create).
- **Repo**: extend `patchExercise` to take category_id, equipment, kind,
  primary_muscle_id, secondary_muscle_ids (replace the set), atomically, and bump
  `updatedAt`. Refuse to patch a non-custom exercise, and refuse a kind change when
  sets exist (defence in depth, not just UI).
- Derived data that depends on kind (records/PR flags) is unaffected because kind can
  only change before any sets exist.

### Favourites (#177)
- **Storage**: new table `favorite_exercises(exercise_id TEXT PK REFERENCES exercises,
  created_at INTEGER)` via a new drizzle migration (0010). A separate table, not a
  column, so catalog re-seeding can never wipe it.
- **Toggle**: a star button in the Exercise Detail header (all exercises). Haptic tick.
- **Library**:
  - A **"Favourites"** chip right after "All" (shown only when there's ≥1 favourite).
    Selecting it filters to favourites (search still applies within it).
  - When browsing "All" with no search, a **"Favourites"** section sits at the top,
    above "Your lifts". An exercise may appear in both sections and in A–Z (same as
    "Your lifts" today).
  - Favourited rows show a small filled star next to the name, everywhere in the list.
  - Long-press on a library row toggles favourite (with haptic + brief toast), as a
    shortcut; the detail-screen star is the discoverable path.
- **Merge duplicates**: the merged exercise is a favourite if any merged one was.
- **Export/backup**: favourites travel with whatever backup mechanism copies the DB;
  if backup is a JSON export, add them to it.

## Designs

Full screens in the owner's Ischys Design project
(https://claude.ai/artifact/PvcgEJysSvZiopDP1bEe83), folder
`project/design_handoff_exercise_edit_favourites/`, before planning:
1. Exercise Detail — custom exercise, with Edit + star (unfavourited and favourited).
2. Exercise Detail — custom exercise with no muscles (the "Add muscles" card).
3. Exercise Detail — catalog exercise (star only, no Edit).
4. Edit Exercise — prefilled form; and the variant with Type locked.
5. Exercise Library — browse mode with Favourites chip, Favourites section, stars.
6. Exercise Library — "Favourites" chip selected; and its empty-search state.
7. Long-press favourite toast on a library row.

## Left to the builder

Exact component split, route naming (`/exercise/new?edit=<id>` vs `/exercise/edit/[id]`),
test layout, and string keys — follow existing conventions.

## Verification

Unit tests for repo logic (patch rules, favourites, merge carry-over, library
sectioning), `tsc --noEmit`, the full test suite, and simulator runs on iOS (and the
Android emulator if available) of every designed state in both themes, compared against
the designs.
