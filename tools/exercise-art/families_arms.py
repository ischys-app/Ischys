"""Movement families for the second round: arms. Same contract as families.py."""
import math
import numpy as np
import rig
from rig import Pose, SIDES, rx, ry, rz, unit, lerp, rot_between, rot_axis
import kit
import families as F
from families import measures, close_hands, bar_centre, on_floor, shift, stand, lie, sit, seat, prone, BENCH, PLATE
from families import Lying, flex, column, back_pad

X = np.array([1.0, 0, 0]); Y = np.array([0, 1.0, 0]); Z = np.array([0, 0, 1.0])
SHORT = dict(plates=1.6, half=7.2, px=5.4)          # the short bar the curls use
WRIST = dict(plates=1.25, half=6.0, px=4.6)         # a light bar for the wrists


# ---------------------------------------------------------------- hands
def palm_normal(p, s):
    """Which way the palm of a hand faces now."""
    g = p.g; sx = 1.0 if s == ".L" else -1.0
    w = g.head("wrist" + s)
    n = np.cross(g.head("finger2-1" + s) - w, g.head("finger5-1" + s) - w)
    return p.R["wrist" + s] @ (unit(n) * (1.0 if n[0] * -sx > 0 else -1.0))


def grip(p, s, kind="bar", axis=X, palm=None):
    """Pose.grip, but the hand is first turned about the forearm until the palm faces `palm`:
    palms up and palms down are different pictures."""
    g = p.g; wrist = "wrist" + s
    if palm is not None:
        W = p.J(wrist); fore = unit(W - p.J("lowerarm01" + s))
        p.apply(wrist, rot_between(p.R[wrist] @ (g.tail(wrist) - g.head(wrist)), fore), W)
        flat = lambda v: v - fore * np.dot(v, fore)
        a = flat(palm_normal(p, s)); b = flat(np.asarray(palm, float))
        if np.linalg.norm(a) > 1e-6 and np.linalg.norm(b) > 0.2:
            a = unit(a); b = unit(b)
            p.apply(wrist, rot_axis(fore, math.atan2(np.dot(np.cross(a, b), fore), np.dot(a, b))), W)
    p.grip(s, kind, axis)


def bend_wrist(p, s, deg, axis=X):
    """Bend the closed hand at the wrist about the bar's direction. With the forearm pointing forward, positive lifts the fist."""
    p.apply("wrist" + s, rot_axis(axis, math.radians(-deg)), p.J("wrist" + s))


def reach_to(p, s, target, pole, n=4):
    """Put the middle of the hand (not the wrist) on a fixed point."""
    target = np.asarray(target, float)
    W, palm = p.arm(s, target - p.g.reach * unit(target - p.J("upperarm01" + s)), pole)
    for _ in range(n):
        E = p.J("lowerarm01" + s)
        W, palm = p.arm(s, target - p.g.reach * unit(target - E), pole)
    return W, palm


def hand_on_hip(p, m, s=".R"):
    sx = 1.0 if s == ".L" else -1.0
    H = p.J("upperleg01" + s)
    p.arm(s, H + np.array([sx * 1.0 * m.k, -0.3, 0.9 * m.k]), (sx * 1, 0.6, 0))


def hand_on_thigh(p, m, s=".R"):
    sx = 1.0 if s == ".L" else -1.0
    p.arm(s, p.J("lowerleg01" + s) + np.array([sx * -0.1, 1.3 * m.k, 0.95 * m.k]), (sx * 1, 0.6, 0.3))


def post(top, floor, foot=1.6):
    """A shaded post from a point down to the floor, with a foot across."""
    top = np.asarray(top, float)
    b = np.array([top[0], top[1], floor + 0.15])
    return kit.shade([("cyl", top, b, 0.28), ("cyl", b + np.array([-foot, 0, 0.02]), b + np.array([foot, 0, 0.02]), 0.17)])


def kneel(g, thigh_deg=90.0, lean=0.0, spread=0.05):
    """On the knees, shins along the floor behind. thigh_deg 90 is upright thighs; less sits back toward the heels."""
    m = measures(g); p = Pose(g)
    a = math.radians(thigh_deg)
    for s, sx in SIDES:
        p.leg_dirs(s, (sx * spread, -math.cos(a), -math.sin(a)), (0, 1, -0.04))
        p.foot(s, (0, 0.8, -0.6))
    p.move((0, 0, m.F + 0.6 * m.k - p.J("lowerleg01.L")[2]))
    p.apply("spine05", rx(lean), p.hipc())
    return p


