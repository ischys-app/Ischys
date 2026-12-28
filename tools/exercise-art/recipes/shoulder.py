import families as F
from . import add

add("overhead-press", F.overhead("barbell"), 34, 6)
add("seated-overhead-press", F.overhead("barbell", "sit"), 40, 6)
add("push-press", F.overhead("barbell", push=True), 34, 6, ts=(0.0, 0.25, 1.0))
add("standing-dumbbell-press", F.overhead("dumbbell"), 30, 6)
add("alternate-standing-dumbbell-press", F.overhead("dumbbell", alternate=True), 30, 6)
add("seated-dumbbell-press", F.overhead("dumbbell", "sit"), 38, 6)
add("arnold-press", F.overhead("dumbbell", "sit", arnold=True), 38, 6)
add("machine-shoulder-press", F.machine_press("shoulder"), 46, 6)
add("front-raise", F.raise_("front"), 52, 6)
add("alternate-front-raise", F.raise_("front", alternate=True), 52, 6)
add("plate-front-raise", F.raise_("front", "plate"), 52, 6)
add("cable-front-raise", F.cable_raise("front"), 58, 6)
add("seated-cable-lateral-raise", F.cable_raise("lateral"), 24, 6)
add("cable-rear-delt-fly", F.rear_cable_fly(), 156, 8)
add("rear-delt-fly", lambda g, t: _with_head_bench(g, t), 140, 14)
add("lying-rear-delt-raise", F.prone_raise(), 148, 16)
add("seated-bent-over-rear-delt-raise", F.raise_("rear", posture="sit-bent", top=80), 146, 14)
add("upright-row", F.upright_row(), 32, 6)
add("shrug", F.shrug("barbell"), 150, 6)
add("dumbbell-shrug", F.shrug("dumbbell"), 150, 6)
add("face-pull", F.face_pull(), 128, 8)
add("band-pull-apart", F.pull_apart(), 150, 10)


def _with_head_bench(g, t):
    fn = F.raise_("rear", posture="bent", top=84)
    v, eq = fn(g, t)
    p, _ = F.base(g, "bent")
    return v, eq + F.head_bench(F.measures(g), p)
