"""More legs movements (second round)."""
import families as F
import families_legs as G
from . import add

SQ = (0.0, 0.55, 1.0)

# squats
add("dumbbell-squat", G.squat("dumbbells", lean=30), 40, 8, ts=SQ)
add("dumbbell-squat-to-bench", G.squat("dumbbells", lean=30, depth=3.0, under="bench"), 52, 8, ts=SQ)
add("barbell-hack-squat", G.squat("behind", lean=24, depth=3.0), 58, 8, ts=SQ)
add("zercher-squat", G.squat("zercher", lean=26), 42, 8, ts=SQ)
add("overhead-squat", G.squat("overhead", lean=22, stance=1.2), 36, 8, ts=SQ)
add("one-arm-overhead-kettlebell-squat", G.squat("kb-overhead", lean=24, stance=1.0, depth=3.7), 36, 8, ts=SQ)
add("double-kettlebell-front-squat", G.squat("kb-rack", lean=22, stance=1.0, depth=3.8), 40, 8, ts=SQ)
add("frankenstein-squat", G.squat("arms-forward", lean=20, depth=3.8), 48, 8, ts=SQ)
add("jerk-dip-squat", F.squat("front", lean=3, depth=1.7), 48, 8)
add("plie-dumbbell-squat", G.squat("plie", lean=12, stance=2.2, depth=2.8, knees=1.1, sit_back=0.35, turnout=38), 24, 8, ts=SQ)
add("jefferson-squat", G.squat("jefferson", lean=12, stance=1.7, depth=2.5, knees=1.0, sit_back=0.3, turnout=30), 40, 10, ts=SQ)
add("kneeling-squat", G.kneeling_squat(), 120, 8)
add("kettlebell-pistol-squat", G.pistol("goblet"), 60, 8, ts=SQ)
add("smith-pistol-squat", G.pistol("smith", depth=3.2, lean=14, back=1.2), 56, 8, ts=SQ)
add("smith-chair-squat", G.squat("smith", lean=4, depth=3.0, fwd=2.2, drop0=0.32, sit_back=0.0), 58, 8, ts=SQ)
add("lying-machine-squat", F.hack_squat(depth=3.2, tilt=68), 62, 10)

# lunges and step-ups
add("dumbbell-lunge", G.lunge("forward", "dumbbells"), 66, 6)
add("barbell-lunge", G.lunge("forward", "back"), 62, 6)
add("barbell-deficit-reverse-lunge", G.lunge("deficit", "back"), 62, 6)
add("barbell-side-lunge", G.side_lunge("back"), 14, 8)
add("barbell-step-up", G.lunge("step-up", "back"), 60, 8)
add("step-up-knee-raise", G.lunge("step-up", None, end="knee"), 62, 8)
add("single-leg-high-box-step-up", G.lunge("step-up", None, end="hang", h=4.6), 62, 8)
add("barbell-bulgarian-split-squat", G.lunge("split", "back"), 66, 6)
add("smith-bulgarian-split-squat", G.lunge("split", "smith"), 62, 6)
add("suspended-split-squat", G.lunge("split", None, rear="strap"), 68, 6)
add("kettlebell-lunge-pass-through", G.lunge_pass(), 52, 8, ts=(0.0, 1.0, 2.0))

# hinges
add("smith-stiff-legged-deadlift", G.hinge("smith-stiff"), 124, 8)
add("dumbbell-stiff-legged-deadlift", G.hinge("dumbbell-stiff"), 124, 8)
add("deficit-romanian-deadlift", G.hinge("deficit"), 126, 8)
add("kettlebell-single-leg-deadlift", G.hinge("kb-one-leg"), 112, 8)
add("cable-deadlift", G.hinge("cable"), 40, 8)
add("barbell-suitcase-deadlift", G.hinge("suitcase"), 56, 10)
add("lever-deadlift", G.hinge("lever"), 124, 10)
add("cable-pull-through", G.hinge("pull-through"), 118, 8)
add("band-good-morning", G.hinge("band"), 112, 8)
add("band-good-morning-from-post", G.hinge("band-post"), 114, 8)
add("two-hand-dumbbell-swing", G.hinge("swing"), 118, 8)

# bridges, floor
add("glute-bridge", G.bridge("plain"), 112, 12)
add("band-glute-bridge", G.bridge("band"), 112, 14)
add("ball-hip-bridge", G.bridge("ball"), 112, 10)
add("ball-leg-curl", G.bridge("ball-curl"), 112, 10)
add("lying-heel-slide", G.bridge("slide"), 68, 14)
add("floor-glute-ham-raise", G.glute_ham("floor"), 112, 8)
add("kneeling-glute-ham-raise", G.glute_ham("pad"), 112, 8)
add("glute-ham-raise", G.glute_ham("machine"), 112, 8)
add("all-fours-glute-kickback", G.all_fours_kickback(), 112, 10)

# one leg, bands, cables, machines
add("band-hip-extension", G.standing_leg("band-extension"), 112, 6)
add("cable-glute-kickback", G.standing_leg("cable-kickback"), 112, 6)
add("standing-leg-lift", G.standing_leg("leg-lift"), 112, 6)
add("band-hip-flexion", G.standing_leg("band-flexion"), 66, 6)
add("band-standing-leg-raise-to-side", G.standing_leg("band-side"), 12, 6)
add("cable-hip-adduction", G.standing_leg("cable-adduction"), 12, 6)
add("thigh-abductor", G.thigh_machine(out=True), 16, 20)
add("thigh-adductor", G.thigh_machine(out=False), 16, 20)
add("seated-band-leg-curl", G.seated_band_curl(), 66, 8)
add("monster-walk", G.monster_walk(), 34, 8)

# calves
add("barbell-calf-raise", G.calf("barbell"), 142, 6)
add("rocking-calf-raise", G.calf("rocking"), 138, 6)
add("dumbbell-calf-raise", G.calf("dumbbells"), 142, 6)
add("smith-reverse-calf-raise", G.calf("smith-reverse"), 132, 6)
add("barbell-seated-calf-raise", G.seated_calf("barbell"), 112, 6)
add("dumbbell-seated-one-leg-calf-raise", G.seated_calf("dumbbell"), 70, 8)
add("leg-press-calf-press", G.calf_press(), 68, 8)

# balance
add("balance-board", G.balance_board(), 28, 8, ts=(0.0, 0.0, 0.0))
add("ball-prone-balance", G.ball_prone_balance(), 68, 8)
