"""More back movements (second round)."""
import families as F
import families_back as G
from . import add

# pull-ups
add("behind-the-neck-pull-up", G.pullup(grip=1.6, kind="rear"), 152, 4)
add("side-to-side-pull-up", G.pullup(grip=1.7, kind="side"), 160, 4)
add("sternum-chin-up", G.pullup(grip=0.1, kind="sternum"), 112, 4)
add("weighted-pull-up", G.pullup(weight=True), 106, 4)

# pulldowns
add("close-grip-lat-pulldown", G.pulldown("close"), 138, 6)
add("behind-the-neck-pulldown", G.pulldown("rear"), 152, 6)
add("crossed-cable-pulldown", G.crossed_pulldown(), 160, 8)
add("incline-bench-straight-arm-pulldown", G.incline_pushdown(), 62, 10)
add("barbell-pullover", G.pullover(), 62, 16)

# rows
add("kettlebell-row", G.row("kettlebell"), 136, 10)
add("alternating-kettlebell-row", G.row("alt-kettlebell"), 136, 10)
add("one-arm-kettlebell-row", G.row("one-kettlebell"), 128, 10)
add("smith-machine-row", G.row("smith", lean=62), 136, 10)
add("barbell-row-standing-on-bench", G.row("bench", lean=80), 128, 10)
add("renegade-row", G.renegade_row(), 118, 12)
add("incline-bench-dumbbell-row", G.incline_row("row"), 124, 8)
add("incline-bench-wide-dumbbell-row", G.incline_row("wide"), 136, 12)
add("incline-bench-scapular-shrug", G.incline_row("shrug"), 140, 14)
add("prone-bench-barbell-row", G.bench_row(), 128, 6)
add("one-arm-seated-row", G.seated_row_one(), 124, 8)
add("standing-one-arm-cable-row", G.standing_cable_row(), 118, 8)
add("kneeling-high-pulley-row", G.kneeling_row(), 128, 8)
add("kneeling-one-arm-high-pulley-row", G.kneeling_row(one=True), 122, 8)
add("machine-row", G.machine_row("mid"), 134, 8)
add("machine-high-row", G.machine_row("high"), 134, 8)
add("strap-inverted-row", G.strap_row(), 118, 8)
add("suspension-row", G.strap_row(44, 62, ahead=1.3, height=18.7), 118, 6)
add("kettlebell-sumo-high-pull", G.sumo_high_pull(), 42, 8)

# shrugs and upright rows
add("behind-the-back-shrug", G.shrug("behind"), 150, 6)
add("smith-machine-behind-the-back-shrug", G.shrug("smith-behind"), 150, 6)
add("cable-shrug", G.shrug("cable"), 130, 6)
add("lever-shrug", G.shrug("lever"), 146, 8)
add("calf-machine-shrug", G.shrug("pads"), 142, 6)
add("cable-upright-row", G.upright_row("cable"), 44, 6)
add("smith-machine-upright-row", G.upright_row("smith"), 32, 6)
add("band-upright-row", G.upright_row("band"), 32, 6)
