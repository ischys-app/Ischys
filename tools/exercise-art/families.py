"""Movement families: parametric builders that pose the body and place the equipment.

Every builder returns fn(rig, t) -> (verts, solids), with t = 0 at the start of the rep and 1 at its end.
Distances come from the figure's own measurements, so the same recipe fits both figures.
The floor is at rig.ground.
"""
import math
import numpy as np
from rig import Pose, SIDES, rx, ry, rz, unit, lerp
import kit

PLATE = 2.2            # radius of a full-size plate: a loaded bar rests this far off the floor
BENCH = 4.3            # height of a bench top


class Measures:
    def __init__(self, g):
        r = g.rest
        self.F = g.ground
        self.hip = 0.5 * (g.head("upperleg01.L") + g.head("upperleg01.R"))
        self.sh = g.head("upperarm01.L").copy()                 # left shoulder
        self.thigh = g.length("upperleg01.L", "lowerleg01.L")
        self.shank = g.length("lowerleg01.L", "foot.L")
        self.upper = g.length("upperarm01.L", "lowerarm01.L")
        self.fore = g.length("lowerarm01.L", "wrist.L")
        self.arm = self.upper + self.fore
        self.leg = self.thigh + self.shank
        self.ankle = float(g.head("foot.L")[2] - g.ground)
        self.top = float(r[:, 2].max())
        self.back = float(r[:, 1].max())                         # how far the back sticks out behind the origin
        self.k = self.leg / 8.53                                 # size relative to the male figure


def measures(g):
    if not hasattr(g, "_m"):
        g._m = Measures(g)
    return g._m


def bar_centre(palms):
    c = 0.5 * (palms[0] + palms[1]); c[0] = 0.0
    return c


def close_hands(p, kind="bar"):
    for s, _ in SIDES:
        p.grip(s, kind)


def on_floor(m, solids):
    """Kit solids are built on a floor at z = 0; move them onto the scene's floor."""
    return [(s[0], np.asarray(s[1], float) + np.array([0, 0, m.F])) +
            ((np.asarray(s[2], float) + np.array([0, 0, m.F]), s[3]) if s[0] == "cyl" else tuple(s[2:])) for s in solids]


# ---------------------------------------------------------------- postures
def stand(g, lean=0.0, depth=0.0, back=0.0, stance=0.0, knees=0.35, neck=None):
    """Standing on planted feet: hinge forward by lean, sit the hips down by depth and back by back."""
    p = Pose(g)
    p.all(rx(lean), p.hipc())
    p.move((0, back, -depth))
    for s, sx in SIDES:
        a = g.head("foot" + s).copy(); a[0] += sx * stance
        p.leg(s, a, (sx * knees, -1, 0.1))
    p.neck(-0.5 * lean if neck is None else neck)
    return p


def lie(g, top, incline=0.0):
    """On the back on a surface `top` above the floor, head toward +y; incline raises the torso."""
    m = measures(g)
    p = Pose(g)
    p.all(rx(-90), np.zeros(3))
    p.move((0, 0, m.F + top + m.back - 0.15 - p.hipc()[2] * 0))
    if incline:
        p.all(rx(incline), p.hipc() + np.array([0, 0, -m.back]))
    return p


# ---------------------------------------------------------------- squat
def squat(bar="back", stance=0.7, depth=3.5, lean=36.0):
    def fn(g, t):
        m = measures(g); k = m.k
        p = stand(g, lean * t, depth * k * t, 2.7 * k * t * depth / 3.5, stance * k, knees=0.45, neck=-24 * t * lean / 36)
        sp = p.R["spine01"]
        if bar == "back":
            c = p.point("spine01", (0, 1.0 * k, -0.55 * k), at="tail")
            for s, sx in SIDES:
                p.arm(s, c + sp @ np.array([sx * (m.sh[0] + 1.3 * k), -0.25, -0.75 * k]), (sx * 0.25, 0.5, -1))
            close_hands(p)
            return p.skin(), kit.barbell(c)
        raise ValueError(bar)
    return fn


