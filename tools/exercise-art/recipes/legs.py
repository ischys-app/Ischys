import families as F
from . import add

add("leg-extension", F.leg_machine("extension"), 58, 8)
add("single-leg-extension", F.leg_machine("extension", one=True), 58, 8)
add("seated-leg-curl", F.leg_machine("curl"), 112, 6)
add("lying-leg-curl", F.leg_machine("lying-curl"), 118, 10)
add("standing-leg-curl", F.leg_machine("standing-curl"), 118, 6)
add("calf-raise", F.calf_raise("plain"), 142, 6)
add("band-calf-raise", F.calf_raise("band"), 142, 6)
add("standing-calf-raise", F.calf_raise("machine"), 142, 6)
add("smith-calf-raise", F.calf_raise("smith"), 146, 6)
add("seated-calf-raise", F.calf_raise("seated"), 112, 6)
add("donkey-calf-raise", F.calf_raise("donkey"), 126, 6)
