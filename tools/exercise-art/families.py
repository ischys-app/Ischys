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
        idx = np.concatenate([g.b.weights[b][0] for b in ("spine01", "spine02", "spine03") if b in g.b.weights])
        self.chest = float(-r[idx, 1].min())                     # how far the chest sticks out in front of the origin
        self.k = self.leg / 8.53                                 # size relative to the male figure


def measures(g):
    if not hasattr(g, "_m"):
        g._m = Measures(g)
    return g._m


def bar_centre(palms):
    c = 0.5 * (palms[0] + palms[1]); c[0] = 0.0
    return c


def close_hands(p, kind="bar", axis=None):
    """Close both hands. A bar runs across the body unless axis says otherwise."""
    if axis is None and kind == "bar":
        axis = (1, 0, 0)
    for s, _ in SIDES:
        p.grip(s, kind, axis)


def shift(solids, d):
    """Move solids by d."""
    d = np.asarray(d, float)
    return [(s[0], np.asarray(s[1], float) + d) +
            ((np.asarray(s[2], float) + d,) + tuple(s[3:]) if s[0] == "cyl" else tuple(s[2:])) for s in solids]


def on_floor(m, solids):
    """Kit solids are built on a floor at z = 0; move them onto the scene's floor."""
    return shift(solids, (0, 0, m.F))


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


def pad(p, bone, offset, size, at="head"):
    """A pad that rides on a bone: centre at an offset in the bone's frame, turned with it."""
    return [("box", p.point(bone, offset, at), np.asarray(size, float), p.R[bone].copy())]


def back_pad(p, m, length=6.0, width=3.2):
    """A pad along the back, from the hips up."""
    return pad(p, "spine03", (0, m.back + 0.25, 0.6 * m.k), (width, 0.6, length))


def smith(m, c):
    """A Smith machine around a bar at c: a short bar on two upright rails."""
    c = np.asarray(c, float)
    out = kit.barbell(c, plates=1.5, half=8.9, px=6.6)
    for s in (1, -1):
        out.append(("cyl", np.array([s * 8.2, c[1], m.F]), np.array([s * 8.2, c[1], m.F + 19.5]), 0.2))
    out.append(("box", (0, c[1], m.F + 19.5), (17.0, 0.45, 0.45)))
    return out


def hold_dumbbells(p, axis=(0, 1, 0), dirs=None):
    """Arms hanging at the sides with a dumbbell in each hand."""
    eq = []
    for s, sx in SIDES:
        W, palm = p.arm_dirs(s, *(dirs or ((sx * 0.1, 0.05, -1), (sx * 0.12, -0.08, -1))))
        eq += kit.dumbbell(palm, axis)
    close_hands(p, "handle", axis)
    return eq


def hands_on_hips(p, m):
    for s, sx in SIDES:
        H = p.J("upperleg01" + s)
        p.arm(s, H + np.array([sx * 1.0 * m.k, -0.3, 0.9 * m.k]), (sx * 1, 0.6, 0))


def sit(g, top=BENCH, recline=0.0, spread=0.25, tuck=0.0):
    """Sitting on a surface `top` above the floor, feet flat; recline leans the whole torso back, tuck pulls the feet in."""
    m = measures(g); k = m.k
    p = Pose(g)
    p.apply("spine05", rx(-recline), p.hipc())
    p.move((0, 0, m.F + top + 0.95 * k - p.hipc()[2]))
    for s, sx in SIDES:
        H = p.J("upperleg01" + s)
        kz = m.F + m.ankle + m.shank
        fwd = math.sqrt(max(m.thigh ** 2 - (kz - H[2]) ** 2, (0.8 * m.thigh) ** 2))
        p.leg(s, (H[0] + sx * spread * k * 2, H[1] - fwd + tuck, m.F + m.ankle), (sx * spread, -0.3, 1))
    return p


def seat(p, m, kind="bench", top=BENCH):
    """What the sitter sits on. bench: a flat bench running back from the knees. upright: a seat with a back pad. stool: a block."""
    h = p.hipc()
    if kind == "bench":
        return on_floor(m, kit.bench(h[1] - 2.2 * m.k, h[1] + 8.0, top))
    out = [("box", (0, h[1] - 0.6 * m.k, m.F + top / 2), (3.4, 4.4, top))]
    if kind == "upright":
        out += back_pad(p, m, 6.2)
    return out


def prone(g, top=0.0):
    """Face down, head toward -y, chest resting `top` above the floor."""
    m = measures(g)
    p = Pose(g)
    p.all(rx(90), np.zeros(3))
    p.move((0, 0, m.F + top + m.chest - 0.1))
    return p


def cross_arms(p, m):
    for s, sx in SIDES:
        p.arm(s, p.point("spine01", (-sx * 0.7 * m.k, -m.chest - 0.2, -1.3 * m.k), at="tail"), (sx * 1, -0.3, -0.8))


def hands_behind_head(p, m):
    for s, sx in SIDES:
        p.arm(s, p.point("head", (sx * 0.95 * m.k, 0.5, 0.5 * m.k)), (sx * 1, 0.25, 0.1))


# ---------------------------------------------------------------- squat
def squat(bar="back", stance=0.7, depth=3.5, lean=36.0, under=None, jump=False):
    """Squat. bar: back, front, goblet, band, belt, smith or none. under: "bench" puts one behind to sit back to."""
    def fn(g, t):
        m = measures(g); k = m.k
        up = 0.0
        if jump:                       # bottom, standing, off the floor
            up = 1.6 * k * max(0.0, 2 * t - 1)
            t = max(0.0, 1 - 2 * t)
        p = stand(g, lean * t, depth * k * t, 2.7 * k * t * depth / 3.5, stance * k, knees=0.45, neck=-24 * t * lean / 36)
        if up:
            p.move((0, 0, up))
            for s, _ in SIDES:
                p.foot(s, (0, -0.55, -1))
        sp = p.R["spine01"]
        eq = []
        if bar in ("back", "smith"):
            c = p.point("spine01", (0, 1.0 * k, -0.55 * k), at="tail")
            for s, sx in SIDES:
                p.arm(s, c + sp @ np.array([sx * (m.sh[0] + 1.3 * k), -0.25, -0.75 * k]), (sx * 0.25, 0.5, -1))
            close_hands(p)
            eq = smith(m, c) if bar == "smith" else kit.barbell(c)
        elif bar == "front":
            c = p.point("spine01", (0, -1.25 * k, -0.5 * k), at="tail")
            for s, sx in SIDES:
                p.arm(s, c + sp @ np.array([sx * (m.sh[0] + 0.5 * k), 0.1, -0.7 * k]), (sx * 0.2, -1, -0.15))
            close_hands(p)
            eq = kit.barbell(c)
        elif bar == "goblet":
            c = p.point("spine01", (0, -2.3 * k, -1.2 * k), at="tail")
            for s, sx in SIDES:
                p.arm(s, c + sp @ np.array([sx * 0.55, 0.3, -0.75]), (sx * 0.8, 0.1, -1))
            close_hands(p, "handle")
            eq = kit.kettlebell(c)
        elif bar == "band":
            for s, sx in SIDES:
                c = p.point("spine01", (sx * (m.sh[0] + 0.2 * k), -1.0 * k, -0.4 * k), at="tail")
                W, palm = p.arm(s, c - sp @ np.array([0, 0, 0.8]), (sx * 0.4, -0.6, -1))
                foot = g.head("foot" + s) + np.array([sx * stance * k, -0.6, -m.ankle + 0.1])
                eq += kit.band(foot, palm)
            close_hands(p, "handle")
        elif bar == "belt":
            hands_on_hips(p, m)
            h = p.hipc()
            plate_c = np.array([0, h[1] - 0.2, min(h[2] - 2.6 * k, m.F + 0.2)])
            eq = kit.band(h + np.array([0, -0.3, -0.6]), plate_c + np.array([0, 0, 1.6])) + kit.plate(plate_c, (0, 1, 0), r=1.6)
            for s, sx in SIDES:
                a = g.head("foot" + s)
                eq += [("box", (a[0] + sx * (stance * k + 0.5), a[1] - 0.4, m.F - BENCH / 2), (2.6, 9.0, BENCH))]
        elif bar == "none":
            for s, sx in SIDES:
                p.arm_dirs(s, unit((sx * 0.1, -t, -(1 - t) - 0.02)), unit((sx * 0.05, -t - 0.02, -(1 - t))))
        else:
            raise ValueError(bar)
        if under == "bench":
            h = m.shank + m.ankle - 0.9 * k
            eq += [("box", (0, g.head("foot.L")[1] + 3.3 * k + 1.2, m.F + h / 2), (8.0, 3.0, h))]
        return p.skin(), eq
    return fn


