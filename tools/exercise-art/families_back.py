"""Movement families for the second round: back. Same contract as families.py."""
import math
import numpy as np
from rig import Pose, SIDES, rx, ry, rz, unit, lerp
import kit
import families as F
from families import measures, close_hands, bar_centre, on_floor, shift, stand, lie, sit, seat, prone, BENCH, PLATE


def pin_arm(p, s, palm, pole, n=4):
    """Arm so that the middle of the fist, not the wrist, lands on the target. Returns (wrist, palm)."""
    palm = np.asarray(palm, float)
    w = palm.copy()
    for _ in range(n):
        W, q = p.arm(s, w, pole)
        w = w + (palm - q)
    return p.arm(s, w, pole)


def shrug_up(p, g, t, amount=0.42):
    for s, _ in SIDES:
        rest = g.tail("clavicle" + s) - g.head("clavicle" + s)
        p.aim("clavicle" + s, rest, unit(rest) + np.array([0, 0, amount * t]))


def hand_on_hip(p, m, s=".R"):
    sx = 1.0 if s == ".L" else -1.0
    H = p.J("upperleg01" + s)
    p.arm(s, H + np.array([sx * 1.0 * m.k, -0.3, 0.9 * m.k]), (sx * 1, 0.6, 0))


def post(x, y, z0, z1, r=0.2):
    """A plain upright (kit.build would make a block into a weight-stack tower)."""
    return [("cyl", np.array([x, y, z0]), np.array([x, y, z1]), r, "shade")]


def kneel(g):
    """Upright on both knees, shins on the floor behind."""
    m = measures(g)
    p = Pose(g)
    for s, sx in SIDES:
        p.leg_dirs(s, (sx * 0.05, -0.12, -1), (0, 1, -0.05))
        p.foot(s, (0, 0.6, -0.8))
    p.move((0, 0, m.F + 0.6 - p.J("lowerleg01.L")[2]))
    return p


