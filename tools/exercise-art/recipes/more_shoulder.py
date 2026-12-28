"""More shoulder movements (second round)."""
import families as F
import families_shoulder as G
from . import add

# presses
add("cable-shoulder-press", G.press("cable"), 28, 6)
add("alternate-cable-shoulder-press", G.press("cable", alternate=True), 28, 6)
add("seated-cable-shoulder-press", G.press("cable", "sit"), 32, 6)
add("kettlebell-press", G.press("kettlebell"), 30, 6)
add("alternate-kettlebell-press", G.press("kettlebell", alternate=True), 30, 6)
add("one-arm-kettlebell-press", G.press("kettlebell", arms=1), 30, 6)
add("floor-seated-kettlebell-press", G.press("kettlebell", "floor", arms=1, free="thigh"), 58, 10)
add("kettlebell-push-press", G.press("kettlebell", push=True), 34, 6)
add("one-arm-kettlebell-push-press", G.press("kettlebell", arms=1, push=True), 34, 6)
add("kettlebell-thruster", G.press("kettlebell", thruster=True), 38, 8)
add("behind-neck-press", G.press("barbell", path="behind"), 150, 8)
add("behind-neck-push-press", G.press("barbell", path="behind", push=True), 150, 8)
add("bradford-press", G.press("barbell", path="bradford"), 62, 6)
add("seated-bradford-press", G.press("barbell", "sit", path="bradford"), 62, 6)
add("smith-seated-overhead-press", G.press("smith", "sit"), 44, 6)
add("seated-one-arm-dumbbell-press", G.press("dumbbell", "sit", arms=1, free="thigh"), 34, 6)
add("neutral-grip-standing-dumbbell-press", G.press("dumbbell", neutral=True), 44, 6)
add("one-arm-neutral-grip-dumbbell-press", G.press("dumbbell", neutral=True, arms=1, free="post"), 40, 6)
add("see-saw-press", G.press("dumbbell", seesaw=True), 16, 6)
add("band-shoulder-press", G.press("band"), 30, 6)
add("cuban-press", G.cuban_press(), 30, 8)
add("handstand-push-up", G.handstand_push_up(), 128, 6)
add("landmine-jammer", G.landmine_press(2), 62, 8)
add("one-arm-landmine-press", G.landmine_press(1), 58, 8)
add("prone-incline-barbell-press", G.prone_incline_press(), 62, 8)

# raises
add("lateral-raise", G.raises("lateral"), 18, 6)
add("seated-lateral-raise", G.raises("lateral", posture="bench"), 26, 8)
add("one-arm-lateral-raise", G.raises("lateral", arms=1, free="post"), 18, 6)
add("band-lateral-raise", G.raises("lateral", "band"), 18, 6)
add("cable-lateral-raise", G.cable_lateral(), 18, 6)
add("bent-over-cable-lateral-raise", G.raises("lateral", "cable", "bent", arms=1, top=88, free="thigh"), 150, 12)
add("front-and-lateral-raise", G.raises("combo"), 36, 8)
add("scaption", G.raises("scaption", thumbs_up=True), 14, 8)
add("front-raise-overhead", G.raises("front", top=172), 56, 6)
add("barbell-front-raise-overhead", G.raises("front", "barbell", top=172), 56, 6)
add("single-dumbbell-front-raise", G.raises("front", "one-dumbbell", top=100), 56, 6)
add("incline-front-raise", G.raises("incline-front", posture="incline"), 58, 10)
add("side-lying-incline-lateral-raise", G.side_incline_lateral(), 20, 8)
add("one-arm-lying-rear-delt-raise", G.raises("lateral", posture="prone", arms=1, top=88), 148, 16)
add("incline-reverse-fly", G.raises("fly", posture="prone-incline"), 136, 14)
add("prone-incline-barbell-front-raise", G.raises("prone-front", "barbell", "prone-incline"), 62, 8)
add("crucifix-hold", G.raises("hold"), 18, 6, ts=(0.0, 0.0, 0.0))
add("incline-barbell-shoulder-raise", G.incline_shoulder_raise("barbell"), 44, 12)
add("incline-dumbbell-shoulder-raise", G.incline_shoulder_raise("dumbbell"), 44, 12)
add("smith-incline-shoulder-raise", G.incline_shoulder_raise("smith"), 44, 12)
add("band-reverse-fly", G.band_reverse_fly(), 150, 12)

# rows
add("barbell-rear-delt-row", G.rear_delt_row(), 140, 10)
add("seated-rope-rear-delt-row", G.rope_row_high(), 128, 8)
add("dumbbell-upright-row", G.upright("dumbbell"), 26, 6)
add("one-arm-dumbbell-upright-row", G.upright("dumbbell", arms=1), 32, 6)
add("smith-one-arm-upright-row", G.upright("smith", arms=1), 32, 6)

# rotations
add("side-lying-external-rotation", G.side_lying_rotation(), 14, 16)
add("band-external-rotation", G.rotation("external", "band"), 14, 16)
add("cable-external-rotation", G.rotation("external", "cable"), 14, 16)
add("band-internal-rotation", G.rotation("internal", "band"), 14, 16)
add("seated-cable-internal-rotation", G.rotation("internal", "cable", "floor"), 36, 24)

# others
add("plate-steering-wheel", G.steering_wheel(), 60, 10)
add("kettlebell-pirate-ship", G.pirate_ship(), 20, 8)
