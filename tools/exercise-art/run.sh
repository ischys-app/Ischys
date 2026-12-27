#!/bin/sh
# run.sh [slug ...]   Render and trace the given recipes (default: all) for both figures.
# The lookup maps are large; WORK (default: out) is where they go. Art lands in out/<figure>/art.json.
cd "$(dirname "$0")"
P=/Applications/Blender.app/Contents/Resources/5.3/python/bin/python3.13
WORK="${WORK:-out}"
for fig in male female; do
  blender -b --python render.py -- "$fig" "$WORK/$fig" "$@" 2>&1 | grep -E 'FRAME|Traceback|Error|line ' || exit 1
  $P trace.py --work "$WORK/$fig" "out/$fig" "$@" || exit 1
done