# ---------------------------------------------------------------- pull-ups
def pullup(grip=0.9, kind="front", weight=False):
    """Hanging from a bar. front: chin over the bar. rear: the bar comes down behind the neck.
    side: wide, pulling up toward one hand. sternum: leaning far back, lower chest to the bar.
    weight: a plate hangs from the waist."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = Pose(g)
        S0 = m.sh
        hb = S0[2] + m.arm * 0.97 + 0.8
        bar_y = S0[1] - 0.1
        eq = kit.pullup_bar((0, bar_y, hb))
        legs = 1.0
        pole = lambda sx: (sx * 1.0, 0.35, -0.6)
        if kind == "sternum":
            lean = lerp(8, 40, t)
            R = rx(-lean)
            p.all(R, p.hipc())
            v0 = np.array([0, 0.0, -(m.arm * 0.97 + 0.8)])
            v1 = rx(-40) @ np.array([0, S0[1] + m.chest + 0.45, 1.15 * k])
            S = 0.5 * (p.J("upperarm01.L") + p.J("upperarm01.R"))
            p.move(np.array([0, bar_y, hb]) + lerp(v0, v1, t) - S)
            p.neck(-18 * t)
            legs = 0.0
            pole = lambda sx: (sx * 0.8, 0.7, -0.6)
        elif kind == "rear":
            up = (m.arm * 0.97 - 0.35 * k) * t
            p.all(rx(7 * t), p.hipc())
            S = 0.5 * (p.J("upperarm01.L") + p.J("upperarm01.R"))
            p.move((0, bar_y - lerp(0.0, 0.95 * k, t) - S[1], up))
            p.neck(20 * t)
            pole = lambda sx: (sx * 1.0, 0.1, -0.6)
        else:
            up = (m.arm * 0.97 - 0.75 * k) * t
            p.all(rx(-9 * t), p.hipc())
            dx = (m.sh[0] + grip * k) * 0.6 * t if kind == "side" else 0.0
            p.move((dx, 0, up))
        for s, sx in SIDES:
            if not legs:                                  # thighs in line with the trunk, shins hanging
                Rb = p.R["root"]
                p.leg_dirs(s, Rb @ unit((sx * 0.04, -0.12, -1)), unit((0, 0.45 + 0.4 * t, -1)))
                continue
            a = p.point("lowerleg02" + s, at="tail") + np.array([-sx * 0.35, 2.6, 1.3]) * k * legs
            p.leg(s, a, (sx * 0.2, -1, 0), flat=False)
        for s, sx in SIDES:
            pin_arm(p, s, (sx * (m.sh[0] + grip * k), bar_y, hb), pole(sx))
        close_hands(p)
        if weight:
            h = p.hipc()
            c = h + np.array([0, -1.7 * k, -2.5 * k])
            eq += kit.plate(c, (1, 0, 0), r=1.35)
            for sx in (1, -1):
                eq += kit.band(h + np.array([sx * 1.35 * k, -0.5 * k, 0.9 * k]), c + np.array([0, 0, 0.5]))
        return p.skin(), eq
    return fn


# ---------------------------------------------------------------- pulldowns
def pulldown(kind="close"):
    """Seated at a pulldown tower. close: a short bar, hands shoulder width, elbows forward.
    rear: the wide bar comes down behind the neck."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = sit(g, recline=lerp(2, 14, t) if kind == "close" else lerp(-3, -9, t))
        h = p.hipc()
        top = np.array([0, h[1] - 0.4, m.F + 20.5])
        eq = [("box", (0, h[1] - 0.6 * k, m.F + BENCH / 2), (3.4, 4.4, BENCH)),
              ("cyl", (-2.0, h[1] - 3.0 * k, m.F + BENCH + 1.9 * k), (2.0, h[1] - 3.0 * k, m.F + BENCH + 1.9 * k), 0.5)]
        eq += F.column(m, 0, h[1] - 6.6, 21.0) + [("box", (0, h[1] - 3.2, m.F + 21.0), (0.8, 7.2, 0.7))]
        palms = []
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            if kind == "close":
                x = sx * (m.sh[0] - 0.55 * k)
                tgt = lerp(np.array([x, S[1] - 0.9 * k, S[2] + m.arm * 0.95]), np.array([x, S[1] - 1.35 * k, S[2] - 0.55 * k]), t)
                palms.append(p.arm(s, tgt, (sx * 0.45, -1, -0.5))[1])
            else:
                x = sx * (m.sh[0] + 2.3 * k)
                tgt = np.array([x, S[1] + lerp(0.15, 0.75, t) * k, lerp(S[2] + m.arm * 0.95, S[2] - 0.45 * k, t)])
                palms.append(p.arm(s, tgt, (sx * 1, 0.25, -0.5))[1])
        close_hands(p)
        c = bar_centre(palms)
        if kind == "rear":
            p.neck(20 * t)
        half = m.sh[0] + (3.2 if kind == "rear" else 0.6) * k
        eq += [("cyl", c - np.array([half, 0, 0]), c + np.array([half, 0, 0]), 0.13), ("cyl", top, c, 0.05)]
        return p.skin(), eq
    return fn


