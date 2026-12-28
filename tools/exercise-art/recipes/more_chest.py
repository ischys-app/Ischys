"""More chest movements (second round)."""
import families as F
import families_chest as G
from . import add

V = (28, 24)                     # lying: from the feet end, a little above

# lying presses
add("bench-press-to-neck", G.lying_press(to="neck"), *V)
add("close-grip-ez-bar-bench-press", G.lying_press(implement="ez", grip=-0.9), *V)
add("chain-handle-bench-press", G.lying_press(implement="chain"), *V)
add("jm-press", G.jm_press(), 62, 16)
add("smith-machine-incline-bench-press", F.bench_press(incline=32, implement="smith"), 38, 14)
add("smith-machine-decline-bench-press", F.bench_press(incline=-16, implement="smith"), 34, 22)
add("incline-cable-chest-press", G.lying_press(incline=40, implement="cable"), 30, 16)

# floor presses
FV = (50, 20)                   # floor presses: more from the side, so the legs do not hide the arms
add("floor-press", G.floor_press("barbell"), *FV)
add("dumbbell-floor-press", G.floor_press("dumbbell"), *FV)
add("alternating-kettlebell-floor-press", G.floor_press("kettlebell", alternate=True, legs="straight"), *FV)
add("one-arm-kettlebell-floor-press", G.floor_press("kettlebell", arms=1, legs="straight"), *FV)
add("leg-over-kettlebell-floor-press", G.floor_press("kettlebell", arms=1, legs="over", rest="out"), *FV)
add("rolled-one-arm-kettlebell-floor-press", G.floor_press("kettlebell", arms=1, legs="knee-over", roll=28, rest="out"), *FV)
add("one-arm-barbell-floor-press", G.floor_press("long", arms=1), *FV)

# flyes, pullovers, sweeps
add("incline-dumbbell-fly", F.lying_fly(incline=30), 38, 14)
add("decline-dumbbell-fly", F.lying_fly(incline=-16), 34, 22)
add("dumbbell-pullover", G.cross_bench("straight"), 62, 12)
add("bent-arm-dumbbell-pullover", G.cross_bench("bent"), 62, 12)
add("two-hand-dumbbell-press-across-bench", G.cross_bench("press"), 62, 12)
add("lying-dumbbell-around-the-world", G.around_the_world(), 28, 30)
add("lying-front-raise-to-pullover", G.lying_bar_sweep(), 62, 12)
add("decline-barbell-pullover", G.lying_bar_sweep(incline=-16, a0=90, a1=178, grip=1.4, world=True), 62, 12)

# cables, bands, machines
add("seated-cable-chest-press", G.cable_press("seated"), 40, 10)
add("standing-cable-chest-press", G.cable_press("standing"), 40, 10)
add("cable-iron-cross", G.iron_cross(), 14, 6)
add("band-chest-fly", G.band_fly(), 64, 14)
add("lever-incline-chest-press", G.lever_press("incline"), 72, 8)
add("lever-decline-chest-press", G.lever_press("decline"), 34, 8)
add("machine-dip", G.machine_dip(), 52, 8)

# push-ups
add("close-hands-push-up", F.push_up(width=-1.1), 50, 14)
add("feet-on-ball-push-up", G.ball_push_up(), 62, 10)
add("suspended-push-up", G.suspended_push_up(), 58, 10)
add("forearm-plank-to-push-up", G.body_up(), 62, 8)
add("rolling-barbell-push-up-fly", G.rolling_bar_fly(), 30, 18)
add("push-up-to-side-plank", G.push_up_to_side_plank(), 62, 10)

# standing squeezes
add("palms-together-chest-squeeze", G.squeeze("palms"), 30, 8, ts=(0.0, 0.0, 0.0))
add("plate-squeeze-press", G.squeeze("plates"), 44, 8)

# neck
add("hands-on-forehead-neck-hold", G.neck_hold("front"), 40, 6, ts=(0.0, 0.0, 0.0))
add("hand-on-side-of-head-neck-hold", G.neck_hold("side"), 16, 6, ts=(0.0, 0.0, 0.0))
add("prone-plate-neck-extension", G.plate_neck("prone"), 118, 10)
add("supine-plate-neck-flexion", G.plate_neck("supine"), 62, 12)
add("seated-harness-neck-extension", G.harness_neck(), 52, 8)
