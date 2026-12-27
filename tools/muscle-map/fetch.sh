#!/bin/sh
# Downloads the CC0 MakeHuman base mesh, skeleton, weights and macro targets into ./mh
set -e
cd "$(dirname "$0")"; mkdir -p mh
B=https://raw.githubusercontent.com/makehumancommunity/makehuman/master
curl -fsSL -o mh/LICENSE.md $B/LICENSE.md
curl -fsSL -o mh/LICENSE.ASSETS.md $B/LICENSE.ASSETS.md
curl -fsSL -o mh/base.obj $B/makehuman/data/3dobjs/base.obj
curl -fsSL -o mh/default.mhskel $B/makehuman/data/rigs/default.mhskel
curl -fsSL -o mh/default_weights.mhw $B/makehuman/data/rigs/default_weights.mhw
while read -r t; do
  curl -fsSL -o "mh/$t.target" "$B/makehuman/data/targets/macrodetails/$t.target"
done < targets.txt