def crossed_pulldown():
    """Seated between two high pulleys, each hand on the opposite cable: crossed arms overhead pull down and apart."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = sit(g)
        eq = seat(p, m, "stool")
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            pulley = np.array([-sx * 8.0, S[1] - 2.2, m.F + 20.0])
            far = S + unit((-sx * 0.42, -0.5 if s == ".L" else -0.02, 1.0)) * m.arm * 0.95
            near = S + np.array([sx * 1.0 * k, -0.7 * k, 0.35 * k])
            W, palm = p.arm(s, lerp(far, near, t), (sx * 1, 0.3, -0.8))
            p.grip(s, "handle")
            eq += kit.cable(pulley, palm) + F.column(m, -sx * 8.8, pulley[1], 20.5)
        return p.skin(), eq
    return fn


def incline_pushdown(incline=38.0):
    """On the back on an incline bench, head toward a high pulley: straight arms sweep a bar from over the head down to the thighs."""
    def fn(g, t):
        L = F.Lying(g, incline); p, m = L.p, L.m
        a = math.radians(lerp(34, 138, t))
        palms = []
        for s, sx in SIDES:
            d = -math.cos(a) * L.along + math.sin(a) * L.up + np.array([sx * 0.05, 0, 0])
            palms.append(p.arm_dirs(s, d, d)[1])
        close_hands(p)
        c = bar_centre(palms)
        head = p.point("head", at="tail")
        anchor = np.array([0, head[1] + 5.0, m.F + 20.0])
        eq = [("cyl", c - np.array([3.0, 0, 0]), c + np.array([3.0, 0, 0]), 0.13), ("cyl", anchor, c, 0.05)]
        eq += F.column(m, 0, anchor[1] + 0.8, 21.0)
        return p.skin(), eq + L.bench
    return fn


def pullover():
    """On the back on a bench: a bar in bent arms travels in an arc from over the chest to behind the head."""
    def fn(g, t):
        L = F.Lying(g); p, m = L.p, L.m
        a = math.radians(lerp(-8, 92, t))
        b = a + math.radians(52)
        palms = []
        for s, sx in SIDES:
            u = math.cos(a) * L.up + math.sin(a) * L.along + np.array([sx * 0.06, 0, 0])
            f = math.cos(b) * L.up + math.sin(b) * L.along + np.array([-sx * 0.04, 0, 0])
            palms.append(p.arm_dirs(s, u, f)[1])
        close_hands(p)
        return p.skin(), kit.barbell(bar_centre(palms), plates=1.6, half=7.2, px=5.4) + L.bench
    return fn


# ---------------------------------------------------------------- rows
def row(kind="kettlebell", lean=68.0):
    """Bowed over, pulling to the trunk. kettlebell (two), alt-kettlebell (one side rows, the other hangs),
    one-kettlebell (free hand on the knee), smith, bench (standing on a bench, the barbell in front of its end)."""
    def fn(g, t):
        m = measures(g); k = m.k
        up = BENCH if kind == "bench" else 0.0
        if kind == "bench":
            p = stand(g, lean, 1.7 * k, 2.0 * k, 0.4 * k, knees=0.3, neck=-0.45 * lean)
            p.move((0, 0, up))
        else:
            p = stand(g, lean, 0.9 * k, 2.4 * k * lean / 62, 0.5 * k, knees=0.3, neck=-0.45 * lean)
        eq, palms = [], []
        bell = 0.8
        for s, sx in SIDES:
            S = p.J("upperarm01" + s); H = p.J("upperleg01" + s)
            if kind == "one-kettlebell" and s == ".R":
                p.arm(s, p.J("lowerleg01.R") + np.array([-0.2, 0, 0.9]), (-1, 0.6, 0.3))
                continue
            tt = 0.0 if (kind == "alt-kettlebell" and s == ".R") else t
            low = S + np.array([0, 0, -m.arm * 0.97])
            high = 0.5 * S + 0.5 * H + np.array([0, -0.2, -1.5 * k])
            if "kettlebell" in kind:
                low[2] = max(low[2], m.F + 0.6 + 2 * bell + g.reach)          # the bell stands on the floor
                tgt = lerp(low, high, tt); tgt[0] = sx * (m.sh[0] + lerp(0.5, 1.2, tt) * k)
                W, palm = p.arm(s, tgt, (sx * 0.5, 0.5, 1))
                eq += kit.kettlebell(palm, r=bell, down=(-0.02, 0, -1))
                p.grip(s, "handle", (0, 1, 0))
            else:
                x = sx * (m.sh[0] + 0.6 * k)
                y = S[1] - 0.2
                zl, zh = low[2] - g.reach, high[2] - g.reach
                W, palm = pin_arm(p, s, (x, y, lerp(zl, zh, t)), (sx * 0.5, 0.5, 1))
            palms.append(palm)
        if kind in ("smith", "bench"):
            close_hands(p)
            c = bar_centre(palms)
            if kind == "smith":
                eq += F.smith(m, c)
            else:
                toe = g.tail("foot.L")[1]
                eq += kit.barbell(c) + on_floor(m, kit.bench(toe - 0.45, toe + 9.5, BENCH, width=4.8))
        return p.skin(), eq
    return fn


def prone_incline(g, tilt=52.0):
    """Chest down on an incline bench, toes on the floor behind. Returns the pose and the bench."""
    m = measures(g); k = m.k
    p = Pose(g)
    feet = np.array([0, g.head("foot.L")[1], m.F])
    R = rx(tilt)
    p.all(R, feet)
    for s, _ in SIDES:
        p.foot(s, (0, -0.7, -0.7))
    p.move((0, 0, m.F + 0.3 - p.point("foot.L", at="tail")[2]))
    p.neck(-30)
    c = p.point("spine02", (0, -m.chest - 0.35, -0.4 * k))
    eq = [("box", c, (3.0, 0.6, 7.6 * k), R, "base")]
    a = c + R @ np.array([0, -0.3, 1.6 * k])
    lo = c + R @ np.array([0, -0.3, -3.6 * k])
    eq += [("cyl", a, np.array([0, a[1] - 0.6, m.F + 0.15]), 0.22, "shade"),
           ("cyl", lo, np.array([0, lo[1], m.F + 0.15]), 0.22, "shade"),
           ("cyl", np.array([0, a[1] - 0.6, m.F + 0.17]), np.array([0, lo[1] + 1.2, m.F + 0.17]), 0.17, "shade")]
    for y in (a[1] - 0.6, lo[1] + 1.2):
        eq.append(("cyl", np.array([-1.6, y, m.F + 0.17]), np.array([1.6, y, m.F + 0.17]), 0.17, "shade"))
    return p, eq


def incline_row(kind="row"):
    """Chest on an incline bench, a dumbbell in each hanging hand. row: elbows back, palms in.
    wide: elbows out to the sides, palms back. shrug: straight arms, only the shoulder blades squeeze together."""
    def fn(g, t):
        m = measures(g); k = m.k
        p, eq = prone_incline(g)
        Rb = p.R["root"]
        if kind == "shrug":
            for s, _ in SIDES:
                rest = g.tail("clavicle" + s) - g.head("clavicle" + s)
                p.aim("clavicle" + s, rest, unit(p.R["clavicle" + s] @ rest) + Rb @ np.array([0, 0.6 * t, 0.1 * t]))
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            if kind == "row":
                low = S + np.array([sx * 0.25 * k, 0, -m.arm * 0.97])
                high = S + np.array([sx * 0.7 * k, 1.5 * k, -1.5 * k])
                W, palm = p.arm(s, lerp(low, high, t), (sx * 0.4, 1, 0.6))
                axis = (0, 1, 0)
            elif kind == "wide":
                a = math.radians(lerp(5, 84, t))
                W, palm = p.arm_dirs(s, (sx * math.sin(a), 0.12 * math.sin(a), -math.cos(a)), (sx * 0.04, -0.06, -1))
                axis = (1, 0, 0)
            else:
                W, palm = p.arm_dirs(s, (sx * 0.1, 0, -1), (sx * 0.1, -0.03, -1))
                axis = (0, 1, 0)
            eq += kit.dumbbell(palm, axis)
            p.grip(s, "handle", axis)
        return p.skin(), eq
    return fn


def bench_row(top=7.6):
    """Face down on a high flat bench, rowing a barbell up from under it."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = prone(g, top)
        p.neck(-16)
        palms = []
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            x = sx * (m.sh[0] + 1.5 * k)
            zl = max(S[2] - m.arm * 0.97 - g.reach, m.F + 1.75)
            zh = m.F + top - 1.75
            palms.append(pin_arm(p, s, (x, S[1], lerp(zl, zh, t)), (sx * 1, 0.4, 0.8))[1])
        close_hands(p)
        h = p.hipc(); head = p.point("head")
        eq = kit.barbell(bar_centre(palms), plates=1.6)
        eq += on_floor(m, kit.bench(head[1] + 1.4, h[1] + m.leg * 0.75, top))
        return p.skin(), eq
    return fn


