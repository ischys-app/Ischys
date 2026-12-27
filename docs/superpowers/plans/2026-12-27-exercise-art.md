# Our Own Exercise Art Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the CC BY-SA exercise line art with pictures generated from the muscle-map body: posed figure, equipment, three frames, the exercise's muscles lit in the user's accent, for both figures.

**Architecture:** A Python/Blender tool (`tools/exercise-art/`) poses the shared CC0 body from short per-movement recipes, renders lookup maps and traces them into flat vector frames with one path per muscle region. A Node script turns the tool output into generated TypeScript. The app's `ExerciseArt` draws the layers and colours regions at runtime from the exercise's own muscles and the current accent.

**Tech Stack:** Python 3.13 (Blender 5.3's), numpy, shapely, contourpy, Blender Cycles (CPU); Node ESM scripts; React Native + react-native-svg; `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-27-exercise-art-design.md`

## Global Constraints

- Design first: no app code (Tasks 9–14) before the design pages of Task 1 exist. Those pages and their README are the source of truth for every colour, size and crop.
- Never name a competing app anywhere (code, comments, docs, commits, PRs).
- No AI attribution in commits or PRs.
- The art is ours; nothing with another party's licence or attribution duty enters the repo. Body assets are MakeHuman CC0 (`tools/muscle-map/mh/`, fetched by `fetch.sh`, git-ignored).
- `tools/muscle-map/out/male/bodymap.json` and `out/female/bodymap.json` must be byte-identical before and after this work.
- Generated art source for both figures together: at most about 4 MB (today 3.5 MB). If the measured total exceeds it after the three reductions in the spec, stop and report the number; do not drop frames or the female figure.
- Big build output and Blender renders go under `/Volumes/Archive/ischys-build/exercise-art/`, not the system disk. Check `df -h /System/Volumes/Data` before a full run.
- Regions are exactly the 19 names in `frontend/src/domain/muscleMap.ts` `MUSCLE_REGIONS`.
- Source files import siblings with the `.ts` extension (node --test resolves them itself).
- Male body = `m1` with `SCULPT=0.14,0.08,0.18`; female = `f2`, no sculpt.
- Lit colour = the current accent (`color.accent`), read at render; helper = the same accent at the strength the design README gives. Never a fixed hex.
- A movement that cannot be posed convincingly gets no picture and is listed in `tools/exercise-art/unposed.md`.

## Review Focus

1. An exercise with no muscles at all (custom, or edited to none): the picture draws with every region idle; nothing throws.
2. A slug present for one figure and missing for the other: the build fails; the app never has to handle it.
3. The achromatic palette, where the accent is close to the text colour: helper and idle colours stay distinguishable (different resolved values) in both themes.
4. The figure setting changing while a list of avatars is mounted: every mounted picture switches figure without a remount.
5. A slug that exists in the art but has no Lock Screen image (or the reverse): the widget build fails rather than shipping a card with a blank slot.

---

## File Structure

- `tools/bodylib/` (new): `mhlib.py`, `body.py`, `physique.py` — moved out of `tools/muscle-map/`, imported by both tools.
- `tools/muscle-map/`: `build.py`, `trace.py`, `compose.py`, `shapes.py` stay; import from `../bodylib`.
- `tools/exercise-art/` (new): `rig.py` (poser), `kit.py` (equipment), `families.py` (movement families), `recipes/*.py` (one file per family), `mapping.json` (exercise id → recipe), `coverage.json` (the 174 ids that must be covered), `render.py` (Blender), `trace.py`, `sheet.py` (contact sheet), `test_rig.py`, `run.sh`, `README.md`, `out/{male,female}/art.json`, `unposed.md`.
- `frontend/scripts/build-exercise-art.mjs`: rewritten (tool output → generated modules). `frontend/scripts/exercise-art-overrides.json`: deleted.
- `frontend/src/data/exerciseArt.generated.ts`: rewritten (index + per-figure data; exact split is the builder's, see Task 9).
- `frontend/src/lib/exerciseArt.ts`: new types and lookup. `frontend/src/domain/exerciseArtLit.ts` (new): which regions are lit. `frontend/src/lib/bodyFigure.ts` (new): synchronous figure store.
- `frontend/src/components/ExerciseArt.tsx`, `ExerciseAvatar.tsx`, `workout/ExerciseCard.tsx`, `DemoSlot.tsx`: layered rendering and call sites.
- `frontend/scripts/build-widget-art.mjs`: stills from the new data.
- `NOTICE`, `README.md`, `frontend/src/i18n/strings/*`, `frontend/src/data/bodyMap.ts` (comment): credits.

---

### Task 1: Design pages

**Files:**
- Create (Design project artifact, slug `b9a574e8-99aa-4697-83fa-9f689bc90e74`): `project/design_handoff_exercise_art/README.md`, `EXA-01-Detail-Loop.dc.html`, `EXA-02-Workout-Card.dc.html`, `EXA-03-List-Row.dc.html`, `EXA-04-Lock-Screen.dc.html`, `EXA-05-Female.dc.html`, `EXA-01L-Detail-Light.dc.html`, `EXA-06-Mono-Palette.dc.html`; register each in `project/compat.json`.

**Interfaces:**
- Produces: README values every later task reads: colour of `body`, `equipment`, `idle`, `helper` (accent strength), `main`; whether the 34 pt card and 44 pt avatar show lit regions or body + equipment only; the tight-crop rule (margin around the figure's bounding box); whether the Lock Screen still stays one colour.

- [ ] **Step 1:** Re-render the five spike movements (squat, deadlift, bench press, pull-up, dumbbell curl) for male and female from the scratch spike, at the three app sizes (170, 44, 34 pt) and the 46 pt Lock Screen slot.
- [ ] **Step 2:** Build the eight pages in the app's existing frames (copy `support.js` and `ios-frame.jsx` usage from `project/design_handoff_muscle_map_v2/`), dark and light, default accent and the achromatic palette.
- [ ] **Step 3:** Write the README with the values listed under Produces, each as a token name or an exact number.
- [ ] **Step 4:** Publish with `publish_files`, mode `patch`; open each page once and confirm it renders without console errors.

No commit: the Design project is not in the repo.

### Task 2: Shared body module

**Files:**
- Create: `tools/bodylib/mhlib.py`, `tools/bodylib/body.py`, `tools/bodylib/physique.py`, `tools/bodylib/__init__.py`
- Modify: `tools/muscle-map/build.py`, `tools/muscle-map/trace.py`, `tools/muscle-map/compose.py`, `tools/muscle-map/run.sh`, `tools/muscle-map/README.md`
- Delete: `tools/muscle-map/mhlib.py`, `tools/muscle-map/body.py`

**Interfaces:**
- Produces: `bodylib.body.Body(name)` (unchanged API: `.rest`, `.faces`, `.bones`, `.joint`, `.weights`, `.head(bone)`, `.tail(bone)`, `.descendants(bone)`, `.pose(...)`); `bodylib.physique.sculpt(body, verts, armw, shoulders, waist, arms) -> verts` (the SCULPT block lifted verbatim from `build.py`); `bodylib.physique.arm_weight(body) -> ndarray`; `bodylib.mhlib.MH` still resolves to `tools/muscle-map/mh`.

- [ ] **Step 1: Record the reference output**

Run: `cd tools/muscle-map && shasum -a 256 out/male/bodymap.json out/female/bodymap.json > /tmp/bodymap.before`
Expected: two hash lines.

- [ ] **Step 2:** Move the files and lift the sculpt and arm-weight code into `physique.py`; `build.py` calls `physique.sculpt(...)` when `SCULPT` is set.
- [ ] **Step 3: Rebuild both figures from scratch**

Run: `rm -f out/*/canon_*.npz && SCULPT=0.14,0.08,0.18 sh run.sh m1 out/male && sh run.sh f2 out/female && shasum -a 256 out/male/bodymap.json out/female/bodymap.json | diff - /tmp/bodymap.before`
Expected: no diff output.

- [ ] **Step 4:** `cd frontend && npm test` — Expected: all pass (the art test compares the generated module to the tool output).
- [ ] **Step 5: Commit** — `git commit -m "refactor(tools): share the body code between art tools"`

### Task 3: Rig

**Files:**
- Create: `tools/exercise-art/rig.py`, `tools/exercise-art/test_rig.py`

**Interfaces:**
- Consumes: `bodylib` from Task 2.
- Produces:
  - `Rig(body_name: str, sculpt: tuple[float,float,float] | None)` with `.rest`, `.ref` (reference standing verts of body `male`), `.armw`, `.front` (1.0 where the reference surface faces the viewer from the front), `.faces`, `.ground`, `.head(bone)`, `.tail(bone)`.
  - `Pose(rig)` with `all(rot, pivot)`, `move(d)`, `apply(bone, rot, pivot)`, `J(bone) -> xyz`, `hipc() -> xyz`, `arm(side, wrist_target, pole) -> (wrist, palm)`, `arm_dirs(side, upper_dir, fore_dir) -> (wrist, palm)`, `leg(side, ankle_target, pole, flat=True)`, `neck(deg)`, `grip(side, kind)` with `kind in {"bar", "handle", "open"}`, `skin() -> verts`.
  - Helpers `rx(deg)`, `unit(v)`, `lerp(a, b, t)`.
  - Sides are `".L"` (+x) and `".R"`. Units are decimetres, z up, the body faces -y.

Start from the spike's `rig.py` (scratchpad `exspike/rig.py`); `grip` is new: curl the finger bones (`finger*-1/2/3`) about their own joints by fixed angles per kind, thumb opposed.

- [ ] **Step 1: Write the failing tests** (`test_rig.py`, plain asserts, run with Blender's Python)

```python
def test_arm_reaches_target():
    g = Rig("m1", (0.14, 0.08, 0.18)); p = Pose(g)
    S = p.J("upperarm01.L"); tgt = S + np.array([0.5, -2.0, -2.5])
    W, palm = p.arm(".L", tgt, (0, 1, 0))
    assert np.linalg.norm(W - tgt) < 1e-6
    assert np.linalg.norm(p.J("wrist.L") - tgt) < 1e-6

def test_arm_clamps_when_out_of_reach():
    g = Rig("m1", None); p = Pose(g)
    S = p.J("upperarm01.L")
    W, _ = p.arm(".L", S + np.array([0, 0, -50.0]), (0, 1, 0))
    assert np.linalg.norm(W - S) < 6.0          # arm length, not 50

def test_planted_foot_stays_flat_and_put():
    g = Rig("m1", None); p = Pose(g)
    a = g.head("foot.L").copy()
    p.all(rx(30), p.hipc()); p.move((0, 2.0, -3.0)); p.leg(".L", a, (0.3, -1, 0))
    assert np.linalg.norm(p.J("foot.L") - a) < 1e-6
    assert np.allclose(p.R["foot.L"], np.eye(3), atol=1e-9)

def test_skin_identity_is_rest():
    g = Rig("f2", None)
    assert np.allclose(Pose(g).skin(), g.rest, atol=1e-9)

def test_grip_moves_only_fingers():
    g = Rig("m1", None); p = Pose(g); p.grip(".L", "bar"); v = p.skin()
    moved = np.linalg.norm(v - g.rest, axis=1) > 1e-6
    assert moved.any() and v[moved][:, 0].min() > 2.0   # left hand only
```

- [ ] **Step 2:** Run: `/Applications/Blender.app/Contents/Resources/5.3/python/bin/python3.13 -m pytest tools/exercise-art/test_rig.py -q` (or the file's own `__main__` runner if pytest is absent) — Expected: FAIL, `No module named rig`.
- [ ] **Step 3:** Implement `rig.py`.
- [ ] **Step 4:** Run the same command — Expected: 5 passed.
- [ ] **Step 5: Commit** — `git commit -m "feat(exercise-art): poser for the shared body"`

### Task 4: Equipment kit and render

**Files:**
- Create: `tools/exercise-art/kit.py`, `tools/exercise-art/render.py`, `tools/exercise-art/run.sh`
- Test: `tools/exercise-art/test_rig.py` (kit tests appended)

**Interfaces:**
- Produces:
  - `kit.py` functions, each returning a list of solids `("cyl", p0, p1, radius)` or `("box", centre, size)` or `("box", centre, size, rot3x3)`: `barbell(c, axis=(1,0,0))`, `ez_bar(c)`, `trap_bar(c)`, `dumbbell(c, axis)`, `kettlebell(c)`, `plate(c, axis)`, `band(p0, p1)`, `bench(y0, y1, top, incline_deg=0)`, `pullup_bar(c)`, `dip_bars(c)`, `box(c, size)`, `cable(anchor, hand, attachment)` with `attachment in {"handle","rope","bar"}`, and `machine(kind, anchor)` for `kind in {"leg_press","leg_extension","leg_curl","hack_squat","chest_press","shoulder_press","pec_deck","smith","seated_row","lat_pulldown","calf"}`.
  - `render.py`: `blender -b --python render.py -- <body> <outdir> [slug ...]` writes `<outdir>/<slug>_<frame>.npz` with arrays `cx, cz, armw, front, body, equip` (as the spike's `render.py`), resolution from env `RES` (default 1500).
  - A recipe (Task 5) returns `(verts, solids)` per frame and declares `camera = (yaw_deg, elevation_deg, ortho_scale, centre_xyz)`.

- [ ] **Step 1: Failing tests** — `test_barbell_is_symmetric` (solids mirror across x=0), `test_bench_top_height` (max z of the bench solids equals `top`), `test_every_machine_kind_builds` (each kind returns ≥ 1 solid, no NaN).
- [ ] **Step 2:** Run the test command — Expected: FAIL, `No module named kit`.
- [ ] **Step 3:** Implement `kit.py`; port `render.py` from the spike, adding the rotated-box solid.
- [ ] **Step 4:** Run tests — Expected: pass.
- [ ] **Step 5: Commit** — `git commit -m "feat(exercise-art): equipment kit and lookup-map render"`

### Task 5: Families, the first five recipes, trace and size

**Files:**
- Create: `tools/exercise-art/families.py`, `tools/exercise-art/recipes/__init__.py`, `recipes/squat.py`, `recipes/hinge.py`, `recipes/press.py`, `recipes/pull.py`, `recipes/curl.py`, `tools/exercise-art/trace.py`, `tools/exercise-art/sheet.py`, `tools/exercise-art/README.md`
- Create (generated, committed): `tools/exercise-art/out/male/art.json`, `out/female/art.json`

**Interfaces:**
- Produces:
  - `recipes.ALL: dict[str, Recipe]`, `Recipe = dataclass(slug, fn, ts=(0.0, 0.5, 1.0), camera, note="")`, `fn(rig, t) -> (verts, solids)`.
  - `families.py`: parametric builders the recipe files call, e.g. `squat(bar="back"|"front"|"goblet"|None, stance=0.7, depth=3.5, box=None)`, `hinge(kind="conventional"|"romanian"|"sumo"|"good_morning", implement=...)`, `press(angle_deg, implement="barbell"|"dumbbell"|"smith", arms=2)`, `pull(kind="pullup"|"chinup"|"pulldown", grip_width)`, `curl(implement, seated=False, incline_deg=0, grip="supinated"|"hammer"|"reverse")`. Later tasks add families in the same file.
  - `trace.py <outdir> [slug ...]` writes/merges `<outdir>/art.json`:
    `{"viewBox": [0, 0, 1000, 1000], "art": {slug: {"tight": [x, y, w, h], "frames": [{"body": d, "equipment": d, "regions": {RegionName: d}}, ×3]}}}`. Paths use only `M`, `L`, `Z` with integer coordinates. `tight` is the bounding box of body + equipment over the three frames plus the margin from the design README, squared.
  - `trace.py --size <outdir>` prints total bytes and bytes per frame.
  - `sheet.py <male_dir> <female_dir> <out.html>` writes one page: every slug, three frames, both figures, with the exercise names from `mapping.json`.

- [ ] **Step 1: Failing test** (`test_rig.py`): `test_trace_paths_are_integer_polylines` — run `trace.path_of(shapely.geometry.box(1.2, 3.4, 50.6, 80.1))` and assert it matches `^(M\d+ \d+(L\d+ \d+)+Z)+$`; `test_tight_box_is_square_and_inside_viewbox`.
- [ ] **Step 2:** Run — Expected: FAIL.
- [ ] **Step 3:** Implement `families.py` for the five families, the five recipes (`squat`, `deadlift`, `bench-press`, `pull-up`, `bicep-curl`, plus `romanian-deadlift` to prove a variant is a parameter change), and `trace.py` (port the spike's, replace the cubic writer with integer polylines, simplification tolerance chosen so a 170 pt render shows no visible facets).
- [ ] **Step 4:** Run tests — Expected: pass.
- [ ] **Step 5: Render both figures and measure**

Run: `sh run.sh` (all recipes, both bodies), then `python3.13 trace.py --size out/male`
Expected: prints bytes per frame. Target ≤ 5 KB a frame average. If above: coarsen the tolerance, then join each region's separate shapes into one outline per region. If still above, record the number and apply the spec's stop rule.

- [ ] **Step 6:** Build the sheet, open it, and compare each of the six movements against its how-to text in `frontend/assets/catalog/catalog.json` (`howToSteps`). Romanian deadlift must differ visibly from deadlift: knees nearly straight, bar stops at mid-shin.
- [ ] **Step 7: Commit** — `git commit -m "feat(exercise-art): movement families, first recipes, vector trace"`

### Task 6: Coverage list and mapping

**Files:**
- Create: `tools/exercise-art/coverage.json`, `tools/exercise-art/mapping.json`, `tools/exercise-art/check_mapping.py`

**Interfaces:**
- Produces: `coverage.json` = `[{"id": <catalog id>, "name": <catalog name>, "was": <old slug>}]`, the 174 exercises that have art on `main`, written once from `frontend/src/data/exerciseArt.generated.ts` at commit `ace1281` and `frontend/assets/catalog/catalog.json`. `mapping.json` = `{<catalog id>: {"name": ..., "recipe": <slug> | null, "why": <one line when null or when it differs from "was">}}`. `check_mapping.py` exits non-zero if an id in `coverage.json` is absent from `mapping.json`, if a non-null recipe is not in `recipes.ALL`, or if a null recipe has no line in `unposed.md`.

- [ ] **Step 1:** Write `coverage.json` with a one-off script (not committed); assert it has 174 entries.
- [ ] **Step 2:** Draft `mapping.json` for all 174 by the spec's sharing rule: same body position, same equipment, same limbs moving, same path → share; seated/standing, lying/standing, one arm/two, bench or box under the lifter, different range of motion → own recipe. Keep an old slug's name where the movement is unchanged.
- [ ] **Step 3:** Run `python3.13 check_mapping.py` — Expected: FAIL listing every recipe not yet written (that list is the work for Task 7).
- [ ] **Step 4: Commit** — `git commit -m "feat(exercise-art): coverage list and exercise-to-recipe mapping"`

### Task 7: Recipes, family by family

**Files:**
- Create/Modify: `tools/exercise-art/recipes/*.py`, `tools/exercise-art/families.py`, `tools/exercise-art/unposed.md`, `out/{male,female}/art.json`

**Interfaces:**
- Consumes: Tasks 3–6. Produces: `recipes.ALL` covering every non-null recipe in `mapping.json`.

Work one family at a time, in this order; after each: render both figures, trace, build the sheet, check every new movement against its how-to text, commit.

- [ ] **7a Squat and lunge:** squat variants (back, front, goblet, bodyweight, jump, to a bench, Smith, hack, sissy), split squat, reverse lunge, walking lunge, step-up, leg press.
- [ ] **7b Hinge and back extension:** deadlift, Romanian, sumo, trap bar, rack pull, good morning, kettlebell swing, hip thrust, glute bridges, back extension, reverse hyperextension.
- [ ] **7c Horizontal and incline press:** bench press variants (flat, incline, decline; barbell, dumbbell, Smith; close grip; one arm), machine chest press, push-up variants (incline, decline, wide, close, one arm), dips (chest, bench, parallel bars).
- [ ] **7d Overhead press and raises:** overhead press (standing, seated; barbell, dumbbell, machine), Arnold press, push press, front, lateral and rear raises (dumbbell, cable, plate), upright row, shrugs, face pull, band pull-apart.
- [ ] **7e Pull:** pull-up, chin-up, assisted, scapular, lat pull-down (wide, regular), straight-arm pull-down, barbell row, T-bar row, one-arm dumbbell row, bent-over dumbbell row, seated row, inverted row.
- [ ] **7f Arms:** curls (dumbbell standing/seated/lying/incline/alternate, EZ, cable, hammer, reverse, drag, concentration, preacher), triceps (push-down bar/rope, overhead extension dumbbell/cable, skull crusher, kickback).
- [ ] **7g Chest fly and machines:** dumbbell fly, cable fly (high, low, incline, single arm), pec deck, reverse pec deck, rear-delt fly.
- [ ] **7h Legs, isolated:** leg extension, leg curl (seated, lying), calf raise (standing, seated, donkey).
- [ ] **7i Core:** crunch (floor, weighted, cable), reverse crunch, leg raises (lying, hanging), flutter kick, dead bug, plank, mountain climber, Russian twist, side bend, Pallof press.
- [ ] **Final step:** `python3.13 check_mapping.py` — Expected: exit 0. `python3.13 trace.py --size out/male` and `out/female` — Expected: combined total reported; apply the stop rule if over budget.

Each sub-task's commit: `git commit -m "feat(exercise-art): <family> recipes"`.

### Task 8: Owner contact sheet

**Files:** none in the repo.

- [ ] **Step 1:** Build the full sheet (`sheet.py`) and publish it as a private artifact titled "Ischys exercise art: all movements".
- [ ] **Step 2:** Give the owner the link, the list in `unposed.md`, and the measured size. This is the one planned stop: the swap (Tasks 9–14) can be built meanwhile, but is not merged before the owner has seen the sheet.

### Task 9: Generated data and lookup

**Files:**
- Rewrite: `frontend/scripts/build-exercise-art.mjs`
- Rewrite (generated): `frontend/src/data/exerciseArt.generated.ts` (plus per-figure siblings if split)
- Modify: `frontend/src/lib/exerciseArt.ts`, `frontend/package.json` (`"art:exercises": "node scripts/build-exercise-art.mjs"`)
- Delete: `frontend/scripts/exercise-art-overrides.json`
- Test: `frontend/src/lib/exerciseArt.test.ts` (new)

**Interfaces:**
- Consumes: `tools/exercise-art/out/{male,female}/art.json`, `tools/exercise-art/mapping.json`.
- Produces (`src/lib/exerciseArt.ts`, still the only importer of generated art):

```ts
import type { MuscleRegion } from '../domain/muscleMap.ts';
import type { Figure } from '../data/bodyMap.ts';
export type ArtFrame = {
  body: string;
  equipment: string;
  regions: readonly (readonly [MuscleRegion, string])[];
};
export type ExerciseArt = { viewBox: string; tightViewBox: string; frames: readonly ArtFrame[] };
export function exerciseArt(exerciseId: string | null | undefined, figure: Figure): ExerciseArt | null;
export function hasExerciseArt(exerciseId: string | null | undefined): boolean;
export function exerciseArtSlug(exerciseId: string | null | undefined): string | undefined; // unchanged
```
- `build-exercise-art.mjs` exports `buildExerciseArtSource()` returning the generated file contents, and fails if the two figures' slug sets differ, a region name is not one of the 19, or a mapped recipe is missing from the art.
- Builder's choice (spec): one module or an index plus one module per figure loaded on demand. Constraint: `liveActivityState.ts` imports `exerciseArtSlug` under `node --test`, so the slug lookup must stay importable there without loading frame data through a mechanism Node cannot resolve.

- [ ] **Step 1: Write the failing tests**

```ts
test('every exercise that had art keeps art, on both figures', () => {
  const coverage = JSON.parse(readFileSync('../tools/exercise-art/coverage.json', 'utf8'));
  const unposed = new Set(Object.entries(mapping).filter(([, m]) => m.recipe === null).map(([id]) => id));
  for (const { id } of coverage) {
    if (unposed.has(id)) continue;
    for (const f of FIGURES) assert.ok(exerciseArt(id, f), `${id} ${f}`);
  }
});
test('frames: three per picture, known regions, integer polyline paths', () => { /* /^(M\d+ \d+(L\d+ \d+)+Z)+$/ on body, equipment and every region path; regions ⊆ MUSCLE_REGIONS */ });
test('both figures have the same pictures', () => { /* same slug set, same frame count */ });
test('the generated module equals the tool output', () => { assert.equal(readFileSync(generatedPath, 'utf8'), buildExerciseArtSource()); });
test('unknown or missing id gives null', () => { assert.equal(exerciseArt('nope', 'male'), null); assert.equal(exerciseArt(null, 'female'), null); });
test('generated art stays within the size budget', () => { /* total bytes of generated art files <= 4.2 * 1024 * 1024 */ });
```

- [ ] **Step 2:** `cd frontend && node --test src/lib/exerciseArt.test.ts` — Expected: FAIL (old module shape; `exerciseArt` takes one argument).
- [ ] **Step 3:** Rewrite the build script and regenerate; update `exerciseArt.ts`.
- [ ] **Step 4:** Run the test file — Expected: PASS. `npm run typecheck` will fail at the three call sites until Task 12; that is expected here.
- [ ] **Step 5: Commit** — `git commit -m "feat(exercise-art): generated data and lookup for the new art"`

### Task 10: Which regions are lit

**Files:**
- Create: `frontend/src/domain/exerciseArtLit.ts`
- Test: `frontend/src/domain/exerciseArtLit.test.ts`

**Interfaces:**
- Consumes: `regionsFor(muscleName)` from `muscleMap.ts`.
- Produces:

```ts
export type RegionRole = 'main' | 'helper' | 'idle';
export type LitRegions = { main: ReadonlySet<MuscleRegion>; helper: ReadonlySet<MuscleRegion> };
export function litRegions(primary: string | null | undefined, secondary: readonly string[] | null | undefined): LitRegions;
export function roleOf(region: MuscleRegion, lit: LitRegions): RegionRole;
```
A region that is both main and helper is main.

- [ ] **Step 1: Failing tests**

```ts
test('primary lights main, secondary lights helper', () => {
  const lit = litRegions('Chest', ['Triceps', 'Front Delts']);
  assert.equal(roleOf('Chest', lit), 'main'); assert.equal(roleOf('Triceps', lit), 'helper'); assert.equal(roleOf('Quads', lit), 'idle');
});
test('aliases resolve: Shoulders lights all three delt heads', () => {
  const lit = litRegions('Shoulders', []);
  for (const r of ['Front Delts', 'Side Delts', 'Rear Delts'] as const) assert.equal(roleOf(r, lit), 'main');
});
test('main wins over helper', () => { assert.equal(roleOf('Biceps', litRegions('Biceps', ['Brachialis'])), 'main'); });
test('no muscles: everything idle, nothing throws', () => {
  const lit = litRegions(null, undefined);
  for (const r of MUSCLE_REGIONS) assert.equal(roleOf(r, lit), 'idle');
});
test('unknown muscle name is ignored', () => { assert.equal(litRegions('Nonsense', ['Also']).main.size, 0); });
```

- [ ] **Step 2:** Run — Expected: FAIL, module not found.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run — Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat(exercise-art): decide lit muscle regions from the exercise"`

### Task 11: Synchronous figure setting

**Files:**
- Create: `frontend/src/lib/bodyFigure.ts`
- Test: `frontend/src/lib/bodyFigure.test.ts`
- Modify: `frontend/app/muscle-map.tsx`, `frontend/app/(tabs)/profile.tsx` (read and write through the store), the profile-switch path (reload the store for the new profile)

**Interfaces:**
- Produces:

```ts
export function getBodyFigure(): Figure;                       // 'male' until loaded
export function setBodyFigureLocal(f: Figure): void;           // updates and notifies; no persistence
export function subscribeBodyFigure(fn: () => void): () => void;
export function loadBodyFigure(read: () => Promise<{ body_figure: Figure }>): Promise<void>; // failure leaves 'male'
export function useBodyFigure(): Figure;                        // useSyncExternalStore over the above
```
Persistence stays `updateSettings({ body_figure })` in the Muscles screen; the screen calls `setBodyFigureLocal` on pick and again on revert.

- [ ] **Step 1: Failing tests** — default is `'male'`; `setBodyFigureLocal('female')` notifies every subscriber once and `getBodyFigure()` returns `'female'`; unsubscribe stops notifications; `loadBodyFigure` with a rejecting reader leaves the value unchanged and does not throw; setting the same value does not notify.
- [ ] **Step 2:** Run — Expected: FAIL, module not found.
- [ ] **Step 3:** Implement; wire the two screens and the profile switch (follow how `themePref.ts` / the switch hooks reload per-profile state).
- [ ] **Step 4:** Run the new test and `src/lib/switchHooks.test.ts` — Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat(settings): synchronous source for the figure setting"`

### Task 12: Component and call sites

**Files:**
- Modify: `frontend/src/components/ExerciseArt.tsx`, `ExerciseAvatar.tsx`, `workout/ExerciseCard.tsx`, `DemoSlot.tsx`, and each caller of `ExerciseAvatar` that can supply muscles
- Create: `frontend/src/components/exerciseArtColors.ts`
- Test: `frontend/src/components/exerciseArtColors.test.ts`

**Interfaces:**
- Consumes: Tasks 9–11 and the design README.
- Produces:

```ts
// exerciseArtColors.ts — pure, so node --test can run it
export function artColors(c: { accent: string; surface2: string; surface3: string; text2: string; text3: string; bg: string }):
  { body: string; equipment: string; idle: string; helper: string; main: string };

// ExerciseArt.tsx
type Props = {
  art: ExerciseArt;
  size: number;
  lit?: LitRegions;      // omitted = every region idle
  tight?: boolean;       // use art.tightViewBox
  animate?: boolean;
  style?: ViewStyle;
};
```
Draw order per frame: body, equipment, idle regions, helper regions, main regions. `main` is `c.accent` exactly. Stills mount only the frame they show (keep the #186 behaviour); a still shows the middle frame, the loop starts on the first. Path keys include the role so a role change remounts the path (the react-native-svg stale-prop quirk seen in `BodyMap`).

- [ ] **Step 1: Failing tests**

```ts
test('main is the accent itself', () => { assert.equal(artColors(DARK_EMBER).main, DARK_EMBER.accent); });
test('helper differs from main and from idle', () => { const k = artColors(DARK_EMBER); assert.notEqual(k.helper, k.main); assert.notEqual(k.helper, k.idle); });
test('achromatic palette: helper, idle and body are three different colours, dark and light', () => {
  for (const c of [DARK_MONO, LIGHT_MONO]) { const k = artColors(c); assert.equal(new Set([k.helper, k.idle, k.body]).size, 3); }
});
test('changing the accent changes main and helper, nothing else', () => { /* compare two accents */ });
```

- [ ] **Step 2:** Run — Expected: FAIL, module not found.
- [ ] **Step 3:** Implement `artColors` with the README values; rewrite `ExerciseArt`; update `DemoSlot` (170, loop, `lit` from the exercise), `ExerciseCard` (34, `tight`, still) and `ExerciseAvatar` (`tight`, still; new optional props `primaryMuscle?: string | null`, `secondaryMuscles?: readonly string[]`) per the README's decision on lit colours at small sizes. All three take the figure from `useBodyFigure()`.
- [ ] **Step 4:** `npm test` and `npm run typecheck` — Expected: all pass, typecheck clean.
- [ ] **Step 5:** Simulator (port 8082, sim `Ischys-ImportTest`): exercise detail loop, a workout card, the exercise list, in dark and light, both figures, a second accent, and one exercise whose muscles were edited. Fix what reads badly.
- [ ] **Step 6: Commit** — `git commit -m "feat(exercise-art): draw the new pictures with lit muscles"`

### Task 13: Lock Screen stills

**Files:**
- Modify: `frontend/scripts/build-widget-art.mjs`
- Regenerate: `frontend/targets/ischys-widget/Assets.xcassets/ExerciseArt/*`
- Test: `frontend/scripts/widgetArt.test.js` (new)

**Interfaces:**
- Consumes: the generated art (male figure, middle frame, tight view box). Produces one imageset per slug, white on transparent (body + equipment + regions as one silhouette), @2x and @3x for the 46 pt slot, unless the design README specifies a lit layer. Imagesets whose slug no longer exists are removed.

- [ ] **Step 1: Failing test** — the set of imageset folder names equals the set of slugs in the generated art.
- [ ] **Step 2:** Run — Expected: FAIL (old slugs, new ones missing).
- [ ] **Step 3:** Update the script (`sips` rasterising stays) and run it.
- [ ] **Step 4:** Run the test and `npm run lint:la` — Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat(exercise-art): Lock Screen stills from the new art"`

### Task 14: Credits and docs

**Files:**
- Modify: `NOTICE`, `README.md` (lines ~88 and ~223), `frontend/src/i18n/strings/en.ts` (the About string, ~line 3658) and the same key in `el.json`, `es.json`, `ru.json`, `zh-Hans.json` with their `*.state.json`, `frontend/src/data/bodyMap.ts` (comment), `frontend/src/components/DemoSlot.tsx` (comment), tests that mention the old art (`src/data/map.test.ts`, `src/db/ids.test.ts`, `src/db/catalog/seedPlan.test.ts`), `tools/exercise-art/README.md`
- Keep: `imageAuthor` everywhere (it credits catalog fallback images).

- [ ] **Step 1:** Remove the CC BY-SA artwork section from `NOTICE`; add a short note that the figure and exercise art are generated by `tools/muscle-map/` and `tools/exercise-art/` from the MakeHuman CC0 base mesh and are part of this project.
- [ ] **Step 2:** Remove the artwork sentence from the About string in English; run the translation flow for the changed key in the four languages and apply the reviews.
- [ ] **Step 3:** Reword the README passages and the stale comments.
- [ ] **Step 4:** `grep -rniE "by-sa|everkinetic|workout-guide" --exclude-dir=node_modules --exclude-dir=.git --exclude-dir=ios --exclude-dir=android . | grep -v "^./marketing/\|^./docs/"` — Expected: no output.
- [ ] **Step 5:** `cd frontend && npm test && npm run typecheck` — Expected: all pass.
- [ ] **Step 6: Commit** — `git commit -m "chore: drop the third-party exercise art and its credits"`

### Task 15: Device checks and bundle size

- [ ] **Step 1:** Report app bundle growth: size of the JS bundle before (on `main`) and after.
- [ ] **Step 2:** iOS simulator and one Android emulator: list scrolling with pictures (no dropped frames compared with `main`), the detail loop, light mode, both figures, an exercise with edited muscles, the Lock Screen card.
- [ ] **Step 3:** List anything not checked on a real device in the hand-off.
