# Share workouts as text (#181) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Share Today / This week / This month of workouts as plain text from the History tab, and one workout as text from the Share workout sheet, via Copy or the system share sheet.

**Architecture:** A pure, node-tested formatter (`src/domain/shareText.ts`) turns workouts into text and owns the range rules. A thin repo (`src/data/shareTextRepo.ts`) reads completed workouts since a date from the active profile's database. A new `ShareTextSheet` (History) and an Image / Text switch inside the existing `ShareWorkoutSheet` (Summary) render it. Copy uses `expo-clipboard` (new native module).

**Tech Stack:** Expo SDK 57, React Native 0.86, expo-router, drizzle-orm + expo-sqlite, `node --test` with type stripping for pure modules, `tsc --noEmit`.

**Spec:** `docs/superpowers/specs/2026-12-16-share-as-text-design.md`
**Designs (binding for UI):** artifact `PvcgEJysSvZiopDP1bEe83`, folder `project/design_handoff_share_as_text/` (`README.md` + `STX-01`, `STX-02`, `STX-02L`, `STX-03`, `STX-04`). Read them with the claude-artifacts `read_file` tool. The README's numbers win over this plan for any visual value.

All paths are relative to `frontend/` unless they start with `docs/`. Run every command from `frontend/`.

## Global Constraints