def seated_row_one():
    """Seated cable row with one hand; the other rests on the thigh."""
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
        S = p.J("upperarm01.L")
        tgt = lerp(S + np.array([-0.2 * k, -m.arm * 0.93, -1.6 * k]), S + np.array([0.45 * k, -0.5 * k, -2.5 * k]), t)
        W, palm = p.arm(".L", tgt, (0.6, 1, -0.2))
        p.grip(".L", "handle")
        p.arm(".R", p.J("lowerleg01.R") + np.array([-0.1, 1.6 * k, 0.8]), (-1, 0.6, 0.2))
        anchor = np.array([0.5, plate_y - 3.6, palm[2] - 0.2 + 0.6 * t])
        eq = [("box", (0, h[1] - 1.2 * k, m.F + top / 2), (3.2, 5.0, top)),
              ("box", (0, plate_y - 0.6, m.F + top + 0.9), (4.2, 0.5, 3.2), rx(-18))]
        eq += kit.cable(anchor, palm) + F.column(m, 0.5, anchor[1] - 0.6, 12.0)
        return p.skin(), eq
    return fn


def standing_cable_row():
    """Standing in a split stance facing a low pulley, one hand rows the handle to the ribs."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = stand(g, 16, 0.9 * k, 0.5 * k, 0.4 * k, neck=-8)
        a = g.head("foot.R").copy(); a += (0, 3.6 * k, 0.5)
        p.leg(".R", a, (-0.1, -1, -0.2), flat=False)
        S = p.J("upperarm01.L")
        anchor = np.array([m.sh[0] + 0.3, p.hipc()[1] - 11.5, m.F + 3.2])
        far = S + unit(anchor - S) * m.arm * 0.95
        near = S + np.array([0.45 * k, 0.5 * k, -2.3 * k])
        W, palm = p.arm(".L", lerp(far, near, t), (0.5, 1, 0.3))
        p.grip(".L", "handle")
        hand_on_hip(p, m, ".R")
        return p.skin(), kit.cable(anchor, palm) + F.column(m, anchor[0], anchor[1] - 0.8, 12.0)
    return fn


def kneeling_row(one=False):
    """Kneeling facing a high pulley. Two hands pull a rope to the upper chest, elbows out; or one hand pulls a handle to the shoulder."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = kneel(g)
        h = p.hipc()
        anchor = np.array([m.sh[0] if one else 0.0, h[1] - 8.5, m.F + 19.5])
        eq = F.column(m, anchor[0], anchor[1] - 0.8, 20.5)
        palms = []
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            if one and s == ".R":
                hand_on_hip(p, m, s)
                continue
            if one:
                far = S + unit(anchor - S) * m.arm * 0.95
                near = S + np.array([0.5 * k, -0.6 * k, -1.1 * k])
                pole = (0.5, 0.8, -0.7)
            else:
                far = S + unit(anchor + np.array([sx * 0.4, 0, 0]) - S) * m.arm * 0.95
                near = np.array([sx * 1.5 * k, S[1] - 1.5 * k, S[2] - 0.35 * k])
                pole = (sx * 1, 0.25, -0.15)
            palms.append(p.arm(s, lerp(far, near, t), pole)[1])
        close_hands(p, "handle")
        if one:
            eq += kit.cable(anchor, palms[0])
        else:
            c = bar_centre(palms)
            mid = c + unit(anchor - c) * 1.3
            eq += [("cyl", anchor, mid, 0.05)] + [("cyl", mid, q, 0.11) for q in palms]
        return p.skin(), eq
    return fn