# ---------------------------------------------------------------- curls
def _curl_posture(g, posture):
    m = measures(g); k = m.k; eq = []
    u0 = np.array([0.1, 0.12, -1.0])
    if posture == "stand":
        p = stand(g)
    elif posture == "stool":
        p, eq = F.base(g, "stool")
    elif posture == "incline":
        p = sit(g, recline=38)
        eq = [("box", (0, p.hipc()[1] - 0.6 * k, m.F + BENCH / 2), (3.4, 4.4, BENCH))] + back_pad(p, m, 7.0)
        u0 = np.array([0.1, 0.25, -1.0])
    elif posture == "prone-incline":          # chest on a pad tilted 45 degrees, feet on the floor behind
        p = Pose(g)
        p.all(rx(45), 0.5 * (g.head("foot.L") + g.head("foot.R")))
        for s, sx in SIDES:
            p.leg(s, g.head("foot" + s), (sx * 0.2, -1, 0.3))
        p.neck(-30)
        eq = F.pad(p, "spine02", (0, -m.chest - 0.35, -0.8 * k), (3.0, 0.6, 6.6 * k))
        a = p.point("spine02", (0, -m.chest - 0.7, -3.0 * k))
        eq += post(a, m.F)
        u0 = np.array([0.05, -0.04, -1.0])
    elif posture == "prone-flat":             # face down on a tall bench, the shoulders past its end
        top = 7.3 * k
        p = prone(g, top); p.neck(-30)
        S = p.J("upperarm01.L"); h = p.hipc()
        eq = on_floor(m, kit.bench(S[1] + 1.1 * k, h[1] + m.leg * 0.8, top))
        u0 = np.array([0.05, 0.0, -1.0])
    elif posture == "floor":                  # on the back on the floor, legs straight
        p = lie(g, 0.0)
        u0 = np.array([0.2, -1.0, -0.2])
    else:
        raise ValueError(posture)
    return p, eq, u0


def curl(implement="barbell", posture="stand", palm="up", swing=0.0, alternate=False, low=6.0, top=138.0):
    """Elbow curls where the grip and the plane of the curl matter.

    implement: barbell, ez, dumbbell, cable (bar on a low pulley), rope, plate.
    posture: stand, stool, incline, prone-incline, prone-flat, floor.
    palm: up, down or in (hammer). swing turns the plane of the curl about the vertical: negative
    across the body, positive out to the side.
    """
    def fn(g, t):
        m = measures(g); k = m.k
        p, eq, u0 = _curl_posture(g, posture)
        if implement == "plate":               # both hands on one plate, in front of the hips
            u0 = np.array([-0.25, -0.2, -1.0])
        palms, fs = [], []
        for s, sx in SIDES:
            tt = 0.0 if (alternate and s == ".R") else t
            u = u0 * np.array([sx, 1, 1])
            Rs = rz(sx * swing)
            f0 = flex(u, lerp(low, top, tt))
            splay = 0.0 if swing else 0.12 if implement == "dumbbell" else -0.05
            f = unit(Rs @ f0 + np.array([sx * splay, 0, 0]))
            W, pm = p.arm_dirs(s, u, f)
            side = Rs @ X
            if palm == "in":
                axis = np.cross(side, f); pn = -sx * side
            else:
                axis = side; pn = np.cross(f, side) * (1.0 if palm == "up" else -1.0)
            grip(p, s, "handle" if implement in ("dumbbell", "rope", "plate") else "bar", axis, pn)
            palms.append(pm); fs.append(f)
            if implement == "dumbbell":
                eq += kit.dumbbell(pm, axis)
        c = bar_centre(palms)
        if implement == "barbell":
            eq += kit.barbell(c, **SHORT)
        elif implement == "ez":
            eq += kit.ez_bar(c)
        elif implement in ("cable", "rope"):
            if posture == "floor":
                fy = min(p.J("foot.L")[1], p.point("foot.L", at="tail")[1])
                anchor = np.array([0, fy - 1.1, m.F + 1.0]); eq += column(m, 0, fy - 1.7, 12.0)
            else:
                anchor = np.array([0, p.hipc()[1] - 5.5, m.F + 0.8]); eq += column(m, 0, anchor[1] - 0.8, 12.0)
            if implement == "rope":
                mid = c + unit(anchor - c) * 1.3
                eq += [("cyl", anchor, mid, 0.05)] + [("cyl", mid, q, 0.11) for q in palms]
            else:
                eq += kit.cable(anchor, c, "bar")
        elif implement == "plate":
            fb = unit(fs[0] + fs[1]); r = 1.6
            eq += kit.plate(c + fb * r * 0.8, np.cross(X, fb), r=r, w=0.4)
        return p.skin(), eq
    return fn


