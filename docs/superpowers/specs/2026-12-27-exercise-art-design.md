# Our own exercise art

Spike (throwaway): artifact "Ischys exercise art spike", five movements. Designs: to be added to the owner's Design project as `project/design_handoff_exercise_art/` before any app code; once there, those pages and their README are the source of truth for every visual value. This doc covers intent, scope and behaviour.

## Intent

The exercise pictures are the last art in the app that is not ours: CC BY-SA line art, credited in `NOTICE`, the README and the About text. The muscle map showed we can generate our own from a CC0 body. The same body, posed, gives exercise pictures that match the muscle map and show which muscles a movement works. The owner picked this look from the spike.

## Goals

- Every one of the 174 catalog exercises that has a picture today gets a new one. No exercise loses its picture, with one exception: if a movement cannot be posed convincingly it gets no picture (the anti-goal below wins), and it is listed for the owner on the contact sheet.
- Each picture shows that exercise's own movement. Today some do not: the Romanian deadlift drawing looks like a conventional deadlift, and several variants borrow a near neighbour (a seated press shows a standing one, a lying curl a standing one, a one-arm press a two-arm one). Because a variant is a parameter change rather than a new drawing, each gets its own.
- A picture is the muscle-map figure in the pose, with equipment, three frames (start, middle, end), and the exercise's muscles lit: main muscles bright, helpers dimmer.
- The pictures follow the male/female figure setting and the light/dark theme. The lit muscles use the accent the user picked, in every palette. This is a deliberate exception to the one-accent-action-per-screen rule, asked for by the owner. Helper muscles are the same accent at reduced strength. The design pages must show the achromatic palette, where the accent is near the text colour, in both themes.
- The old art, its build scripts and every CC BY-SA credit leave in the same release. The app never shows two styles.

## Non-goals

- Pictures for the other ~560 catalog exercises, or for custom exercises. A later round.
- More than three frames, video, shaded or photographic rendering.
- New muscle regions. The muscle map's 44 shapes are reused. They are authored for front and back views only, so side-facing surfaces (outer thigh, side delts, obliques) can read compressed at three-quarter angles: fix that with the camera first; side-view shapes may be added to the exercise tool only, and the muscle-map output must stay byte-identical.
- A separate package. The tool stays in this repo.

## Anti-goals

- A picture that shows a different movement from the exercise it sits on. Showing nothing is better.
- Art with anyone else's licence or attribution duty.
- A noticeably bigger app or slower lists. The generated art for both figures together stays within about 4 MB of source (today: 3.5 MB), measured. The spike's raw output is about 39 KB a frame, so this needs roughly a tenfold cut: straight segments on an integer grid, coarser simplification, then one joined outline per muscle region instead of one per shape, in that order. (Regions cannot be merged with each other: which ones are lit is decided in the app.) If the measured total still exceeds the budget, stop and report the number to the owner; do not exceed it silently and do not drop frames or the female figure to meet it.
- Two art styles in one release.

## Approaches considered

1. **Pose the muscle-map body per movement and trace it** (picked): a movement is a short recipe (hips, lean, hands, feet, equipment, camera). The muscle shapes follow the body, so no per-movement drawing. Owned art, both figures from one recipe, restyling later is a re-run.
2. **Own plain silhouettes, same pipeline without muscles**: smaller data, but adds nothing over today except ownership.
3. **Shaded 3D renders as images**: richest look, but images do not follow theme or accent and add tens of MB.
4. **Commission or hand-draw vector art**: owned, but 113 x 3 x 2 drawings by hand, and every change is redrawn.

## Design

**Tool.** `tools/exercise-art/`, next to `tools/muscle-map/` and sharing its body code (body loading, standing pose, physique pass, shape lookup move to a shared module both tools import; the muscle-map output must not change). It needs Blender only when art is rebuilt; its output is committed, as with the muscle map.

**Rig.** Hinge at the hips, two-bone solve for each arm and leg toward a target with a pole hint, feet kept flat when planted, neck counter-rotation, and a hand grip (fingers closed around a bar or handle; open hand for push-ups and planks).

**Recipes.** One per movement, keyed by today's slug (today's slugs in `exerciseArt.generated.ts` where the movement is the same, new ones for the variants), written as parameters of a small set of movement families (squat, hinge, lunge, press lying/incline/overhead, row, pull-down/pull-up, curl, triceps, raise/fly, core, calf, carry-less machines). A recipe gives: three poses, equipment, camera angle, and a crop. The same recipe drives both figures; equipment is placed from the body's joints so it fits either.

