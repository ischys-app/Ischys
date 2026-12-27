# Muscle Map v2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the muscle map's primitive figure with the new anatomical art, in a male and a female figure chosen per profile.

**Architecture:** `tools/muscle-map/out/{male,female}/bodymap.json` (already generated) are turned by a Node script into a generated TypeScript module. `BodyMap` draws a figure from that module: outline, then one half of the shapes twice, the second mirrored. The figure is a per-profile setting, changed from a sheet on the Muscles screen.

**Tech Stack:** React Native + Expo SDK 57, react-native-svg, drizzle (SQLite), `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-27-muscle-map-v2-design.md`. Visual values: the Design project, `project/design_handoff_muscle_map_v2/` (README + MMV pages). The HTML wins over this plan for any visual value.

## Global Constraints

- All commands run from `frontend/`. Tests: `npm test`. Types: `npm run typecheck`.
- Read https://docs.expo.dev/versions/v57.0.0/ before using any Expo API.
- No change to `src/domain/muscleMap.ts`: regions, counting, thresholds and the neglect rule stay as they are.
- Colours are existing tokens only (`color.surface2`, `surface3`, `text1..3`, `warning`, `accent`), read through `themed()` so light mode follows.
- viewBox is `0 0 100 212`. Mirror transform is `translate(100,0) scale(-1,1)`.
- Never name another app anywhere (code, comments, commits, strings).
- Commit messages: conventional style, no AI attribution or co-author lines.
- UI screens (Tasks 4 and 5) are built with the `ischys-design-handoff` skill against the MMV pages.

## Review Focus

1. A profile with no saved figure (every existing install) shows the male figure, on both the Muscles screen and the Profile card. → Task 2 test.
2. A region present in `MUSCLE_REGIONS` but with no shape in a figure would be untappable and invisible. → Task 1 test.
3. Tapping a small shape (forearm, side delt) at 150 pt must open that region's sheet; the mirrored half must be tappable too. → Task 3 note, device check in Task 6.
4. Switching profile while the Muscles screen or Profile tab is mounted must show the new profile's figure. → Task 5 step, device check in Task 6.
5. The generated module must not drift from the JSON: a hand edit or a stale file should fail a test. → Task 1 test.

---

### Task 1: Generated art module

**Files:**
- Create: `frontend/scripts/build-body-map.mjs`
- Create: `frontend/src/data/bodyMap.generated.ts` (output of the script; committed)
- Create: `frontend/src/data/bodyMapArt.test.ts`
- Modify: `frontend/src/data/bodyMap.ts` (replace the primitives; keep the licence comment, reworded for the new art)

**Interfaces:**
- Produces, from `src/data/bodyMap.ts`:
  ```ts
  export type Figure = 'male' | 'female';
  export const FIGURES: readonly Figure[];            // ['male', 'female']
  export const BODY_VIEWBOX: { width: 100; height: 212 };
  export type BodyShape = { m: string; name: string; d: string };   // m = region key
  export type BodySide = { outline: string; shapes: BodyShape[] };  // one half; mirror for the other
  export const BODY_ART: Record<Figure, { front: BodySide; back: BodySide }>;
  ```
  `bodyMap.ts` re-exports `BODY_ART` from `bodyMap.generated.ts` and owns the types.

- [ ] **Step 1: Write the failing test** `src/data/bodyMapArt.test.ts`:
  - `every region has a shape on some side of each figure`: for each figure, the set of `m` over front+back equals the set of `MUSCLE_REGIONS` (import from `../domain/muscleMap.ts`).
  - `both figures carry the same shape names per side`: sorted `name` lists equal, 22 per side.
  - `every path is well formed`: each `d` and `outline` matches `/^M[\d\s.,MLCZ-]+Z$/i`.
  - `the generated module matches the tool output`: import `buildBodyMapSource` from `../../scripts/build-body-map.mjs` and assert it equals the text of `bodyMap.generated.ts`.
- [ ] **Step 2:** `npm test` → fails (module missing).
- [ ] **Step 3: Implement `scripts/build-body-map.mjs`**: `export function buildBodyMapSource(): string` reads `../tools/muscle-map/out/{male,female}/bodymap.json` (`views.front|back.{outline, shapes:[{region,name,d}]}`), maps `region → m`, and returns the TS source with a "generated, do not edit; run `node scripts/build-body-map.mjs`" header. Run as a script it writes `src/data/bodyMap.generated.ts`. Add `"art:bodymap": "node scripts/build-body-map.mjs"` to `package.json` scripts.
- [ ] **Step 4:** Run the script; rewrite `bodyMap.ts` to the Produces block. `BodyMap.tsx` will not compile yet; that is Task 3.
- [ ] **Step 5:** `node --test src/data/bodyMapArt.test.ts` → pass.
- [ ] **Step 6: Commit** together with Task 3 (the tree does not typecheck between them).

### Task 2: Per-profile `body_figure` setting

**Files:**
- Create: `frontend/drizzle/0012_add_settings_body_figure.sql`
- Modify: `frontend/drizzle/meta/_journal.json`, `frontend/drizzle/migrations.js`
- Modify: `frontend/src/db/schema.ts`, `frontend/src/api/types.ts`, `frontend/src/data/settingsRepo.ts`, `frontend/src/data/settingsScope.ts`
- Test: `frontend/src/data/settingsScope.test.ts`

Follow commit `01e0069` (the `keep_exercise_notes` setting) file for file.

**Interfaces:**
- Produces: `SettingsOut.body_figure: 'male' | 'female'`, `SettingsUpdate.body_figure?`, listed in `PROFILE_SETTINGS`. Column `body_figure text DEFAULT 'male' NOT NULL`. `getSettings()` returns `'male'` for any stored value other than `'female'`.