def high_cable_curl():
    """Between two high pulleys, upper arms out to the sides: the handles are curled in to the ears."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = stand(g, 0, 0, 0, 0.5 * k)
        eq = []
        a = math.radians(lerp(8, 138, t))
        for s, sx in SIDES:
            u = np.array([sx * 1.0, 0.0, 0.08])
            f = np.array([sx * math.cos(a), -0.12 * math.sin(a), math.sin(a) + 0.08])
            W, pm = p.arm_dirs(s, u, f)
            grip(p, s, "handle", Y, np.cross(Y, f) * sx)
            S = p.J("upperarm01" + s)
            anchor = np.array([sx * (m.sh[0] + m.arm + 5.0), S[1], m.F + 18.5])
            eq += kit.cable(anchor, pm) + column(m, anchor[0] + sx * 0.8, anchor[1], 19.5)
        return p.skin(), eq
    return fn


def _preacher_pad(mid, d, length=3.6, width=4.6, slide=0.0):
    """A tilted pad under upper arms that run along d (in the y-z plane). Returns (solids, centre, normal)."""
    d = unit(np.array([0, d[1], d[2]]))
    R = rx(-math.degrees(math.atan2(-d[1], -d[2])))
    n = R @ np.array([0, -1.0, 0])
    c = mid + np.array([0, -0.1, 0]) - 0.75 * n + slide * d
    return [("box", c, (width, 0.6, length), R)], c, n, d


def preacher(implement="ez", one=False, hammer=False, posture="sit", rev=False):
    """Upper arms on a tilted pad. implement: ez, dumbbell, cable. posture: sit (preacher bench) or
    stand (behind an incline bench, the arm over its back). rev starts at the top."""
    def fn(g, t):
        m = measures(g); k = m.k
        if rev:
            t = 1 - t
        if posture == "sit":
            p = sit(g); p.apply("spine05", rx(14), p.hipc()); eq = seat(p, m, "stool")
            u = np.array([0.0, -0.85, -0.55])
        else:
            p = stand(g, 30, 1.0 * k, 1.9 * k, 0.6 * k, knees=0.3, neck=-18); eq = []
            u = np.array([0.0, -0.72, -0.7])
        palms = []
        for s, sx in SIDES:
            if one and s == ".R":
                continue
            uu = u + np.array([sx * 0.05, 0, 0])
            f = flex(uu, lerp(10, 104, t))
            W, pm = p.arm_dirs(s, uu, f)
            palms.append(pm)
            if implement == "dumbbell":
                axis = np.cross(X, f) if hammer else X
                grip(p, s, "handle", axis, -sx * X if hammer else np.cross(f, X))
                eq += kit.dumbbell(pm, axis)
            else:
                grip(p, s, "bar", X, np.cross(f, X))
        S = p.J("upperarm01.L"); E = p.J("lowerarm01.L")
        mid = 0.5 * (S + E); mid[0] = 0
        if posture == "sit":
            pad, c, n, d = _preacher_pad(mid, u)
            eq += pad + post(c - 0.3 * n, m.F)
            if one:
                hand_on_thigh(p, m, ".R")
        else:                                   # the back of an incline bench, seen from behind it
            L = 7.6 * k
            pad, c, n, d = _preacher_pad(mid, u, L, 3.0, slide=L / 2 - 1.5 * k)
            low = c + d * L / 2
            eq += pad + [("box", low + np.array([0, -1.5, -0.1]), (3.0, 3.0, 0.6), "base")]
            eq += post(c - 0.3 * n, m.F) + post(low + np.array([0, -1.6, -0.4]), m.F)
            p.arm(".R", c - d * (L / 2 - 0.3) + n * 0.5 + np.array([-1.3, 0, 0]), (-1, 0.5, -0.3))
        c = bar_centre(palms) if len(palms) == 2 else palms[0]
        if implement == "ez":
            eq += kit.ez_bar(c)
        elif implement == "cable":
            anchor = np.array([0, mid[1] - 8.0, m.F + 0.8])
            eq += kit.cable(anchor, c, "bar") + column(m, 0, anchor[1] - 0.8, 12.0)
        return p.skin(), eq
    return fn


def seated_barbell_concentration_curl():
    """Seated, legs apart, leaning forward: the upper arms rest inside the thighs, hands close on the bar."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = sit(g, spread=1.0)
        p.apply("spine05", rx(40), p.hipc()); p.neck(-14)
        eq = seat(p, m, "bench")
        palms = []
        for s, sx in SIDES:
            u = np.array([-sx * 0.2, -0.5, -1.0])
            f = flex(u, lerp(12, 122, t))
            W, pm = p.arm_dirs(s, u, f)
            grip(p, s, "bar", X, np.cross(f, X))
            palms.append(pm)
        return p.skin(), eq + kit.ez_bar(bar_centre(palms))
    return fn