def hack_squat(depth=3.4, tilt=24.0):
    """Squat on a sled: back on a tilted pad, feet forward on a plate."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = stand(g, 6 * t, depth * k * t, 0.0, 0.5 * k, knees=0.4, neck=0)
        # feet a step forward of the hips
        for s, sx in SIDES:
            a = g.head("foot" + s).copy(); a += (sx * 0.5 * k, -2.6 * k, 0)
            p.leg(s, a, (sx * 0.4, -1, 0.1))
        pivot = np.array([0, g.head("foot.L")[1] - 2.6 * k, m.F])
        p.all(rx(-tilt), pivot)
        R = rx(-tilt)
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            p.arm(s, S + R @ np.array([sx * 1.4 * k, -0.4, -1.2 * k]), (sx * 1, 1, -0.3))
        close_hands(p, "handle")
        eq = back_pad(p, m, 7.0)
        eq += [("box", pivot + R @ np.array([0, -0.2, -0.35]), (5.0, 4.6, 0.6), R)]
        for sx in (1, -1):
            a = pivot + R @ np.array([sx * 2.6, 3.4 * k + 1.2, -0.4])
            eq.append(("cyl", a, a + R @ np.array([0, 0, 21.0]), 0.2))
        return p.skin(), eq
    return fn


def sissy_squat(angle=42.0):
    """Knees travel forward and down, thighs and torso lean back in one line, heels come up."""
    def fn(g, t):
        m = measures(g); k = m.k
        a, b = math.radians(angle * t), math.radians(1.15 * angle * t)
        p = Pose(g)
        p.all(rx(-angle * t), p.hipc())
        for s, sx in SIDES:
            p.leg_dirs(s, (0, -math.sin(a), -math.cos(a)), (0, math.sin(b), -math.cos(b)))
        # put the balls of the feet back where they stood
        toe = lambda: p.point("foot.L", at="tail")
        t0 = g.tail("foot.L")
        p.move((0, t0[1] - toe()[1], t0[2] - toe()[2]))
        p.neck(angle * t * 0.6)
        post_x = -(m.sh[0] + 3.4 * k)
        p.arm(".R", (post_x + 0.3, g.head("foot.L")[1] - 1.5 * k, m.sh[2] - 1.0 * k), (-0.3, 0.5, -1))
        c = p.point("spine01", (0.3 * k, -2.0 * k, -1.6 * k), at="tail")
        p.arm(".L", c + np.array([0.5, 0.2, -0.3]), (1, 0.2, -0.8))
        close_hands(p, "handle")
        eq = kit.plate(c, p.R["spine01"] @ np.array([0, 1.0, 0]), r=1.5)
        eq += [("box", (post_x - 0.2, g.head("foot.L")[1] - 1.5 * k, m.F + 9.5), (0.7, 0.7, 19.0))]
        return p.skin(), eq
    return fn


def lunge(kind="reverse", load="dumbbells"):
    """Split-stance work. reverse: step back and down. walking: step forward and down.
    split: rear foot on a bench, down and up. step-up: one foot on a box, stand up on it."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = Pose(g)
        f0 = {s: g.head("foot" + s).copy() for s, _ in SIDES}
        eq = []
        if kind == "step-up":
            h = 3.4
            box_y = f0[".L"][1] - 3.0 * k
            p.move((0, lerp(-1.3 * k, -3.0 * k, t), lerp(0.25 * k, h, t)))
            p.all(rx(lerp(14, 0, t)), p.hipc())
            p.leg(".L", (f0[".L"][0], box_y, m.F + h + m.ankle), (0.2, -1, 0.3))
            if t < 0.99:
                p.leg(".R", f0[".R"] + np.array([0, lerp(0, -1.2 * k, t), lerp(0, h * 0.75, t) + 0.5 * t]), (-0.2, -1, 0), flat=(t == 0))
            else:
                p.leg(".R", (f0[".R"][0], box_y + 0.15, m.F + h + m.ankle), (-0.2, -1, 0.1))
            eq += [("box", (0, box_y - 0.6, m.F + h / 2), (6.0, 5.0, h))]
        else:
            if kind == "split":
                drop, fwd, back, rear_h = lerp(0.9, 3.2, t) * k, 2.2 * k, 5.2 * k, BENCH + 0.5
                p.move((0, 1.2 * k, -drop))
                eq += [("box", (0, f0[".R"][1] + back + 1.3, m.F + BENCH / 2), (9.0, 3.0, BENCH))]
            elif kind == "walking":
                drop, fwd, back, rear_h = 3.3 * k * t, 3.6 * k * t, 3.0 * k * t, m.ankle + 1.0 * t
                p.move((0, -0.3 * k * t, -drop))
            else:
                drop, fwd, back, rear_h = 3.3 * k * t, 0.0, 6.2 * k * t, m.ankle + 1.0 * t
                p.move((0, 2.9 * k * t, -drop))
            p.all(rx(8 * min(1.0, drop / (3.0 * k))), p.hipc())
            p.leg(".L", f0[".L"] + np.array([0, -fwd, 0]), (0.15, -1, 0.2))
            if drop > 0.05 or kind == "split":
                p.leg(".R", (f0[".R"][0], f0[".R"][1] + back, m.F + rear_h), (-0.1, -1, -0.45), flat=False)
                if kind == "split":
                    p.foot(".R", (0, 0.9, -0.35))
        if load == "dumbbells":
            eq += hold_dumbbells(p)
        else:
            hands_on_hips(p, m)
        return p.skin(), eq
    return fn