def machine_row(kind="mid"):
    """Seated plate-loaded row. mid: chest on a pad, handles come straight back. high: handles start overhead in front and come down to the chest."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = sit(g, recline=0 if kind == "mid" else lerp(2, 10, t))
        h = p.hipc()
        eq = [("box", (0, h[1] - 0.6 * k, m.F + BENCH / 2), (3.4, 4.4, BENCH))]
        if kind == "mid":
            ty = h[1] - m.chest - 2.3
            eq += F.pad(p, "spine02", (0, -m.chest - 0.35, 0), (3.0, 0.6, 5.0)) + F.column(m, 0, ty, 19.0)
            pivot_z = m.F + 18.0
        else:
            ty = h[1] - 7.0
            eq += [("cyl", (-2.0, h[1] - 3.0 * k, m.F + BENCH + 1.9 * k), (2.0, h[1] - 3.0 * k, m.F + BENCH + 1.9 * k), 0.5)]
            eq += F.column(m, 0, ty, 21.0)
            pivot_z = m.F + 20.0
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            if kind == "mid":
                far = S + np.array([sx * 0.7 * k, -m.arm * 0.95, -0.8 * k])
                near = S + np.array([sx * 1.0 * k, -0.7 * k, -1.5 * k])
                pole = (sx * 0.6, 1, -0.2)
            else:
                far = S + unit((sx * 0.22, -0.6, 0.8)) * m.arm * 0.95
                near = S + np.array([sx * 1.0 * k, -1.0 * k, -0.5 * k])
                pole = (sx * 0.7, 1, -0.6)
            W, palm = p.arm(s, lerp(far, near, t), pole)
            out = palm + np.array([sx * 0.9, 0, 0])
            eq.append(("cyl", palm - np.array([sx * 0.55, 0, 0]), out, 0.14))
            eq.append(("cyl", out, np.array([sx * 3.6, ty, pivot_z]), 0.13))
        eq.append(("cyl", (-3.6, ty, pivot_z), (3.6, ty, pivot_z), 0.16))
        close_hands(p)
        return p.skin(), eq
    return fn


def hanging_tuck_row():
    """Hanging under a bar with the body leaned back to level and the knees tucked: pull the chest up to the bar."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = Pose(g)
        tilt = 74.0
        R = rx(-tilt)
        p.all(R, p.hipc())
        for s, sx in SIDES:
            p.leg_dirs(s, R @ unit((sx * 0.1, -0.85, 0.5)), R @ unit((0, 0.25, -1)))
        p.neck(-30)
        hb = m.sh[2] + m.arm * 0.97 + 0.8
        S = 0.5 * (p.J("upperarm01.L") + p.J("upperarm01.R"))
        bar_y = m.sh[1]
        p.move((0, bar_y + 0.3 * k - S[1], hb - lerp(m.arm * 0.97 + 0.8, 0.5 * m.arm, t) - S[2]))
        for s, sx in SIDES:
            pin_arm(p, s, (sx * (m.sh[0] + 1.3 * k), bar_y, hb), (sx * 1, 0.5, -0.4))
        close_hands(p)
        return p.skin(), kit.pullup_bar((0, bar_y, hb))
    return fn


