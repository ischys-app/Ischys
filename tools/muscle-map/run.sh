#!/bin/sh
# run.sh <body> <outdir> [mode]   (build only if the canon maps are missing)
cd "$(dirname "$0")"
P=/Applications/Blender.app/Contents/Resources/5.3/python/bin/python3.13
[ -f "$2/canon_front.npz" ] || blender -b --python build.py -- "$1" "$2" 2>&1 | grep -E 'VIEW|Traceback|Error|line '
$P trace.py "$2" 2>&1 | tail -12 && $P compose.py "$2" 4 "${3:-demo}" | tail -1