# ---------------------------------------------------------------- triceps
def lying_ext(implement="ez", incline=0.0, one=False, rev=False, behind=False):
    """Lying elbow extensions: upper arms stay up, forearms fold toward the head. t = 0 arms straight
    (rev: t = 0 bent). implement: ez, dumbbell, cable (low pulley behind the head), high-cable
    (a curl under a high pulley), band, chain. behind: upper arms lie back past the head and the
    forearms drop behind the end of the bench."""
    def fn(g, t):
        if rev:
            t = 1 - t
        L = Lying(g, incline); p, m = L.p, L.m; k = m.k
        bench = L.bench
        if behind:
            bench = on_floor(m, kit.bench(p.hipc()[1] - 0.9 * k, p.J("upperarm01.L")[1] + 1.7 * k, BENCH))
        palms, eq = [], []
        for s, sx in SIDES:
            if one and s == ".R":
                continue
            if behind:
                u = L.along + 0.2 * L.up + sx * 0.02 * X
                f = unit(lerp(L.along + 0.12 * L.up, 0.12 * L.along - L.up, t))
            else:
                u = L.up + 0.12 * L.along + sx * 0.02 * X
                f = unit(lerp(L.up, 0.95 * L.along - 0.25 * L.up, t) - sx * 0.02 * X)
            W, pm = p.arm_dirs(s, u, f)
            palms.append(pm)
            if implement == "dumbbell":
                axis = X if one else np.cross(X, f)
                grip(p, s, "handle", axis); eq += kit.dumbbell(pm, axis)
            elif implement == "chain":
                grip(p, s, "handle", X)
                o = pm + sx * 1.0 * X
                eq += [("cyl", pm - sx * 0.55 * X, o, 0.13),
                       ("cyl", o, np.array([o[0], o[1], m.F + 0.3]), 0.1, "shade"), ("ball", np.array([o[0], o[1], m.F + 0.3]), 0.45)]
            elif implement == "band":
                grip(p, s, "handle", X)
            else:
                grip(p, s, "bar", X)
        if one:
            SL = p.J("upperarm01.L")
            p.arm(".R", SL + unit(L.up + 0.12 * L.along) * m.upper * 0.55 + np.array([-0.5, 0, 0]), -L.along - 0.4 * L.up)
        c = bar_centre(palms) if len(palms) == 2 else palms[0]
        head = p.point("head", at="tail")
        if implement == "ez":
            eq += kit.ez_bar(c)
        elif implement == "cable":
            anchor = np.array([0, head[1] + 5.0, m.F + 0.8])
            eq += kit.cable(anchor, c, "bar") + column(m, 0, anchor[1] + 0.8, 12.0)
        elif implement == "high-cable":
            anchor = np.array([0, head[1] + 2.2, m.F + 20.0])
            eq += kit.cable(anchor, c, "bar") + column(m, 0, anchor[1] + 0.8, 21.0)
        elif implement == "band":
            anchor = np.array([0, head[1] + 0.9, m.F + 0.25])
            eq += kit.band(anchor, palms[0]) + kit.band(anchor, palms[1]) + [("box", anchor, (1.2, 0.5, 0.5), "shade")]
        return p.skin(), eq + bench
    return fn


def tate_press():
    """Lying, dumbbells over the chest: the elbows stay out wide while the dumbbells fold in and down to the chest."""
    def fn(g, t):
        L = Lying(g); p, m = L.p, L.m; k = m.k
        eq = []
        for s, sx in SIDES:
            S = L.shoulder(s)
            hi = S - 0.2 * k * L.along + L.up * m.arm * 0.97 - sx * 0.7 * k * X
            lo = S - 0.5 * k * L.along + L.up * 2.2 * k - sx * (m.sh[0] - 0.85 * k) * X
            W, pm = p.arm(s, lerp(hi, lo, t), sx * X - 0.25 * L.along + 0.2 * L.up)
            f = unit(pm - W)
            axis = np.cross(L.along, f)
            grip(p, s, "handle", axis)
            eq += kit.dumbbell(pm, axis)
        return p.skin(), eq + L.bench
    return fn


def press_to_skull_crusher(incline=-16.0):
    """Close-grip press, then a skull crusher, with one bar: locked out, bar on the chest, bar at the forehead."""
    def fn(g, t):
        L = Lying(g, incline); p, m = L.p, L.m; k = m.k
        palms = []
        for s, sx in SIDES:
            if t <= 0.5:
                reach = lerp(m.arm * 0.985 - 0.45, 1.25 * k, 2 * t)
                W, pm = p.arm(s, L.chest + L.up * reach + np.array([sx * (m.sh[0] - 0.5 * k), 0, 0]),
                              np.array([sx * 0.5, 0, 0]) - 0.55 * L.along - 0.4 * L.up)
            else:
                u = L.up + 0.12 * L.along + sx * 0.02 * X
                f = unit(lerp(L.up, 0.95 * L.along - 0.25 * L.up, 2 * t - 1) - sx * 0.02 * X)
                W, pm = p.arm_dirs(s, u, f)
            palms.append(pm)
        close_hands(p)
        return p.skin(), kit.barbell(bar_centre(palms)) + L.bench
    return fn


