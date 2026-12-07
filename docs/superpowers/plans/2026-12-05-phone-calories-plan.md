# Phone Calories (no Watch, AirPods heart rate) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show, save and store active calories for workouts recorded on the phone alone. On iOS 26+ an iPhone `HKWorkoutSession` collects live heart rate from AirPods Pro 3 or any HealthKit HR sensor and measures energy. Everywhere else, including Android, a bodyweight MET estimate labelled "est." stands in. Health never gets two entries for one workout.

**Architecture:** The decisions are pure, node-tested modules: the MET estimate, the live and saved calorie selection rule, and the source selection. A small injectable tracker (`calorieTracker.ts`) owns per-workout state at module level, so it survives the workout screen unmounting. It runs the 30 s Watch-confirm timer, the phone-session start, and the handover to the Watch. Native Swift (`PhoneWorkoutSession.swift`, `@available(iOS 26.0, *)`) only does plumbing. At finish the phone session replaces the phone's `saveWorkout` call at exactly the point where the #167 single-writer handshake (`phoneFinishPlan` in `src/lib/watchFinish.ts`) has already decided that the phone writes. So it can never add a second writer.

**Tech Stack:** Expo SDK 57 / React Native 0.86 / expo-router, drizzle-orm + expo-sqlite (hand-written SQL migrations), HealthKit (iOS 26 SDK, Xcode 26.6), Health Connect (Android), `node --test` with type stripping (Node 24).

**Spec:** `/private/tmp/claude-501/s/510212751501/scratchpad/2026-12-05-phone-calories-design.md`
**Designs (binding for UI):** claude-artifacts `PvcgEJysSvZiopDP1bEe83`, `project/design_handoff_phone_calories/README.md` + `PC-01…PC-06` HTML. Where the README and the spec differ, the README wins.

## Global Constraints

