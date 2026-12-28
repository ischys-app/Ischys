"""More core movements (second round)."""
import families as F
import families_core as G
from . import add

# sit-ups
add("sit-up", G.sit_up(), 62, 10)
add("plate-press-sit-up", G.sit_up(arms="plate"), 62, 10)
add("decline-barbell-press-sit-up", G.sit_up("decline", "bar"), 62, 8)
add("decline-band-sit-up", G.sit_up("decline", "bands"), 62, 8)
add("decline-oblique-crunch", G.sit_up("decline", "oblique", rise=58, start=52, turn=40), 52, 10)

# crunches
add("decline-crunch", G.crunch("decline"), 62, 8)
add("overhead-crunch", G.crunch("overhead"), 62, 12)
add("crunch-legs-on-ball", G.crunch("ball-legs"), 62, 10)
add("frog-crunch", G.crunch("frog"), 54, 22)
add("tuck-crunch", G.crunch("tuck"), 62, 12)
add("ball-crunch", G.crunch("ball"), 62, 8)
add("bosu-cable-crunch", G.crunch("bosu"), 50, 14)
add("cross-body-crunch", G.twist_crunch("cross-body"), 56, 16)
add("crossed-leg-twist-crunch", G.twist_crunch("crossed"), 56, 16)
add("feet-up-oblique-crunch", G.twist_crunch("feet-up"), 56, 14)
add("bicycle-crunch", G.twist_crunch("bicycle"), 58, 16)
add("heel-touch", G.heel_touch(), 60, 34)

# legs come in
add("leg-pull-in", G.leg_pull("floor"), 62, 12)
add("bench-leg-pull-in", G.leg_pull("bench"), 62, 10)
add("seated-leg-tuck", G.leg_pull("seated"), 62, 8)
add("cocoon", G.leg_pull("cocoon"), 62, 12)
add("jackknife-sit-up", G.leg_pull("jackknife"), 62, 10)
add("bottoms-up", G.leg_pull("bottoms-up"), 62, 10)
add("cable-reverse-crunch", G.leg_pull("cable"), 62, 10)
add("decline-reverse-crunch", G.leg_pull("decline"), 62, 8)
add("smith-hip-raise", G.leg_pull("smith"), 58, 10)

# hanging
add("hanging-pike", G.hanging("pike"), 62, 4)
add("chin-up-knee-raise", G.hanging("gorilla"), 52, 4)
add("hanging-alternate-knee-raise", G.hanging("alternate"), 52, 4)
add("captains-chair-leg-raise", G.hanging("chair"), 58, 6)

# face down
add("pike-plank", G.pike_plank(), 62, 8)
add("ab-wheel-rollout", G.rollout("wheel"), 62, 8)
add("kneeling-barbell-rollout", G.rollout("barbell"), 56, 10)
add("bench-barbell-rollout", G.rollout("bench"), 56, 10)
add("barbell-pike-rollout", G.rollout("pike"), 56, 10)
add("ball-knee-tuck", G.knee_tuck("ball"), 62, 8)
add("suspended-knee-tuck", G.knee_tuck("straps"), 62, 8)
add("spider-crawl", G.spider_crawl(), 70, 22, ts=(0.0, 0.55, 1.0))
add("suspended-fallout", G.fallout(), 62, 6)

# on the side
add("side-crunch", G.side_crunch("crunch"), 14, 14)
add("side-jackknife", G.side_crunch("jackknife"), 14, 14)
add("side-plank", G.side_plank(), 20, 12, ts=(0.0, 0.0, 0.0))
add("ball-side-bend", G.ball_side_bend(), 14, 10)

# standing and seated
add("barbell-side-bend", G.bar_bend("side"), 12, 6)
add("seated-barbell-twist", G.bar_bend("twist"), 26, 16)
add("high-cable-side-bend", G.cable_side_bend(), 12, 6)
add("cable-wood-chop", G.chop("high"), 16, 8)
add("cable-lift", G.chop("low"), 16, 8)
add("pallof-press-rotation", G.pallof_rotation(), 30, 12)
add("standing-cable-crunch", G.standing_cable_crunch(), 62, 6)
add("kneeling-cable-twist-crunch", G.kneeling_cable_twist_crunch(), 46, 8)
add("landmine-twist", G.landmine_twist(), 24, 10)
add("spell-caster", G.spell_caster(), 22, 10)
add("plate-twist", G.plate_twist(), 40, 14)
add("ball-cable-twist", G.ball_cable_twist(), 24, 20)
add("ab-crunch-machine", G.ab_machine(), 58, 8)