def leg_press(kind="sled"):
    """sled: reclined in a seat, pushing a plate up a 45 degree track. smith: on the back under a Smith bar, pushing it up."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = Pose(g)
        if kind == "smith":
            p = lie(g, 0.0)
            h = p.hipc()
            reach = lerp(0.6, 0.97, t) * m.leg
            for s, sx in SIDES:
                H = p.J("upperleg01" + s)
                p.leg(s, H + np.array([sx * 0.2, -0.9 * k, reach]), (sx * 0.5, -1, 0.2), flat=False)
                p.foot(s, (0, 1, 0.12))
            for s, sx in SIDES:
                p.arm_dirs(s, (sx * 0.35, -1, -0.02), (sx * 0.25, -1, -0.05))
            c = np.array([0, h[1] - 0.9 * k - 0.35, h[2] + reach + m.ankle + 0.1])
            return p.skin(), smith(m, c)
        rec = 52.0
        p.all(rx(-rec), p.hipc())
        p.move((0, 0, m.F + 3.4 - p.hipc()[2]))
        d = unit((0, -1, 0.95)); upd = unit((0, 0.95, 1))
        reach = lerp(0.97, 0.6, t) * m.leg
        soles = []
        for s, sx in SIDES:
            H = p.J("upperleg01" + s)
            A = p.leg(s, H + reach * d + np.array([sx * 0.25, 0, 0]), (sx * 0.5, 0.3, 1), flat=False)
            p.foot(s, upd)
            soles.append(A)
        for s, sx in SIDES:
            H = p.J("upperleg01" + s)
            p.arm(s, H + np.array([sx * 1.5 * k, 0.2, -0.3]), (sx * 1, 1, 0))
        close_hands(p, "handle")
        R = rx(-43.5)
        c = 0.5 * (soles[0] + soles[1]) + d * (m.ankle + 0.35) + upd * 0.5
        eq = back_pad(p, m, 6.5) + pad(p, "root", (0, 0.6, -1.3), (3.4, 4.2, 0.6))
        eq += [("box", c, (5.4, 0.5, 5.0), rx(46.5))]
        h = p.hipc()
        for sx in (1, -1):
            a = np.array([sx * 3.2, h[1] - 1.0, m.F + 0.6])
            eq.append(("cyl", a, a + d * 14.5, 0.2))
        return p.skin(), eq
    return fn


# ---------------------------------------------------------------- hinge
def hinge(kind="conventional", grip=0.45):
    """Bar lifts from the hips. conventional, sumo, trap and rack start low and stand up; romanian starts tall and lowers."""
    def fn(g, t):
        m = measures(g); k = m.k
        stance, knees = 0.0, 0.3
        if kind == "conventional":
            lean, depth, back = lerp(52, 0, t), lerp(2.5, 0, t) * k, lerp(2.9, 0, t) * k
            zlow = m.F + PLATE + 0.8
        elif kind == "sumo":
            lean, depth, back = lerp(40, 0, t), lerp(2.7, 0, t) * k, lerp(1.7, 0, t) * k
            zlow = m.F + PLATE + 0.8; stance, knees = 2.1 * k, 1.1
        elif kind == "trap":
            lean, depth, back = lerp(40, 0, t), lerp(3.0, 0, t) * k, lerp(2.3, 0, t) * k
            zlow = m.F + PLATE + 1.0 + 0.8
        elif kind == "rack":
            lean, depth, back = lerp(40, 0, t), lerp(1.0, 0, t) * k, lerp(2.2, 0, t) * k
            zlow = m.F + m.ankle + m.shank + 0.2
        elif kind == "romanian":
            lean, depth, back = lerp(0, 66, t), lerp(0, 0.55, t) * k, lerp(0, 2.5, t) * k
            zlow = m.F + 0.42 * m.shank + m.ankle + 0.8          # stops at mid-shin
        else:
            raise ValueError(kind)
        p = stand(g, lean, depth, back, stance, knees, neck=-0.5 * lean)
        ybar = g.head("foot.L")[1] - 1.25 * k
        palms = []
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            zt = max(S[2] - m.arm * 0.985, zlow)
            if kind == "trap":
                W, palm = p.arm(s, (sx * (m.sh[0] + 1.0 * k), g.head("foot.L")[1] - 0.2, zt), (sx * 0.4, 1, 0))
            else:
                yt = min(S[1], ybar) if kind == "romanian" else lerp(ybar, ybar - 0.25, t)
                x = sx * (m.sh[0] + grip * k) if kind != "sumo" else sx * (m.sh[0] - 0.6 * k)
                W, palm = p.arm(s, (x, min(yt, ybar - 0.25 * (zt > m.F + m.leg * 0.5)), zt), (sx * 0.4, 1, 0))
            palms.append(palm)
        close_hands(p)
        c = bar_centre(palms)
        if kind == "trap":
            return p.skin(), kit.trap_bar(c - np.array([0, 0, 1.0]))
        eq = kit.barbell(c)
        if kind == "rack":
            pin = m.F + m.ankle + m.shank + 0.2 - 0.8 - 0.35
            for sx in (1, -1):
                eq.append(("box", (sx * 5.2, ybar - 0.2, pin), (0.5, 4.5, 0.4)))
                eq.append(("box", (sx * 5.2, ybar + 1.8, m.F + 6.5), (0.5, 0.5, 13.0)))
        return p.skin(), eq
    return fn


def good_morning(seated=False):
    """Bar across the back, bow forward from the hips."""
    def fn(g, t):
        m = measures(g); k = m.k
        if seated:
            p = sit(g, spread=0.8)
            p.apply("spine05", rx(62 * t), p.hipc())
            p.neck(-28 * t)
            eq = seat(p, m, "stool")
        else:
            lean = 70 * t
            p = stand(g, lean, 0.4 * k * t, 2.3 * k * t, 0.3 * k, knees=0.25, neck=-0.45 * lean)
            eq = []
        sp = p.R["spine01"]
        c = p.point("spine01", (0, 1.0 * k, -0.55 * k), at="tail")
        for s, sx in SIDES:
            p.arm(s, c + sp @ np.array([sx * (m.sh[0] + 1.3 * k), -0.25, -0.75 * k]), (sx * 0.25, 0.5, -1))
        close_hands(p)
        return p.skin(), eq + kit.barbell(c)
    return fn


def kettlebell_swing():
    """One arm: the bell swings from between the legs to chest height."""
    def fn(g, t):
        m = measures(g); k = m.k
        lean = lerp(58, 0, t)
        p = stand(g, lean, lerp(1.6, 0, t) * k, lerp(2.6, 0, t) * k, 0.9 * k, knees=0.6, neck=-0.5 * lean)
        a = math.radians(lerp(-38, 92, t))                 # arm angle from straight down, forward positive
        d = np.array([-0.12, -math.sin(a), -math.cos(a)])
        W, palm = p.arm_dirs(".R", d, d)
        p.arm_dirs(".L", (0.5, 0.25 + 0.3 * (1 - t), -1), (0.45, 0.2, -1))
        p.grip(".R", "handle")
        return p.skin(), kit.kettlebell(palm, down=d)
    return fn


def bridge(kind="floor"):
    """Hips drive up from the floor. floor: bar over the hips, shoulders on the floor. thrust: shoulders on a bench.
    single: no weight, one knee pulled in."""
    def fn(g, t):
        m = measures(g); k = m.k
        if kind == "thrust":
            p = lie(g, BENCH)
            pivot = p.point("spine01") + np.array([0, 0, -m.back])
            ang = lerp(40, 0, t)
        else:
            p = lie(g, 0.0)
            pivot = p.point("spine01", at="tail") + np.array([0, 0, -m.back])
            ang = lerp(0, -24, t)
        hy1 = p.hipc()[1]
        p.all(rx(ang), pivot)
        p.apply("neck01", rx(-ang * 0.8), p.J("neck01"))
        feet_y = hy1 - (m.thigh * (0.98 if kind == "thrust" else 0.78))
        for s, sx in SIDES:
            if kind == "single" and s == ".R":
                p.leg_dirs(s, unit((-0.1, 0.25, 1)), unit((0, -1, -0.25)))
            else:
                p.leg(s, (sx * 1.3 * k, feet_y, m.F + m.ankle), (sx * 0.2, -0.2, 1))
        eq = []
        if kind == "single":
            for s, sx in SIDES:
                p.arm_dirs(s, (sx * 0.45, -1, -0.12), (sx * 0.3, -1, -0.1))
        else:
            c = p.hipc() + p.R["root"] @ np.array([0, -1.25 * k, 0.2 * k])
            for s, sx in SIDES:
                p.arm(s, c + np.array([sx * (m.sh[0] + 1.0 * k), 0, 0.1]), (sx * 1, 0.4, 0.3))
            close_hands(p)
            eq = kit.barbell(c, plates=1.6)
        if kind == "thrust":
            eq += [("box", (0, pivot[1] + 1.3, m.F + BENCH / 2), (9.0, 3.0, BENCH))]
        return p.skin(), eq
    return fn


def back_extension(kind="bench"):
    """Torso rises from hanging to in line with the legs. bench: 45 degree bench. flat: off the end of a flat bench.
    ball: over an exercise ball. reverse: the torso stays down and the legs rise."""
    def fn(g, t):
        m = measures(g); k = m.k
        eq = []
        if kind == "bench":
            p = Pose(g)
            feet = np.array([0, g.head("foot.L")[1], m.F + 1.2])
            p.all(rx(42), feet)
            R = rx(42)
            p.apply("spine05", rx(lerp(62, -4, t)), p.hipc())
            p.neck(lerp(-10, -20, t))
            cross_arms(p, m)
            h = p.hipc()
            eq += [("box", h + R @ np.array([0, -m.chest - 0.1, -1.5 * k]), (4.2, 0.9, 2.6), R)]
            eq += [("cyl", p.J("foot.L") + R @ np.array([1.5, 1.3, 0.6]), p.J("foot.R") + R @ np.array([-1.5, 1.3, 0.6]), 0.45)]
            eq += [("box", feet + R @ np.array([0, -1.6, -0.9]), (4.0, 3.6, 0.4), R)]
            a = h + R @ np.array([0, -m.chest - 0.6, -1.5 * k])
            eq += [("cyl", a, np.array([0, a[1] + 0.8, m.F]), 0.3), ("box", (0, (a[1] + feet[1]) / 2, m.F + 0.25), (4.4, abs(a[1] - feet[1]) + 3.0, 0.5))]
        elif kind == "reverse":
            top = 9.0
            p = prone(g, top)
            ang = lerp(72, -6, t)
            for s, sx in SIDES:
                p.apply("upperleg01" + s, rx(-ang), p.J("upperleg01" + s))
            h = p.hipc()
            for s, sx in SIDES:
                p.arm(s, (sx * 2.6, h[1] - 6.5 * k, m.F + top - 1.6), (sx * 1, 0.3, -0.3))
            close_hands(p, "handle")
            p.neck(-18)
            eq += [("box", (0, h[1] - 3.9 * k, m.F + top - 0.4), (4.0, 7.4 * k, 0.8)),
                   ("box", (0, h[1] - 3.9 * k, m.F + (top - 0.8) / 2), (2.0, 2.0, top - 0.8)),
                   ("box", (0, h[1] - 3.9 * k, m.F + 0.25), (6.0, 9.0, 0.5))]
            for sx in (1, -1):
                eq.append(("cyl", (sx * 2.6, h[1] - 6.5 * k, m.F + top - 0.8), (sx * 2.6, h[1] - 6.5 * k, m.F + top - 2.2), 0.14))
        else:
            if kind == "flat":
                p = prone(g, BENCH)
                bend = lerp(58, 0, t)
            else:
                r = 3.1
                p = prone(g, 2 * r - 0.3)
                p.all(rx(-16), p.hipc())
                for s, _ in SIDES:
                    p.foot(s, (0, -0.2, -1))
                p.move((0, 0, m.F - p.point("foot.L", at="tail")[2] + 0.5))
                bend = lerp(40, -8, t)
            h = p.hipc()
            p.apply("spine05", p.R["root"] @ rx(bend) @ p.R["root"].T, h)
            p.neck(-14)
            hands_behind_head(p, m)
            if kind == "flat":
                eq += on_floor(m, kit.bench(h[1] - 0.3, h[1] + m.leg + 1.5, BENCH))
            else:
                eq += kit.ball((0, h[1] - 0.6 * k, m.F + r), r)
        return p.skin(), eq
    return fn


# ---------------------------------------------------------------- press
class Lying:
    """On a bench on the back: the pose, the bench, and the directions that matter."""

    def __init__(self, g, incline=0.0, feet="floor"):
        m = self.m = measures(g); k = m.k
        p = self.p = lie(g, BENCH, incline)
        if incline < 0:
            p.move((0, 0, max(0.0, m.F + 2.6 - p.point("head", at="tail")[2] + m.back)))
        hy = p.hipc()[1]
        for s, sx in SIDES:
            if feet == "floor":
                p.leg(s, (sx * 2.7 * k, hy - 4.3 * k, m.F + m.ankle), (sx * 0.5, -0.3, 1))
        self.up = p.R["root"] @ np.array([0, -1.0, 0])              # out of the chest
        self.along = p.R["root"] @ np.array([0, 0, 1.0])            # toward the head
        S = p.J("upperarm01.L")
        self.chest = S - 1.1 * k * self.along; self.chest[0] = 0
        head = p.point("head", at="tail")
        if incline == 0:
            self.bench = on_floor(m, kit.bench(hy - 0.9 * k, head[1] + 0.4, BENCH))
        else:
            h = p.hipc()[2] - m.back + 0.15 - m.F
            length = np.linalg.norm(head - p.hipc()) + 1.6
            self.bench = on_floor(m, kit.bench(hy - 1.3 * k, hy + length, h, incline, seat=1.3 * k))

    def shoulder(self, s):
        return self.p.J("upperarm01" + s)


def bench_press(incline=0.0, grip=1.2, implement="barbell", arms=2, neutral=False):
    """Lying press: t = 0 arms locked out, t = 1 weight at the chest."""
    def fn(g, t):
        L = Lying(g, incline); p, m = L.p, L.m; k = m.k
        palms, eq = [], []
        if implement == "dumbbell":
            for s, sx in SIDES:
                if arms == 1 and s == ".R":
                    p.arm(s, L.chest + L.up * 0.5 + np.array([-0.4, 0, 0]) - 2.6 * k * L.along, (-1, 0, -0.5))
                    continue
                S = L.shoulder(s)
                out = lerp(0.35, 1.5, t) * k
                tgt = S - 0.6 * k * L.along + L.up * lerp(m.arm * 0.97 - 0.3, 0.9 * k, t) + np.array([sx * out, 0, 0])
                W, palm = p.arm(s, tgt, np.array([sx * 1.0, 0, 0]) - 0.45 * L.along - 0.5 * L.up)
                eq += kit.dumbbell(palm, L.along if neutral else (1, 0, 0))
                p.grip(s, "handle")
            return p.skin(), eq + L.bench
        reach = lerp(m.arm * 0.985 - 0.45, 1.25 * k, t)
        for s, sx in SIDES:
            W, palm = p.arm(s, L.chest + L.up * reach + np.array([sx * (m.sh[0] + grip * k), 0, 0]),
                            np.array([sx * (1.0 if grip > 0 else 0.5), 0, 0]) - 0.55 * L.along - 0.4 * L.up)
            palms.append(palm)
        close_hands(p)
        c = bar_centre(palms)
        return p.skin(), (smith(m, c) if implement == "smith" else kit.barbell(c)) + L.bench
    return fn


def machine_press(kind="chest"):
    """Seated machine press. chest: handles go forward. shoulder: handles go up."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = sit(g, recline=6 if kind == "chest" else 3)
        eq = seat(p, m, "upright")
        h = p.hipc()
        pivot = np.array([0, h[1] + 2.4, m.F + 17.5])
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            if kind == "chest":
                tgt = S + np.array([sx * 1.0 * k, -lerp(1.3 * k, m.arm * 0.95, t), -0.9 * k])
                W, palm = p.arm(s, tgt, (sx * 1, 0.5, -0.15))
            else:
                tgt = S + np.array([sx * 1.2 * k, -0.5 * k, lerp(0.5 * k, m.arm * 0.95, t)])
                W, palm = p.arm(s, tgt, (sx * 1, 0.1, -0.6))
            eq.append(("cyl", palm - np.array([0.55, 0, 0]), palm + np.array([0.55, 0, 0]), 0.14))
            eq.append(("cyl", palm + np.array([sx * 0.55, 0, 0]), pivot + np.array([sx * 2.6, 0, 0]), 0.12))
        close_hands(p, "handle")
        eq.append(("box", (0, h[1] + 2.4, m.F + 9.0), (1.3, 1.3, 18.0)))
        return p.skin(), eq
    return fn