def strap_row(theta0=12.0, theta1=31.0, ahead=None, height=19.0):
    """Hanging from two straps with the heels on the floor and the body in one line: pull the chest to the hands.
    theta: how steep the body is at the start and the end. ahead: how far in front of the heels the straps hang from
    (None: straight above the hands)."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = Pose(g)
        p.all(rx(-90), np.zeros(3))
        heel = p.point("foot.L"); heel[0] = 0
        p.all(rx(lerp(theta0, theta1, t)), heel)
        p.move((0, 0, m.F + 0.75 - heel[2]))
        heel = p.point("foot.L")
        for s, _ in SIDES:
            p.foot(s, (0, -0.4, 1))
        S = 0.5 * (p.J("upperarm01.L") + p.J("upperarm01.R"))
        Ls = np.linalg.norm(S - np.array([0, heel[1], heel[2]]))
        if ahead is None:
            A = np.array([0, heel[1] + Ls * math.cos(math.radians(0.5 * (theta0 + theta1))) - 0.3, m.F + height * k])
        else:
            A = np.array([0, heel[1] - ahead * k, m.F + height * k])
        d = lerp(m.arm * 0.95, 1.7 * k, t)
        eq = kit.pullup_bar(A, half=5.0)
        for s, sx in SIDES:
            Ss = p.J("upperarm01" + s)
            u = unit(A - S)
            W, palm = p.arm(s, Ss + d * u + np.array([sx * 0.6 * k, 0, 0]), p.R["root"] @ np.array([sx * 1.0, 0.7, -0.2]))
            p.grip(s, "handle", (1, 0, 0))
            eq += [("cyl", palm - np.array([0.6, 0, 0]), palm + np.array([0.6, 0, 0]), 0.13),
                   ("cyl", A + np.array([sx * abs(palm[0]) * 0.8, 0, 0]), palm, 0.06)]
        return p.skin(), eq
    return fn


def renegade_row():
    """In the top of a push-up with each hand on a kettlebell: one bell is rowed to the ribs."""
    def fn(g, t):
        m = measures(g); k = m.k
        bell = 0.8
        hz = 0.6 + 2 * bell                              # handle height off the floor
        p = Pose(g)
        p.all(rx(90), np.zeros(3))
        toe = p.point("foot.L", at="tail"); toe[0] = 0
        S = p.J("upperarm01.L")
        span = abs(S[1] - toe[1])
        sh = hz + g.reach + m.arm * 0.96
        ang = math.degrees(math.asin(max(-0.9, min(0.9, (sh - 0.4) / span))))
        p.all(rx(-ang), toe)
        Rb = p.R["root"].copy()
        for s, sx in SIDES:
            d = Rb @ unit((sx * 0.22, 0, -1))
            p.leg_dirs(s, d, d)
        low = min(p.point("foot" + s, at="tail")[2] for s, _ in SIDES)
        p.move((0, 0, m.F + 0.4 - low))
        p.neck(-22)
        eq = []
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            x = sx * (m.sh[0] + 0.3 * k)
            rest = np.array([x, S[1] - 0.2 * k, m.F + hz])
            if s == ".L":
                high = np.array([x + 0.4 * k, S[1] + 1.7 * k, S[2] - 1.5 * k - g.reach])
                W, palm = pin_arm(p, s, lerp(rest, high, t), (0.4, 0.6, 1))
            else:
                W, palm = pin_arm(p, s, rest, (-1, 0.8, 0.25))
            eq += kit.kettlebell(palm, r=bell, down=(-0.02, 0, -1))
            p.grip(s, "handle", (0, 1, 0))
        return p.skin(), eq
    return fn


def sumo_high_pull():
    """Wide stance over a kettlebell on the floor: stand up and pull it to the chin, elbows high."""
    def fn(g, t):
        m = measures(g); k = m.k
        bell = 0.95
        u = 1 - min(1.0, t / 0.6)                        # how far down the body still is
        v = max(0.0, (t - 0.3) / 0.7)                    # how far the bell is pulled up
        p = stand(g, 44 * u, 3.3 * k * u, 1.9 * k * u, 2.1 * k, 1.1, neck=-22 * u)
        palms = []
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            zl = max(S[2] - m.arm * 0.97, m.F + 0.6 + 2 * bell + g.reach)
            tgt = np.array([sx * lerp(0.55, 1.0, v), lerp(g.head("foot.L")[1] - 1.1 * k, S[1] - 2.2 * k, max(v, 1 - u)), lerp(zl, S[2] - 0.75 * k, v)])
            palms.append(p.arm(s, tgt, (sx * 1, 0.15, 0.7))[1])
        close_hands(p, "handle", (1, 0, 0))
        return p.skin(), kit.kettlebell(bar_centre(palms), r=bell)
    return fn


# ---------------------------------------------------------------- shrugs
def shrug(kind="behind"):
    """Standing shrugs. behind: barbell behind the back. smith-behind. cable: a bar on a low pulley in front.
    lever: a handle on a loaded lever arm at each side. pads: under the shoulder pads of a calf machine."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = stand(g)
        shrug_up(p, g, t)
        palms, eq = [], []
        toe_y = g.tail("foot.L")[1]
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            if kind in ("behind", "smith-behind"):
                palms.append(p.arm(s, (sx * (m.sh[0] + 0.7 * k), m.back + 0.3, S[2] - m.arm * 0.97), (sx * 0.5, 1, 0))[1])
            elif kind == "cable":
                palms.append(p.arm(s, (sx * (m.sh[0] + 0.5 * k), S[1] - 1.2 * k, S[2] - m.arm * 0.97), (sx * 0.4, 1, 0))[1])
            elif kind == "lever":
                W, palm = p.arm_dirs(s, (sx * 0.16, 0.0, -1), (sx * 0.16, -0.05, -1))
                bx = palm[0] + sx * 0.9
                pivot = np.array([bx, palm[1] + 8.0, m.F + 5.0])
                front = np.array([bx, palm[1] - 1.5, palm[2]]); front = front + unit(front - pivot) * 0.2
                eq += [("cyl", palm - np.array([0, 0.75, 0]), palm + np.array([0, 0.75, 0]), 0.13),
                       ("cyl", pivot, front, 0.16)]
                for dy in (-0.75, 0.75):
                    eq.append(("cyl", palm + np.array([0, dy, 0]), np.array([bx, palm[1] + dy, palm[2] + (0.0 if dy < 0 else 0.0)]), 0.1))
                horn = np.array([bx, palm[1] - 1.0, palm[2]])
                eq += [("cyl", horn, horn + np.array([sx * 1.3, 0, 0]), 0.2)] + kit.plate(horn + np.array([sx * 0.7, 0, 0]), (1, 0, 0), r=1.8)
                eq += post(bx, pivot[1], m.F, pivot[2] + 0.3, 0.24)
                palms.append(palm)
            else:
                W, palm = p.arm_dirs(s, (sx * 0.1, 0.02, -1), (sx * 0.1, -0.06, -1))
                eq += [("box", S + np.array([-sx * 0.5, -0.1, 1.0 * k]), (1.8, 2.6, 0.7))]
        if kind == "lever":
            close_hands(p, "handle", (0, 1, 0))
            py = palms[0][1] + 8.0
            eq += [("cyl", (palms[1][0] - 0.9, py, m.F + 0.2), (palms[0][0] + 0.9, py, m.F + 0.2), 0.2, "shade")]
        elif kind == "pads":
            top = p.J("upperarm01.L")[2] + 1.0 * k
            eq += [("box", (0, toe_y + 3.4, top), (4.6, 5.0, 0.5)), ("box", (0, toe_y + 5.4, m.F + 9.5), (1.2, 1.2, 19.0)),
                   ("box", (0, toe_y - 0.2, m.F - 0.5), (5.0, 2.4, 1.0))]
        else:
            close_hands(p)
            c = bar_centre(palms)
            if kind == "behind":
                eq = kit.barbell(c)
            elif kind == "smith-behind":
                eq = F.smith(m, c)
            else:
                anchor = np.array([0, c[1] - 3.6, m.F + 0.8])
                half = m.sh[0] + 1.3 * k
                eq = [("cyl", c - np.array([half, 0, 0]), c + np.array([half, 0, 0]), 0.13), ("cyl", anchor, c, 0.05)]
                eq += F.column(m, 0, anchor[1] - 0.8, 12.0)
        return p.skin(), eq
    return fn


