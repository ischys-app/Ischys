#!/bin/sh
# prev.sh <name> [slug ...]   Quick low-resolution look at some recipes, both figures: writes $PREV/<name>.png
cd "$(dirname "$0")"
P=/Applications/Blender.app/Contents/Resources/5.3/python/bin/python3.13
PREV="${PREV:-/Volumes/Archive/ischys-build/exercise-art/prev}"
name="$1"; shift
for fig in male female; do
  RES=600 blender -b --python render.py -- "$fig" "$PREV/$fig" "$@" 2>&1 | grep -E 'Traceback|Error|line ' 
  $P trace.py --work "$PREV/$fig" "$PREV/art-$fig" "$@" > /dev/null || exit 1
done
$P sheet.py "$PREV/art-male" "$PREV/art-female" "$PREV/$name.html" --png "$PREV/$name.png" "$@"
