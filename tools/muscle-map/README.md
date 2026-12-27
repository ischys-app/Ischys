# Muscle map art

Generates the figure art for the muscle map: `out/male/bodymap.json` and `out/female/bodymap.json`.

The muscle shapes are authored by hand in `shapes.py`, as outlines in body coordinates. They are projected onto a posed CC0 body (MakeHuman base mesh and targets), so the same shapes fit any build of that body. The art is ours and ships under the repo's licence.

## Run

Needs Blender 5.x on the PATH, and `contourpy`, `shapely` and `pymupdf` installed for Blender's Python into `./pylib`.

```sh
./fetch.sh                                        # CC0 body assets into ./mh
SCULPT=0.14,0.08,0.18 sh run.sh m1 out/male       # male: lean base, wider shoulders, narrower waist, thicker arms
sh run.sh f2 out/female                           # female
```

`SCULPT` is `shoulders,waist,arms` as fractions. Body builds are defined in `../bodylib/mhlib.py` (`BODIES`). The body code in `../bodylib/` is shared with `../exercise-art/`.