def body_tricep_press():
    """Leaning on a bar in a rack, body straight: the elbows bend and the head comes down to the bar."""
    def fn(g, t):
        m = measures(g); k = m.k
        A = 0.5 * (g.head("foot.L") + g.head("foot.R"))

        def lean(deg):
            p = Pose(g)
            p.all(rx(deg), A)
            for s, sx in SIDES:
                p.leg(s, g.head("foot" + s), (sx * 0.2, -1, 0.3), flat=False)
                p.foot(s, (0, -1, -0.32))
            return p
        S0 = lean(30).J("upperarm01.L")
        zb = S0[2] - 1.2 * k
        B = np.array([0, S0[1] - math.sqrt(((m.arm + g.reach) * 0.97) ** 2 - (1.2 * k) ** 2), zb])
        p = lean(lerp(30, 44, t))
        p.neck(lerp(-10, 14, t))
        for s, sx in SIDES:
            reach_to(p, s, B + np.array([sx * (m.sh[0] + 0.1 * k), 0, 0.12]), (sx * 0.15, 0.2, -1))
        close_hands(p)
        eq = [("cyl", B - 6.5 * X, B + 6.5 * X, 0.15)]
        for sx in (1, -1):
            h = zb + 3.0 - m.F
            eq += [("box", (sx * 6.5, B[1] - 0.45, m.F + h / 2), (0.5, 0.5, h), "shade"),
                   ("cyl", (sx * 6.5, B[1] - 2.2, m.F + 0.17), (sx * 6.5, B[1] + 2.2, m.F + 0.17), 0.17, "shade")]
        return p.skin(), eq
    return fn


def _oh_posture(g, posture):
    m = measures(g); k = m.k
    if posture == "stand":
        return stand(g, 4, 0.2 * k, 0.2 * k, 0.4 * k, neck=0), []
    p = sit(g, recline=4 if posture == "sit" else 24)
    # a low back pad: the weight comes down behind the neck, above it
    return p, [("box", (0, p.hipc()[1] - 0.6 * k, m.F + BENCH / 2), (3.4, 4.4, BENCH))] + back_pad(p, m, 4.0 * k)


def overhead_ext(implement="dumbbell", posture="stand", rev=True):
    """Elbows up beside the head, the weight lowered behind it. rev (default): t = 0 arms straight.
    implement: dumbbell (one, in both hands), one-dumbbell, barbell, band (anchored on the floor
    behind), rope (both hands, low pulley behind), one-cable (low pulley behind, other hand steadies the elbow)."""
    def fn(g, t):
        if rev:
            t = 1 - t                          # now t = 0 bent, t = 1 straight
        m = measures(g); k = m.k
        p, eq = _oh_posture(g, posture)
        R = p.R["spine01"]
        one = implement in ("one-dumbbell", "one-cable")
        w = {"dumbbell": 0.42, "rope": 0.5, "sled": 0.5, "barbell": 0.95, "band": 0.8}.get(implement, 1.5) * k
        palms = []
        for s, sx in SIDES:
            if one and s == ".R":
                continue
            S = p.J("upperarm01" + s)
            dx = sx * (w - m.sh[0])
            lo = S + R @ np.array([dx - sx * (0.25 * k if one else 0), 1.45 * k, (1.05 if posture == "stand" else 1.5) * k])
            hi = S + R @ np.array([dx, -0.1 * k, m.arm * 0.975])
            a = math.radians(lerp(0, 90, t))
            tgt = lo + (hi - lo) * t + R @ np.array([0, 0.9 * k * math.sin(2 * a) * 0.5, 0])
            W, pm = p.arm(s, tgt, R @ np.array([sx * 0.45, -0.5, 1.0]))
            palms.append(pm)
        c = bar_centre(palms) if len(palms) == 2 else palms[0]
        if implement == "dumbbell":
            for s, sx in SIDES:
                grip(p, s, "handle", Z, -sx * X)
            eq += kit.dumbbell(c - 0.75 * Z, Z)
        elif implement == "one-dumbbell":
            grip(p, ".L", "handle", X)
            eq += kit.dumbbell(c, X)
        elif implement == "barbell":
            close_hands(p)
            eq += kit.barbell(c, **SHORT)
        elif implement == "band":
            close_hands(p, "handle", X)
            anchor = np.array([0, g.head("foot.L")[1] + 0.9, m.F + 0.1])
            eq += kit.band(anchor, palms[0]) + kit.band(anchor, palms[1]) + [("cyl", c - 1.6 * k * X, c + 1.6 * k * X, 0.07)]
        elif implement == "rope":
            close_hands(p, "handle", Z)
            anchor = np.array([0, p.hipc()[1] + 5.0, m.F + 0.8])
            mid = c + unit(anchor - c) * 1.3
            eq += [("cyl", anchor, mid, 0.05)] + [("cyl", mid, q, 0.11) for q in palms] + column(m, 0, anchor[1] + 0.8, 12.0)
        elif implement == "sled":
            close_hands(p, "handle", Z)
            sled = np.array([0, p.hipc()[1] + 9.0, m.F + 0.5])
            hook = sled + np.array([0, -2.5, 0.3])
            mid = c + unit(hook - c) * 1.3
            eq += [("box", sled, (4.0, 5.0, 1.0)), ("box", sled + np.array([0, 0, 1.6]), (0.5, 0.5, 2.6)),
                   ("cyl", hook, mid, 0.06)] + [("cyl", mid, q, 0.11) for q in palms]
        elif implement == "one-cable":
            grip(p, ".L", "handle", X)
            anchor = np.array([c[0], p.hipc()[1] + 5.0, m.F + 0.8])
            eq += kit.cable(anchor, c) + column(m, anchor[0], anchor[1] + 0.8, 12.0)
        if one:
            if implement == "one-cable":
                E = p.J("lowerarm01.L")
                p.arm(".R", E + R @ np.array([-0.55, -0.5, -0.1]), R @ np.array([-0.3, -1, 0.2]))
            elif posture == "stand":
                hand_on_hip(p, m, ".R")
            else:
                hand_on_thigh(p, m, ".R")
        return p.skin(), eq
    return fn