def push_up(hands=0.0, feet=0.0, width=0.9, one_arm=False, on_dumbbell=False):
    """Body in one line from toes to shoulders; hands and feet can be raised. t = 0 arms straight, t = 1 chest low."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = Pose(g)
        p.all(rx(90), np.zeros(3))
        toe = p.point("foot.L", at="tail"); toe[0] = 0
        S = p.J("upperarm01.L")
        span = abs(S[1] - toe[1])
        sh = hands + lerp(m.arm * 0.96 + 0.5, 1.9 * k, t)
        ang = math.degrees(math.asin(max(-0.9, min(0.9, (sh - feet - 0.4) / span))))
        p.all(rx(-ang), toe)
        p.move((0, 0, m.F + feet + 0.4 - toe[2]))
        p.neck(-22)
        eq = []
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            if one_arm and s == ".R":
                p.arm(s, p.hipc() + np.array([-0.4 * k, 0, 1.2 * k]), (-1, 0.3, 0.6))
                continue
            x = sx * (m.sh[0] + width * k) if not one_arm else 0.6 * k
            W, palm = p.arm(s, (x, S[1] - 0.4 * k, m.F + hands + 0.5), (sx * 1, 0.8, 0.25))
            p.hand(s, (sx * 0.1, -1, -0.12))
        if on_dumbbell:
            eq += kit.dumbbell((0, p.J("upperarm01.L")[1] - 0.9 * k, m.F + 0.55), (1, 0, 0), head=0.55)
        if hands > 0.7:
            y = p.J("upperarm01.L")[1] - 0.6 * k
            eq.append(("box", (0, y, m.F + hands / 2), (9.0, 3.0, hands)))
        if feet > 0:
            y = p.point("foot.L", at="tail")[1]
            eq.append(("box", (0, y + 1.2, m.F + feet / 2), (7.0, 3.6, feet)))
        return p.skin(), eq
    return fn


def dip(kind="bars", lean=6.0):
    """bars: between parallel bars. rings: on rings. bench: hands on a bench behind, heels on another."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = Pose(g)
        eq = []
        if kind == "bench":
            hy = p.hipc()[1]
            hand_z = m.F + BENCH + 0.45
            S = p.J("upperarm01.L")
            p.move((0, 0, hand_z + lerp(m.arm * 0.97, m.arm * 0.97 - 2.3 * k, t) - S[2]))
            H = p.hipc()
            heel_y = H[1] - m.leg * 0.93
            for s, sx in SIDES:
                p.leg(s, (sx * 1.0 * k, heel_y, m.F + BENCH + m.ankle + 0.2), (0, 0, 1), flat=False)
                p.foot(s, (0, -0.5, 1))
                p.arm(s, (sx * (m.sh[0] + 0.3 * k), H[1] + 1.5 * k, hand_z), (sx * 0.15, 1, 0.3))
                p.hand(s, (sx * 0.2, -1, -0.1))
            eq += [("box", (0, H[1] + 2.4 * k, m.F + BENCH / 2), (9.0, 3.0, BENCH)),
                   ("box", (0, heel_y - 0.8, m.F + BENCH / 2), (9.0, 3.0, BENCH))]
            return p.skin(), eq
        gap = 2 * (m.sh[0] + 0.7 * k)
        bar_z = m.F + 12.0 * k
        p.all(rx(lean), p.hipc())
        S = p.J("upperarm01.L")
        p.move((0, 0, bar_z + 0.45 + lerp(m.arm * 0.97, m.upper * 0.55, t) - S[2]))
        hy = p.J("upperarm01.L")[1] + 0.3
        for s, sx in SIDES:
            p.leg_dirs(s, unit((sx * 0.05, -0.2, -1)), unit((0, 1, -0.55)))
            p.arm(s, (sx * gap / 2, hy, bar_z + 0.45), (sx * 0.2, 1, 0.1))
            p.hand(s, (0, -1, -0.15))
            if kind == "rings":
                a = np.array([sx * gap / 2, hy, bar_z])
                eq += [("cyl", a + np.array([0, -0.7, 0]), a + np.array([0, 0.7, 0]), 0.13),
                       ("cyl", a + np.array([0, -0.7, 0]), a + np.array([0, 0, 2.2]), 0.07),
                       ("cyl", a + np.array([0, 0.7, 0]), a + np.array([0, 0, 2.2]), 0.07),
                       ("cyl", a + np.array([0, 0, 2.2]), a + np.array([0, 0, 9.5]), 0.07)]
        if kind == "bars":
            eq += kit.dip_bars((0, hy + 0.6, bar_z), gap, 6.0, m.F)
        return p.skin(), eq
    return fn


# ---------------------------------------------------------------- shoulders
def base(g, posture="stand"):
    """A starting posture and what it sits on: stand, sit (seat with a back), stool, bent (bowed over), sit-bent."""
    m = measures(g); k = m.k
    if posture == "stand":
        return stand(g), []
    if posture == "bent":
        return stand(g, 66, 0.8 * k, 2.4 * k, 0.3 * k, knees=0.25, neck=-30), []
    if posture == "lean":
        return stand(g, 28, 0.5 * k, 1.1 * k, 0.3 * k, knees=0.25, neck=-12), []
    p = sit(g, recline=4 if posture == "sit" else 0)
    if posture == "sit-bent":
        p.apply("spine05", rx(62), p.hipc()); p.neck(-25)
    return p, seat(p, m, "upright" if posture == "sit" else "stool")


def column(m, x, y, h=19.0):
    return [("box", (x, y, m.F + h / 2), (1.1, 1.1, h))]


def overhead(implement="barbell", posture="stand", alternate=False, push=False, arnold=False):
    """Press from the shoulders to overhead."""
    def fn(g, t):
        m = measures(g); k = m.k
        p, eq = base(g, posture)
        if push:                           # dip the knees, then drive up
            dip = math.sin(math.pi * min(1.0, 2 * t)) if t <= 0.5 else 0.0
            p = stand(g, 6 * dip, 1.5 * k * dip, 0.6 * k * dip, 0.3 * k, neck=0)
            t = max(0.0, 2 * t - 1)
        palms = []
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            tt = 0.0 if (alternate and s == ".R") else t
            if implement == "barbell":
                tgt = S + np.array([sx * 0.9 * k, lerp(-1.0 * k, 0.1, tt), lerp(0.2 * k, m.arm * 0.97, tt)])
                W, palm = p.arm(s, tgt, (sx * 0.6, -1, -0.5))
                palms.append(palm)
            else:
                if arnold:
                    tgt = S + np.array([sx * lerp(-0.7, 0.7, tt) * k, lerp(-1.6 * k, 0.1, tt), lerp(0.1 * k, m.arm * 0.96, tt)])
                    pole = (sx * lerp(0.2, 1, tt), lerp(-1, 0.1, tt), -0.6)
                else:
                    tgt = S + np.array([sx * lerp(1.5, 0.6, tt) * k, 0.0, lerp(0.5 * k, m.arm * 0.96, tt)])
                    pole = (sx * 1, 0.1, -0.6)
                W, palm = p.arm(s, tgt, pole)
                eq += kit.dumbbell(palm, (0, 1, 0) if arnold and tt < 0.3 else (1, 0, 0))
        close_hands(p, "bar" if implement == "barbell" else "handle")
        if implement == "barbell":
            eq += kit.barbell(bar_centre(palms))
        return p.skin(), eq
    return fn


def raise_(kind="front", implement="dumbbell", posture="stand", alternate=False, top=92.0):
    """Straight-arm raises. front, lateral, or rear (bowed over, arms go out to the sides)."""
    def fn(g, t):
        m = measures(g); k = m.k
        p, eq = base(g, posture)
        palms = []
        for s, sx in SIDES:
            tt = 0.0 if (alternate and s == ".R") else t
            a = math.radians(lerp(5, top, tt))
            if kind == "front":
                d = np.array([sx * 0.08, -math.sin(a), -math.cos(a)])
            elif kind == "lateral":
                d = np.array([sx * math.sin(a), -0.1, -math.cos(a)])
            else:
                d = np.array([sx * math.sin(a), -0.05, -math.cos(a) + 0.0])
            if implement == "plate":
                d = np.array([sx * 0.02, -math.sin(a), -math.cos(a)])
                S = p.J("upperarm01" + s)
                W, palm = p.arm(s, np.array([sx * 1.1, S[1], S[2]]) + m.arm * 0.95 * unit((0, d[1], d[2])), (sx * 1, 0.3, -0.3))
            else:
                W, palm = p.arm_dirs(s, d, d + np.array([0, -0.08, 0.06]))
            palms.append(palm)
            if implement == "dumbbell":
                eq += kit.dumbbell(palm, (1, 0, 0) if kind == "front" else (0, 1, 0))
        close_hands(p, "handle")
        if implement == "plate":
            c = bar_centre(palms)
            eq += kit.plate(c, (0, math.cos(a), -math.sin(a)), r=1.5)
        return p.skin(), eq
    return fn


def cable_raise(kind="front"):
    """One-arm cable raises from a low pulley. front: facing away from it. lateral: seated, cable across the body."""
    def fn(g, t):
        m = measures(g); k = m.k
        a = math.radians(lerp(6, 90, t))
        if kind == "front":
            p, eq = base(g, "stand")
            d = np.array([0.08, -math.sin(a), -math.cos(a)])
            anchor = np.array([0.6, p.hipc()[1] + 6.5, m.F + 0.8])
            eq += column(m, 0.6, anchor[1] + 0.8)
        else:
            p, eq = base(g, "stool")
            d = np.array([math.sin(a), -0.1, -math.cos(a)])
            anchor = np.array([-7.0, p.hipc()[1] - 1.6, m.F + 0.8])
            eq += column(m, -7.8, anchor[1])
        W, palm = p.arm_dirs(".L", d, d + np.array([0, -0.08, 0.06]))
        p.arm_dirs(".R", (-0.12, 0.05, -1), (-0.1, -0.3, -1))
        p.grip(".L", "handle")
        return p.skin(), eq + kit.cable(anchor, palm)
    return fn


