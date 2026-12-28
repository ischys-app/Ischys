"""Every movement the tool can draw. Each family file registers its recipes here."""
from dataclasses import dataclass
from typing import Callable

ALL = {}


import kit


@dataclass
class Recipe:
    slug: str
    fn: Callable                      # fn(rig, t) -> (verts, solids)
    camera: tuple                     # (yaw_deg, elevation_deg, ortho_scale or None, centre_xyz or None); None = fit
    ts: tuple = (0.0, 0.5, 1.0)
    note: str = ""


def add(slug, fn, yaw, el, scale=None, centre=None, ts=(0.0, 0.5, 1.0), note=""):
    if slug in ALL:
        raise ValueError(f"duplicate recipe {slug}")
    def built(g, t, fn=fn):
        v, eq = fn(g, t)
        return v, kit.build(eq)
    ALL[slug] = Recipe(slug, built, (yaw, el, scale, centre), ts, note)


from . import squat, hinge, press, shoulder, pull, curl, fly, legs, core  # noqa: E402,F401

import importlib, os  # noqa: E402
# The second round, one file per body area. MORE=core,legs limits which are loaded (for quick looks).
for _m in os.environ.get("MORE", "core,legs,shoulder,chest,back,arms").split(","):
    if _m:
        importlib.import_module(f"{__name__}.more_{_m}")
