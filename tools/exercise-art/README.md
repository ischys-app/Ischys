# Exercise art

Draws the app's exercise pictures from the muscle-map body: the figure in the pose, the equipment, three frames per movement, one flat shape per muscle region. The app colours the regions itself (the exercise's own muscles, in the user's accent).

The body is the MakeHuman CC0 mesh that `../muscle-map` uses (`../muscle-map/fetch.sh` downloads it; it is not committed). Body code shared by both tools is in `../bodylib`.

## Layout

| File | What it does |
| --- | --- |
| `rig.py` | Poser: hip hinge, limbs toward a target, planted feet, hand grips |
| `kit.py` | Equipment as simple solids |
| `families.py`, `families_<area>.py` | Movement families: parametric builders (`squat(...)`, `hinge(...)`, ...). The per-area files hold the second round |
| `recipes/*.py` | One line per movement: a family call and a camera angle (`more_<area>.py`: the second round) |
| `view.py` | Camera placement; the view is fitted to the movement |
| `render.py` | Blender: renders each frame as lookup maps |
| `trace.py` | Lookup maps to flat vector paths, `out/<figure>/art.json` |
| `sheet.py` | Contact sheet for checking movements by eye |
| `mapping.json` | Catalog exercise id to recipe |
| `coverage.json` | The exercises that must have a picture |
| `unposed.md` | The catalog exercises with no picture, and why (jumps, throws, Olympic lifts, strongman, ...) |
| `check_mapping.py` | Fails when a covered exercise has no recipe, or a recipe is unused |
| `test_rig.py` | Tests |

## Use

```sh
sh ../muscle-map/fetch.sh                    # once: the CC0 body
P=/Applications/Blender.app/Contents/Resources/5.3/python/bin/python3.13
$P test_rig.py                               # tests
./prev.sh look squat deadlift                # quick low-resolution look at some recipes
WORK=/path/with/space sh run.sh              # everything, both figures, full resolution
WORK=/path/with/space sh run.sh squat        # only some
$P trace.py --size out/male                  # how big the art is
$P check_mapping.py                          # every covered exercise has a recipe
```

Then, in `frontend/`: `npm run art:exercises` writes the app's data from `out/` and `mapping.json`, and `node scripts/build-widget-art.mjs` redraws the Lock Screen stills from it.

`trace.py` needs `numpy`, `shapely`, `contourpy` (and `sheet.py --png` needs `pymupdf`) importable by Blender's Python, for example installed into `./pylib`.

The lookup maps are large (a few MB per frame); `WORK` says where they go. The art itself is small and committed.

## Adding a movement

Add a line to the family's file in `recipes/`, with a new family builder or parameter in `families.py` if no existing one fits. Look at it with `prev.sh`, compare it with the exercise's how-to text, then point the exercise at it in `mapping.json`. An exercise shares a recipe with another only when the body position, the equipment, the limbs that move and the path are the same.