def rear_cable_fly():
    """Between two high pulleys, cables crossed: straight arms sweep from in front out to the sides."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = stand(g, 4, 0, 0, 0.5 * k)
        eq = []
        b = math.radians(lerp(-18, 96, t))
        for s, sx in SIDES:
            d = np.array([sx * math.sin(b), -math.cos(b), 0.12])
            W, palm = p.arm_dirs(s, d, d)
            anchor = np.array([-sx * 7.5, p.hipc()[1] - 2.5, m.F + 18.0])
            eq += kit.cable(anchor, palm) + column(m, -sx * 8.3, anchor[1])
        close_hands(p, "handle")
        return p.skin(), eq
    return fn


def face_pull():
    def fn(g, t):
        m = measures(g); k = m.k
        p = stand(g, -4, 0.3 * k, 0, 0.4 * k, neck=0)
        palms = []
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            tgt = lerp(S + np.array([sx * -0.9 * k, -m.arm * 0.93, 0.6 * k]), S + np.array([sx * 1.3 * k, -0.9 * k, 1.1 * k]), t)
            W, palm = p.arm(s, tgt, (sx * 1, 0.1, 0.25))
            palms.append(palm)
        close_hands(p, "handle")
        anchor = np.array([0, p.hipc()[1] - 9.5, m.F + 17.0])
        mid = 0.5 * (palms[0] + palms[1]) + np.array([0, -1.2 * (1 - 0.3 * t), 0])
        eq = [("cyl", anchor, mid, 0.05)] + [("cyl", mid, q, 0.11) for q in palms] + column(m, 0, anchor[1] - 0.8)
        return p.skin(), eq
    return fn


def pull_apart():
    def fn(g, t):
        p = stand(g)
        b = math.radians(lerp(8, 78, t))
        palms = []
        for s, sx in SIDES:
            d = np.array([sx * math.sin(b), -math.cos(b), 0.02])
            palms.append(p.arm_dirs(s, d, d)[1])
        close_hands(p, "handle")
        return p.skin(), kit.band(palms[0], palms[1])
    return fn


def upright_row():
    def fn(g, t):
        m = measures(g); k = m.k
        p = stand(g)
        palms = []
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            tgt = np.array([sx * 0.9 * k, S[1] - 1.2 * k, lerp(S[2] - m.arm * 0.95, S[2] - 0.9 * k, t)])
            palms.append(p.arm(s, tgt, (sx * 1, 0.15, 0.2))[1])
        close_hands(p)
        return p.skin(), kit.barbell(bar_centre(palms))
    return fn


def shrug(implement="barbell"):
    def fn(g, t):
        m = measures(g); k = m.k
        p = stand(g)
        palms, eq = [], []
        for s, sx in SIDES:
            rest = g.tail("clavicle" + s) - g.head("clavicle" + s)
            p.aim("clavicle" + s, rest, unit(rest) + np.array([0, 0, 0.42 * t]))
            if implement == "barbell":
                S = p.J("upperarm01" + s)
                palms.append(p.arm(s, (sx * (m.sh[0] + 0.5 * k), S[1] - 1.2 * k, S[2] - m.arm * 0.97), (sx * 0.4, 1, 0))[1])
            else:
                W, palm = p.arm_dirs(s, (sx * 0.08, 0.03, -1), (sx * 0.08, -0.05, -1))
                eq += kit.dumbbell(palm, (0, 1, 0))
        close_hands(p, "bar" if implement == "barbell" else "handle")
        if implement == "barbell":
            eq = kit.barbell(bar_centre(palms))
        return p.skin(), eq
    return fn


def prone_raise():
    """Face down on a bench, dumbbells rise from the floor out to the sides."""
    def fn(g, t):
        m = measures(g); k = m.k
        top = 5.4
        p = prone(g, top)
        p.neck(-12)
        a = math.radians(lerp(4, 88, t))
        eq = []
        for s, sx in SIDES:
            d = np.array([sx * math.sin(a), -0.05, -math.cos(a)])
            W, palm = p.arm_dirs(s, d, d)
            eq += kit.dumbbell(palm, (0, 1, 0))
        close_hands(p, "handle")
        h = p.hipc()
        head = p.point("head")
        eq += on_floor(m, kit.bench(head[1] + 1.0, h[1] + m.leg * 0.7, top))
        return p.skin(), eq
    return fn


def head_bench(m, p):
    """A bench the forehead rests on while bowed over."""
    q = p.point("head", at="tail")
    h = q[2] - m.F - 0.6
    return [("box", (0, q[1] - 1.0, m.F + h / 2), (2.6, 1.4, h))]


# ---------------------------------------------------------------- pull
def pullup(grip=0.9, rise=1.0, one_arm=False, assist=False):
    """Hanging from a bar: t = 0 arms long, t = 1 chin over the bar (rise < 1 stops short)."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = Pose(g)
        S0 = m.sh
        hb = S0[2] + m.arm * 0.97 + 0.8
        up = (m.arm * 0.97 - 0.75 * k) * t * rise
        p.all(rx(-9 * t * rise), p.hipc())
        p.move((0, 0, up))
        eq = kit.pullup_bar((0, S0[1] - 0.1, hb))
        for s, sx in SIDES:
            if assist and s == ".L":
                A = p.leg_dirs(s, unit((0.05, -0.8, -0.6)), unit((0, 0.75, -0.65)))
                knee = p.J("lowerleg01.L")
                eq += kit.band((0.4, S0[1] - 0.1, hb), knee + np.array([0, -0.3, -0.4]))
                continue
            a = p.point("lowerleg02" + s, at="tail") + np.array([-sx * 0.35, 2.6, 1.3]) * k
            p.leg(s, a, (sx * 0.2, -1, 0), flat=False)
        for s, sx in SIDES:
            if one_arm and s == ".R":
                W, palm = p.arm(s, (-0.5 * k, S0[1] - 0.3, hb - 2.9 * k), (-1.0, 0.35, -0.6))
                eq += [("cyl", (-0.5 * k, S0[1] - 0.1, hb), palm + np.array([0, 0, -0.6]), 0.1)]
                continue
            x = sx * (m.sh[0] + grip * k) if not one_arm else 0.5 * k
            p.arm(s, (x, S0[1] - 0.1, hb - 0.8), (sx * 1.0, 0.35, -0.6))
        close_hands(p)
        return p.skin(), eq
    return fn


def pulldown(kind="wide"):
    """wide: seated, bar to the collarbone. one: seated, one handle. straight: standing, straight arms sweep the bar down."""
    def fn(g, t):
        m = measures(g); k = m.k
        palms = []
        if kind == "straight":
            p = stand(g, 24, 0.4 * k, 0.9 * k, 0.3 * k, neck=-10)
            a = math.radians(lerp(118, 24, t))
            for s, sx in SIDES:
                d = np.array([sx * 0.14, -math.sin(a), -math.cos(a)])
                palms.append(p.arm_dirs(s, d, d + np.array([0, 0.05, -0.06]))[1])
            close_hands(p)
            c = bar_centre(palms)
            anchor = np.array([0, p.hipc()[1] - 8.5, m.F + 19.5])
            eq = [("cyl", c - np.array([3.2, 0, 0]), c + np.array([3.2, 0, 0]), 0.13), ("cyl", anchor, c, 0.05)] + column(m, 0, anchor[1] - 0.8, 20.5)
            return p.skin(), eq
        p = sit(g, recline=lerp(2, 12, t))
        h = p.hipc()
        top = np.array([0, h[1] - 0.4, m.F + 20.5])
        eq = [("box", (0, h[1] - 0.6 * k, m.F + BENCH / 2), (3.4, 4.4, BENCH)),
              ("cyl", (-2.0, h[1] - 3.0 * k, m.F + BENCH + 1.9 * k), (2.0, h[1] - 3.0 * k, m.F + BENCH + 1.9 * k), 0.5)]
        # the tower stands in front of the seat, as on a real machine, so from the camera behind
        # the figure it is the figure that covers the tower and not the other way round
        eq += column(m, 0, h[1] - 6.6, 21.0) + [("box", (0, h[1] - 3.2, m.F + 21.0), (0.8, 7.2, 0.7))]
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            if kind == "one" and s == ".R":
                p.arm(s, p.J("lowerleg01.R") + np.array([0, 0.9, 0.7]), (-1, 0.5, 0))
                continue
            x = sx * (m.sh[0] + (2.3 if kind == "wide" else 0.5) * k)
            tgt = np.array([x, S[1] - 0.5 * k, lerp(S[2] + m.arm * 0.95, S[2] + 0.5 * k, t)])
            palms.append(p.arm(s, tgt, (sx * 1, 0.5, -0.5))[1])
        close_hands(p)
        if kind == "wide":
            c = bar_centre(palms)
            eq += [("cyl", c - np.array([m.sh[0] + 3.2 * k, 0, 0]), c + np.array([m.sh[0] + 3.2 * k, 0, 0]), 0.13), ("cyl", top, c, 0.05)]
        else:
            eq += kit.cable(top + np.array([0.6, 0, 0]), palms[0])
        return p.skin(), eq
    return fn


def row(kind="barbell", lean=62.0, neutral=False):
    """Bowed over, pulling to the trunk. barbell, dumbbell, landmine (one end of the bar anchored behind),
    one-landmine, one-dumbbell (other hand on a bench)."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = stand(g, lean, 0.9 * k, 2.4 * k * lean / 62, 0.5 * k, knees=0.3, neck=-0.45 * lean)
        eq, palms = [], []
        for s, sx in SIDES:
            S = p.J("upperarm01" + s); H = p.J("upperleg01" + s)
            one = kind in ("one-landmine", "one-dumbbell")
            if one and s == ".R":
                if kind == "one-dumbbell":
                    tgt = np.array([-(m.sh[0] + 0.6 * k), S[1] - 1.0 * k, S[2] - m.arm * 0.9])
                    W, palm = p.arm(s, tgt, (-0.4, 1, 0.2))
                    h = tgt[2] - m.F - 0.5
                    eq += [("box", (tgt[0], tgt[1] + 1.5, m.F + h / 2), (3.0, 9.0, h))]
                else:
                    p.arm(s, p.J("lowerleg01.R") + np.array([-0.2, 0, 0.9]), (-1, 0.6, 0.3))
                continue
            low = S + np.array([0, 0, -m.arm * 0.97])
            high = 0.5 * S + 0.5 * H + np.array([0, -0.2, -1.5 * k])
            w = {"barbell": m.sh[0] + 0.6 * k, "dumbbell": m.sh[0] + 0.5 * k, "one-dumbbell": m.sh[0] + 0.5 * k}.get(kind, 0.35)
            tgt = lerp(low, high, t); tgt[0] = sx * w
            palms.append(p.arm(s, tgt, (sx * 0.5, 0.5, 1))[1])
            if "dumbbell" in kind:
                eq += kit.dumbbell(palms[-1], (0, 1, 0) if neutral or one else (1, 0, 0))
        close_hands(p, "handle" if "dumbbell" in kind else "bar")
        if kind == "barbell":
            eq += kit.barbell(bar_centre(palms))
        elif "landmine" in kind:
            c = bar_centre(palms) if len(palms) == 2 else palms[0]
            anchor = np.array([0, g.head("foot.L")[1] + 7.5, m.F + 0.3])
            tip = c + unit(c - anchor) * 2.4
            eq += [("cyl", anchor, tip, 0.13)] + kit.plate(c + unit(c - anchor) * 1.5, c - anchor, r=1.9)
        return p.skin(), eq
    return fn


def chest_row():
    """Chest on a tilted pad, standing on a plate, pulling a pivoting bar."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = Pose(g)
        feet = np.array([0, g.head("foot.L")[1], m.F])
        p.all(rx(48), feet); R = rx(48)
        p.neck(-28)
        palms = []
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            tgt = lerp(S + np.array([sx * 0.6 * k, -0.3, -m.arm * 0.95]), S + np.array([sx * 1.1 * k, 0.2, -1.2 * k]), t)
            palms.append(p.arm(s, tgt, (sx * 0.5, 0.6, 1))[1])
        close_hands(p)
        c = bar_centre(palms)
        eq = pad(p, "spine02", (0, -m.chest - 0.35, 0), (3.2, 0.6, 5.5))
        eq += [("box", feet + R @ np.array([0, -1.0, -0.3]), (4.5, 3.5, 0.5), R)]
        pivot = np.array([0, feet[1] + 2.5, m.F + 1.2])
        eq += [("cyl", pivot, c + unit(c - pivot) * 1.5, 0.14), ("cyl", c - np.array([2.4, 0, 0]), c + np.array([2.4, 0, 0]), 0.13)]
        eq += kit.plate(c + unit(c - pivot) * 0.9, c - pivot, r=1.7)
        a = p.point("spine02", (0, -m.chest - 0.7, 0))
        eq += [("cyl", a, np.array([0, a[1] - 0.5, m.F]), 0.3)]
        return p.skin(), eq
    return fn


def seated_row():
    def fn(g, t):
        m = measures(g); k = m.k
        top = 2.6
        p = Pose(g)
        p.apply("spine05", rx(lerp(10, -6, t)), p.hipc())
        p.move((0, 0, m.F + top + 0.95 * k - p.hipc()[2]))
        h = p.hipc()
        plate_y = h[1] - m.leg * 0.9
        for s, sx in SIDES:
            p.leg(s, (sx * 0.9 * k, plate_y, m.F + top + 0.6), (sx * 0.2, 0, 1), flat=False)
            p.foot(s, (0, -0.35, 1))
        palms = []
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            tgt = lerp(S + np.array([sx * -0.6 * k, -m.arm * 0.93, -1.6 * k]), S + np.array([sx * -0.3 * k, -1.2 * k, -2.6 * k]), t)
            palms.append(p.arm(s, tgt, (sx * 1, 0.6, -0.5))[1])
        close_hands(p, "handle")
        c = bar_centre(palms)
        anchor = np.array([0, plate_y - 3.6, c[2] - 0.2])
        eq = [("box", (0, h[1] - 1.2 * k, m.F + top / 2), (3.2, 5.0, top)),
              ("box", (0, plate_y - 0.6, m.F + top + 0.9), (4.2, 0.5, 3.2), rx(-18)),
              ("cyl", anchor, c, 0.05), ("cyl", c - np.array([0.9, 0, 0]), c + np.array([0.9, 0, 0]), 0.13)]
        eq += column(m, 0, anchor[1] - 0.6, 12.0)
        return p.skin(), eq
    return fn


