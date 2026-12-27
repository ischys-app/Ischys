import families as F
from . import add

add("crunch", F.crunch("floor"), 62, 12)
add("weighted-crunch", F.crunch("weighted"), 62, 12)
add("reverse-crunch", F.crunch("reverse"), 62, 12)
add("cable-crunch", F.crunch("cable"), 58, 6)
add("seated-cable-crunch", F.crunch("seated-cable"), 58, 6)
add("lying-leg-raise", F.leg_raise("bench"), 62, 10)
add("hanging-leg-raise", F.leg_raise("hanging"), 58, 4)
add("flutter-kick", F.flutter_kick(), 118, 10)
add("dead-bug", F.dead_bug(), 62, 16)
add("plank", F.plank(), 62, 8, ts=(0.0, 0.0, 0.0))
add("mountain-climber", F.plank(climb=True), 62, 8)
add("russian-twist", F.russian_twist(), 44, 12)
add("dumbbell-side-bend", F.side_bend(), 12, 6)
add("pallof-press", F.pallof_press(), 30, 10)
