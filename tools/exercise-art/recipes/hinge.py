import families as F
from . import add

add("deadlift", F.hinge("conventional"), 138, 8)
add("romanian-deadlift", F.hinge("romanian"), 128, 8)
add("sumo-deadlift", F.hinge("sumo"), 152, 8)
add("trap-bar-deadlift", F.hinge("trap"), 132, 10)
add("rack-pull", F.hinge("rack"), 132, 8)
add("good-morning", F.good_morning(), 122, 8)
add("seated-good-morning", F.good_morning(seated=True), 118, 8)
add("one-arm-kettlebell-swing", F.kettlebell_swing(), 118, 8)
add("hip-thrust", F.bridge("thrust"), 112, 10)
add("barbell-glute-bridge", F.bridge("floor"), 112, 12)
add("single-leg-glute-bridge", F.bridge("single"), 108, 12)
add("back-extension", F.back_extension("bench"), 112, 6)
add("flat-bench-back-extension", F.back_extension("flat"), 112, 8)
add("ball-back-extension", F.back_extension("ball"), 112, 8)
add("reverse-hyperextension", F.back_extension("reverse"), 112, 8)