def inverted_row():
    def fn(g, t):
        m = measures(g); k = m.k
        p = Pose(g)
        p.all(rx(-90), np.zeros(3))
        heel = p.point("foot.L"); heel[0] = 0
        S = p.J("upperarm01.L")
        bar_z = m.F + 9.5 * k
        sh = bar_z - 0.5 - lerp(m.arm * 0.95, 1.5 * k, t) - m.F
        ang = math.degrees(math.asin(min(0.9, (sh - 0.6) / abs(S[1] - heel[1]))))
        p.all(rx(ang), heel)
        p.move((0, 0, m.F + 0.75 - heel[2]))
        for s, _ in SIDES:
            p.foot(s, (0, -0.4, 1))
        S = p.J("upperarm01.L")
        for s, sx in SIDES:
            p.arm(s, (sx * (m.sh[0] + 1.2 * k), S[1] - 0.2, bar_z - 0.5), (sx * 1, 0.3, -0.6))
        close_hands(p)
        eq = [("cyl", (-7.0, S[1] - 0.2, bar_z), (7.0, S[1] - 0.2, bar_z), 0.15)]
        for sx in (1, -1):
            eq.append(("box", (sx * 7.0, S[1] - 0.2, m.F + 7.5), (0.5, 0.5, 15.0)))
        return p.skin(), eq
    return fn


# ---------------------------------------------------------------- arms
def flex(u, phi_deg, sx=0.0, splay=0.0):
    """Forearm direction for an upper arm along u, bent phi degrees at the elbow (forward of the arm)."""
    f = rx(-phi_deg) @ unit(u)
    return unit(f + np.array([sx * splay, 0, 0]))


def curl(implement="dumbbell", posture="stand", alternate=False, hammer=False, drag=False, one=False):
    """Elbow curls. implement: dumbbell, barbell, ez, cable. posture: stand, stool, incline, lying."""
    def fn(g, t):
        m = measures(g); k = m.k
        eq = []
        u0 = np.array([0.1, 0.12, -1.0])
        if posture == "stand":
            p = stand(g)
        elif posture == "stool":
            p, eq = base(g, "stool")
        elif posture == "incline":
            p = sit(g, recline=38)
            eq = [("box", (0, p.hipc()[1] - 0.6 * k, m.F + BENCH / 2), (3.4, 4.4, BENCH))] + back_pad(p, m, 7.0)
            u0 = np.array([0.1, 0.25, -1.0])
        else:
            L = Lying(g); p = L.p; eq = L.bench
            u0 = np.array([0.45, 0.0, -1.0])
        palms = []
        for s, sx in SIDES:
            if one and s == ".R":
                p.arm_dirs(s, (-0.12, 0.05, -1), (-0.1, -0.2, -1))
                continue
            tt = 0.0 if (alternate and s == ".R") else t
            u = u0 * np.array([sx, 1, 1])
            if drag:
                u = u + np.array([0, 0.75 * tt, 0])
            phi = lerp(6, 112 if drag else 138, tt)
            W, palm = p.arm_dirs(s, u, flex(u, phi, sx, 0.12 if implement == "dumbbell" else -0.05))
            palms.append(palm)
            if implement == "dumbbell":
                f = flex(u, phi)
                eq += kit.dumbbell(palm, np.cross((1, 0, 0), f) if hammer else (1, 0, 0))
        close_hands(p, "handle" if implement == "dumbbell" else "bar")
        if implement in ("barbell", "ez", "cable"):
            c = bar_centre(palms) if len(palms) == 2 else palms[0]
            if implement == "barbell":
                eq += kit.barbell(c, plates=1.6, half=7.2, px=5.4)
            elif implement == "ez":
                eq += kit.ez_bar(c)
            else:
                anchor = np.array([c[0] if one else 0, p.hipc()[1] - 5.5, m.F + 0.8])
                eq += kit.cable(anchor, c, "handle" if one else "bar") + column(m, anchor[0], anchor[1] - 0.8, 12.0)
        return p.skin(), eq
    return fn


def concentration_curl(standing=False):
    def fn(g, t):
        m = measures(g); k = m.k
        if standing:
            p = stand(g, 58, 0.9 * k, 2.2 * k, 0.9 * k, knees=0.5, neck=-25)
            u = np.array([0.0, -0.1, -1.0]); eq = []
            p.arm(".R", p.J("lowerleg01.R") + np.array([-0.2, 0, 0.9]), (-1, 0.6, 0.3))
        else:
            p = sit(g, spread=1.0)
            p.apply("spine05", rx(38), p.hipc()); p.neck(-10)
            eq = seat(p, m, "stool")
            u = np.array([-0.35, -0.45, -1.0])
            p.arm(".R", p.J("lowerleg01.R") + np.array([-0.2, 0.6, 0.8]), (-1, 0.6, 0.3))
        f = unit(rx(-lerp(8, 125, t)) @ unit(u) + np.array([-0.25 * t, 0, 0]))
        W, palm = p.arm_dirs(".L", u, f)
        p.grip(".L", "handle")
        return p.skin(), eq + kit.dumbbell(palm, (1, 0, 0))
    return fn


def preacher_curl():
    def fn(g, t):
        m = measures(g); k = m.k
        p = sit(g)
        p.apply("spine05", rx(14), p.hipc())
        eq = seat(p, m, "stool")
        u = np.array([0.0, -0.85, -0.55])
        palms = []
        for s, sx in SIDES:
            uu = u + np.array([sx * 0.05, 0, 0])
            palms.append(p.arm_dirs(s, uu, flex(uu, lerp(10, 120, t)))[1])
        close_hands(p)
        c = bar_centre(palms)
        S = p.J("upperarm01.L"); E = p.J("lowerarm01.L")
        mid = 0.5 * (S + E); mid[0] = 0
        R = rx(math.degrees(math.atan2(0.55, 0.85)) - 90)
        eq += [("box", mid + np.array([0, -0.1, -0.75]), (4.6, 0.6, 3.6), rx(-57)),
               ("box", (0, mid[1] - 0.3, (m.F + mid[2] - 0.8) / 2), (1.0, 1.0, mid[2] - 0.8 - m.F)),
               ("cyl", c - np.array([2.6, 0, 0]), c + np.array([2.6, 0, 0]), 0.13)]
        return p.skin(), eq
    return fn


def pushdown(attachment="bar"):
    def fn(g, t):
        m = measures(g); k = m.k
        p = stand(g, 10, 0.3 * k, 0.4 * k, 0.3 * k, neck=-4)
        palms = []
        for s, sx in SIDES:
            u = np.array([sx * 0.06, 0.0, -1.0])
            palms.append(p.arm_dirs(s, u, flex(u, lerp(105, 8, t), sx, 0.1 * t if attachment == "rope" else -0.06))[1])
        close_hands(p, "handle" if attachment == "rope" else "bar")
        anchor = np.array([0, p.hipc()[1] - 5.2, m.F + 19.5])
        c = bar_centre(palms)
        if attachment == "rope":
            mid = c + unit(anchor - c) * 1.3
            eq = [("cyl", anchor, mid, 0.05)] + [("cyl", mid, q, 0.11) for q in palms]
        else:
            eq = kit.cable(anchor, c, "bar")
        return p.skin(), eq + column(m, 0, anchor[1] - 0.8, 20.5)
    return fn


def overhead_extension(kind="cable"):
    """Hands start behind the head and press up. cable: rope from a low pulley behind. sled: bowed forward, rope to a sled."""
    def fn(g, t):
        m = measures(g); k = m.k
        lean = 34 if kind == "sled" else 8
        p = stand(g, lean, 0.4 * k, 0.6 * k, 0.3 * k, knees=0.3, neck=-0.4 * lean)
        if kind == "sled":
            a = g.head("foot.R").copy(); a += (0, 3.6 * k, 0.6)
            p.leg(".R", a, (-0.1, -1, -0.3), flat=False)
        R = p.R["spine01"]
        palms = []
        for s, sx in SIDES:
            u = R @ np.array([sx * 0.12, -0.12, 1.0])
            phi = lerp(125, 6, t)
            f = unit(R @ (rx(phi) @ np.array([sx * 0.02, -0.12, 1.0])))
            palms.append(p.arm_dirs(s, u, f)[1])
        close_hands(p, "handle")
        c = bar_centre(palms)
        if kind == "sled":
            sled = np.array([0, g.head("foot.L")[1] + 11.0, m.F + 0.5])
            eq = [("box", sled, (4.0, 5.0, 1.0)), ("box", sled + np.array([0, 0, 1.6]), (0.5, 0.5, 2.6)), ("cyl", sled + np.array([0, -2.5, 0.3]), c, 0.06)]
        else:
            anchor = np.array([0, p.hipc()[1] + 5.0, m.F + 0.8])
            eq = [("cyl", anchor, c, 0.05)] + [("cyl", c, q, 0.11) for q in palms] + column(m, 0, anchor[1] + 0.8, 12.0)
        return p.skin(), eq
    return fn


def skull_crusher():
    def fn(g, t):
        L = Lying(g); p, m = L.p, L.m
        palms = []
        for s, sx in SIDES:
            u = L.up + 0.12 * L.along + np.array([sx * 0.02, 0, 0])
            f = unit(lerp(L.up, 0.95 * L.along - 0.25 * L.up, t) + np.array([sx * -0.02, 0, 0]))
            palms.append(p.arm_dirs(s, u, f)[1])
        close_hands(p)
        return p.skin(), kit.ez_bar(bar_centre(palms)) + L.bench
    return fn


def kickback():
    def fn(g, t):
        p, eq = base(g, "bent")
        for s, sx in SIDES:
            u = np.array([sx * 0.12, 0.95, 0.12])
            f = unit(lerp(np.array([sx * 0.05, 0.1, -1.0]), u, t))
            W, palm = p.arm_dirs(s, u, f)
            eq += kit.dumbbell(palm, (1, 0, 0))
        close_hands(p, "handle")
        return p.skin(), eq
    return fn