**Equipment kit.** Simple solids: barbell, EZ bar, trap bar, dumbbell, kettlebell, plate, band, benches (flat, incline, decline), pull-up and dip bars, box/step, cable column with handle, rope or bar, and plain block machines (leg press, leg extension, leg curl, hack squat, chest press, shoulder press, pec deck, Smith, seated row, lat pull-down, calf). Recognisable, not detailed.

**Art data.** Per slug, per figure, three frames; a frame is `body`, `equipment`, and one path per visible muscle region (the app's 19 `MUSCLE_REGIONS`). Paths are simplified for the sizes we draw at (170 pt at most). A second, tighter crop of the middle frame is produced for small sizes. A build script turns the tool output into the generated module, replacing `exerciseArt.generated.ts`; `src/lib/exerciseArt.ts` stays the only importer.

**Lit muscles are decided in the app, not baked in.** The component colours each region from the exercise's own main and secondary muscles, mapped to regions the way the muscle map already does. So an exercise whose muscles the user edited lights up accordingly, and exercises sharing a drawing can differ.

**Rendering.** `ExerciseArt` draws body, equipment, idle regions, helper regions, main regions; keeps the three-frame cross-fade and `animate={false}` for lists. It takes the figure from the same per-profile setting the muscle map uses. That setting is read asynchronously inside the Muscles screen today, so it needs a shared, synchronous source for list rows (loaded once per profile, updated when the figure changes), which the Muscles screen and Profile card then also use. `ExerciseAvatar` and `ExerciseCard` receive only an exercise id today; lit colours at those sizes need the exercise's muscles passed in or looked up. Its three call sites (`DemoSlot` at 170, `ExerciseCard`, `ExerciseAvatar`) keep their sizes; the two small ones use the tight crop. Colours come from the design pages.

**Lock Screen card (iOS).** `build-widget-art.mjs` keeps producing one still per slug from the new data. It stays a single-colour image tinted by the widget as today, male figure, unless the design pages say otherwise; the widget's lookup by slug does not change.

**Which exercise gets which picture.** The 174 exercise ids that have art today are the list to cover. The mapping is rebuilt as an explicit table in the tool, catalog exercise id to recipe (with the name beside it for reading), replacing the automatic matcher and `exercise-art-overrides.json`. Two exercises share a picture only when the pictures would be the same: same body position, same equipment, same limbs moving, same path. Differences in grip width, bands or chains added to a barbell lift, or naming do not need a new picture; seated versus standing, lying versus standing, one arm versus two, a bench or box under the lifter, and a different range of motion (Romanian versus conventional deadlift) do. Expect somewhat more than 113 recipes. Slugs that survive keep their names so the Lock Screen lookup keeps working.

**Credits.** Remove the CC BY-SA artwork section from `NOTICE`, the two README passages, and the artwork sentence in the About string in every language. Reword the comment in `src/data/bodyMap.ts` that cites the CC BY-SA art. `imageAuthor` stays: it credits catalog fallback images, not this art. Add a short CC0 note for the body assets to `NOTICE` (today it exists only in `tools/muscle-map/README.md`), covering both tools. The exercise list and how-to text keep their existing source and credit.

## Order of work

1. Design pages in the Design project, produced by the builder as for the muscle map (states: detail loop, card, list row, Lock Screen, light, female, the achromatic palette), from re-rendered spike output.
2. Tool: shared body module, rig with grip, equipment kit, families, trace with simplification and the tight crop; five spike movements redone properly; size measured against the budget.
3. Recipes for all 174 exercises, family by family. Each is checked against the exercise's how-to text.
4. App: new data module, `ExerciseArt`, call sites, widget stills, credits.
5. One contact sheet of every picture, both figures, with the exercise names it serves, for the owner before the swap merges.

## Left to the builder

- The data encoding that meets the size budget (straight segments on an integer grid, shared number tables, one module per figure loaded on demand, or another).
- Whether the card and avatar need the lit colours at their size, or read better with body and equipment only.
- Whether the Android ongoing notification shows art today and needs the same still.

## Checks

- Unit: lit regions take their colour from the current accent, not a fixed value; every slug in the mapping has three frames for both figures; every region name is one of the 19; paths match the path grammar; the generated module equals the tool output; every exercise id that has art on `main` today still has art.
- Size: generated art source within the budget; app bundle growth reported.
- Muscle-map output byte-identical after the shared-module move.
- On device, both platforms: list scrolling with pictures, the detail loop, light mode, both figures, an exercise with edited muscles, the Lock Screen card.