- [ ] **Step 1: Tests** in `settingsScope.test.ts`: `body_figure belongs to the profile` (`splitUpdate({ body_figure: 'female' })` → `{ device: {}, profile: { body_figure: 'female' } }`); add `body_figure: 'male'` to the object in `the two lists cover every settings key exactly once`.
- [ ] **Step 2:** `npm test` → both fail.
- [ ] **Step 3:** Migration SQL: ``ALTER TABLE `settings` ADD `body_figure` text DEFAULT 'male' NOT NULL;`` Journal entry idx 12, tag `0012_add_settings_body_figure`; import in `migrations.js`. Schema, types, repo read/default/patch as in `01e0069`.
- [ ] **Step 4:** `npm test && npm run typecheck` (typecheck may still fail only in `BodyMap.tsx` until Task 3).
- [ ] **Step 5: Commit** `feat(muscle-map): per-profile body figure setting`.

### Task 3: `BodyMap` draws the new art

**Files:**
- Modify: `frontend/src/components/BodyMap.tsx`
- Modify: callers `frontend/app/muscle-map.tsx`, `frontend/app/(tabs)/profile.tsx` (pass `figure="male"` for now)

**Interfaces:**
- Consumes: Task 1's `BODY_ART`, `BODY_VIEWBOX`, `Figure`.
- Produces: `BodyMap` props `{ side, figure: Figure, work, historyDays, hidden?, selected?: string | null, onPressRegion?, width? }`.

- [ ] **Step 1:** Rewrite the render: one `<Path d={outline} fill={color.surface2} />`, then a `<G>` of the half's shapes and a second `<G transform="translate(100,0) scale(-1,1)">` of the same shapes. Remove `Rect`/`Ellipse` handling.
- [ ] **Step 2:** Per shape: fill as today (`TINT[tintFor(sets)]`, hidden → `surface2`). Stroke: selected region → `color.accent`, width 1.3, solid; else neglected → `color.warning`, width 0.8, dash `2 1.6`; else none. `onPress` on every `Path` in both halves.
- [ ] **Step 3:** Height = `width * 2.12` via `BODY_VIEWBOX`. Keep `memo`.
- [ ] **Step 4:** `npm run typecheck && npm test` → pass.
- [ ] **Step 5: Commit** (with Task 1) `feat(muscle-map): anatomical figure art`.

### Task 4: Strings

**Files:**
- Modify: `frontend/src/i18n/strings/en.ts`; generated: `src/i18n/strings/{el,es,ru,zh-Hans}.json` and their `*.state.json`

- [ ] **Step 1:** Add, each with a translator `note`:
  - `muscleMap.figure` = `Figure` (sheet title; the body drawing, not a number)
  - `muscleMap.figureHelp` = `Pick the body the map is drawn on. Your numbers stay the same.`
  - `muscleMap.figureMale` = `Male`, `muscleMap.figureFemale` = `Female` (labels under a body drawing)
  - `muscleMap.changeFigure` = `Change figure` (accessibility label of the header button)
- [ ] **Step 2:** For each of `zh-Hans ru el es`: `node scripts/i18n/translate.mjs --lang <code>`, then review and apply as that script's header describes. Needs `DEEPSEEK_API_KEY`; if it is not set, stop and report rather than hand-writing translations.
- [ ] **Step 3:** `npm test` → the i18n guards pass.
- [ ] **Step 4: Commit** `feat(muscle-map): figure strings`.

### Task 5: Figure sheet, header button, Profile card

**Files:**
- Modify: `frontend/app/muscle-map.tsx`, `frontend/app/(tabs)/profile.tsx`
- Modify if a glyph is added: `frontend/src/components/icons.tsx`

Built with `ischys-design-handoff` against `MMV-01`, `MMV-03`, `MMV-04`, `MMV-05`, `MMV-01L`.

**Interfaces:**
- Consumes: `getSettings()`, `updateSettings({ body_figure })`, `BodyMap` props from Task 3, strings from Task 4.

- [ ] **Step 1: Muscles screen.** Load `body_figure` with the other data (on focus, so a profile switch is picked up). Pass `figure` and `selected` to both `BodyMap`s. Figures gap 14 (was 22).
- [ ] **Step 2: Header button** in the right slot: same box as the back button, figure glyph, `accessibilityLabel={t('muscleMap.changeFigure')}`, opens the Figure sheet.
- [ ] **Step 3: Figure sheet** (`DraggableSheet`, as the existing muscle sheet): title, help line, two option cards each with `<BodyMap side="front" figure=… work={new Map()} historyDays={0} width={104} />` and its label; `accessibilityRole="radio"` with `accessibilityState={{ checked }}`. Tap → set state at once and `updateSettings({ body_figure })`; the sheet stays open. If the write fails, revert the state.
- [ ] **Step 4: Profile card.** Read `body_figure` in the existing on-focus load; pass `figure` to the card's `BodyMap`.
- [ ] **Step 5:** `npm run typecheck && npm test` → pass.
- [ ] **Step 6: Commit** `feat(muscle-map): choose the figure`.

### Task 6: Verify in the app

- [ ] **Step 1:** Run in the iOS simulator (see the repo's simulator notes: port 8081 is taken). Check: both figures render on Muscles and Profile; the sheet switches them; tapping shapes on the left and right halves opens the right region; selected outline shows on both sides; light mode; switch profile → figure follows.
- [ ] **Step 2:** Scroll the Profile tab and open Muscles repeatedly; no visible hitch. If there is one, memoise the per-figure path elements.
- [ ] **Step 3:** Report what was and was not checked. Real-device and Android checks are the owner's.