# ---------------------------------------------------------------- fly
def lying_fly(implement="dumbbell", incline=0.0, one=False):
    """On a bench, slightly bent arms open out to the sides and close over the chest."""
    def fn(g, t):
        L = Lying(g, incline); p, m = L.p, L.m; k = m.k
        eq = list(L.bench)
        a = math.radians(lerp(8, 82, t))
        for s, sx in SIDES:
            S = L.shoulder(s)
            if one and s == ".R":
                p.arm(s, L.chest + L.up * 0.5 + np.array([-0.4, 0, 0]) - 2.6 * k * L.along, (-1, 0, -0.5))
                continue
            d = L.up * math.cos(a) + np.array([sx * math.sin(a), 0, 0])
            W, palm = p.arm(s, S + d * m.arm * 0.93, -L.up - 0.4 * L.along)
            if implement == "dumbbell":
                eq += kit.dumbbell(palm, L.along)
            else:
                anchor = np.array([sx * 8.5, S[1], m.F + 0.8])
                eq += kit.cable(anchor, palm) + column(m, sx * 9.3, S[1], 10.0)
            p.grip(s, "handle")
        return p.skin(), eq
    return fn


def cable_fly(kind="high", one=False):
    """Standing between two pulleys: arms sweep from out wide to together in front. high pulleys pull down, low pull up."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = stand(g, 12, 0.3 * k, 0.3 * k, 0.4 * k, neck=-5)
        a = g.head("foot.R").copy(); a += (0, 2.6 * k, 0.5)
        p.leg(".R", a, (-0.1, -1, -0.2), flat=False)
        eq = []
        b = math.radians(lerp(84, 10, t))
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            if one and s == ".R":
                p.arm(s, p.J("upperleg01.R") + np.array([-1.0 * k, -0.3, 0.9 * k]), (-1, 0.6, 0))
                continue
            if kind == "high":
                d = np.array([sx * math.sin(b), -math.cos(b) - 0.1, lerp(0.15, -0.75, t)])
                anchor = np.array([sx * 9.0, S[1] + 0.5, m.F + 19.0])
            else:
                d = np.array([sx * math.sin(b), -math.cos(b) - 0.1, lerp(-0.85, 0.25, t)])
                anchor = np.array([sx * 9.0, S[1] + 0.5, m.F + 0.8])
            W, palm = p.arm(s, S + unit(d) * m.arm * 0.93, (sx * 0.3, 1, -0.2 if kind == "high" else -0.8))
            p.grip(s, "handle")
            eq += kit.cable(anchor, palm) + column(m, sx * 9.8, anchor[1], 20.0)
        return p.skin(), eq
    return fn


def pec_deck(reverse=False):
    """Seated fly machine. reverse: facing the pad, straight arms open backward."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = sit(g)
        h = p.hipc()
        eq = [("box", (0, h[1] - 0.6 * k, m.F + BENCH / 2), (3.4, 4.4, BENCH))]
        if reverse:
            eq += pad(p, "spine02", (0, -m.chest - 0.35, 0), (3.0, 0.6, 5.0)) + column(m, 0, h[1] - 3.2, 19.0)
            b = math.radians(lerp(8, 98, t))
        else:
            eq += back_pad(p, m, 6.5) + column(m, 0, h[1] + 2.6, 19.0)
            b = math.radians(lerp(88, 12, t))
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            d = np.array([sx * math.sin(b), -math.cos(b), -0.05])
            if reverse:
                W, palm = p.arm_dirs(s, d, d)
            else:
                W, palm = p.arm_dirs(s, d, unit(d * 0.25 + np.array([0, 0, 1.0])))
            top = np.array([sx * 1.5, h[1] + (2.6 if not reverse else -3.2), m.F + 17.0])
            eq += [("cyl", palm - np.array([0, 0, 0.9]), palm + np.array([0, 0, 0.9]), 0.14), ("cyl", palm + np.array([0, 0, 0.9]), top, 0.12)]
        close_hands(p, "handle")
        return p.skin(), eq
    return fn


# ---------------------------------------------------------------- legs
def leg_machine(kind="extension", one=False):
    """extension and curl are seated; lying-curl is face down; standing-curl works one leg."""
    def fn(g, t):
        m = measures(g); k = m.k
        eq = []
        if kind in ("extension", "curl"):
            top = 5.6
            p = sit(g, top, recline=14)
            a = lerp(-8, 84, t) if kind == "extension" else lerp(82, -38, t)
            roll = []
            for s, sx in SIDES:
                aa = math.radians(-8 if (one and s == ".R") else a)
                p.leg_dirs(s, (sx * 0.06, -1, 0.02), (0, -math.sin(aa), -math.cos(aa)))
                p.foot(s, unit((0, -math.sin(aa) - 0.9 * math.cos(aa), -math.cos(aa) + 0.9 * math.sin(aa))))
                if not (one and s == ".R"):
                    q = p.J("foot" + s)
                    n = np.array([0, -math.cos(aa), math.sin(aa)]) * (1 if kind == "extension" else -1)
                    roll.append(q + n * 0.75 + np.array([0, 0, 0.3]))
            c = np.mean(roll, axis=0)
            eq += [("cyl", c - np.array([1.9, 0, 0]), c + np.array([1.9, 0, 0]), 0.45)]
            h = p.hipc()
            eq += [("box", (0, h[1] - 1.6 * k, m.F + top / 2), (3.6, 4.6 * k, top))] + back_pad(p, m, 6.0)
            if kind == "curl":
                eq += [("box", (0, h[1] - 2.6 * k, h[2] + 1.0 * k), (3.6, 1.6, 0.6))]
            for s, sx in SIDES:
                p.arm(s, p.J("upperleg01" + s) + np.array([sx * 1.6 * k, 0.3, -0.5]), (sx * 1, 1, 0))
            close_hands(p, "handle")
        elif kind == "lying-curl":
            top = 5.2
            p = prone(g, top)
            a = math.radians(lerp(6, 112, t))
            for s, sx in SIDES:
                p.leg_dirs(s, (sx * 0.04, 1, 0), (0, math.cos(a), math.sin(a)))
            c = 0.5 * (p.J("foot.L") + p.J("foot.R")) + np.array([0, math.sin(a), -math.cos(a)]) * 0.8
            h = p.hipc(); head = p.point("head")
            eq += [("cyl", c - np.array([1.9, 0, 0]), c + np.array([1.9, 0, 0]), 0.45)]
            eq += on_floor(m, kit.bench(head[1] + 0.8, h[1] + m.thigh * 0.9, top))
            for s, sx in SIDES:
                p.arm(s, (sx * 2.0, head[1] + 0.2, m.F + top - 1.2), (sx * 1, 0.2, -0.4))
            p.neck(-14)
        else:
            p = stand(g, 30, 0.2 * k, 1.0 * k, neck=-14)
            a = math.radians(lerp(6, 104, t))
            p.leg_dirs(".L", (0.02, -0.28, -1), (0, math.sin(a) - 0.2, -math.cos(a)))
            h = p.hipc(); S = p.J("upperarm01.L")
            for s, sx in SIDES:
                p.arm(s, (sx * 2.2, S[1] - 3.2 * k, S[2] - 1.5 * k), (sx * 1, 0.4, -0.6))
            close_hands(p, "handle")
            q = p.J("foot.L") + np.array([0, 0.75, 0.2])
            R = rx(30)
            eq += [("cyl", q - np.array([1.2, 0, 0]), q + np.array([1.2, 0, 0]), 0.45),
                   ("box", h + R @ np.array([0, -1.7 * k, 0.6 * k]), (4.0, 0.7, 5.0), R),
                   ("box", (0, h[1] - 3.4 * k, m.F + 7.0), (1.2, 1.2, 14.0)),
                   ("cyl", (-2.2, S[1] - 3.2 * k, S[2] - 1.5 * k), (2.2, S[1] - 3.2 * k, S[2] - 1.5 * k), 0.14)]
        return p.skin(), eq
    return fn


def calf_raise(kind="plain"):
    """Heels rise. plain: a hand on a post, feet on a dumbbell handle. band, machine (shoulder pads), smith, seated, donkey."""
    def fn(g, t):
        m = measures(g); k = m.k
        th = math.radians(40 * t)
        rise = 1.25 * k * math.sin(th)
        toe_dir = (0, -math.cos(th), -math.sin(th))
        eq = []
        if kind == "seated":
            p = sit(g)
            for s, sx in SIDES:
                a = p.J("foot" + s) + np.array([0, 0, rise])
                p.leg(s, a, (sx * 0.2, -0.3, 1), flat=False)
                p.aim("foot" + s, g.tail("foot" + s) - g.head("foot" + s), unit(np.array(toe_dir) * np.array([1, 1, 1]) + np.array([0, 0, -0.38])))
                p.arm(s, p.J("lowerleg01" + s) + np.array([0, 0.5, 1.2]), (sx * 1, 0.6, 0.2))
            kn = 0.5 * (p.J("lowerleg01.L") + p.J("lowerleg01.R"))
            eq += seat(p, m, "stool") + [("cyl", kn + np.array([-2.4, 0.4, 0.95]), kn + np.array([2.4, 0.4, 0.95]), 0.5),
                                         ("box", (0, kn[1] - 1.6, m.F + 0.3), (4.4, 2.0, 0.6))]
            return p.skin(), eq
        lean = 78 if kind == "donkey" else 0
        p = stand(g, lean, 0, 2.6 * k * lean / 78, neck=-0.4 * lean)
        p.move((0, 0, rise))
        for s, _ in SIDES:
            p.foot(s, toe_dir)
        toe_y = g.tail("foot.L")[1]
        if kind == "plain":
            p.arm(".R", (-(m.sh[0] + 2.6 * k), toe_y - 0.6, m.sh[2] - 1.2 * k + rise), (-0.3, 0.5, -1))
            p.arm_dirs(".L", (0.1, 0.05, -1), (0.12, -0.08, -1))
            eq += [("box", (-(m.sh[0] + 3.0 * k), toe_y - 0.6, m.F + 8.0), (0.6, 0.6, 16.0))] + kit.dumbbell((0, toe_y - 0.2, m.F - 0.45), (1, 0, 0), head=0.5)
        elif kind == "band":
            for s, sx in SIDES:
                W, palm = p.arm(s, p.J("upperarm01" + s) + np.array([sx * 0.8 * k, -0.6 * k, -0.2 * k]), (sx * 0.5, 0.3, -1))
                eq += kit.band(g.tail("foot" + s) + np.array([0, 0, -0.3]), palm)
            close_hands(p, "handle")
        elif kind == "machine":
            for s, sx in SIDES:
                S = p.J("upperarm01" + s)
                p.arm(s, S + np.array([sx * 0.3 * k, -0.9 * k, 0.4 * k]), (sx * 0.6, 0.2, -1))
                eq += [("box", S + np.array([-sx * 0.5, -0.1, 1.0 * k]), (1.8, 2.6, 0.7))]
            close_hands(p, "handle")
            top = p.J("upperarm01.L")[2] + 1.0 * k
            eq += [("box", (0, toe_y + 3.4, top), (4.6, 5.0, 0.5)), ("box", (0, toe_y + 5.4, m.F + 9.5), (1.2, 1.2, 19.0)),
                   ("box", (0, toe_y - 0.2, m.F - 0.5), (5.0, 2.4, 1.0))]
        elif kind == "smith":
            sp = p.R["spine01"]
            c = p.point("spine01", (0, 1.0 * k, -0.55 * k), at="tail")
            for s, sx in SIDES:
                p.arm(s, c + sp @ np.array([sx * (m.sh[0] + 1.3 * k), -0.25, -0.75 * k]), (sx * 0.25, 0.5, -1))
            close_hands(p)
            eq += smith(m, c) + [("box", (0, toe_y - 0.2, m.F - 0.5), (5.0, 2.4, 1.0))]
        else:
            S = p.J("upperarm01.L")
            for s, sx in SIDES:
                p.arm(s, (sx * 2.2, S[1] - 1.0 * k, S[2] - m.arm * 0.8), (sx * 0.4, 1, 0.2))
            close_hands(p, "handle")
            h = p.hipc()
            eq += [("box", h + np.array([0, 0.9 * k, 1.5 * k]), (3.6, 3.0, 0.7)),
                   ("box", (0, h[1] + 3.6 * k, (m.F + h[2] + 1.5 * k) / 2), (1.2, 1.2, h[2] + 1.5 * k - m.F)),
                   ("cyl", (-2.2, S[1] - 1.0 * k, S[2] - m.arm * 0.8 - 0.4), (2.2, S[1] - 1.0 * k, S[2] - m.arm * 0.8 - 0.4), 0.14),
                   ("box", (0, S[1] - 1.0 * k, (m.F + S[2] - m.arm * 0.8) / 2), (0.8, 0.8, S[2] - m.arm * 0.8 - m.F)),
                   ("box", (0, toe_y - 0.2, m.F - 0.5), (5.0, 2.4, 1.0))]
        return p.skin(), eq
    return fn


