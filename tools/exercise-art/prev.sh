#!/bin/sh
# prev.sh <name> [slug ...]   Quick low-resolution look at some recipes: writes $PREV/<name>.png
# FIGS=male (default) or FIGS=male,female
cd "$(dirname "$0")"
P=/Applications/Blender.app/Contents/Resources/5.3/python/bin/python3.13
PREV="${PREV:-/Volumes/Archive/ischys-build/exercise-art/prev}"
FIGS="${FIGS:-male}"
name="$1"; shift
for fig in $(echo "$FIGS" | tr , ' '); do
  RES=600 blender -b --python render.py -- "$fig" "$PREV/$fig" "$@" 2>&1 | grep -E 'Traceback|Error|line '
  $P trace.py --work "$PREV/$fig" "$PREV/art-$fig" "$@" > /dev/null || exit 1
done
$P sheet.py "$PREV/art-male" "$PREV/art-female" "$PREV/$name.html" --png "$PREV/$name.png" --figs "$FIGS" --per-row "${PER_ROW:-2}" "$@"