# ---------------------------------------------------------------- hinge
def hinge(kind="conventional", grip=0.45):
    """Bar lifts from the hips: conventional starts on the floor and stands up; romanian starts tall and lowers."""
    def fn(g, t):
        m = measures(g); k = m.k
        if kind == "conventional":
            lean, depth, back = lerp(52, 0, t), lerp(2.5, 0, t) * k, lerp(2.9, 0, t) * k
            p = stand(g, lean, depth, back, knees=0.3, neck=-0.55 * lean)
            zlow = m.F + PLATE + 0.8
        elif kind == "romanian":
            lean, depth, back = lerp(0, 66, t), lerp(0, 0.55, t) * k, lerp(0, 2.5, t) * k
            p = stand(g, lean, depth, back, knees=0.2, neck=-0.45 * lean)
            zlow = m.F + 0.42 * m.shank + m.ankle + 0.8          # stops at mid-shin
        else:
            raise ValueError(kind)
        ybar = g.head("foot.L")[1] - 1.25 * k
        palms = []
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            zt = max(S[2] - m.arm * 0.985, zlow)
            yt = min(S[1], ybar) if kind == "romanian" else lerp(ybar, ybar - 0.25, t)
            # keep the bar clear of the thighs
            W, palm = p.arm(s, (sx * (m.sh[0] + grip * k), min(yt, ybar - 0.25 * (zt > m.F + m.leg * 0.5)), zt), (sx * 0.4, 1, 0))
            palms.append(palm)
        close_hands(p)
        return p.skin(), kit.barbell(bar_centre(palms))
    return fn


# ---------------------------------------------------------------- press
def bench_press(incline=0.0, grip=1.2):
    """Lying press: t = 0 arms locked out, t = 1 bar at the chest."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = lie(g, BENCH, incline)
        hy = p.hipc()[1]
        for s, sx in SIDES:
            p.leg(s, (sx * 2.7 * k, hy - 4.3 * k, m.F + m.ankle), (sx * 0.5, -0.3, 1))
        S = p.J("upperarm01.L")
        up = p.R["root"] @ np.array([0, -1.0, 0])                 # out of the chest
        along = p.R["root"] @ np.array([0, 0, 1.0])               # toward the head
        chest = S - 1.1 * k * along; chest[0] = 0
        reach = lerp(m.arm * 0.985 - 0.45, 1.25 * k, t)
        palms = []
        for s, sx in SIDES:
            W, palm = p.arm(s, chest + up * reach + np.array([sx * (m.sh[0] + grip * k), 0, 0]),
                            np.array([sx * 1.0, 0, 0]) - 0.55 * along - 0.4 * up)
            palms.append(palm)
        close_hands(p)
        head_y = p.point("head", at="tail")[1]
        return p.skin(), kit.barbell(bar_centre(palms)) + on_floor(m, kit.bench(hy - 0.9 * k, head_y + 0.4, BENCH, incline))
    return fn


# ---------------------------------------------------------------- pull
def pullup(grip=0.9, chin=False):
    """Hanging from a bar: t = 0 arms long, t = 1 chin over the bar."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = Pose(g)
        S0 = m.sh
        hb = S0[2] + m.arm * 0.97 + 0.8
        rise = (m.arm * 0.97 - 0.75 * k) * t
        p.all(rx(-9 * t), p.hipc())
        p.move((0, 0, rise))
        for s, sx in SIDES:
            a = p.point("lowerleg02" + s, at="tail") + np.array([-sx * 0.35, 2.6, 1.3]) * k
            p.leg(s, a, (sx * 0.2, -1, 0), flat=False)
        for s, sx in SIDES:
            p.arm(s, (sx * (m.sh[0] + grip * k), S0[1] - 0.1, hb - 0.8), (sx * 1.0, 0.35, -0.6))
        close_hands(p)
        return p.skin(), kit.pullup_bar((0, S0[1] - 0.1, hb))
    return fn


# ---------------------------------------------------------------- curl
def curl(implement="dumbbell"):
    def fn(g, t):
        p = Pose(g)
        phi = math.radians(lerp(6, 138, t))
        eq = []
        for s, sx in SIDES:
            W, palm = p.arm_dirs(s, (sx * 0.1, 0.12, -1), (sx * 0.16, -math.sin(phi), -math.cos(phi)))
            eq += kit.dumbbell(palm)
        close_hands(p, "handle")
        return p.skin(), eq
    return fn