- Read `frontend/AGENTS.md`: use the Expo v57 docs (https://docs.expo.dev/versions/v57.0.0/) for any Expo API.
- Never edit `frontend/ios/` or `frontend/android/` (prebuild output). No version bumps (`app.json` untouched).
- Colours only from `color.*` / `accentA()` in `src/theme/tokens.ts`; stylesheets are `themed(() => StyleSheet.create(...))`, components call `useThemed()`. Light mode must work.
- Display capitals through `upperDisplay` (guarded by `src/i18n/uppercase.test.ts`); no `textTransform: 'uppercase'`.
- Every user-visible string through `t()` with a key in `src/i18n/strings/en.ts`, translated in el, es, ru, zh-Hans with a state entry (`strings.test.ts`, `shipped.test.ts`).
- Node-tested modules import siblings with the `.ts` extension and never import native modules (`db/client`, expo-*, react-native, `theme/tokens`).
- No AI wording anywhere in the app's copy.
- Commit messages conventional (`feat(history): …`), **no** Co-Authored-By or AI attribution, no infra details. Never name competitor apps.
- Metro for simulator checks on port **8082**, never 8081.

## Review Focus

1. **A week that starts in the previous month** (today Wed 2 Dec, Monday was 30 Nov). This week then holds more than This month; the repo must read from the earlier of the three starts. Pinned in Task 2 (`earliestStart`) and used in Task 3.
2. **Sets that aren't plain weight × reps:** a weighted set with no weight, a set with no reps, a bodyweight set with added load, an unfinished (not done) set, and an exercise whose sets are all unfinished. Pinned in Task 2's `set line` tests.
3. **Pounds and comma-decimal languages:** 87.5 kg shows as `87,5 kg` in el/es/ru, and `193 lb` for a lb user. Pinned in Task 2.
4. **Boundaries in local time:** a workout started at 00:00 today counts as Today; 23:59 yesterday doesn't. Pinned in Task 2's `rangeStart` tests.
5. **Catalog vs custom names:** catalog exercises appear under their translated name, custom ones as typed. Pinned in Task 3 by using `exerciseLabel` and in Task 2 by passing names through unchanged.

---

## File map

| Path | Action | Responsibility |
|---|---|---|
| `src/i18n/strings/en.ts`, `src/i18n/strings/{el,es,ru,zh-Hans}.json`, `src/i18n/{el,es,ru,zh-Hans}.state.json`, `src/i18n/strings.test.ts` | modify | copy |
| `src/domain/setBadge.ts` (+ test) | create | `setBadge` moved out of `components/workout/types.ts` so pure code can use it |
| `src/components/workout/types.ts` | modify | re-export `setBadge` from the domain module |
| `src/domain/shareText.ts` (+ `shareText.test.ts`) | create | ranges and text formatting, pure |
| `src/data/shareTextRepo.ts` | create | read completed workouts as `ShareWorkout[]` |
| `src/components/ShareTextSheet.tsx` | create | STX-02 / 03 sheet |
| `src/components/CopiedToast.tsx` | create | "Copied" toast, same look as `FavouriteToast` |
| `app/(tabs)/history.tsx` | modify | STX-01 header button |
| `src/components/ShareWorkoutSheet.tsx` | modify | STX-04 Image / Text switch |
| `package.json` | modify | `expo-clipboard` |

---

### Task 1: Strings

**Files:** `src/i18n/strings/en.ts`, the four `strings/*.json`, the four `*.state.json`, `src/i18n/strings.test.ts`

- [ ] **Step 1: Add the English entries** (each `{ en, note }`; group them after the `history.*` entries):

| key | en | note |
|---|---|---|
| `shareText.button` | Share as text | Accessibility label of the share button in the History header. |
| `shareText.title` | Share as text | Title of the share-as-text sheet. Max 24 characters. |
| `shareText.sub` | Your workouts as plain text, ready to paste anywhere. | Line under the sheet title. |
| `shareText.today` | Today | Range button. Max 12 characters. Also the title line of the shared text. |
| `shareText.week` | This week | Range button (Monday to now). Max 12 characters. Also the title line of the shared text. |
| `shareText.month` | This month | Range button (the 1st to now). Max 12 characters. |
| `shareText.preview` | Preview | Small capitals label above the text preview. |
| `shareText.emptyToday` | No workouts today | Empty preview title. |
| `shareText.emptyWeek` | No workouts this week | Empty preview title. |
| `shareText.emptyMonth` | No workouts this month | Empty preview title. |
| `shareText.emptySub` | Pick a longer range, or finish a workout first. | Empty preview body. |
| `shareText.copy` | Copy | Button that copies the text. Max 10 characters. |
| `shareText.copied` | Copied | Toast after copying. |
| `shareText.image` | Image | Share workout sheet switch: the image card. |
| `shareText.text` | Text | Share workout sheet switch: plain text. |
| `shareText.legend` | Sets: W warm-up, D drop set, F to failure; numbered sets are working sets. | Line in the shared text. Keep W, D and F as the letters the app shows. |
| `shareText.note` | Note: {text} | Line in the shared text; {text} is the user's note. |
| `shareText.bodyweight` | bodyweight | Weight of a bodyweight set in the shared text, lower case. |
| `shareText.reps` | {count} reps | A set with no weight in the shared text. |
| `shareText.hm` | {h}h {m}m | Workout duration over an hour in the shared text, e.g. 1h 05m. |
| `shareText.m` | {m}m | Workout duration under an hour. |

`shareText.reps` has `plural: 'count'`. The range counts reuse `history.count`; Share reuses `summary.share`.

- [ ] **Step 2: Add `shareText.note`, `shareText.hm`, `shareText.m` to `NOT_A_COUNT`** in `src/i18n/strings.test.ts`, value `"name, label or text value, not a count"`.

- [ ] **Step 3: Add the translations** (keys without the `ui:` prefix):

| key | el | es | ru | zh-Hans |
|---|---|---|---|---|
| button / title | Κοινοποίηση ως κείμενο | Compartir como texto | Поделиться текстом | 以文本分享 |
| sub | Οι προπονήσεις σου σε απλό κείμενο, έτοιμες να τις επικολλήσεις όπου θέλεις. | Tus entrenamientos en texto plano, listos para pegar donde quieras. | Ваши тренировки простым текстом — вставляйте куда угодно. | 你的训练记录，纯文本格式，可粘贴到任何地方。 |
| today | Σήμερα | Hoy | Сегодня | 今天 |
| week | Αυτή την εβδομάδα | Esta semana | Эта неделя | 本周 |
| month | Αυτόν τον μήνα | Este mes | Этот месяц | 本月 |
| preview | Προεπισκόπηση | Vista previa | Предпросмотр | 预览 |
| emptyToday | Καμία προπόνηση σήμερα | Ningún entrenamiento hoy | Сегодня тренировок нет | 今天没有训练 |
| emptyWeek | Καμία προπόνηση αυτή την εβδομάδα | Ningún entrenamiento esta semana | На этой неделе тренировок нет | 本周没有训练 |
| emptyMonth | Καμία προπόνηση αυτόν τον μήνα | Ningún entrenamiento este mes | В этом месяце тренировок нет | 本月没有训练 |
| emptySub | Διάλεξε μεγαλύτερο διάστημα ή ολοκλήρωσε πρώτα μια προπόνηση. | Elige un periodo más largo o termina antes un entrenamiento. | Выберите период подлиннее или сначала завершите тренировку. | 选择更长的时间范围，或先完成一次训练。 |
| copy | Αντιγραφή | Copiar | Копировать | 复制 |
| copied | Αντιγράφηκε | Copiado | Скопировано | 已复制 |
| image | Εικόνα | Imagen | Картинка | 图片 |
| text | Κείμενο | Texto | Текст | 文本 |
| legend | Σετ: W προθέρμανση, D drop set, F μέχρι αποτυχίας· τα αριθμημένα είναι σετ εργασίας. | Series: W calentamiento, D serie descendente, F al fallo; las numeradas son series efectivas. | Подходы: W разминка, D дроп-сет, F до отказа; пронумерованные — рабочие. | 组：W 热身，D 递减组，F 力竭；带数字的是正式组。 |
| note | Σημείωση: {text} | Nota: {text} | Заметка: {text} | 备注：{text} |
| bodyweight | σωματικό βάρος | peso corporal | собственный вес | 自重 |
| reps | {count} επαναλήψεις | {count} repeticiones | {count} повт. | {count} 次 |
| hm | {h}ώ {m}λ | {h} h {m} min | {h} ч {m} мин | {h}小时{m}分 |
| m | {m}λ | {m} min | {m} мин | {m}分 |

(`button` and `title` share one translation. Use the plural forms each language file already uses for `{count}` keys; copy the shape from `history.count` in that file. Check terms against what ships: e.g. zh uses 组 for sets.)

- [ ] **Step 4: Mark the new translations `manual` in each state file**, with the same node script as Task 1 Step 4 of `docs/superpowers/plans/2026-12-05-exercise-edit-favourites.md`, `KEYS` set to the 21 keys above.

- [ ] **Step 5: Run** `node --test src/i18n/*.test.ts` — expected: all pass.

- [ ] **Step 6: Commit** `feat(i18n): strings for sharing workouts as text`

---

### Task 2: Pure formatter and ranges

**Files:**
- Create: `src/domain/setBadge.ts`, `src/domain/setBadge.test.ts`, `src/domain/shareText.ts`, `src/domain/shareText.test.ts`
- Modify: `src/i18n/t.ts` (add `tFor`)
- Modify: `src/components/workout/types.ts` (replace the `setBadge` body with `export { setBadge } from '../../domain/setBadge.ts';`)

**Interfaces — Produces:**
```ts
export type ShareRange = 'today' | 'week' | 'month';
export type ShareSet = { type: SetType; weightKg: number | null; reps: number | null; done: boolean; isPr: boolean; rpe: number | null };
export type ShareExercise = { name: string; note: string | null; kind: ExerciseKind; sets: ShareSet[] };
export type ShareWorkout = { id: string; name: string; startedAt: number; durationSeconds: number; notes: string | null; exercises: ShareExercise[] };

export function rangeStart(range: ShareRange, now: Date): Date;          // local 00:00 of today / ISO Monday / the 1st
export function earliestStart(now: Date): Date;                          // min of the three
export function inRange(ws: ShareWorkout[], range: ShareRange, now: Date): ShareWorkout[]; // startedAt >= start, oldest first
export function defaultRange(ws: ShareWorkout[], now: Date): ShareRange; // today if non-empty, else week if non-empty, else month
export function rangeText(ws: ShareWorkout[], range: ShareRange, now: Date, unit: Unit, lang: Lang): string;
export function workoutText(w: ShareWorkout, unit: Unit, lang: Lang): string; // the single-workout share (STX-04)
```
`name` arrives already display-ready (the repo translates it); the formatter never translates names.

- [ ] **Step 1: Move `setBadge`** to `src/domain/setBadge.ts` unchanged (import `SetType` from `../api/types.ts`), re-export from `types.ts`, and add `setBadge.test.ts`: `[warmup, normal, normal, drop, normal, failure]` → `W 1 2 D 3 F`.

- [ ] **Step 2: Write `shareText.test.ts`** with a fixed `now = new Date(2026, 11, 16, 9, 0)` (Wed 16 Dec 2026, local) and these tests:
  - `rangeStart`: today → `new Date(2026,11,16)`, week → `new Date(2026,11,14)`, month → `new Date(2026,11,1)`.
  - `earliestStart` with `now = new Date(2026,11,2,9)` → `new Date(2026,10,30)` (Monday in November).
  - `inRange`: a workout at `new Date(2026,11,16,0,0)` is in today; one at `new Date(2026,11,15,23,59)` is not; results sorted oldest first even if input is newest first.
  - `defaultRange`: workout today → `'today'`; only Monday → `'week'`; only the 3rd → `'month'`; none → `'month'`.
  - set lines (en, kg), each as the exact line inside `workoutText` output:
    - warm-up 60 kg × 8 → `  W  60 kg × 8`
    - first working set 90 kg × 5, RPE 8.5, PR → `  1  90 kg × 5 · RPE 8.5 · PR`
    - bodyweight kind, weight null, 10 reps → `  1  bodyweight × 10`
    - bodyweight kind, 7.5 kg added, 8 reps → `  1  bodyweight +7.5 kg × 8`
    - weighted, weight null, 12 reps → `  1  12 reps`
    - weighted, 100 kg, reps null → `  1  100 kg`
    - weight and reps both null → no line
    - `done: false` → no line, and it doesn't take a working-set number (badges come from done sets only)
    - an exercise whose sets are all not done → exercise left out entirely
  - units and language: 87.5 kg in `lang 'es'` → `87,5 kg`; 87.5 kg as `lb` in `en` → `` `${weightLabel(87.5, 'lb', 'en')} lb` `` (whatever rounding the app already uses).
  - `workoutText` header line: `## Mon 14 Dec · Upper A · 1h 12m` for 4320 s; `· 58m` for 3480 s; the workout note line `Note: …` comes right after the header when present and is absent when null; an exercise note appears as `Note: …` under the exercise name.
  - `rangeText(…, 'week', …)`: first line `Ischys · This week`, second line `<fmtShortDay(Mon 14)> – <fmtLongDay(now)> · 2 workouts`, third the legend, then a blank line, then workouts separated by one blank line, exercises separated by one blank line. `'today'` second line is `fmtLongDay(now) · 1 workout` (no span); `'month'` first line uses the month name from `fmtMonthNames(lang)[now.getMonth()]` in place of "This month".

- [ ] **Step 3: Run** `node --test src/domain/shareText.test.ts src/domain/setBadge.test.ts` — expected: FAIL, module not found.

- [ ] **Step 4: Implement `src/domain/shareText.ts`.** Weights via `weightLabel` + `unitLabel` from `units.ts`; dates via `fmtShortDay` / `fmtLongDay` / `fmtMonthNames` from `lib/format.ts`; copy via a new `export function tFor(lang: Lang): (key: string, vars?: Vars) => string` in `src/i18n/t.ts` (`createTranslator(lang, tables, strings)`; `t` becomes `tFor(getLang())(key, vars)`), so `lang` decides the copy. Counts reuse `history.count`.

- [ ] **Step 5: Run** the two tests, then `npm run typecheck` — expected: PASS, no errors.

- [ ] **Step 6: Commit** `feat(history): format workouts as shareable text`

---

### Task 3: Repo

**Files:** Create `src/data/shareTextRepo.ts`

**Interfaces — Consumes:** `ShareWorkout` (Task 2). **Produces:**
```ts
export async function listShareWorkoutsSince(fromMs: number): Promise<ShareWorkout[]>; // completed, startedAt >= fromMs, oldest first
export async function getShareWorkout(workoutId: string): Promise<ShareWorkout | null>;
```

- [ ] **Step 1: Implement** with the same query shape as `gatherCompleted` in `src/data/exportRepo.ts` (workouts → workoutExercises → exercises → workoutSets, ordered by position), on `db` from `../db/client` (the active profile's connection). Add: `w.notes` for the workout note, `we.note` for the exercise note, `exercises.kind`, and the name via `exerciseLabel({ id, name, isCustom }, getLang())`. Filter with `status = 'completed'` and `gte(startedAt, fromMs)`. Not node-tested (native db); keep it a thin mapping.

- [ ] **Step 2:** `npm run typecheck` — expected: no errors.

- [ ] **Step 3: Commit** `feat(history): read workouts for sharing as text`

---

### Task 4: Share as text sheet and History button (STX-01, 02, 02L, 03)

**Files:** Create `src/components/ShareTextSheet.tsx`, `src/components/CopiedToast.tsx`; modify `app/(tabs)/history.tsx`, `package.json`

**Interfaces — Consumes:** `listShareWorkoutsSince`, `earliestStart`, `inRange`, `defaultRange`, `rangeText`. **Produces:** `<ShareTextSheet visible onClose />`, `<CopiedToast visible bottom />`.

- [ ] **Step 1: Install** `npx expo install expo-clipboard` and confirm `package.json` gained it at the SDK 57 version.

- [ ] **Step 2: Build the sheet from STX-02 / STX-03 and the README**, using the ischys-design-handoff skill's section-by-section method with the STX files as source of truth. Behaviour:
  - On open: `listShareWorkoutsSince(earliestStart(now).getTime())` once; `now` fixed at open; select `defaultRange`.
  - Range buttons show `history.count` for `inRange(...).length`; radio accessibility (`accessibilityRole="radio"`, `accessibilityState={{ checked }}`).
  - Preview shows `rangeText(...)` for the selected range in a scrollable mono box; span label on the right in `upperDisplay`.
  - Empty range: STX-03 empty box, Copy and Share disabled at opacity 0.4.
  - Copy: `Clipboard.setStringAsync(text)`, `haptics.light()`, `CopiedToast` 1600 ms above the buttons. Share: `Share.share({ message: text })` from react-native.
  - Uses `DraggableSheet`; works in light mode via tokens (STX-02L).

- [ ] **Step 3: History header button (STX-01).** 34×34 radius 9 `surface2`, share glyph 17 `text2`, right of the count, `gap: 12`, `accessibilityLabel={t('shareText.button')}`. Hidden while History is empty. Opens the sheet.

- [ ] **Step 4:** `npm run typecheck && npm test` — expected: pass.

- [ ] **Step 5: Simulator check** (Metro on 8082): open the sheet with workouts today, with none today, and in light mode; Copy then paste in Notes; Share opens the system sheet. Compare against STX-02/02L/03 side by side.

- [ ] **Step 6: Commit** `feat(history): share workouts as text`

---

### Task 5: Image / Text switch on the Share workout sheet (STX-04)

**Files:** Modify `src/components/ShareWorkoutSheet.tsx`

**Interfaces — Consumes:** `getShareWorkout`, `workoutText`, `CopiedToast`.

- [ ] **Step 1: Add the segmented switch** from STX-04 above the preview: Image (default, today's card and Save image, unchanged) and Text. Text shows `workoutText(...)` for this workout in the same square box size, and the secondary button becomes Copy (same behaviour as Task 4). Share sends the text in Text mode and the image in Image mode. Load the workout with `getShareWorkout(summary.workout.id)` when Text is first chosen.

- [ ] **Step 2:** `npm run typecheck && npm test` — expected: pass.

- [ ] **Step 3: Simulator check:** finish or open a workout's summary, switch to Text, Copy, Share; the Image mode still saves and shares the card as before.

- [ ] **Step 4: Commit** `feat(summary): share a workout as text`

---

### Task 6: Wrap-up

- [ ] **Step 1:** `npm run typecheck && npm test` on the whole branch — expected: pass.
- [ ] **Step 2:** Note in the PR description that `expo-clipboard` needs a native rebuild (prebuild) for both platforms before release, and that the PR `Closes #181`.