def kickback(posture="bent", one=False):
    """Bowed over, upper arms along the body: the forearms swing back until the arms are straight."""
    def fn(g, t):
        m = measures(g); k = m.k
        p, eq = F.base(g, posture)
        wide = 0.34 if posture == "sit-bent" else 0.12
        for s, sx in SIDES:
            if one and s == ".R":
                p.arm(s, p.J("lowerleg01.R") + np.array([-0.2, 0.2, 0.95 * k]), (-1, 0.6, 0.3))
                continue
            u = np.array([sx * wide, 0.95, 0.12])
            f = unit(lerp(np.array([sx * 0.05, 0.1, -1.0]), u, t))
            W, pm = p.arm_dirs(s, u, f)
            axis = np.cross(X, f)
            grip(p, s, "handle", axis, -sx * X)
            eq += kit.dumbbell(pm, axis)
        return p.skin(), eq
    return fn


def one_arm_pushdown():
    """One handle on a high pulley, palm up: pressed down beside the thigh."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = stand(g, 8, 0.3 * k, 0.3 * k, 0.3 * k, neck=-4)
        u = np.array([0.06, 0.02, -1.0])
        f = flex(u, lerp(112, 8, t))
        W, pm = p.arm_dirs(".L", u, f)
        grip(p, ".L", "handle", X, np.cross(f, X))
        hand_on_hip(p, m, ".R")
        anchor = np.array([pm[0], p.hipc()[1] - 5.2, m.F + 19.5])
        return p.skin(), kit.cable(anchor, pm) + column(m, anchor[0], anchor[1] - 0.8, 20.5)
    return fn


def incline_cable_ext():
    """Lying back on an incline bench, a high pulley behind: the bar is pressed from over the head out in front."""
    def fn(g, t):
        L = Lying(g, 40); p, m = L.p, L.m; k = m.k
        palms = []
        for s, sx in SIDES:
            b0 = math.radians(25)
            b = math.radians(lerp(140, 25, t))
            u = np.array([sx * 0.04, -math.cos(b0), math.sin(b0)])
            f = np.array([-sx * 0.03, -math.cos(b), math.sin(b)])
            palms.append(p.arm_dirs(s, u, f)[1])
            grip(p, s, "bar", X, np.cross(X, f))
        c = bar_centre(palms)
        head = p.point("head", at="tail")
        anchor = np.array([0, head[1] + 4.5, m.F + 19.5])
        return p.skin(), kit.cable(anchor, c, "bar") + column(m, 0, anchor[1] + 0.8, 20.5) + L.bench
    return fn


def kneeling_cable_ext():
    """Kneeling with the back to a high pulley, head and upper arms on a bench in front: the bar is pressed forward."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = kneel(g, 82, 74)
        p.neck(8)
        palms = []
        for s, sx in SIDES:
            b = math.radians(lerp(118, 3, t))
            u = np.array([sx * 0.02, -1.0, -0.16])
            f = np.array([-sx * 0.03, -math.cos(b), math.sin(b)])
            palms.append(p.arm_dirs(s, u, f)[1])
            grip(p, s, "bar", X, np.cross(X, f))
        c = bar_centre(palms)
        E = p.J("lowerarm01.L")
        top = E[2] - 0.45 * k
        eq = [("box", (0, E[1] + 0.5 * k, (m.F + top) / 2), (9.0, 2.6, top - m.F))]
        anchor = np.array([0, p.hipc()[1] + 6.0, m.F + 19.5])
        return p.skin(), eq + kit.cable(anchor, c, "bar") + column(m, 0, anchor[1] + 0.8, 20.5)
    return fn