- Read the Expo v57 docs before any Expo/config code (`frontend/AGENTS.md`).
- Base branch: `fix/health-phone-finish-duplicate-2` at its tip **after** the #167 agent has committed its in-progress work: the `lateWatchSave.ts` backstop with `Health.removeOwnWorkout`, the Watch `transferUserInfo` fallback, and the Watch "saving" during `close()`. Re-read `src/lib/healthSync.ts` `finishSync` at that tip before Task 8. Never edit `watchFinish.ts`, `watchSave.ts` or `lateWatchSave.ts`.
- New branch: `feat/phone-calories`. Migration number **0011** (`feat/exercise-edit-favourites` owns 0010). **Merge order: favourites first.** Never install a build of this branch on a device that will later get 0010. drizzle skips a migration whose `when` is older than the last one applied, so `favorite_exercises` would never be created. Merge `main` (with 0010) in before any device install.
- Commit messages: Conventional Commits, **no `Co-Authored-By` or any AI attribution** (owner rule, overrides the session default). No competitor app names anywhere.
- iOS deployment target stays **16.4**. Every iOS 26 API sits behind `#available(iOS 26.0, *)` / `@available(iOS 26.0, *)`.
- Estimate: `kcal = (MET − 1) × bodyweightKg × activeHours`, **MET 3.5** (Compendium 2024, 02054). Active time = unpaused time. Phone workouts have no pause, so active time = `now − startedAt`.
- Live/saved rule: builder value when HR is live (a sample within **120 000 ms**) **and** builder ≥ **50 %** of the estimate (no bodyweight: builder > 0). Once on the builder it stays there until HR is gone > 120 s.
- Watch confirm timeout: **30 000 ms**.
- HealthKit estimate flag: metadata key **`ischys_estimated`** = `1`, on the top-up energy sample and on the workout.
- Health, HR and measured values are **owner-only** (#117). The estimate is per profile, because bodyweight is per profile (`profileKey('ischys.bodyweightKg')` in `src/lib/bodyweight.ts`).
- Never show "0" or "—" for calories. `kcal == null` means no column, no card.
- UI copy, sizes and colours come exactly from the design README. Use `color.*` tokens only. Nothing is hardcoded and no text is CSS-uppercased.
- Translations: en, el, es, ru, zh-Hans written by hand (texts below) and marked `manual` in the state files. Russian and el/es are not iOS native localizations, so InfoPlist strings go in `locales/en.json`, `zh-Hans.json` and `ru.json` (ru kept translated, not shipped).
- Disk: iOS derived data goes in `/Volumes/Archive/ischys-build/phone-calories`. Metro runs on **8082** (8081 is taken).

## Review Focus

1. **`finishWorkout` returns nil workout + nil error (iOS 26.4+, locked phone) when the workout may in fact have been saved.** Expected: one entry. The phone asks Health again before the fallback write. Pinned in Task 8 (`afterSessionSave` tests).
2. **Watch metrics arrive while the phone session's start is still in flight.** Expected: the session is discarded as soon as the start resolves, and the source is the Watch. Pinned in Task 5 (`handover during start`).
3. **The screen unmounts or remounts mid-workout (Home, back, relaunch).** Expected: no second session and no lost state. Pinned in Task 5 (`begin is idempotent`); native recovery in Task 6.
4. **Another profile's workout, or no bodyweight and no HR.** Expected: no phone session and no Health write. The estimate uses that profile's bodyweight. With no bodyweight there is no number at all. Pinned in Tasks 3 and 4.
5. **Finish bails out early (Health disconnected mid-workout, writing switched off, profile switched, Watch said `watchSaves`).** Expected: the phone session is discarded, never left running or saved. Pinned in Task 8 (`sessionDisposition` tests).

---

## File map

| File | Responsibility |
|---|---|
| `frontend/drizzle/0011_add_workout_active_kcal.sql` (+ `meta/_journal.json`, `migrations.js`) | Adds `workouts.active_kcal`, `workouts.kcal_estimated` |
| `frontend/src/db/schema.ts`, `src/data/map.ts`, `src/api/types.ts`, `src/data/workoutsRepo.ts` | Columns, `WorkoutOut.active_kcal/kcal_estimated`, `setWorkoutCalories`, `finishWorkout(wid, calories)` |
| `frontend/src/domain/calorieEstimate.ts` | MET estimate (pure) |
| `frontend/src/domain/calorieSelection.ts` | Live/saved selection, Health energy, stored-value refinement (pure) |
| `frontend/src/lib/calorieSource.ts` | Which source records calories (pure) |
| `frontend/src/lib/calorieTracker.ts` | Per-workout state machine with injected deps (node-tested) |
| `frontend/src/lib/phoneSessionFinish.ts` | What happens to the phone session at finish (pure) |
| `frontend/src/lib/calorieDisplay.ts` | Header and Summary view helpers (pure) |
| `frontend/modules/health/ios/PhoneWorkoutSession.swift` | iOS 26 iPhone session + live builder |
| `frontend/modules/health/ios/HealthModule.swift`, `WorkoutEntries.swift` | Bridge functions, Watch-only energy read, estimate flag, `launchWatchWorkout` |
| `frontend/modules/health/android/.../HealthModule.kt` | `saveWorkout` takes the `estimated` arg (ignored) |
| `frontend/modules/health/index.ts` | JS bridge |
| `frontend/src/lib/healthSync.ts` | Tracker wiring, `beginWorkoutCalories`, finish integration |
| `frontend/app/workout/[id].tsx`, `app/_layout.tsx` | Begin, finish, discard, header props |
| `frontend/src/components/icons.tsx`, `src/components/workout/WorkoutHeader.tsx` | `FlameIcon`, CAL column |
| `frontend/app/summary/[id].tsx`, `app/settings.tsx` | ACTIVE CALORIES card, bodyweight link, `?focus=bodyweight` |
| `frontend/src/i18n/strings/*.{ts,json}`, `src/i18n/*.state.json`, `src/i18n/strings.test.ts` | Copy |
| `frontend/app.json`, `frontend/locales/{en,zh-Hans,ru}.json`, `src/i18n/nativeLocales.test.ts` | `NSHealthShareUsageDescription` |

All commands run from `frontend/` unless stated.

---

### Task 0: Branch and baseline

**Files:** none

- [ ] **Step 1: Confirm the #167 work is committed.** Run `git -C /Users/vasilispoulopoulos/projects/Ischys/.claude/worktrees/agent-ae9b12acb17531f81 status --short`. Expected: no `M`/`??` under `frontend/` except `node_modules`. If there are changes, stop and wait for that agent.
- [ ] **Step 2: Create the worktree.** Run `git worktree add ../Ischys-phone-calories -b feat/phone-calories fix/health-phone-finish-duplicate-2` from `/Users/vasilispoulopoulos/projects/Ischys` (outside the sandbox: `.git/worktrees` is read-only inside it). Then `cd ../Ischys-phone-calories/frontend && npm ci`.
- [ ] **Step 3: Baseline.** Run `npm test && npx tsc --noEmit && npm run test:watch`. Expected: all pass. Record the counts.
- [ ] **Step 4: Check whether favourites has merged.** Run `git log --oneline main -- frontend/drizzle | head -3`. If `0010_add_favorite_exercises` is on `main`, run `git merge main` now and resolve conflicts. Otherwise continue and note "0010 not yet on main" in the PR description.

---

### Task 1: Store calories on the workout

**Files:**
- Create: `frontend/drizzle/0011_add_workout_active_kcal.sql`
- Modify: `frontend/drizzle/meta/_journal.json`, `frontend/drizzle/migrations.js`, `frontend/src/db/schema.ts:93-122`, `frontend/src/data/map.ts:49-62,169-183`, `frontend/src/api/types.ts:120-135`, `frontend/src/data/workoutsRepo.ts:645-724`
- Test: `frontend/src/db/workoutCalories.migration.test.ts`, `frontend/src/data/map.test.ts`

**Interfaces:**
- Produces: `WorkoutOut.active_kcal?: number | null`, `WorkoutOut.kcal_estimated?: boolean`. `type StoredCalories = { kcal: number; estimated: boolean }` (exported from `src/data/workoutsRepo.ts`). `setWorkoutCalories(workoutId: string, c: StoredCalories, ex?: Executor): Promise<void>`. `finishWorkout(wid: string, calories?: StoredCalories | null): Promise<WorkoutSummaryOut>`.

- [ ] **Step 1: Write the failing migration test** `src/db/workoutCalories.migration.test.ts`. It reuses the runner pattern from favourites' `migrations.test.ts`: read every journal tag, exec each `.sql` split on `--> statement-breakpoint`, in a `node:sqlite` `DatabaseSync(':memory:')`.

```ts
test('workouts get active_kcal (nullable) and kcal_estimated (0 by default)', () => {
  const db = migrated();
  db.exec(`INSERT INTO workouts (id, started_at) VALUES ('w1', 1)`);
  const row = db.prepare(`SELECT active_kcal, kcal_estimated FROM workouts WHERE id = 'w1'`).get() as { active_kcal: number | null; kcal_estimated: number };
  assert.equal(row.active_kcal, null);
  assert.equal(row.kcal_estimated, 0);
});
test('the calorie migration is registered as m0011', () => {
  assert.ok(tags.includes('0011_add_workout_active_kcal'));
  assert.match(readFileSync(join(DIR, 'migrations.js'), 'utf8'), /import m0011 from '\.\/0011_add_workout_active_kcal\.sql';/);
});
```
  If the `INSERT` fails on other NOT NULL columns, add their defaults. Check `0000_silly_riptide.sql`.

- [ ] **Step 2: Run it.** `node --test src/db/workoutCalories.migration.test.ts`. Expected: FAIL, no such column.
- [ ] **Step 3: Add the migration.** SQL:

```sql
ALTER TABLE `workouts` ADD `active_kcal` real;--> statement-breakpoint
ALTER TABLE `workouts` ADD `kcal_estimated` integer DEFAULT 0 NOT NULL;
```
  Journal entry `{ "idx": 11, "version": "6", "when": 1790000900000, "tag": "0011_add_workout_active_kcal", "breakpoints": true }`. In `migrations.js`, `import m0011 from './0011_add_workout_active_kcal.sql';` and register `m0011`. Idx 10 stays absent until favourites merges; drizzle's expo migrator looks entries up by idx, so the gap is harmless at runtime. In `schema.ts`, after `healthWorkoutWriter`, add `activeKcal: real('active_kcal')` and `kcalEstimated: integer('kcal_estimated').notNull().default(0)`, with a comment: active kcal at finish, measured or estimated; null when none could be computed; not part of backups (same as `avg_hr`).
- [ ] **Step 4: Map it.** Add `activeKcal: number | null; kcalEstimated: number` to `WorkoutRow`. Add `active_kcal: w.activeKcal, kcal_estimated: w.kcalEstimated === 1` to `toWorkoutOut`, and the optional fields to `WorkoutOut`. Extend `map.test.ts`: the fixture gets `activeKcal: 241.6, kcalEstimated: 1`; assert `out.active_kcal === 241.6` and `out.kcal_estimated === true`. Add `activeKcal: null, kcalEstimated: 0` to the second fixture.
- [ ] **Step 5: Repo.** `setWorkoutCalories` works like `writeHeartRate`: `.set({ activeKcal: c.kcal, kcalEstimated: c.estimated ? 1 : 0, updatedAt: nowMs() })`. `finishWorkout(wid, calories = null)` adds `activeKcal: calories?.kcal ?? null, kcalEstimated: calories?.estimated ? 1 : 0` to the existing completed-update `.set({...})` inside the transaction.
- [ ] **Step 6: Run.** `node --test src/db/workoutCalories.migration.test.ts src/data/map.test.ts && npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 7: Commit.** `git add frontend/drizzle frontend/src/db frontend/src/data frontend/src/api/types.ts && git commit -m "feat(workouts): store active calories and whether they were estimated"`

---

### Task 2: MET estimate

**Files:** Create `frontend/src/domain/calorieEstimate.ts`. Test `frontend/src/domain/calorieEstimate.test.ts`.

**Interfaces:**
- Produces: `CALORIE_MET = 3.5`, `RESTING_MET = 1`, `estimateActiveKcal(bodyweightKg: number | null | undefined, activeMs: number): number | null`

- [ ] **Step 1: Failing tests.**

```ts
test('80 kg for one hour at MET 3.5 is 200 kcal', () => assert.equal(estimateActiveKcal(80, 3_600_000), 200));
test('scales with time: 30 min at 70 kg is 87.5', () => assert.equal(estimateActiveKcal(70, 1_800_000), 87.5));
test('no bodyweight → null, never 0', () => {
  assert.equal(estimateActiveKcal(null, 3_600_000), null);
  assert.equal(estimateActiveKcal(undefined, 3_600_000), null);
  assert.equal(estimateActiveKcal(0, 3_600_000), null);
  assert.equal(estimateActiveKcal(Number.NaN, 3_600_000), null);
});
test('negative or non-finite time (clock skew) counts as 0 active time', () => {
  assert.equal(estimateActiveKcal(80, -5_000), 0);
  assert.equal(estimateActiveKcal(80, Number.NaN), 0);
});
```
- [ ] **Step 2:** `node --test src/domain/calorieEstimate.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement.** `(CALORIE_MET − RESTING_MET) × kg × max(0, activeMs)/3_600_000`. Bodyweight must be finite and > 0. Doc comment: same resting-burn subtraction as Wear's `ActiveCalories.kt` (1 kcal/kg/h); Compendium 2024 code 02054.
- [ ] **Step 4:** Run again. Expected: PASS.
- [ ] **Step 5:** `git add frontend/src/domain/calorieEstimate* && git commit -m "feat(calories): bodyweight MET estimate"`

---

### Task 3: Selection rule (live, Health energy, stored value)

**Files:** Create `frontend/src/domain/calorieSelection.ts`. Test `frontend/src/domain/calorieSelection.test.ts`.

**Interfaces:**
- Consumes: `estimateActiveKcal` (Task 2)
- Produces:
```ts
export const HR_LIVE_MS = 120_000;
export const PLAUSIBLE_SHARE = 0.5;
export type SelectionState = { onBuilder: boolean };
export const INITIAL_SELECTION: SelectionState = { onBuilder: false };
export type CalorieReading = { kcal: number | null; estimated: boolean };
export type SelectionInput = {
  nowMs: number; activeMs: number; bodyweightKg: number | null;
  builderKcal: number | null;  // live builder total (phone session), null when none
  lastHrAtMs: number | null;   // end time of the latest HR sample the session saw
};
export function selectCalories(state: SelectionState, input: SelectionInput): { reading: CalorieReading; state: SelectionState };
export function healthEnergy(measuredKcal: number | null, finish: CalorieReading | null): { kcal: number; estimated: boolean };
export function storedCalories(input: {
  finish: CalorieReading | null; watchKcal: number | null; phoneFinalKcal: number | null;
}): { kcal: number; estimated: boolean } | null;
```

- [ ] **Step 1: Failing tests** with the spec's values:

```ts
const base = { nowMs: 1_000_000, activeMs: 1_800_000, bodyweightKg: 80 }; // estimate = 100
test('no session: the estimate, marked', () => {
  const r = selectCalories(INITIAL_SELECTION, { ...base, builderKcal: null, lastHrAtMs: null });
  assert.deepEqual(r.reading, { kcal: 100, estimated: true });
});
test('builder with live HR and ≥ 50 % of the estimate: measured', () => {
  const r = selectCalories(INITIAL_SELECTION, { ...base, builderKcal: 50, lastHrAtMs: base.nowMs - 5_000 });
  assert.deepEqual(r.reading, { kcal: 50, estimated: false });
  assert.equal(r.state.onBuilder, true);
});
test('builder under 50 % of the estimate: still the estimate', () => {
  const r = selectCalories(INITIAL_SELECTION, { ...base, builderKcal: 49, lastHrAtMs: base.nowMs });
  assert.deepEqual(r.reading, { kcal: 100, estimated: true });
});
test('builder without live HR (none in 120 s): the estimate', () => {
  const r = selectCalories(INITIAL_SELECTION, { ...base, builderKcal: 90, lastHrAtMs: base.nowMs - 120_001 });
  assert.equal(r.reading.estimated, true);
});
test('no flicker: once on the builder it stays while HR is live, even under 50 %', () => {
  const r = selectCalories({ onBuilder: true }, { ...base, builderKcal: 30, lastHrAtMs: base.nowMs - 60_000 });
  assert.deepEqual(r.reading, { kcal: 30, estimated: false });
});
test('back to the estimate only after HR is gone > 2 min', () => {
  const r = selectCalories({ onBuilder: true }, { ...base, builderKcal: 80, lastHrAtMs: base.nowMs - 120_001 });
  assert.deepEqual(r.reading, { kcal: 100, estimated: true });
  assert.equal(r.state.onBuilder, false);
});
test('no bodyweight, HR live, builder > 0: measured at once', () => {
  const r = selectCalories(INITIAL_SELECTION, { ...base, bodyweightKg: null, builderKcal: 12, lastHrAtMs: base.nowMs });
  assert.deepEqual(r.reading, { kcal: 12, estimated: false });
});
test('no bodyweight and no HR: null, never 0', () => {
  const r = selectCalories(INITIAL_SELECTION, { ...base, bodyweightKg: null, builderKcal: 0, lastHrAtMs: null });
  assert.deepEqual(r.reading, { kcal: null, estimated: false });
});
test('values are floored', () => {
  const r = selectCalories(INITIAL_SELECTION, { ...base, activeMs: 1_000_000, builderKcal: null, lastHrAtMs: null }); // 55.55…
  assert.equal(r.reading.kcal, 55);
});
test('healthEnergy: Watch-measured energy wins, then the finish reading, else 0', () => {
  assert.deepEqual(healthEnergy(310, { kcal: 200, estimated: true }), { kcal: 310, estimated: false });
  assert.deepEqual(healthEnergy(null, { kcal: 200, estimated: true }), { kcal: 200, estimated: true });
  assert.deepEqual(healthEnergy(0, null), { kcal: 0, estimated: false });
});
test('storedCalories: a Watch total replaces anything; a measured phone reading takes the final builder total; an estimate is kept (null = no update)', () => {
  assert.deepEqual(storedCalories({ finish: { kcal: 100, estimated: true }, watchKcal: 260, phoneFinalKcal: null }), { kcal: 260, estimated: false });
  assert.deepEqual(storedCalories({ finish: { kcal: 140, estimated: false }, watchKcal: null, phoneFinalKcal: 151.2 }), { kcal: 151.2, estimated: false });
  assert.equal(storedCalories({ finish: { kcal: 100, estimated: true }, watchKcal: null, phoneFinalKcal: 20 }), null);
  assert.equal(storedCalories({ finish: null, watchKcal: 0, phoneFinalKcal: null }), null);
});
```
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3: Implement** the decision table below. `kcal` is `Math.floor` of the chosen value.

```
estimate = estimateActiveKcal(bodyweightKg, activeMs)
hrLive   = lastHrAtMs != null && nowMs - lastHrAtMs <= HR_LIVE_MS
b        = builderKcal ?? 0
onBuilder' = state.onBuilder ? hrLive
           : hrLive && b > 0 && (estimate == null || b >= PLAUSIBLE_SHARE * estimate)
reading  = onBuilder' ? {floor(b), false} : estimate != null ? {floor(estimate), true} : {null, false}
```
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** `git commit -m "feat(calories): live and saved calorie selection rule"` (add both files).

---

### Task 4: Source selection

**Files:** Create `frontend/src/lib/calorieSource.ts`. Test `frontend/src/lib/calorieSource.test.ts`.

**Interfaces:**
- Produces:
```ts
export const WATCH_CONFIRM_TIMEOUT_MS = 30_000;
export const PHONE_SESSION_MIN_IOS = 26;
export type WatchLaunch = 'pending' | 'launched' | 'failed' | 'skipped';
export type CalorieSource = 'none' | 'watch' | 'awaitWatch' | 'phoneSession' | 'estimate';
export type SourceEnv = {
  platform: 'ios' | 'android' | 'other';
  iosMajor: number | null;             // parsed from Platform.Version on iOS
  phoneSessionSupported: boolean;      // the native module has the call and says yes
  owner: boolean;
  healthWritable: boolean;             // connected && writeWorkouts pref && canWriteWorkouts()
  watchAppInstalled: boolean;          // iOS WCSession; false on Android
};
export type SourceProgress = { watchMetricsSeen: boolean; watchLaunch: WatchLaunch; msSinceBegin: number };
export function calorieSource(active: boolean, env: SourceEnv, p: SourceProgress): CalorieSource;
export function parseIosMajor(version: string | number): number | null;
```

- [ ] **Step 1: Failing tests** (`env26` = ios, 26, supported, owner, writable, no Watch app):

```ts
test('not an active workout → none', () => assert.equal(calorieSource(false, env26, fresh), 'none'));
test('Watch metrics seen → watch, whatever else', () => assert.equal(calorieSource(true, { ...env26, owner: true }, { ...fresh, watchMetricsSeen: true }), 'watch'));
test('another profile → estimate only', () => assert.equal(calorieSource(true, { ...env26, owner: false }, fresh), 'estimate'));
test('Android → estimate', () => assert.equal(calorieSource(true, { ...env26, platform: 'android' }, fresh), 'estimate'));
test('iOS 25 / unparsable / unsupported module / Health not writable → estimate', () => {
  for (const e of [{ iosMajor: 25 }, { iosMajor: null }, { phoneSessionSupported: false }, { healthWritable: false }])
    assert.equal(calorieSource(true, { ...env26, ...e }, fresh), 'estimate');
});
test('iOS 26, no Watch app → phone session at once', () => assert.equal(calorieSource(true, env26, fresh), 'phoneSession'));
test('Watch app installed: wait while launch is pending or launched and < 30 s', () => {
  const w = { ...env26, watchAppInstalled: true };
  assert.equal(calorieSource(true, w, { ...fresh, watchLaunch: 'pending', msSinceBegin: 10 }), 'awaitWatch');
  assert.equal(calorieSource(true, w, { ...fresh, watchLaunch: 'launched', msSinceBegin: 29_999 }), 'awaitWatch');
});
test('Watch app installed but no metrics by 30 s, or launch failed/skipped → phone session', () => {
  const w = { ...env26, watchAppInstalled: true };
  assert.equal(calorieSource(true, w, { ...fresh, watchLaunch: 'launched', msSinceBegin: 30_000 }), 'phoneSession');
  assert.equal(calorieSource(true, w, { ...fresh, watchLaunch: 'pending', msSinceBegin: 30_000 }), 'phoneSession');
  assert.equal(calorieSource(true, w, { ...fresh, watchLaunch: 'failed', msSinceBegin: 1 }), 'phoneSession');
  assert.equal(calorieSource(true, w, { ...fresh, watchLaunch: 'skipped', msSinceBegin: 1 }), 'phoneSession');
});
test('parseIosMajor', () => {
  assert.equal(parseIosMajor('26.1'), 26); assert.equal(parseIosMajor('18'), 18);
  assert.equal(parseIosMajor(26), 26); assert.equal(parseIosMajor('x'), null);
});
```
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3: Implement** the rules in the order the tests list them. `fresh = { watchMetricsSeen: false, watchLaunch: 'pending', msSinceBegin: 0 }`.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** `git commit -m "feat(calories): choose the calorie source per workout"`

---

### Task 5: Calorie tracker (state machine, handover)

**Files:** Create `frontend/src/lib/calorieTracker.ts`. Test `frontend/src/lib/calorieTracker.test.ts`.

**Interfaces:**
- Consumes: Tasks 2–4. `PhoneSessionStart`, `PhoneSessionMetrics`, `PhoneSessionTotals` are type-only imports from `modules/health/index.ts` (Task 7). Declare them in this file and re-export them from the bridge, so the tracker stays free of `expo-modules-core`:
```ts
export type PhoneSessionStart = 'started' | 'recovered' | 'running' | 'failed' | 'unsupported';
export type PhoneSessionMetrics = { kcal: number; bpm: number | null; hrAtMs: number | null; failed?: boolean };
export type PhoneSessionTotals = { kcal: number; avgHr: number | null; maxHr: number | null; lastHrAtMs: number | null };
```
- Produces:
```ts
export type TrackerDeps = {
  now(): number;
  setTimer(fn: () => void, ms: number): unknown;
  clearTimer(handle: unknown): void;
  phone: {
    start(startedAtMs: number): Promise<PhoneSessionStart>;
    stop(endedAtMs: number, topUpKcal: number, estimated: boolean): Promise<PhoneSessionTotals | null>;
    discard(): Promise<void>;
  };
};
export type TrackerBegin = {
  workoutId: string; startedAtMs: number; bodyweightKg: number | null;
  env: SourceEnv; readHr: boolean; watchLaunch: Promise<'launched' | 'failed' | 'skipped'>;
};
export type LiveCalories = { kcal: number | null; estimated: boolean; bpm: number | null };
export type CalorieFinish = { reading: CalorieReading; phoneTotals: Promise<PhoneSessionTotals | null> | null; source: CalorieSource };
export function createCalorieTracker(deps: TrackerDeps): {
  begin(b: TrackerBegin): void;                 // idempotent for the same workoutId
  workoutId(): string | null;
  noteWatchMetrics(m: { bpm: number; cal: number }): void;
  notePhoneMetrics(m: PhoneSessionMetrics): void;
  current(): LiveCalories;                      // uses deps.now(); updates the no-flicker state
  finalReading(endedAtMs: number): CalorieReading; // no side effects; for finishWorkout()
  end(endedAtMs: number): CalorieFinish;        // stops tracking; stops a running phone session
  discard(): void;                              // stops tracking; discards a running phone session
};
```

- [ ] **Step 1: Failing tests.** Use a fake clock, a manual timer list, and a fake `phone` that records calls and resolves `start` from a deferred.

```ts
test('no Watch app on iOS 26: starts the phone session at begin', async () => { /* begin → phone.start called once with startedAtMs */ });
test('begin is idempotent for the same workout (screen remount)', async () => { /* begin twice → phone.start once */ });
test('Watch app installed: waits 30 s, then starts the phone session', async () => {
  /* watchLaunch resolves 'launched'; advance 29_999 → no start; fire the 30 s timer → start once */ });
test('Watch launch failed → phone session without waiting', async () => { /* watchLaunch 'failed' → start once */ });
test('Watch metrics during the wait → watch source, no phone session ever', async () => { /* noteWatchMetrics before 30 s → timer cleared, start never called */ });
test('handover: Watch metrics while the phone session runs → discard once, source watch', async () => {
  /* start resolved 'started'; noteWatchMetrics({bpm:120,cal:40}) → phone.discard called once;
     current() → { kcal: 40, estimated: false } */ });
test('handover during start: Watch metrics before start resolves → discard right after it resolves', async () => {
  /* noteWatchMetrics while start pending; resolve 'started' → discard once; resolve 'failed' instead → no discard */ });
test('phone metrics feed the selection; bpm only when readHr', () => {
  /* bw 80, 30 min elapsed, notePhoneMetrics({kcal:60,bpm:128,hrAtMs:now}) → {kcal:60, estimated:false, bpm:128};
     same with readHr false → bpm null, kcal still 60 */ });
test('phone metrics { failed: true } → back to the estimate, session treated as gone', () => {});
test('watch source with cal 0 so far shows the estimate; cal > 0 is measured as is', () => {});
test('another profile: estimate only, phone never started', () => {});
test('end(): estimated with a running session → stop(end, estimate − builder, true); measured → stop(end, 0, false)', () => {
  /* builder 30, estimate 100 → stop called with (end, 70, true); reading {100,true} */ });
test('end() and discard() clear the state; discard() discards a running session once', () => {});
test('finalReading has no side effects', () => { /* two calls equal; stop/discard not called */ });
```
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3: Implement.** The state per workout: `{ workoutId, startedAtMs, bodyweightKg, env, readHr, launch: WatchLaunch, watchMetricsSeen, watchKcal, watchBpm, phone: 'idle' | 'starting' | 'running' | 'gone', handoverPending, builderKcal, lastHrAtMs, bpm, selection: SelectionState, timer }`. Decide the source with `calorieSource(true, env, { watchMetricsSeen, watchLaunch: launch, msSinceBegin: now − beginAt })`, re-evaluated:
  - at `begin`,
  - when `watchLaunch` settles,
  - when the 30 s timer fires (one `setTimer(…, WATCH_CONFIRM_TIMEOUT_MS)` at begin, only when `awaitWatch`),
  - on every Watch metric.

  The phone session starts once, when the source first becomes `phoneSession`. When the source becomes `watch` while `phone` is `starting` or `running`, set `handoverPending` or call `discard()`. Never call both. Ignore any metric whose workout is not the current one: only one workout runs at a time, so just ignore metrics when there is no state.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** `git commit -m "feat(calories): per-workout tracker with Watch handover"`

---

### Task 6: Native iOS session (iOS 26+) and HealthKit changes

**Files:**
- Create: `frontend/modules/health/ios/PhoneWorkoutSession.swift`
- Modify: `frontend/modules/health/ios/HealthModule.swift` (init, `Events`, `saveWorkout`, `readWorkoutMetrics` ~278-330, `startWatchWorkout` ~450, new functions), `frontend/modules/health/ios/WorkoutEntries.swift` (`save` ~123, `replace` ~322)

**Interfaces:**
- Produces these native functions: `phoneSessionSupported(): Bool`, `startPhoneSession(startMs): String` (a `PhoneSessionStart` value), `stopPhoneSession(endMs, topUpKcal, estimated): [String: Any]?` (`PhoneSessionTotals` keys), `savePhoneSession(): String?` (HKWorkout UUID, nil on failure **including nil workout + nil error**), `discardPhoneSession(): Void` (also discards a recoverable orphan session), `launchWatchWorkout(): Bool`, `saveWorkout(startMs, endMs, energyKcal, estimated: Bool)`, event `onPhoneSessionMetrics` `{kcal, bpm?, hrAtMs?, failed?}`. `readWorkoutMetrics.energyKcal` now sums **only samples recorded on an Apple Watch**.

- [ ] **Step 1: Write `PhoneWorkoutSession.swift`.** The sequence is the part the signatures don't settle, so here it is:

```swift
import Foundation
import HealthKit
import os

/// The iPhone's own workout session (iOS 26+): live heart rate from AirPods Pro 3 or any
/// HealthKit heart-rate sensor, and energy measured from it. JS decides everything
/// (src/lib/calorieTracker.ts); this only starts, stops, saves and discards.
@available(iOS 26.0, *)
final class PhoneWorkoutSession: NSObject, HKWorkoutSessionDelegate, HKLiveWorkoutBuilderDelegate {
  private let store: HKHealthStore
  private let log = Logger(subsystem: "app.ischys.mobile", category: "PhoneSession")
  private var session: HKWorkoutSession?
  private var builder: HKLiveWorkoutBuilder?
  private var stopped: (() -> Void)?
  /// Set by HealthModule; called off the main queue.
  var onMetrics: (([String: Any]) -> Void)?

  init(store: HKHealthStore) { self.store = store }

  private let energyType = HKQuantityType(.activeEnergyBurned)
  private let hrType = HKQuantityType(.heartRate)
  private let bpm = HKUnit.count().unitDivided(by: .minute())

  /// "running" when one is attached; "recovered" after a relaunch; else a new one from `start`.
  func start(at start: Date) async -> String {
    if session != nil { return "running" }
    if let recovered = await recover() { attach(recovered); log.info("recovered"); return "recovered" }
    let config = HKWorkoutConfiguration()
    config.activityType = .traditionalStrengthTraining
    config.locationType = .indoor
    do {
      let s = try HKWorkoutSession(healthStore: store, configuration: config)
      s.associatedWorkoutBuilder().dataSource =
        HKLiveWorkoutDataSource(healthStore: store, workoutConfiguration: config)
      attach(s)
      s.prepare()
      s.startActivity(with: start)
      // The workout began before the session (the Watch got 30 s first, or the
      // screen reopened): stamp it from the workout's start so Health's entry
      // spans the same window `findWorkout`/`replaceWorkout` use. Now, if refused.
      do { try await builder!.beginCollection(at: start) }
      catch { try await builder!.beginCollection(at: Date()) }
      log.info("started")
      return "started"
    } catch {
      log.error("start failed: \(error.localizedDescription, privacy: .public)")
      session?.end(); clear()
      return "failed"
    }
  }

  /// Ends the activity at `end`, adds the estimate top-up (flagged), ends collection.
  func stop(at end: Date, topUpKcal: Double, estimated: Bool) async -> [String: Any]? {
    guard let session, let builder else { return nil }
    if topUpKcal > 0, let begun = builder.startDate, end > begun {
      let flag = [WorkoutEntries.estimatedKey: 1]
      let sample = HKCumulativeQuantitySample(
        type: energyType, quantity: HKQuantity(unit: .kilocalorie(), doubleValue: topUpKcal),
        start: begun, end: end, device: .local(), metadata: flag)
      try? await builder.addSamples([sample])
    }
    if estimated { try? await builder.addMetadata([WorkoutEntries.estimatedKey: 1]) }
    if session.state == .running || session.state == .paused || session.state == .prepared {
      await withCheckedContinuation { (c: CheckedContinuation<Void, Never>) in
        var done = false
        let finish = { if !done { done = true; c.resume() } }
        stopped = finish
        session.stopActivity(with: end)
        DispatchQueue.main.asyncAfter(deadline: .now() + 5, execute: finish)
      }
    }
    try? await builder.endCollection(at: end)
    return totals()
  }

  /// The HKWorkout's UUID, or nil. Nil also for the iOS 26.4+ case where
  /// finishWorkout returns neither a workout nor an error (JS then looks in
  /// Health before writing its own, so a save that did happen is not doubled).
  func save() async -> String? {
    guard let builder else { return nil }
    let workout = try? await builder.finishWorkout()
    session?.end(); clear()
    if workout == nil { log.error("finishWorkout gave no workout") }
    return workout?.uuid.uuidString
  }

  func discard() async {
    if session == nil, let orphan = await recover() { attach(orphan) }
    builder?.discardWorkout()
    session?.end(); clear()
  }

  // MARK: helpers + delegates
  private func recover() async -> HKWorkoutSession? {
    await withCheckedContinuation { c in store.recoverActiveWorkoutSession { s, _ in c.resume(returning: s) } }
  }
  private func attach(_ s: HKWorkoutSession) {
    session = s; builder = s.associatedWorkoutBuilder(); s.delegate = self; builder?.delegate = self
  }
  private func clear() { session = nil; builder = nil; stopped = nil }
  private func totals() -> [String: Any] {
    let hr = builder?.statistics(for: hrType)
    return [
      "kcal": builder?.statistics(for: energyType)?.sumQuantity()?.doubleValue(for: .kilocalorie()) ?? 0,
      "avgHr": hr?.averageQuantity()?.doubleValue(for: bpm) as Any,
      "maxHr": hr?.maximumQuantity()?.doubleValue(for: bpm) as Any,
      "lastHrAtMs": hr?.mostRecentQuantityDateInterval().map { $0.end.timeIntervalSince1970 * 1000 } as Any,
    ]
  }
  func workoutSession(_ s: HKWorkoutSession, didChangeTo to: HKWorkoutSessionState, from: HKWorkoutSessionState, date: Date) {
    if to == .stopped { DispatchQueue.main.async { self.stopped?() } }
  }
  func workoutSession(_ s: HKWorkoutSession, didFailWithError error: Error) {
    log.error("session failed: \(error.localizedDescription, privacy: .public)")
    onMetrics?(["failed": true])
  }
  func workoutBuilderDidCollectEvent(_ b: HKLiveWorkoutBuilder) {}
  func workoutBuilder(_ b: HKLiveWorkoutBuilder, didCollectDataOf types: Set<HKSampleType>) {
    guard types.contains(energyType) || types.contains(hrType) else { return }
    var p = totals()
    p["bpm"] = (b.statistics(for: hrType)?.mostRecentQuantity()?.doubleValue(for: bpm)).map { $0.rounded() } as Any
    p["hrAtMs"] = p["lastHrAtMs"]
    onMetrics?(p)
  }
}
```
  If the SDK's Swift overlay exposes `recoverActiveWorkoutSession()` only as `async throws`, use that form. Keep the semantics.
- [ ] **Step 2: Wire `HealthModule.swift`.**
  - Add `private let phoneSessionBox: AnyObject?`, set in `init` with `if #available(iOS 26.0, *) { PhoneWorkoutSession(store: store) } else { nil }`. Use a `let`, for the same thread-safety reason the `entries` comment gives.
  - In `OnCreate`, set its `onMetrics` to `DispatchQueue.main.async { self?.sendEvent("onPhoneSessionMetrics", p) }`.
  - Add `"onPhoneSessionMetrics"` to `Events`.
  - Each new function guards with `if #available(iOS 26.0, *), let s = phoneSessionBox as? PhoneWorkoutSession` and resolves `"unsupported"`, `nil` or `false` otherwise. `phoneSessionSupported` also needs `HKHealthStore.isHealthDataAvailable()`.
  - `launchWatchWorkout` is the body of `startWatchWorkout` with `promise.resolve(success)` in the `startWatchApp` completion. Keep `startWatchWorkout` for older callers.
- [ ] **Step 3: Watch-only energy.** In `readWorkoutMetrics`, build the energy predicate as `NSCompoundPredicate(andPredicateWithSubpredicates: [predicate, HKQuery.predicateForObjects(withDeviceProperty: HKDevicePropertyKeyModel, allowedValues: ["Watch"])])`. Update the doc comment: the iPhone's own step-based Move energy, and a phone session's energy, are never summed in here.
- [ ] **Step 4: Estimate flag in `WorkoutEntries`.**
  - Add `static let estimatedKey = "ischys_estimated"`.
  - `save(start:end:energyKcal:estimated: Bool = false, replacing:)` puts `[estimatedKey: 1]` on the energy sample's metadata and, via `addMetadata`, on the workout when `estimated`.
  - `replace` reads `(old.metadata?[Self.estimatedKey] as? NSNumber)?.boolValue ?? false` and passes it on, so editing a workout's time keeps the flag.
  - Native `saveWorkout` takes a 4th arg `estimated: Bool`.
- [ ] **Step 5: Type-check against the iOS SDK.** Run `xcrun --sdk iphonesimulator swiftc -typecheck -target arm64-apple-ios16.4-simulator modules/health/ios/WorkoutEntries.swift modules/health/ios/PhoneWorkoutSession.swift`. Expected: no errors. Deployment target 16.4 proves the availability guards. `HealthModule.swift` needs ExpoModulesCore and is checked by the full build in Task 15.
- [ ] **Step 6:** `git commit -m "feat(health): iPhone workout session on iOS 26 for phone calories"`

---

### Task 7: JS bridge + Android signature

**Files:** Modify `frontend/modules/health/index.ts`, `frontend/modules/health/android/src/main/java/app/ischys/health/HealthModule.kt:204-210`

**Interfaces:**
- Consumes: Task 5 types (re-export `PhoneSessionStart`, `PhoneSessionMetrics`, `PhoneSessionTotals` from `src/lib/calorieTracker.ts`). Task 6 native functions.
- Produces: `phoneSessionSupported(): boolean`, `startPhoneSession(startedAtMs: number): Promise<PhoneSessionStart>`, `stopPhoneSession(endedAtMs: number, topUpKcal: number, estimated: boolean): Promise<PhoneSessionTotals | null>`, `savePhoneSession(): Promise<string | null>`, `discardPhoneSession(): Promise<void>`, `addPhoneSessionListener(fn: (m: PhoneSessionMetrics) => void): { remove(): void }`, `launchWatchWorkout(): Promise<boolean>`, `saveWorkout(startedAt, endedAt, energyKcal = 0, estimated = false)`.

- [ ] **Step 1:** Add the optional native members (`phoneSessionSupported?`, `startPhoneSession?`, …). Add `'onPhoneSessionMetrics'` to the `addListener` event union. Each wrapper falls back when the member is missing or `native` is null:
  - `phoneSessionSupported`: `false`.
  - `startPhoneSession`: `'unsupported'`.
  - `stopPhoneSession` and `savePhoneSession`: `null`.
  - `discardPhoneSession`: no-op.
  - `launchWatchWorkout`: `WearLink.handlesWatch ? (WearLink start, true) : native?.startWatchWorkout() then true`.

  Wrappers never reject: `catch` → the fallback. Normalise `stopPhoneSession`'s dict so missing or NaN fields become `null` and `kcal` is never negative. `saveWorkout` passes `estimated` to native.
- [ ] **Step 2: Android.** `AsyncFunction("saveWorkout") Coroutine { startMs: Double, endMs: Double, energyKcal: Double, estimated: Boolean -> … }`. Add a comment: Health Connect has no custom metadata; the energy record is already `Metadata.manualEntry`, which is the honest recording method for an estimate. No other change.
- [ ] **Step 3:** `npx tsc --noEmit && npm test`. Expected: PASS.
- [ ] **Step 4:** `git commit -m "feat(health): bridge the phone workout session"`

---

### Task 8: Finish integration (single writer) and tracker wiring

**Files:**
- Create: `frontend/src/lib/phoneSessionFinish.ts`. Test: `frontend/src/lib/phoneSessionFinish.test.ts`
- Modify: `frontend/src/lib/healthSync.ts` (`startWatchSession` ~688, `syncFinishedWorkout`/`finishSync` ~210-410, new exports)

**Interfaces:**
- Consumes: Tasks 1, 3, 5, 7. `entryAtFinish`, `phoneFinishPlan` and `endWatchForPhoneFinish` from the base branch, unchanged.
- Produces:
```ts
// phoneSessionFinish.ts
export type SessionDisposition = 'save' | 'discard';
export function sessionDisposition(a: { phoneWrites: boolean }): SessionDisposition;
export type SessionSaveResult =
  | { kind: 'session'; uuid: string }
  | { kind: 'found'; uuid: string; writer: 'phone' | 'watch' }
  | { kind: 'write' };
export function afterSessionSave(sessionUuid: string | null, refound: { uuid: string; writer: 'phone' | 'watch' } | null): SessionSaveResult;
// healthSync.ts
export const workoutCalories: ReturnType<typeof createCalorieTracker>;
export async function beginWorkoutCalories(workoutId: string, startedAtMs: number): Promise<void>;
export function startWatchSession(): Promise<'launched' | 'failed' | 'skipped'>; // was Promise<void>
// syncFinishedWorkout gains a last parameter: calories?: CalorieFinish (Task 5 type)
```

- [ ] **Step 1: Failing tests** `phoneSessionFinish.test.ts`:

```ts
test('the session saves only when the phone is the writer', () => {
  assert.equal(sessionDisposition({ phoneWrites: true }), 'save');
  assert.equal(sessionDisposition({ phoneWrites: false }), 'discard');
});
test('a saved session is the entry', () => assert.deepEqual(afterSessionSave('U1', null), { kind: 'session', uuid: 'U1' }));
test('nil/nil from finishWorkout but Health now has an entry: that is the entry, no second write', () =>
  assert.deepEqual(afterSessionSave(null, { uuid: 'U2', writer: 'phone' }), { kind: 'found', uuid: 'U2', writer: 'phone' }));
test('nothing saved and nothing found: fall back to the plain write', () =>
  assert.deepEqual(afterSessionSave(null, null), { kind: 'write' }));
```
- [ ] **Step 2:** Run. Expected: FAIL. **Step 3:** Implement. **Step 4:** PASS.
- [ ] **Step 5: Wire the tracker in `healthSync.ts`.**
  - Create `workoutCalories = createCalorieTracker({ now: Date.now, setTimer: setTimeout, clearTimer: clearTimeout as …, phone: { start: Health.startPhoneSession, stop: Health.stopPhoneSession, discard: Health.discardPhoneSession } })`.
  - Feeds subscribe once, on the first `beginWorkoutCalories`: `onWatchMetrics(m => workoutCalories.noteWatchMetrics(m))` (already owner-gated) and `Health.addPhoneSessionListener(m => workoutCalories.notePhoneMetrics(m))`.
  - `beginWorkoutCalories` reads `connected`, `writeWorkouts` and `readHR` from SecureStore and `getBodyweightKg()`. It builds `SourceEnv`:
    - `platform` from `Platform.OS`;
    - `iosMajor = parseIosMajor(Platform.Version)`;
    - `phoneSessionSupported = Health.phoneSessionSupported()`;
    - `owner = isOwnerActive()`;
    - `healthWritable = connected === '1' && prefOn(writePref) && Health.canWriteWorkouts()`;
    - `watchAppInstalled = Platform.OS === 'ios' && Health.isWatchAppInstalled()`.

    Then it calls `workoutCalories.begin({ …, readHr: prefOn(hrPref), watchLaunch: startWatchSession() })`. A SecureStore failure counts as not connected (estimate only).
  - `startWatchSession` returns `'skipped'` on every early return it already has, and otherwise `await Health.launchWatchWorkout() ? 'launched' : 'failed'`.

  `healthWritable` uses the same three checks as `endWatchForPhoneFinish`'s `phoneWillWrite`. That is the point: whenever a phone session exists, the Watch is queued a **discard**, never a stop.
- [ ] **Step 6: Integrate into `finishSync`.** Re-read the function at the base tip first. Pass the new `calories?: CalorieFinish` through `syncFinishedWorkout` → `finishSync` as the last parameter.
  1. `syncFinishedWorkout`'s `!isOwnerActive()` early return → `void calories?.phoneTotals?.then(() => Health.discardPhoneSession())` first.
  2. Wrap `finishSync`'s body so that every path that does not save the session ends in a discard: keep `let sessionSettled = false`, and in a `finally`, if `calories?.phoneTotals && !sessionSettled`, `void calories.phoneTotals.then(() => Health.discardPhoneSession())`. This covers Health unavailable or not connected, write pref off, `watchSaved`, `found`, and exceptions.
  3. `measuredKcal = Platform.OS === 'ios' ? metrics.energyKcal : wearSession?.energyKcal ?? null`. On Android this **stops copying other apps' Health Connect energy** into Ischys's record, the same fix as on iOS.
  4. `const energy = healthEnergy(measuredKcal, calories?.reading ?? null)`.
  5. In the write step, the branch that today calls `Health.saveWorkout(startedAtMs, endedAtMs, metrics.energyKcal ?? 0)` (reached only when `!(watchSaved || found)`, i.e. `sessionDisposition({ phoneWrites: true })`):
     - With a phone session: `await calories.phoneTotals`; `uuid = await Health.savePhoneSession()`; `sessionSettled = true`; `refound = uuid ? null : await Health.findWorkout(startedAtMs, endedAtMs)`; switch on `afterSessionSave(uuid, refound)`: `session` → `phoneSaved = { saved: true, uuid }`; `found` → treat as `found` for `entryAtFinish`; `write` → `Health.saveWorkout(start, end, energy.kcal, energy.estimated)`.
     - Without a session: `Health.saveWorkout(start, end, energy.kcal, energy.estimated)`.

     Everything after (`entryAtFinish`, `recheck`, the late-save backstop, `setWorkoutHealthEntry`) is unchanged. The session's HKWorkout is written on the iPhone, so `WorkoutEntries.writer` already calls it `'phone'` and every #167 backstop (`removeIfWatchRecorded`, `removeOwnWorkout`) treats it exactly like a `saveWorkout` entry.
  6. Refine the stored value: `phoneFinal = (await calories?.phoneTotals)?.kcal ?? null`; `s = storedCalories({ finish: calories?.reading ?? null, watchKcal: measuredKcal, phoneFinalKcal: phoneFinal })`; if `s && workoutId`, `await setWorkoutCalories(workoutId, s, deviceDb).catch(() => {})`. If a measured `phoneFinal > 0`, also `recordReadReceipt('readEnergy', …)`. This runs whether or not writing is on, but after `connected`, like the HR write.
  7. Pull the HR aggregates for a phone session from `readWorkoutMetrics` as today. AirPods samples count there, because the HR query has no device filter.
- [ ] **Step 7:** `npm test && npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 8:** `git commit -m "feat(health): save phone calories through the single Health writer"`

---

### Task 9: Screen, layout and discard integration

**Files:** Modify `frontend/app/workout/[id].tsx` (~314-360, 1212-1225, 1290-1380, 1518-1550, 1893-1912), `frontend/app/_layout.tsx` (~205-265)

**Interfaces:**
- Consumes: `beginWorkoutCalories`, `workoutCalories` (Task 8), `finishWorkout(wid, calories)` (Task 1), `WorkoutHeader` props `activeCal`, `calEstimated` (Task 10).

- [ ] **Step 1: Begin.** In the `watchSessionWanted` effect, replace `void startWatchSession()` with `if (workoutId && startedAt != null) void beginWorkoutCalories(workoutId, startedAt)`. Keep `watchSessionStarted.current = true`, and add `workoutId` and `startedAt` to the deps. Keep the plain `startWatchSession()` in the finish-failure path.
- [ ] **Step 2: Live value.** Replace the `activeCal` state with `const [live, setLive] = useState<LiveCalories>({ kcal: null, estimated: false, bpm: null })`. Update it in `syncClocks` (`setLive(workoutCalories.current())`), so it changes at most once per second. Drop `setActiveCal` from the `onWatchMetrics` handler; the `watchRecordedRef` / `wearRecordedRef` / `setHeartRate` lines stay. Header props: `heartRate={isOwnerActive() ? heartRate ?? live.bpm : null}`, `activeCal={live.kcal}`, `calEstimated={live.estimated}`. Measured values are owner-only by construction, and the estimate is allowed for every profile.
- [ ] **Step 3: Finish.** Before `finishWorkout(workoutId)`: `const reading = workoutCalories.workoutId() === workoutId ? workoutCalories.finalReading(finishBeganAt) : null`. Call `finishWorkout(workoutId, reading?.kcal != null ? { kcal: reading.kcal, estimated: reading.estimated } : null)`. After success, next to `endWatchForPhoneFinish()`: `const calories = workoutCalories.workoutId() === workoutId ? workoutCalories.end(finishBeganAt) : undefined`. Pass it as the new last argument of `syncFinishedWorkout`. On failure, leave the tracker alone (the workout is still running).
- [ ] **Step 4: Discard.** In `discardAndLeave` and in the watch-completion `leave()`, next to `stopWatchSession({ discard: true })`, add `workoutCalories.discard()`.
- [ ] **Step 5: `_layout.tsx` Watch finish/discard.** In the `discard` branch, `if (workoutCalories.workoutId() === active.id) workoutCalories.discard()`. In the finish branch, mirror Step 3: reading → `finishWorkout(active.id, …)`, then `end()` → pass to `syncFinishedWorkout`. When the tracker has no state for `active.id` (relaunch), pass `undefined` and call `void Health.discardPhoneSession()`. That ends a recoverable orphan session, and the phone's plain `saveWorkout` path stays the only phone writer.
- [ ] **Step 6:** `npx tsc --noEmit && npm test`. Expected: PASS.
- [ ] **Step 7:** `git commit -m "feat(workout): track calories from start to finish"`

---

### Task 10: FlameIcon + header CAL column

**Files:**
- Create: `frontend/src/lib/calorieDisplay.ts`. Test: `frontend/src/lib/calorieDisplay.test.ts`
- Modify: `frontend/src/components/icons.tsx` (next to `HeartFilledIcon` ~372), `frontend/src/components/workout/WorkoutHeader.tsx` (Props 15-37, strip 207-221, styles 295-297)

**Interfaces:**
- Produces: `FlameIcon({ size = 9, color }: { size?: number; color: string })`, `formatKcal(kcal: number): string`, `calColumnFlex(hrShown: boolean, estimated: boolean): number`, `showSetBodyweightLink(a: { activeKcal: number | null | undefined; justFinished: boolean; bodyweightKg: number | null }): boolean`. `WorkoutHeader` gains `calEstimated?: boolean`.

- [ ] **Step 1: Failing tests.**

```ts
test('formatKcal floors and never groups', () => {
  assert.equal(formatKcal(123.9), '123'); assert.equal(formatKcal(1234.2), '1234'); assert.equal(formatKcal(0.4), '0');
});
test('CAL widens to flex 1 only when HR and est. show together', () => {
  assert.equal(calColumnFlex(true, true), 1); assert.equal(calColumnFlex(true, false), 0.85);
  assert.equal(calColumnFlex(false, true), 0.85);
});
test('bodyweight link: only just finished, no calories, no bodyweight', () => {
  assert.equal(showSetBodyweightLink({ activeKcal: null, justFinished: true, bodyweightKg: null }), true);
  assert.equal(showSetBodyweightLink({ activeKcal: null, justFinished: false, bodyweightKg: null }), false);
  assert.equal(showSetBodyweightLink({ activeKcal: 200, justFinished: true, bodyweightKg: null }), false);
  assert.equal(showSetBodyweightLink({ activeKcal: null, justFinished: true, bodyweightKg: 80 }), false);
});
```
- [ ] **Step 2:** Run. Expected: FAIL. **Step 3:** Implement. **Step 4:** PASS.
- [ ] **Step 5: `FlameIcon`.** Filled `Path`, `viewBox="0 0 24 24"`, `d="M12 2.5c.6 3 3.1 4.9 4.6 7.2 1 1.5 1.4 2.9 1.4 4.3a6 6 0 01-12 0c0-2.3 1.1-4 2.4-5.2.2 1.7 1 2.9 2.3 3.4-.4-3.3.1-6.6 1.3-9.7z"`. Static.
- [ ] **Step 6: Header.** Split `watchConnected` into two independent columns:
  - `heartRate != null` → HR column as today, plus `accessible` and `accessibilityLabel={t('workoutHeader.hrA11y', { bpm: String(heartRate) })}`.
  - `activeCal != null` → CAL column: `style={[styles.statCal, { flex: calColumnFlex(heartRate != null, !!calEstimated) }]}`, `accessible`, `accessibilityLabel` = `calA11yEstimated` or `calA11y` with `{ kcal: formatKcal(activeCal) }`. The label row is `hrLabelRow` with `<FlameIcon size={9} color={color.accent} />` and `statLabel` "CAL". The value is `statValue` with `numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}`: `{formatKcal(activeCal)}`, plus, when estimated, a nested `<Text style={styles.statEst}> {t('workoutHeader.est')}</Text>`.
  - New style `statEst: { fontFamily: font.monoMedium, fontSize: 11, color: color.text2 }`.
  - Order: TIME · VOLUME · SETS · [HR] · CAL. Update the prop docs: HR no longer implies a Watch, and CAL no longer needs HR.
- [ ] **Step 7:** `npx tsc --noEmit && npm test`. Expected: PASS.
- [ ] **Step 8:** `git commit -m "feat(workout): CAL column without a Watch, with est. for estimates"`

---

### Task 11: Summary card, bodyweight link, settings focus

**Files:** Modify `frontend/app/summary/[id].tsx` (after the stat grid ~561, styles ~969-1004, a bodyweight read near the `justFinished` parse ~194), `frontend/app/settings.tsx` (~219-230)

**Interfaces:** Consumes `FlameIcon`, `formatKcal`, `showSetBodyweightLink` (Task 10), `WorkoutOut.active_kcal/kcal_estimated` (Task 1), `getBodyweightKg`.

- [ ] **Step 1: Card.** Directly under `statGrid`, above `{/* PR BANNER */}`, when `workout.active_kcal != null`:
  - Container `kcalCard`: `surface1`, `borderWidth: 1`, `border`, radius 14, `paddingVertical: 14`, `paddingHorizontal: 12`, `marginBottom: 14`, row, `alignItems: 'center'`, gap 12. One `accessible` group labelled `summary.calA11yEstimated` / `summary.calA11y` with `{ kcal: formatKcal(...) }`.
  - Left column (`flex: 1`, gap 6): a row with gap 4 holding `FlameIcon 9 accent` and `statLabel` `t('summary.statCalories')`. Then `statValue`: `formatKcal(active_kcal)` + `<Text style={statUnit}> {t('summary.kcal')}</Text>` + (estimated) `<Text style={kcalEst}> {t('workoutHeader.est')}</Text>`. `kcalEst` = mono 500, 11, `text2`.
  - Right side (estimated only): `t('summary.caloriesEstimatedNote')`, mono 400 (`font.mono`), 11 / lineHeight 16, `text3`, `textAlign: 'right'`, `maxWidth: 150`, `numberOfLines={2}`.
- [ ] **Step 2: Link.** Load `bodyweightKg` with `getBodyweightKg()` in an effect, only when `justFinished`. When `showSetBodyweightLink(...)` is true, render the link in place of the card: `Pressable`, `accessibilityRole="link"`, `minHeight: 44`, row, gap 8, `paddingHorizontal: 2`, `marginTop: -6`, `marginBottom: 8`. Contents: `FlameIcon 14 text3`, `Text` (Space Grotesk 600 = `font.titleSemi`, 13.5, `accent`, `flex: 1`) `t('summary.setBodyweight')`, `ChevronRightIcon size 12 strokeWidth 2.4 accent`. `onPress={() => router.push('/settings?focus=bodyweight')}`.
- [ ] **Step 3: Settings focus.** `const { focus } = useLocalSearchParams<{ focus?: string }>(); useEffect(() => { if (focus === 'bodyweight') setBwOpen(true); }, [focus]);` The existing sheet does the rest.
- [ ] **Step 4:** `npx tsc --noEmit && npm test`. Expected: PASS. Typed routes must accept `/settings?focus=bodyweight`; if they don't, use the `{ pathname, params }` form.
- [ ] **Step 5:** `git commit -m "feat(summary): active calories card and the bodyweight nudge"`

---

### Task 12: Copy in five languages

**Files:** Modify `frontend/src/i18n/strings/en.ts`, `strings/{el,es,ru,zh-Hans}.json`, `src/i18n/{el,es,ru,zh-Hans}.state.json`, `src/i18n/strings.test.ts` (`NOT_A_COUNT`)

**Interfaces:** Produces the keys used in Tasks 10–11.

- [ ] **Step 1: English** in `en.ts`. New keys go after `'workoutHeader.cal'` and `'summary.statSets'`. Notes: `est.` "Abbreviation of 'estimated' after a calorie number. Max 4 characters, lower case in English." Label keys follow the existing "Upper case in English. Max N characters" pattern. a11y keys: "Screen-reader label. Not visible." Also update the `workoutHeader.cal` note: "active calories (Watch, heart-rate sensor or estimate)".

| key | en |
|---|---|
| `workoutHeader.est` | est. |
| `workoutHeader.calA11y` | {kcal} active calories |
| `workoutHeader.calA11yEstimated` | About {kcal} active calories, estimated |
| `workoutHeader.hrA11y` | Heart rate, {bpm} beats per minute |
| `summary.statCalories` | ACTIVE CALORIES |
| `summary.kcal` | kcal |
| `summary.caloriesEstimatedNote` | From your bodyweight and active time |
| `summary.calA11y` | Active calories, {kcal} |
| `summary.calA11yEstimated` | Active calories, about {kcal}, estimated from your bodyweight |
| `summary.setBodyweight` | Set your bodyweight to estimate calories |
| `health.ios.intro` (changed) | Save finished workouts as Traditional Strength Training, and read heart rate and calories live from Apple Watch, AirPods or another heart-rate sensor. |
| `health.ios.readHR.offDesc` (changed) | Live BPM from Apple Watch or AirPods |
| `health.ios.readHR.explainer` (changed) | This means one of two things, and iOS won't say which: Health is holding the data back, or nothing has recorded any yet. Heart rate needs an Apple Watch, or on iOS 26 and later AirPods or another heart-rate sensor, during the session. |
| `health.ios.readEnergy.explainer` (changed) | This means one of two things, and iOS won't say which: Health is holding the data back, or nothing has recorded any yet. Measured active energy needs an Apple Watch, or AirPods or another heart-rate sensor. Without one, Ischys estimates it from your bodyweight. |
| `settings.bodyweightSub` (changed) | Counts toward volume and calories |
| `settings.bodyweightText` (changed) | Used to count bodyweight movements — pull-ups, dips, push-ups — toward your volume, and to estimate calories when no heart rate is available. It's snapshotted onto each workout, so changing it never rewrites past sessions. |

  `NOT_A_COUNT` additions (reason `"date, time, rating or measured value, not a counted noun"`): `workoutHeader.calA11y`, `workoutHeader.calA11yEstimated`, `workoutHeader.hrA11y`, `summary.calA11y`, `summary.calA11yEstimated`. Translations phrase these as "label: value", so no plural agreement is needed.

- [ ] **Step 2: Translations.** Keep the existing terms: el ΘΕΡΜ / παλμοί; ru ККАЛ / пульс; zh 千卡 / 热量. el capitals carry no tonos.

| key | el | es | ru | zh-Hans |
|---|---|---|---|---|
| workoutHeader.est | εκτ. | est. | оц. | 估算 |
| workoutHeader.calA11y | {kcal} ενεργές θερμίδες | {kcal} calorías activas | Активные калории: {kcal} | 活动热量 {kcal} 千卡 |
| workoutHeader.calA11yEstimated | Περίπου {kcal} ενεργές θερμίδες, κατά εκτίμηση | Unas {kcal} calorías activas, estimadas | Активные калории: около {kcal}, по оценке | 活动热量约 {kcal} 千卡，估算值 |
| workoutHeader.hrA11y | Καρδιακός ρυθμός, {bpm} παλμοί ανά λεπτό | Frecuencia cardíaca, {bpm} pulsaciones por minuto | Пульс: {bpm} уд/мин | 心率，每分钟 {bpm} 次 |
| summary.statCalories | ΕΝΕΡΓΕΣ ΘΕΡΜΙΔΕΣ | CALORÍAS ACTIVAS | АКТИВНЫЕ КАЛОРИИ | 活动热量 |
| summary.kcal | kcal | kcal | ккал | 千卡 |
| summary.caloriesEstimatedNote | Από το σωματικό σου βάρος και τον ενεργό χρόνο | Según tu peso corporal y tu tiempo activo | По вашему весу и активному времени | 根据你的体重和活动时长估算 |
| summary.calA11y | Ενεργές θερμίδες, {kcal} | Calorías activas, {kcal} | Активные калории: {kcal} | 活动热量 {kcal} 千卡 |
| summary.calA11yEstimated | Ενεργές θερμίδες, περίπου {kcal}, κατά εκτίμηση από το σωματικό σου βάρος | Calorías activas, unas {kcal}, estimadas a partir de tu peso corporal | Активные калории: около {kcal}, оценка по вашему весу | 活动热量约 {kcal} 千卡，根据你的体重估算 |
| summary.setBodyweight | Όρισε το σωματικό σου βάρος για εκτίμηση θερμίδων | Indica tu peso corporal para estimar las calorías | Укажите свой вес, чтобы оценивать калории | 设置体重以估算热量 |
| health.ios.readHR.offDesc | Ζωντανοί παλμοί από Apple Watch ή AirPods | PPM en directo desde un Apple Watch o unos AirPods | Пульс в реальном времени с Apple Watch или AirPods | 来自 Apple Watch 或 AirPods 的实时 BPM |
| settings.bodyweightSub | Μετρά στον όγκο και στις θερμίδες | Cuenta para el volumen y las calorías | Учитывается в объёме и калориях | 计入训练量和热量 |

  Long changed strings:
  - **health.ios.intro**
    - el: Αποθήκευσε τις ολοκληρωμένες προπονήσεις ως Traditional Strength Training και διάβασε παλμούς και θερμίδες σε πραγματικό χρόνο από Apple Watch, AirPods ή άλλον αισθητήρα καρδιακού ρυθμού.
    - es: Guarda los entrenamientos terminados como Entrenamiento de fuerza tradicional y lee la frecuencia cardíaca y las calorías en directo desde un Apple Watch, unos AirPods u otro sensor de frecuencia cardíaca.
    - ru: Сохраняйте завершённые тренировки как Traditional Strength Training и получайте пульс и калории в реальном времени с Apple Watch, AirPods или другого датчика пульса.
    - zh: 将完成的训练保存为传统力量训练，并从 Apple Watch、AirPods 或其他心率传感器实时读取心率和卡路里。
  - **health.ios.readHR.explainer**
    - el: Αυτό σημαίνει ένα από δύο πράγματα και το iOS δεν λέει ποιο: το Health κρατάει τα δεδομένα ή τίποτα δεν έχει καταγράψει ακόμα. Ο καρδιακός ρυθμός απαιτεί Apple Watch ή, από το iOS 26 και μετά, AirPods ή άλλον αισθητήρα καρδιακού ρυθμού κατά τη διάρκεια της προπόνησης.
    - es: Esto significa una de dos cosas, y iOS no dirá cuál: Health está reteniendo los datos o nada los ha registrado todavía. La frecuencia cardíaca necesita un Apple Watch o, desde iOS 26, unos AirPods u otro sensor de frecuencia cardíaca durante la sesión.
    - ru: Это может означать одно из двух, и iOS не уточняет, что именно: Health не передаёт данные или пока ничего не записано. Для пульса нужны Apple Watch или, начиная с iOS 26, AirPods либо другой датчик пульса во время тренировки.
    - zh: 这意味着两种情况之一，而 iOS 不会说明是哪种：健康扣留了数据，或还没有任何数据被记录。心率需要在训练期间使用 Apple Watch，或在 iOS 26 及更高版本上使用 AirPods 或其他心率传感器。
  - **health.ios.readEnergy.explainer**
    - el: Αυτό σημαίνει ένα από δύο πράγματα και το iOS δεν λέει ποιο: το Health κρατάει τα δεδομένα ή τίποτα δεν έχει καταγράψει ακόμα. Η μετρημένη ενεργή ενέργεια απαιτεί Apple Watch ή AirPods ή άλλον αισθητήρα καρδιακού ρυθμού. Χωρίς αυτά, το Ischys την εκτιμά από το σωματικό σου βάρος.
    - es: Esto significa una de dos cosas, y iOS no dirá cuál: Health está reteniendo los datos o nada los ha registrado todavía. La energía activa medida necesita un Apple Watch, unos AirPods u otro sensor de frecuencia cardíaca. Sin ninguno, Ischys la estima a partir de tu peso corporal.
    - ru: Это может означать одно из двух, и iOS не уточняет, что именно: Health не передаёт данные или пока ничего не записано. Для измеренной активной энергии нужны Apple Watch, AirPods или другой датчик пульса. Без них Ischys оценивает её по вашему весу.
    - zh: 这意味着两种情况之一，而 iOS 不会说明是哪种：健康扣留了数据，或还没有任何数据被记录。测得的活动能量需要 Apple Watch、AirPods 或其他心率传感器。没有这些设备时，Ischys 会根据你的体重估算。
  - **settings.bodyweightText**
    - el: Χρησιμοποιείται για να μετράει τις κινήσεις με σωματικό βάρος — έλξεις, βυθίσεις, κάμψεις — στον όγκο σου και για να εκτιμά τις θερμίδες όταν δεν υπάρχει καρδιακός ρυθμός. Καταγράφεται σε κάθε προπόνηση, οπότε η αλλαγή του δεν ξαναγράφει παλιές συνεδρίες.
    - es: Se usa para contar los movimientos de peso corporal —dominadas, fondos, flexiones— en tu volumen y para estimar las calorías cuando no hay frecuencia cardíaca. Se guarda una instantánea en cada entrenamiento, así que cambiarlo nunca reescribe sesiones pasadas.
    - ru: Используется, чтобы учитывать упражнения с собственным весом — подтягивания, отжимания на брусьях, отжимания — в вашем объёме и оценивать калории, когда пульс недоступен. Значение фиксируется для каждой тренировки, поэтому его изменение не переписывает прошлые занятия.
    - zh: 用于将自重动作（引体向上、双杠臂屈伸、俯卧撑）计入训练量，并在没有心率数据时估算热量。每次训练时会记录当时的体重，因此修改体重不会改写过去的训练。

- [ ] **Step 3: Mark `manual`.** This uses the method of commit `6435534`: state = `{ enHash: hashEn(en), status: 'manual', <field>Hash: hashEn(value) }`. Save this helper to the scratchpad (not the repo) as `$SCRATCH/mark-manual.mjs`:

```js
// node mark-manual.mjs <frontendDir> <lang> <ns:key>...
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const [root, lang, ...keys] = process.argv.slice(2);
const { hashEn } = await import(join(root, 'scripts/i18n/core.mjs'));
const { LANGS } = await import(join(root, 'scripts/i18n/langs.mjs'));
const { strings } = await import(join(root, 'src/i18n/strings/en.ts'));
const L = LANGS[lang];
const read = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const ui = read(L.files.ui), plist = L.files.plist ? read(L.files.plist) : {}, plistEn = read('locales/en.json');
const state = read(L.files.state);
for (const key of keys) {
  const i = key.indexOf(':'), ns = key.slice(0, i), name = key.slice(i + 1);
  const en = ns === 'plist' ? plistEn[name] : strings[name]?.en;
  const value = ns === 'plist' ? plist[name] : ui[name];
  if (en == null || value == null) throw new Error(`${key}: missing English or ${lang} value`);
  state[key] = { enHash: hashEn(en), status: 'manual', [`${L.field}Hash`]: hashEn(value) };
}
writeFileSync(join(root, L.files.state), JSON.stringify(state, null, 2) + '\n');
```
  Run it for each of el, es, ru, zh-Hans with all 16 `ui:` keys above.
- [ ] **Step 4:** `node --test src/i18n/*.test.ts`. Expected: PASS: shipped (status, enHash, value hash), strings (`NOT_A_COUNT`), uppercase.
- [ ] **Step 5:** `git commit -m "feat(i18n): calorie and heart-rate sensor copy"`

---

### Task 13: Info.plist Health read string

**Files:** Modify `frontend/app.json` (`ios.infoPlist.NSHealthShareUsageDescription`), `frontend/locales/en.json`, `frontend/locales/zh-Hans.json`, `frontend/locales/ru.json`, `src/i18n/{zh-Hans,ru}.state.json`, `src/i18n/nativeLocales.test.ts`

The mechanism: `app.json` `infoPlist` is the base string. `expo.locales` ships `en` and `zh-Hans` as `InfoPlist.strings`. `ru.json` is kept translated but not shipped (`nativeLocales.test.ts`). el and es have no plist file.

- [ ] **Step 1: Failing guard test** in `nativeLocales.test.ts`:

```ts
import plistEn from '../../locales/en.json' with { type: 'json' };
test('app.json Health usage strings match locales/en.json', () => {
  const { expo } = app as any;
  for (const k of ['NSHealthShareUsageDescription', 'NSHealthUpdateUsageDescription'])
    assert.equal(expo.ios.infoPlist[k], (plistEn as Record<string, string>)[k], k);
});
test('the Health read string names AirPods', () => assert.match((plistEn as any).NSHealthShareUsageDescription, /AirPods/));
```
- [ ] **Step 2:** Run. Expected: the second test FAILs.
- [ ] **Step 3:** Set the value in both `app.json` and `locales/en.json`: "Ischys reads your heart rate and active energy during a workout when an Apple Watch, AirPods or another heart-rate sensor is recording it, and your bodyweight when you choose to fill it in from Health."
  - zh-Hans: 当 Apple Watch、AirPods 或其他心率传感器在训练期间记录时，Ischys 会读取你的心率和活动能量；当你选择从健康中填入体重时，Ischys 会读取你的体重。
  - ru: Ischys считывает ваш пульс и активную энергию во время тренировки, когда их записывают Apple Watch, AirPods или другой датчик пульса, и ваш собственный вес, когда вы решите заполнить его из приложения «Здоровье».

  Then `node $SCRATCH/mark-manual.mjs . zh-Hans plist:NSHealthShareUsageDescription` and the same for `ru`.
- [ ] **Step 4:** `npm test`. Expected: PASS.
- [ ] **Step 5:** `git commit -m "feat(ios): Health read permission names AirPods and other sensors"`

---

### Task 14: Android estimate pass-through check

**Files:** none new. This checks the Android half of Tasks 7–9.

- [ ] **Step 1: Pin the Android rule.** Add one test to `calorieSelection.test.ts`. On Android the measured energy is the Wear session's only, so with no Wear energy the estimate is written: `assert.deepEqual(healthEnergy(null, { kcal: 180, estimated: true }), { kcal: 180, estimated: true })`. It should already pass.
- [ ] **Step 2: Compile.** `npx expo prebuild -p android --no-install && (cd android && ./gradlew compileDebugKotlin)`. Expected: BUILD SUCCESSFUL. `WorkoutEntries.kt` `save()` already writes `ActiveCaloriesBurnedRecord` when `energyKcal > 0`. Wear (`ActiveCalories.kt`) is untouched.
- [ ] **Step 3:** If prebuild changed tracked files, revert them (`android/` is generated). Commit only test changes: `git commit -m "test(calories): Android writes the estimate when no Wear energy"`

---

### Task 15: Verification

**Files:** none (fixes found here get their own commit)

- [ ] **Step 1:** `npm test`. Expected: all pass, count = baseline + new tests.
- [ ] **Step 2:** `npx tsc --noEmit`. Expected: no output.
- [ ] **Step 3:** `npm run test:watch`. Expected: all Watch logic suites pass, unchanged.
- [ ] **Step 4: iOS simulator build.** This needs the sandbox off for simctl/CoreSimulator. Tell the user that's why.
  ```
  npx expo prebuild -p ios --no-install && (cd ios && pod install)
  xcrun simctl list runtimes | grep iOS   # need an iOS 26.x runtime
  xcodebuild -workspace ios/Ischys.xcworkspace -scheme Ischys -configuration Debug \
    -destination 'platform=iOS Simulator,name=iPhone 17,OS=26.<x>' \
    -derivedDataPath /Volumes/Archive/ischys-build/phone-calories build
  ```
  Expected: `** BUILD SUCCEEDED **`. Use the device name the runtime actually offers.
- [ ] **Step 5: Simulator check (iOS 26, no Watch paired).** Start Metro with `npx expo start --port 8082`. Install the app with `xcrun simctl install booted <.app>`, then launch it with `RCT_jsLocation=localhost:8082` per the simulator-testing memory. Stream the logs: `xcrun simctl spawn booted log stream --predicate 'subsystem == "app.ischys.mobile"'`. Then:
  1. Settings → set bodyweight 80 kg. Health → Connect, allow everything.
  2. Start an empty workout. Log shows `started`. The header shows `CAL` with a flame and "`N est.`" growing about 3.3 kcal/min. Take a screenshot (`xcrun simctl io booted screenshot`).
  3. After 3+ min, log a set, then Finish. The Summary shows the ACTIVE CALORIES card with " est." and the note.
  4. Open the simulator's Health app → Browse → Activity → Workouts: **exactly one** Traditional Strength Training entry with Active Energy ≈ the card's value. Screenshot.
  5. Clear the bodyweight, then run a 1-min workout. No CAL column, and the just-finished Summary shows the "Set your bodyweight…" link. Tapping it opens the bodyweight sheet.
  6. If the session reports `failed` on the simulator, record that. Steps 2–4 must still pass via the estimate and the plain `saveWorkout` path; the session path then moves to the device checklist.
- [ ] **Step 6: Android compile.** Same as Task 14 Step 2, plus `(cd android && ./gradlew :app:assembleDebug)`. Expected: BUILD SUCCESSFUL.
- [ ] **Step 7: Owner real-device checklist** (put in the PR description; install only after `main` with 0010 is merged in):
  - [ ] AirPods Pro 3 in, iOS 26, no Watch: the HR column appears within a minute. CAL drops " est." once the builder reaches ≥ 50 % of the estimate. Take one AirPod out for > 2 min and " est." comes back.
  - [ ] First phone session: the "workout data while locked" system prompt appears. Deny it and the header shows the estimate only, with no error.
  - [ ] Phone locked in a pocket for 60+ min with AirPods: the session survives, the value is sensible at unlock, and finish saves **one** entry with HR samples.
  - [ ] Finish while locked (via Watch or Live Activity if available): if Console shows `finishWorkout gave no workout`, Health still has exactly one entry (refind or plain write).
  - [ ] Watch paired + app installed, Watch on wrist: no phone session (log has no `started`), and the Watch path is unchanged.
  - [ ] Watch paired but left at home: the phone session starts about 30 s after Start.
  - [ ] Watch app started late (after the phone session began): the phone session is discarded (`log`), the Watch records, and finish gives exactly one Health entry.
  - [ ] Move ring after a phone-only AirPods workout: it adds about the measured kcal, not double. The iPhone's own step energy is no longer copied into the Ischys entry.
  - [ ] Edit a phone-session workout's time in Edit Workout: the entry is replaced, energy is kept, and `ischys_estimated` is kept when it was an estimate.
  - [ ] Another profile active: the estimate column shows with that profile's bodyweight. No HR, and nothing in Health.
  - [ ] Android phone without Wear: the Health Connect exercise session has an Active calories record equal to the estimate.

---

## Decisions and gaps this plan resolves

1. **Spec "chip" vs design "column":** a column (README design call 1). The estimate is marked with " est." in `text2`, not "~".
2. **Translations:** the README says "through the usual translation workflow", but this run requires hand-written translations marked `manual` in all four languages (Task 12).
3. **InfoPlist localization:** only en and zh-Hans ship. ru is translated but not shipped (owner rule, guarded by `nativeLocales.test.ts`). el and es have no plist file. Task 13 also adds a guard that keeps `app.json` and `locales/en.json` in sync, since nothing did before.
4. **Bodyweight is per profile** (`profileKey`). So the estimate shows for any profile, while HR, measured values, the phone session and Health stay owner-only (design call 12).
5. **"Same formula Wear uses":** Wear's `ActiveCalories.kt` subtracts the same 1 MET resting burn from a measured total. It does not multiply a MET. The phone estimate is `(3.5 − 1) × kg × h`, consistent in spirit. Wear is not changed.
6. **No pause on the phone:** active time = elapsed. The README's "paused" line applies only to the Watch's own value.
7. **Health Connect has no custom metadata:** the Android estimate keeps `Metadata.manualEntry`, which is already its recording method. iOS uses the `ischys_estimated` key.
8. **Energy copied from other sources:** iOS now sums only Watch-recorded energy (a device-model predicate). Android now writes Wear energy or the estimate, never the store's aggregate of other apps. This changes existing behaviour on purpose, following the spec's side-issue fix.
9. **Phone session vs #167 handshake:** the session is saved only in the branch where the phone was already going to call `saveWorkout`. The decision to save or discard comes after `phoneFinishPlan`/`watchSaves.wait`. `healthWritable` matches `phoneWillWrite`, so an unreachable Watch is always queued a discard. The entry's writer is `'phone'`, so the late-save backstop and the duplicate sweep apply unchanged. No edits to `watchFinish.ts`, `watchSave.ts` or `lateWatchSave.ts`.
10. **Estimate on top of a weak builder:** the top-up sample is `estimate − builderKcal`, flagged, so the HKWorkout's total equals the shown estimate and nothing is deleted.
11. **The session outlives the screen:** the tracker is module-level, so `_layout`'s Watch-finish path can end or discard it. After a relaunch, native `start` recovers the session (`recoverActiveWorkoutSession`), and a finish with no tracker state discards any orphan.
12. **Migration 0011 with idx 10 absent** until favourites merges. This is safe at runtime, but a device must never get 0011 before 0010 (drizzle `when` ordering). Merge order: favourites first.
13. **Backups / CSV:** calories are not exported, the same as `avg_hr`. Edit Workout keeps the stored value even when the duration changes (README 05).
14. **Untestable on the Mac:** live HR from AirPods, the lock-screen prompt, the nil/nil bug, and Watch/iPhone sessions running at once. All are on the device checklist. Risk: `startWatchApp` while an iPhone session runs may behave differently on device. That is checklist item 6.