# ---------------------------------------------------------------- core
def curl_spine(p, total):
    for b in ("spine04", "spine03", "spine02", "spine01", "neck01"):
        R = p.R["root"]
        p.apply(b, R @ rx(total / 5.0) @ R.T, p.J(b))


def floor_legs(p, m, hy, bend=0.78):
    for s, sx in SIDES:
        p.leg(s, (sx * 1.2 * m.k, hy - m.thigh * bend, m.F + m.ankle), (sx * 0.2, -0.2, 1))


def crunch(kind="floor"):
    """floor, weighted (plate on the chest), reverse (hips curl up), cable (kneeling), seated-cable."""
    def fn(g, t):
        m = measures(g); k = m.k
        eq = []
        if kind in ("floor", "weighted", "reverse"):
            p = lie(g, 0.0)
            hy = p.hipc()[1]
            if kind == "reverse":
                a = math.radians(lerp(0, 38, t))
                for s, sx in SIDES:
                    p.leg_dirs(s, (sx * 0.03, math.sin(a), math.cos(a)), (0, -math.cos(a) * 0.95, math.sin(a) - 0.1))
                    p.arm_dirs(s, (sx * 0.4, -1, -0.1), (sx * 0.3, -1, -0.08))
                return p.skin(), eq
            floor_legs(p, m, hy)
            curl_spine(p, -(-46) * t if False else 46 * t)
            if kind == "floor":
                hands_behind_head(p, m)
            else:
                c = p.point("spine01", (0, -m.chest - 0.5, -1.2 * k), at="tail")
                for s, sx in SIDES:
                    p.arm(s, c + np.array([sx * 1.3, 0, 0]), (sx * 1, 0, -0.6))
                eq += kit.plate(c, p.R["spine01"] @ np.array([0, 1.0, 0]), r=1.5)
            return p.skin(), eq
        if kind == "cable":
            p = Pose(g)
            for s, sx in SIDES:
                p.leg_dirs(s, (sx * 0.05, -0.12, -1), (0, 1, -0.05))
                p.foot(s, (0, 0.6, -0.8))
            p.move((0, 0, m.F + 0.6 - p.J("lowerleg01.L")[2]))
            p.apply("spine05", rx(lerp(8, 30, t)), p.hipc())
            anchor = np.array([0, p.hipc()[1] - 3.5, m.F + 19.0])
        else:
            p = sit(g)
            eq += seat(p, m, "stool")
            anchor = np.array([0, p.hipc()[1] + 3.5, m.F + 19.0])
        curl_spine(p, lerp(4, 58, t))
        palms = []
        for s, sx in SIDES:
            palms.append(p.arm(s, p.point("head", (sx * 1.0 * k, -0.6 if kind == "cable" else 0.6, 0.4 * k)), (sx * 1, 0.2, -0.8))[1])
        close_hands(p, "handle")
        c = bar_centre(palms)
        eq += [("cyl", anchor, c, 0.05)] + [("cyl", c, q, 0.11) for q in palms] + column(m, 0, anchor[1] + (-0.8 if kind == "cable" else 0.8), 20.0)
        return p.skin(), eq
    return fn


def leg_raise(kind="bench"):
    """Straight legs rise. bench: on the back on a bench. hanging: from a bar."""
    def fn(g, t):
        m = measures(g); k = m.k
        if kind == "hanging":
            p = Pose(g)
            S0 = m.sh
            hb = S0[2] + m.arm * 0.97 + 0.8
            a = math.radians(lerp(2, 90, t))
            for s, sx in SIDES:
                p.leg_dirs(s, (sx * 0.04, -math.sin(a), -math.cos(a)), (0, -math.sin(a), -math.cos(a)))
                p.arm(s, (sx * (m.sh[0] + 0.9 * k), S0[1] - 0.1, hb - 0.8), (sx * 1.0, 0.35, -0.6))
            close_hands(p)
            return p.skin(), kit.pullup_bar((0, S0[1] - 0.1, hb))
        L = Lying(g, feet="none"); p = L.p
        a = math.radians(lerp(-6, 84, t))
        for s, sx in SIDES:
            p.leg_dirs(s, (sx * 0.04, -math.cos(a), math.sin(a)), (0, -math.cos(a), math.sin(a)))
            p.arm_dirs(s, (sx * 0.35, -1, -0.15), (sx * 0.1, -1, -0.25))
        return p.skin(), L.bench
    return fn


def flutter_kick():
    """Face down on a bench, hips at its edge, straight legs kick up and down in turn."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = prone(g, BENCH)
        for s, sx in SIDES:
            a = math.radians(lerp(20, -8, t) if s == ".L" else lerp(-8, 20, t))
            p.leg_dirs(s, (sx * 0.05, math.cos(a), math.sin(a)), (0, math.cos(a), math.sin(a)))
        h = p.hipc(); head = p.point("head", at="tail")
        for s, sx in SIDES:
            p.arm(s, (sx * 1.7, head[1] - 0.6, m.F + BENCH - 0.5), (sx * 1, 0.3, 0.4))
        p.neck(-14)
        return p.skin(), on_floor(m, kit.bench(head[1] - 1.2, h[1] + 0.4, BENCH))
    return fn


def dead_bug():
    def fn(g, t):
        m = measures(g)
        p = lie(g, 0.0)
        a = math.radians(lerp(0, 78, t))
        p.leg_dirs(".L", unit((0.05, -math.sin(a), math.cos(a))), unit((0, -1, 0.02 + 0.1 * (1 - t))))
        p.leg_dirs(".R", (-0.05, 0, 1), (0, -1, 0.02))
        b = math.radians(lerp(0, 80, t))
        p.arm_dirs(".R", unit((-0.1, math.sin(b), math.cos(b))), unit((-0.08, math.sin(b), math.cos(b))))
        p.arm_dirs(".L", (0.1, 0, 1), (0.08, 0, 1))
        return p.skin(), []
    return fn


def plank(climb=False):
    """Body in one line. plank: on the forearms, still. climb: on the hands, knees drive in turn."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = Pose(g)
        p.all(rx(90), np.zeros(3))
        toe = p.point("foot.L", at="tail"); toe[0] = 0
        S = p.J("upperarm01.L")
        sh = (m.arm * 0.96 + 0.5) if climb else (m.upper + 0.7)
        ang = math.degrees(math.asin((sh - 0.4) / abs(S[1] - toe[1])))
        p.all(rx(-ang), toe)
        p.move((0, 0, m.F + 0.4 - toe[2]))
        p.neck(-20)
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            if climb:
                p.arm(s, (sx * (m.sh[0] + 0.6 * k), S[1] - 0.4 * k, m.F + 0.5), (sx * 1, 0.8, 0.25))
                p.hand(s, (sx * 0.1, -1, -0.12))
                tuck = (1 - t) if s == ".L" else t
                if tuck > 0.05:
                    H = p.J("upperleg01" + s)
                    rest = p.J("foot" + s)
                    tgt = lerp(rest, np.array([H[0], H[1] + 0.9 * k, m.F + m.ankle + 0.9]), tuck)
                    p.leg(s, tgt, (0, -1, -0.5), flat=False)
            else:
                p.arm_dirs(s, (sx * 0.05, 0.08, -1), (sx * -0.12, -1, -0.03))
        return p.skin(), []
    return fn


def russian_twist():
    def fn(g, t):
        m = measures(g); k = m.k
        p = Pose(g)
        p.apply("spine05", rx(-42), p.hipc())
        p.move((0, 0, m.F + 0.95 * k - p.hipc()[2]))
        hy = p.hipc()[1]
        for s, sx in SIDES:
            p.leg(s, (sx * 0.9 * k, hy - m.thigh * 1.25, m.F + m.ankle), (sx * 0.1, -0.2, 1))
        R = p.R["spine05"]
        axis = R @ np.array([0, 0, 1.0])
        tw = lerp(-42, 42, t)
        from rig import rot_axis
        p.apply("spine03", rot_axis(axis, math.radians(tw)), p.J("spine03"))
        Rt = p.R["spine01"]
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            p.arm(s, 0.5 * (p.J("upperarm01.L") + p.J("upperarm01.R")) + Rt @ np.array([sx * 0.25, -m.arm * 0.85, -0.6 * k]), (sx * 1, 0, -0.5))
        p.neck(30)
        return p.skin(), []
    return fn


def side_bend():
    def fn(g, t):
        m = measures(g)
        p = stand(g)
        p.apply("spine05", ry(lerp(-20, 20, t)), p.hipc())
        d = p.R["spine01"] @ np.array([0.12, 0.02, -1.0])
        W, palm = p.arm_dirs(".L", d, d)
        p.arm(".R", p.J("upperleg01.R") + np.array([-1.0 * m.k, -0.2, 1.1 * m.k]), (-1, 0.5, 0))
        p.grip(".L", "handle")
        return p.skin(), kit.dumbbell(palm, (0, 1, 0))
    return fn


def pallof_press():
    def fn(g, t):
        m = measures(g); k = m.k
        p = stand(g, 4, 0.5 * k, 0.3 * k, 0.6 * k, neck=0)
        palms = []
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            tgt = np.array([sx * 0.25, S[1] - lerp(1.5 * k, m.arm * 0.93, t), S[2] - 1.3 * k])
            palms.append(p.arm(s, tgt, (sx * 1, 0.3, -0.7))[1])
        close_hands(p, "handle")
        c = bar_centre(palms)
        anchor = np.array([-9.0, c[1] + 0.4, c[2]])
        return p.skin(), kit.cable(anchor, c) + column(m, -9.8, anchor[1], 19.0)
    return fn
