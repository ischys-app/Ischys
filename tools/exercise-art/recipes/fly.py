import families as F
from . import add

add("dumbbell-fly", F.lying_fly(), 28, 24)
add("one-arm-dumbbell-fly", F.lying_fly(one=True), 28, 24)
add("bench-cable-fly", F.lying_fly("cable"), 24, 22)
add("incline-cable-fly", F.lying_fly("cable", incline=40), 30, 16)
add("cable-fly", F.cable_fly("high"), 26, 8)
add("low-cable-fly", F.cable_fly("low"), 26, 8)
add("single-arm-cable-fly", F.cable_fly("high", one=True), 26, 8)
add("pec-deck", F.pec_deck(), 36, 8)
add("reverse-pec-deck", F.pec_deck(reverse=True), 150, 10)