def upright_row(implement="dumbbell"):
    """Standing, hands close in front of the thighs rise to the chin with the elbows high. dumbbell, cable, smith, band."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = stand(g)
        palms, eq = [], []
        wide = {"dumbbell": 1.15, "band": 1.0}.get(implement, 0.9)
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            if implement == "smith":
                palm = np.array([sx * 1.0 * k, S[1] - 1.45 * k, lerp(S[2] - m.arm * 0.95 - g.reach, S[2] - 0.9 * k - 0.4, t)])
                palms.append(pin_arm(p, s, palm, (sx * 1, 0.15, 0.2))[1])
                continue
            tgt = np.array([sx * wide * k, S[1] - (1.75 if implement == "dumbbell" else 1.2) * k, lerp(S[2] - m.arm * 0.95, S[2] - 0.9 * k, t)])
            palms.append(p.arm(s, tgt, (sx * 1, 0.15, 0.2))[1])
            if implement == "dumbbell":
                eq += kit.dumbbell(palms[-1], (1, 0, 0), head=0.5)
            elif implement == "band":
                foot = 0.5 * (g.head("foot" + s) + g.tail("foot" + s)); foot[2] = m.F + 0.12
                eq += kit.band(foot, palms[-1]) + [("cyl", palms[-1] - np.array([0.6, 0, 0]), palms[-1] + np.array([0.6, 0, 0]), 0.13)]
        close_hands(p, "bar" if implement in ("smith", "cable") else "handle", (1, 0, 0))
        c = bar_centre(palms)
        if implement == "smith":
            eq += F.smith(m, c)
        elif implement == "cable":
            anchor = np.array([0, p.hipc()[1] - 5.5, m.F + 0.8])
            eq += kit.cable(anchor, c, "bar") + F.column(m, 0, anchor[1] - 0.8, 12.0)
        elif implement == "band":
            a = 0.5 * (g.head("foot.L") + g.tail("foot.L")); b = 0.5 * (g.head("foot.R") + g.tail("foot.R"))
            a[2] = b[2] = m.F + 0.12
            eq += kit.band(a, b)
        return p.skin(), eq
    return fn