def machine_tricep_ext():
    """Seated, upper arms on a pad in front: the handles are pressed down and away."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = sit(g, recline=0)
        eq = seat(p, m, "upright")
        u0 = np.array([0.0, -0.93, -0.36])
        for s, sx in SIDES:
            u = u0 + np.array([sx * 0.05, 0, 0])
            f = flex(u, lerp(122, 12, t))
            W, pm = p.arm_dirs(s, u, f)
            axis = np.cross(X, f)
            grip(p, s, "handle", axis, -sx * X)
            E = p.J("lowerarm01" + s)
            eq += [("cyl", pm - 0.6 * axis, pm + 0.6 * axis, 0.13),
                   ("cyl", pm + sx * 0.75 * X - 0.6 * axis, pm + sx * 0.75 * X + 0.6 * axis, 0.1, "shade"),
                   ("cyl", pm - 0.6 * axis, pm + sx * 0.75 * X - 0.6 * axis, 0.1, "shade"),
                   ("cyl", pm + sx * 0.75 * X, E + sx * 1.0 * k * X, 0.12, "shade")]
        S = p.J("upperarm01.L"); E = p.J("lowerarm01.L")
        mid = 0.5 * (S + E); mid[0] = 0
        pad, c, n, d = _preacher_pad(mid, u0, 3.2, 5.0)
        eq += pad + [("box", (0, c[1] - 0.2, (m.F + c[2] - 0.4) / 2), (1.0, 1.0, c[2] - 0.4 - m.F))]
        return p.skin(), eq
    return fn


# ---------------------------------------------------------------- forearms
def wrist_curl(implement="barbell", palm="up", one=False, support="thighs"):
    """Forearms resting, only the wrists move. support: thighs (seated, leaning forward) or bench
    (kneeling at a bench, forearms across it). implement: barbell, dumbbell, cable."""
    def fn(g, t):
        m = measures(g); k = m.k
        up = palm == "up"
        ang = lerp(-48, 58, t) if up else lerp(-58, 40, t)
        if support == "thighs":
            p = sit(g, spread=0.5)
            p.apply("spine05", rx(44), p.hipc()); p.neck(-20)
            eq = seat(p, m, "bench")
        else:
            p = kneel(g, 66, 46)
            p.neck(-22)
            K = p.J("lowerleg01.L")
            top = BENCH * k
            y1 = K[1] - 0.7 * k; depth = 2.7 * k
            eq = [("box", (0, y1 - depth / 2, m.F + top / 2), (9.0, depth, top))]
        fists = []
        for s, sx in SIDES:
            if one and s == ".R":
                if support == "thighs":
                    hand_on_thigh(p, m, s)
                continue
            if support == "thighs":
                K = p.J("lowerleg01" + s)
                tgt = K + np.array([0, -0.75 * k, 1.05 * k])
            else:
                tgt = np.array([sx * (m.sh[0] - 0.2 * k), y1 - depth - 0.45 * k, m.F + top + 0.55 * k])
            W, pm = p.arm(s, tgt, (sx * 0.1, 1, -0.7))
            grip(p, s, "bar" if implement != "dumbbell" else "handle", X, Z if up else -Z)
            bend_wrist(p, s, ang)
            fists.append(p.fist(s))
            if implement == "dumbbell":
                eq += kit.dumbbell(fists[-1], X, head=0.5)
        c = bar_centre(fists) if len(fists) == 2 else fists[0]
        if implement == "barbell":
            eq += kit.barbell(c, **WRIST)
        elif implement == "cable":
            anchor = np.array([0, c[1] - 6.5, m.F + 0.8])
            eq += kit.cable(anchor, c, "bar") + column(m, 0, anchor[1] - 0.8, 12.0)
        return p.skin(), eq
    return fn


def behind_back_wrist_curl():
    """Standing, bar held behind the thighs, palms facing back: the wrists curl it up."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = stand(g)
        fists = []
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            W, pm = p.arm(s, S + np.array([sx * 0.25 * k, 1.75 * k, -m.arm * 0.95]), (sx * 0.5, 1, 0.3))
            grip(p, s, "bar", X, Y)
            bend_wrist(p, s, -lerp(-8, 62, t))
            fists.append(p.fist(s))
        return p.skin(), kit.barbell(bar_centre(fists), **SHORT)
    return fn


def wrist_roller():
    """Arms straight out in front holding a roller: the weight on its cord is wound up to the bar."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = stand(g)
        palms = []
        for s, sx in SIDES:
            d = np.array([-sx * 0.1, -1.0, -0.04])
            palms.append(p.arm_dirs(s, d, d)[1])
            grip(p, s, "bar", X, -Z)
            bend_wrist(p, s, 26 * math.sin(math.pi * t) * sx + 6)
        c = bar_centre(palms)
        drop = lerp(7.6, 1.9, t) * k
        w = c - drop * Z
        eq = [("cyl", c - 2.7 * k * X, c + 2.7 * k * X, 0.17), ("cyl", c, w, 0.05)] + kit.plate(w - 0.25 * Z, Z, r=1.3, w=0.5)
        return p.skin(), eq
    return fn


def plate_hold(kind="pinch"):
    """pinch: two plates pinched together in one hand at the side. squeeze: a plate hanging from each
    hand, the fingers opening and closing under it."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = stand(g)
        eq = []
        r = 1.7 * k
        for s, sx in SIDES:
            W, pm = p.arm_dirs(s, (sx * 0.14, 0.03, -1), (sx * 0.16, -0.05, -1))
            if kind == "pinch":
                if s == ".L":
                    grip(p, s, "handle", Y, -sx * X)
                    c = p.fist(s) - 0.78 * r * Z
                    eq += kit.plate(c + 0.19 * X, X, r, 0.34, (1,)) + kit.plate(c - 0.19 * X, X, r, 0.34, (-1,))
                continue
            name = f"squeeze{int(round(t * 100))}"
            rig.GRIPS[name] = tuple([tuple(a * lerp(1.0, 0.45, t) for a in rig.GRIPS["handle"][0])])
            grip(p, s, name, Y, -sx * X)
            c = p.fist(s) - (0.8 * r + 0.55 * k * t) * Z
            eq += kit.plate(c, X, r, 0.4)
        return p.skin(), eq
    return fn


# ---------------------------------------------------------------- forearm turns done lying on a bench
def prone_external_rotation():
    """Face down on a bench, one upper arm straight out to the side, forearm hanging: it turns up until level."""
    def fn(g, t):
        m = measures(g); k = m.k
        top = 5.6 * k
        p = prone(g, top)
        p.neck(-8)
        a = math.radians(lerp(0, 88, t))
        u = np.array([1.0, 0.0, 0.0])
        f = np.array([0.0, -math.sin(a), -math.cos(a)])
        W, pm = p.arm_dirs(".L", u, f)
        grip(p, ".L", "handle", X)
        head = p.point("head")
        p.arm(".R", head + np.array([-0.5 * k, -0.9 * k, -0.9 * k]), (-1, 0.2, -0.2))
        h = p.hipc()
        eq = on_floor(m, kit.bench(p.point("head", at="tail")[1] - 0.6, h[1] + m.leg * 0.7, top))
        return p.skin(), eq + kit.dumbbell(pm, X)
    return fn


def side_lying_external_rotation():
    """Lying on one side on a bench, top elbow on the hip side, forearm across the front: it turns up to vertical."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = lie(g, BENCH)
        c0 = p.hipc()
        p.all(ry(-90), c0)                    # left side up, chest toward -x
        p.apply("spine05", rot_axis(X, math.radians(-11)), p.hipc())      # the waist sags: hip and shoulder both rest
        for s, sx in SIDES:
            b = 0.35 if s == ".L" else 0.15
            p.leg_dirs(s, (-b, -1, 0), (b * 1.6, -1, 0))
        body = p.skin()[g.armw < 0.3]
        p.move((0, 0, m.F + BENCH - body[:, 2].min()))
        a = math.radians(lerp(4, 86, t))
        u = np.array([0.0, -1.0, 0.1])
        f = np.array([-math.cos(a), -0.05, math.sin(a)])
        W, pm = p.arm_dirs(".L", u, f)
        grip(p, ".L", "handle", Y)
        head = p.point("head")
        p.arm(".R", head + np.array([-0.2 * k, 0.6 * k, -0.6 * k]), (-1, -0.6, 0))
        h = p.hipc()
        eq = on_floor(m, kit.bench(h[1] - m.leg * 0.75, p.point("head", at="tail")[1] + 0.5, BENCH, width=3.4))
        eq = shift(eq, (h[0], 0, 0))
        return p.skin(), eq + kit.dumbbell(pm, Y)
    return fn
