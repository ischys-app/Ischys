"""Movement families for the second round: shoulder. Same contract as families.py."""
import math
import numpy as np
from rig import Pose, SIDES, rx, ry, rz, unit, lerp
import kit
import families as F
from families import measures, close_hands, bar_centre, on_floor, shift, stand, lie, sit, seat, prone, BENCH, PLATE

Z = np.array([0, 0, 1.0])


# ---------------------------------------------------------------- helpers
def _dir(sx, a, ph):
    """Arm direction: raised a degrees from hanging, in a plane ph degrees out from straight ahead (90 = to the side)."""
    a, ph = math.radians(a), math.radians(ph)
    return np.array([sx * math.sin(a) * math.sin(ph), -math.sin(a) * math.cos(ph), -math.cos(a)])


def free_arm(p, m, s, how="hip"):
    """What the arm that does not work does. Returns the solids it needs (a post to hold)."""
    sx = 1.0 if s == ".L" else -1.0
    k = m.k
    if how == "hip":
        H = p.J("upperleg01" + s)
        p.arm(s, H + np.array([sx * 1.0 * k, -0.3, 0.9 * k]), (sx * 1, 0.6, 0))
    elif how == "hang":
        p.arm_dirs(s, (sx * 0.12, 0.05, -1), (sx * 0.1, -0.2, -1))
    elif how == "thigh":
        p.arm(s, p.J("lowerleg01" + s) + np.array([sx * 0.2, 0, 0.9]), (sx * 1, 0.6, 0.3))
    elif how == "post":
        S = p.J("upperarm01" + s)
        W, palm = p.arm(s, (sx * (m.sh[0] + 2.4 * k), S[1] - 0.6, S[2] - 1.3 * k), (sx * 0.3, 0.5, -1))
        p.grip(s, "handle", (0, 0, 1))
        return [("box", (palm[0], palm[1], m.F + 8.0), (0.6, 0.6, 16.0))]
    else:
        raise ValueError(how)
    return []


def floor_sit(g, spread=0.45):
    """Sitting on the floor, legs straight out in front."""
    m = measures(g); k = m.k
    p = Pose(g)
    p.move((0, 0, m.F + 0.95 * k - p.hipc()[2]))
    for s, sx in SIDES:
        p.leg_dirs(s, (sx * spread, -1, -0.03), (sx * spread, -1, -0.03))
        p.foot(s, (0, -0.25, 1))
    return p


def prone_incline(g, lean=50.0, pad=8.0):
    """Chest down on an incline bench, toes on the floor. Returns (pose, bench, the body's rotation)."""
    m = measures(g); k = m.k
    p = Pose(g)
    feet = np.array([0, g.head("foot.L")[1], m.F])
    p.all(rx(lean), feet)
    for s, _ in SIDES:
        p.foot(s, (0, -0.7, -0.7))
    p.move((0, 0, m.F + 0.3 - p.point("foot.L", at="tail")[2]))
    p.neck(-0.45 * lean)
    R = rx(lean)
    c = p.point("spine03", (0, -m.chest - 0.4, -0.8 * k))
    eq = [("box", c, (2.6, 0.6, pad), R, "base")]
    a = c + R @ np.array([0, -0.3, -0.5])
    foot_y = a[1] + 2.2
    eq += kit.shade([("cyl", a, np.array([0, foot_y, m.F + 0.15]), 0.24),
                     ("cyl", c + R @ np.array([0, -0.3, -pad * 0.45]), np.array([0, c[1] + 4.5, m.F + 0.2]), 0.2),
                     ("cyl", np.array([0, foot_y - 0.6, m.F + 0.17]), np.array([0, c[1] + 4.5, m.F + 0.17]), 0.17),
                     ("cyl", np.array([-1.5, foot_y, m.F + 0.17]), np.array([1.5, foot_y, m.F + 0.17]), 0.17)])
    return p, eq, R


def kb_down(sx, tt):
    """Where the bell hangs from the handle: outside the forearm at the shoulder, behind the wrist overhead."""
    return unit(lerp(np.array([sx * 0.9, 0.25, -0.5]), np.array([sx * 0.6, 0.5, -0.65]), tt))


# ---------------------------------------------------------------- presses
def press(implement="dumbbell", posture="stand", arms=2, alternate=False, neutral=False, path="front",
          push=False, thruster=False, seesaw=False, free="hip"):
    """Overhead presses. implement: dumbbell, kettlebell, cable, band, barbell, smith.
    posture: stand, sit (seat with a back), floor. path (barbell): front, behind, bradford (front, over, behind).
    push: dip the knees first. thruster: out of a squat. seesaw: bend away from the pressing arm."""
    def fn(g, t):
        m = measures(g); k = m.k
        eq = []
        wide = 0.3 * k if implement in ("cable", "band") else 0.0
        if push:                           # shoulders, dipped, overhead
            dip = 1 - abs(2 * t - 1) if t <= 0.5 else 0.0
            p = stand(g, 5 * dip, 1.6 * k * dip, 0.6 * k * dip, 0.3 * k, neck=0)
            t = max(0.0, 2 * t - 1)
        elif thruster:                     # bottom of the squat, standing, overhead
            d = max(0.0, 1 - 2 * t)
            p = stand(g, 20 * d, 3.4 * k * d, 2.6 * k * d, 0.7 * k, knees=0.45, neck=-12 * d)
            t = max(0.0, 2 * t - 1)
        elif posture == "stand":
            p = stand(g, 0, 0, 0, wide)
        elif posture == "sit":
            p, eq = F.base(g, "sit")
        elif posture == "floor":
            p = floor_sit(g)
        else:
            raise ValueError(posture)
        if seesaw:
            p.apply("spine05", ry(-17 * t), p.hipc())
            p.neck(0)
        palms = []
        for s, sx in SIDES:
            if arms == 1 and s == ".R":
                eq += free_arm(p, m, s, free)
                continue
            S = p.J("upperarm01" + s)
            tt = 0.0 if ((alternate or seesaw) and s == ".R") else t
            if implement in ("barbell", "smith"):
                front = lambda u, x: (S + np.array([sx * x, lerp(-1.0 * k, 0.1, u), lerp(0.2 * k, m.arm * 0.97, u)]), (sx * 0.6, -1, -0.5))
                behind = lambda u, x: (S + np.array([sx * x, lerp(0.85 * k, 0.15, u), lerp(0.55 * k, m.arm * 0.97, u)]), (sx * 1, 0.3, -0.7))
                if implement == "smith":
                    tgt, pole = S + np.array([sx * 1.2 * k, -1.0 * k, lerp(0.3 * k, m.arm * 0.93, tt)]), (sx * 0.8, -0.6, -0.6)
                elif path == "behind":
                    tgt, pole = behind(tt, 1.5 * k)
                elif path == "bradford":
                    tgt, pole = front(2 * tt, 1.3 * k) if tt <= 0.5 else behind(2 - 2 * tt, 1.3 * k)
                else:
                    tgt, pole = front(tt, 0.9 * k)
                palms.append(p.arm(s, tgt, pole)[1])
                continue
            if implement == "kettlebell":
                tgt = S + lerp(np.array([sx * 0.35 * k, -1.0 * k, -0.1 * k]), np.array([sx * 0.5 * k, 0.0, m.arm * 0.96]), tt)
                W, palm = p.arm(s, tgt, (sx * 0.7, -0.4, -1))
                d = kb_down(sx, tt)
                eq += kit.kettlebell(palm, down=d)
                p.grip(s, "handle", np.cross(d, Z))
                continue
            if neutral:
                tgt = S + np.array([sx * lerp(0.5, 0.3, tt) * k, lerp(-1.1 * k, 0.0, tt), lerp(0.3 * k, m.arm * 0.96, tt)])
                pole, axis = (sx * 0.3, -1, -0.5), (0, 1, 0)
            else:
                tgt = S + np.array([sx * lerp(1.5, 0.6, tt) * k, 0.0, lerp(0.5 * k, m.arm * 0.96, tt)])
                pole, axis = (sx * 1, 0.1, -0.6), (1, 0, 0)
            W, palm = p.arm(s, tgt, pole)
            if implement == "dumbbell":
                eq += kit.dumbbell(palm, axis)
            elif implement == "cable":
                anchor = np.array([sx * 7.5, S[1] + 0.3, m.F + 0.8])
                eq += kit.cable(anchor, palm) + F.column(m, sx * 8.3, anchor[1], 12.0)
                axis = np.cross(unit(palm - anchor), Z)
            elif implement == "band":
                foot = g.head("foot" + s) + np.array([sx * wide, -0.6, -m.ankle + 0.1])
                eq += kit.band(foot, palm) + [("cyl", palm - np.array([0.6, 0, 0]), palm + np.array([0.6, 0, 0]), 0.12)]
            else:
                raise ValueError(implement)
            p.grip(s, "handle", axis)
        if implement in ("barbell", "smith"):
            close_hands(p)
            c = bar_centre(palms)
            eq += F.smith(m, c) if implement == "smith" else kit.barbell(c)
        return p.skin(), eq
    return fn


def cuban_press():
    """Dumbbells: upper arms out level, forearms hanging; forearms turn up; press overhead."""
    def fn(g, t):
        p = stand(g)
        eq = []
        for s, sx in SIDES:
            if t <= 0.5:
                psi = math.radians(lerp(-88, 88, 2 * t))
                u = np.array([sx * 1.0, -0.08, 0.0]); f = np.array([0, -math.cos(psi) - 0.05, math.sin(psi)])
            else:
                w = 2 * t - 1
                u = unit(lerp(np.array([sx * 1.0, -0.08, 0.0]), np.array([sx * 0.22, 0.0, 1.0]), w)); f = np.array([sx * -0.05 * w, -0.05, 1.0])
            W, palm = p.arm_dirs(s, u, f)
            eq += kit.dumbbell(palm, (1, 0, 0))
        close_hands(p, "handle", (1, 0, 0))
        return p.skin(), eq
    return fn


def handstand_push_up():
    """Upside down against a wall, on the hands: t = 0 arms straight, t = 1 head near the floor."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = Pose(g)
        p.all(rx(180), np.zeros(3))
        S = p.J("upperarm01.L")
        sh = lerp(m.arm * 0.96 + 0.5, (m.top - m.sh[2]) + 0.5, t)
        p.move((0, 0, m.F + sh - S[2]))
        S = p.J("upperarm01.L")
        for s, sx in SIDES:
            p.arm(s, (sx * (m.sh[0] + 0.9 * k), S[1] + 0.3 * k, m.F + 0.5), (sx * 0.8, 1, 0.25))
            p.hand(s, (sx * 0.1, 1, -0.12))
        v = p.skin()
        yw = float(v[:, 1].min()) - 0.05
        return v, [("box", (0, yw - 0.25, m.F + 10.0), (3.0, 0.5, 20.0), "shade")]
    return fn


def landmine_press(arms=2):
    """A bar anchored on the floor in front: its free end goes from the shoulder up and forward.
    Two hands on a cross handle out of a shallow squat, or one hand."""
    def fn(g, t):
        m = measures(g); k = m.k
        d = 1 - t
        p = stand(g, 6 + 12 * d, (2.4 if arms == 2 else 1.2) * k * d, 1.5 * k * d, 1.0 * k, knees=0.5, neck=-6)
        eq, palms = [], []
        for s, sx in SIDES:
            if arms == 1 and s == ".R":
                eq += free_arm(p, m, s, "hip")
                continue
            S = p.J("upperarm01" + s)
            lo = S + np.array([sx * 0.25 * k, -1.2 * k, -0.2 * k])
            hi = S + np.array([sx * -0.1 * k, -m.arm * 0.72, m.arm * 0.6])
            palms.append(p.arm(s, lerp(lo, hi, t), (sx * 0.8, 0.1, -1))[1])
        c = np.mean(palms, axis=0)
        anchor = np.array([c[0] * 0.5, g.head("foot.L")[1] - 11.0, m.F + 0.3])
        u = unit(c - anchor)
        if arms == 2:
            close_hands(p, "handle", (1, 0, 0))
            eq += [("cyl", palms[0] + np.array([0.5, 0, 0]), palms[1] - np.array([0.5, 0, 0]), 0.12)]
        else:
            p.grip(".L", "handle", np.cross(u, Z))
        eq += [("cyl", anchor, c + u * 0.25, 0.13), ("cyl", c - u * 4.2, c - u * 1.2, 0.2), ("box", anchor, (1.2, 1.2, 0.7), "shade")]
        eq += kit.plate(c - u * 3.4, u, r=1.5)
        return p.skin(), eq
    return fn


def prone_incline_press():
    """Chest down on an incline bench: the bar goes from under the chin straight out in front, arms level."""
    def fn(g, t):
        p, eq, R = prone_incline(g, 52)
        m = measures(g); k = m.k
        palms = []
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            tgt = lerp(S + np.array([sx * 0.9 * k, -2.0 * k, -1.3 * k]), S + np.array([sx * 0.6 * k, -m.arm * 0.95, 0.2 * k]), t)
            palms.append(p.arm(s, tgt, (sx * 1, 0.2, -0.6))[1])
        close_hands(p)
        return p.skin(), eq + kit.barbell(bar_centre(palms), plates=1.6, half=7.2, px=5.4)
    return fn


# ---------------------------------------------------------------- raises
def raises(path="lateral", implement="dumbbell", posture="stand", arms=2, top=92.0, free="hang", thumbs_up=False, lean=52.0):
    """Straight-arm raises. path: lateral, scaption, front, combo (front, then out to the side), hold (arms out),
    fly (chest on an incline bench, arms open from in front to the sides), prone-front (chest on an incline bench,
    arms from hanging to out in front), incline-front (reclined on an incline bench).
    implement: dumbbell, band (stood on), cable (one arm, low pulley on the other side), barbell, one-dumbbell.
    posture: stand, bench (sitting on its end), bent, incline, prone-incline, prone (flat bench)."""
    def fn(g, t):
        m = measures(g); k = m.k
        eq = []; R = np.eye(3)
        wide = 0.3 * k if implement == "band" else 0.0
        if posture == "stand":
            p = stand(g, 0, 0, 0, wide)
        elif posture == "bench":
            p = sit(g); eq = seat(p, m, "bench")
        elif posture == "bent":
            p, eq = F.base(g, "bent")
        elif posture == "incline":
            L = F.Lying(g, 55); p = L.p; eq = list(L.bench)
        elif posture == "prone-incline":
            p, eq, R = prone_incline(g, lean)
        elif posture == "prone":
            top_ = 5.4
            p = prone(g, top_); p.neck(-12)
            eq = on_floor(m, kit.bench(p.point("head")[1] + 1.0, p.hipc()[1] + m.leg * 0.7, top_))
        else:
            raise ValueError(posture)
        if path == "lateral":
            a, ph = lerp(5, top, t), 84
        elif path == "scaption":
            a, ph = lerp(5, top, t), 32
        elif path == "front":
            a, ph = lerp(5, top, t), 3
        elif path == "combo":
            a, ph = (lerp(5, 90, 2 * t), 4) if t <= 0.5 else (90, lerp(4, 86, 2 * t - 1))
        elif path == "hold":
            a, ph = 90, 86
        elif path == "fly":
            a, ph = 90, lerp(8, 96, t)
        elif path == "prone-front":
            a, ph = lerp(2, 180 - lean - 14, t), 2
        elif path == "incline-front":
            a, ph = lerp(52, 116, t), 4
        else:
            raise ValueError(path)
        palms = []
        for s, sx in SIDES:
            if arms == 1 and s == ".R":
                if posture == "prone":
                    S = p.J("upperarm01" + s)
                    p.arm(s, (-1.5, S[1] + 0.4, S[2] - 2.6 * k), (-1, 0.2, 0.3))
                else:
                    eq += free_arm(p, m, s, free)
                continue
            Rb = R if path == "fly" else np.eye(3)
            d = Rb @ _dir(sx, a, ph)
            h = np.array([sx * math.sin(math.radians(ph)), -math.cos(math.radians(ph)), 0.0])
            n = np.cross(h, Z)
            axis = Rb @ (np.cross(_dir(sx, a, ph), n) if thumbs_up else n)
            if implement in ("barbell", "one-dumbbell"):
                S = p.J("upperarm01" + s)
                x = 0.8 * k if implement == "barbell" else 0.42
                dd = unit((0, d[1], d[2]))
                W, palm = p.arm(s, np.array([sx * x, S[1], S[2]]) + m.arm * 0.95 * dd, (sx * 1, 0.3, -0.3))
            else:
                bend = Rb @ np.array([0, -0.08, 0.06]) if path != "incline-front" else np.zeros(3)
                W, palm = p.arm_dirs(s, d, d + bend)
            palms.append(palm)
            if implement == "dumbbell":
                eq += kit.dumbbell(palm, axis)
                p.grip(s, "handle", axis)
            elif implement == "band":
                foot = g.head("foot" + s) + np.array([sx * wide, -0.6, -m.ankle + 0.1])
                eq += kit.band(foot, palm) + [("cyl", palm - 0.6 * unit(axis), palm + 0.6 * unit(axis), 0.12)]
                p.grip(s, "handle", axis)
            elif implement == "cable":
                if posture == "bent":
                    anchor = np.array([-7.0, p.J("upperarm01.L")[1] - 0.3, m.F + 0.8])
                else:
                    anchor = np.array([-(m.sh[0] + 4.6 * k), p.hipc()[1] - 1.4, m.F + 0.8])
                eq += kit.cable(anchor, palm) + F.column(m, anchor[0] - 0.8, anchor[1], 12.0 if posture == "bent" else 19.0)
                p.grip(s, "handle", np.cross(unit(palm - anchor), Z))
        if implement == "barbell":
            close_hands(p)
            eq += kit.barbell(bar_centre(palms), plates=1.6, half=7.2, px=5.4)
        elif implement == "one-dumbbell":
            c = bar_centre(palms)
            dd = unit((0, d[1], d[2]))
            close_hands(p, "handle", (1, 0, 0))
            eq += kit.dumbbell(c + dd * 0.75, dd)
        return p.skin(), eq
    return fn


def cable_lateral():
    """Standing beside a low pulley: the far arm starts across the front of the body and rises out to the side;
    the near hand holds the tower."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = stand(g)
        S = p.J("upperarm01.R")
        col_x = -(m.sh[0] + 3.4 * k)
        W, hold = p.arm(".R", (col_x + 0.9, S[1] - 0.2, S[2] - 1.4 * k), (-0.3, 0.6, -1))
        p.grip(".R", "handle", (1, 0, 0))
        a = math.radians(lerp(8, 90, t))
        d = unit(lerp(np.array([-0.28, -0.42, -1.0]), np.array([math.sin(a), -0.12, -math.cos(a)]), min(1.0, 3 * t)))
        W, palm = p.arm_dirs(".L", d, d + np.array([0, -0.08, 0.06]))
        anchor = np.array([col_x + 0.8, S[1] - 1.5, m.F + 0.8])
        p.grip(".L", "handle", np.cross(unit(palm - anchor), Z))
        eq = kit.cable(anchor, palm) + F.column(m, col_x, S[1] - 0.2, 19.0)
        eq += [("cyl", hold - np.array([0.9, 0, 0]), hold + np.array([0.5, 0, 0]), 0.12)]
        return p.skin(), eq
    return fn


def incline_shoulder_raise(implement="barbell"):
    """On the back on an incline bench, arms straight up: only the shoulders lift off the bench."""
    def fn(g, t):
        L = F.Lying(g, 32); p, m = L.p, L.m; k = m.k
        eq = list(L.bench)
        palms = []
        for s, sx in SIDES:
            rest = g.tail("clavicle" + s) - g.head("clavicle" + s)
            cur = unit(p.R["clavicle" + s] @ rest)
            p.aim("clavicle" + s, rest, cur + 0.85 * t * L.up)
            d = np.array([sx * (0.02 if implement == "dumbbell" else 0.12), 0.0, 1.0])
            W, palm = p.arm_dirs(s, d, d)
            palms.append(palm)
            if implement == "dumbbell":
                eq += kit.dumbbell(palm, (1, 0, 0))
        close_hands(p, "handle" if implement == "dumbbell" else "bar", (1, 0, 0))
        if implement == "barbell":
            eq += kit.barbell(bar_centre(palms))
        elif implement == "smith":
            eq += F.smith(m, bar_centre(palms))
        return p.skin(), eq
    return fn


def side_incline_lateral(tilt=46.0):
    """Lying on one side on an incline bench: the upper arm goes from level in front up to the ceiling."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = Pose(g)
        feet = np.array([0.0, g.head("foot.L")[1], m.F])
        p.all(ry(-tilt), feet)
        R = ry(-tilt)
        for s, sx in SIDES:
            A = p.J("foot" + s)
            p.leg(s, (A[0] + 0.3 * sx, A[1] - sx * 0.9, m.F + m.ankle), (0, -1, 0.1))
        side = m.sh[0] + 0.55 * k
        c = p.point("spine03", (-side - 0.3, 0, -0.8 * k))
        eq = [("box", c, (0.6, 3.0, 8.0), R, "base")]
        a = c + R @ np.array([-0.3, 0, -0.5])
        eq += kit.shade([("cyl", a, np.array([a[0] - 2.4, a[1], m.F + 0.15]), 0.24),
                         ("cyl", c + R @ np.array([-0.3, 0, -3.6]), np.array([a[0] - 2.4, a[1], m.F + 0.2]), 0.2),
                         ("cyl", np.array([a[0] - 2.4, a[1] - 1.5, m.F + 0.17]), np.array([a[0] - 2.4, a[1] + 1.5, m.F + 0.17]), 0.17)])
        p.arm(".R", p.point("spine04", (0.2 * k, -m.chest - 0.15, 0)), R @ np.array([-0.6, -1, -0.4]))
        b = math.radians(lerp(-6, 86, t))
        d = np.array([-0.1 * (1 - t), -math.cos(b), math.sin(b)])
        W, palm = p.arm_dirs(".L", d, d)
        p.grip(".L", "handle", (1, 0, 0))
        p.apply("neck01", ry(tilt * 0.45), p.J("neck01"))
        return p.skin(), eq + kit.dumbbell(palm, (1, 0, 0))
    return fn


def band_reverse_fly():
    """A band round a post in front: straight arms open from in front out to the sides."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = stand(g, 0, 0, 0, 0.3 * k)
        b = math.radians(lerp(6, 86, t))
        S = p.J("upperarm01.L")
        anchor = np.array([0, p.hipc()[1] - 9.5, S[2]])
        eq = [("box", (0, anchor[1] - 0.3, m.F + 8.5), (0.6, 0.6, 17.0))]
        for s, sx in SIDES:
            d = np.array([sx * math.sin(b), -math.cos(b), 0.0])
            W, palm = p.arm_dirs(s, d, d)
            eq += kit.band(anchor, palm)
        close_hands(p, "handle", (0, 0, 1))
        return p.skin(), eq
    return fn


# ---------------------------------------------------------------- rows
def rear_delt_row():
    """Bowed over level with a wide grip: the bar comes up to the upper chest, elbows straight out to the sides."""
    def fn(g, t):
        m = measures(g); k = m.k
        lean = 78
        p = stand(g, lean, 0.9 * k, 2.4 * k * lean / 62, 0.5 * k, knees=0.3, neck=-0.4 * lean)
        palms = []
        x = 0.92 * m.upper
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            low = S + np.array([sx * x, -0.2, -math.sqrt((m.arm * 0.96) ** 2 - x * x)])
            high = S + np.array([sx * x, -0.2, -0.85 * m.fore])
            palms.append(p.arm(s, lerp(low, high, t), (sx * 1, 0, 0.5))[1])
        close_hands(p)
        return p.skin(), kit.barbell(bar_centre(palms))
    return fn


def rope_row_high():
    """Seated at a low pulley with a rope: pulled to the neck, elbows high and wide."""
    def fn(g, t):
        m = measures(g); k = m.k
        top = 2.6
        p = Pose(g)
        p.apply("spine05", rx(lerp(6, -2, t)), p.hipc())
        p.move((0, 0, m.F + top + 0.95 * k - p.hipc()[2]))
        h = p.hipc()
        plate_y = h[1] - m.leg * 0.9
        for s, sx in SIDES:
            p.leg(s, (sx * 0.9 * k, plate_y, m.F + top + 0.6), (sx * 0.2, 0, 1), flat=False)
            p.foot(s, (0, -0.35, 1))
        palms = []
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            tgt = lerp(S + np.array([sx * -0.75 * k, -m.arm * 0.93, -0.5 * k]), S + np.array([sx * 0.7 * k, -1.1 * k, 0.3 * k]), t)
            palms.append(p.arm(s, tgt, (sx * 1, 0.1, 0.45))[1])
        close_hands(p, "handle", (0, 1, 0))
        anchor = np.array([0, plate_y - 3.6, m.F + top + 4.2])
        mid = 0.5 * (palms[0] + palms[1]) + np.array([0, -1.2 * (1 - 0.3 * t), 0])
        eq = [("box", (0, h[1] - 1.2 * k, m.F + top / 2), (3.2, 5.0, top)),
              ("box", (0, plate_y - 0.6, m.F + top + 0.9), (4.2, 0.5, 3.2), rx(-18)),
              ("cyl", anchor, mid, 0.05)] + [("cyl", mid, q, 0.11) for q in palms]
        eq += F.column(m, 0, anchor[1] - 0.6, 12.0)
        return p.skin(), eq
    return fn


def upright(implement="dumbbell", arms=2):
    """Elbow-led pulls up the front or the sides of the body. dumbbell (two, at the sides), one dumbbell, one hand on a Smith bar."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = stand(g)
        eq, palms = [], []
        for s, sx in SIDES:
            if arms == 1 and s == ".R":
                eq += free_arm(p, m, s, "hip")
                continue
            S = p.J("upperarm01" + s)
            if implement == "smith":
                x = sx * (m.sh[0] + 0.8 * k)
                tgt = np.array([x, S[1] - 1.25 * k, lerp(S[2] - m.arm * 0.95, S[2] - 0.35 * m.fore, t)])
                pole = (sx * 1, 0.1, 0.7)
            elif arms == 1:
                tgt = np.array([sx * 1.4 * k, S[1] - 1.25 * k, lerp(S[2] - m.arm * 0.95, S[2] - 0.5 * k, t)])
                pole = (sx * 1, 0.15, 0.7)
            else:
                tgt = lerp(S + np.array([sx * 0.5 * k, -0.2, -m.arm * 0.96]), S + np.array([sx * 0.62 * m.upper, -0.75 * k, -0.2 * k]), t)
                pole = (sx * 1, 0.1, 0.8)
            W, palm = p.arm(s, tgt, pole)
            palms.append(palm)
            if implement == "dumbbell":
                eq += kit.dumbbell(palm, (1, 0, 0))
            p.grip(s, "handle" if implement == "dumbbell" else "bar", (1, 0, 0))
        if implement == "smith":
            eq += F.smith(m, np.array([0, palms[0][1], palms[0][2]]))
        return p.skin(), eq
    return fn


# ---------------------------------------------------------------- rotations
def rotation(kind="external", implement="band", posture="stand"):
    """Elbow at the side, bent square: the forearm sweeps level across the body.
    external: away from an anchor on the far side. internal: toward the body from an anchor on the near side."""
    def fn(g, t):
        m = measures(g); k = m.k
        eq = []
        if posture == "stand":
            p = stand(g)
            free_arm(p, m, ".R", "hang")
        else:
            p = floor_sit(g, 0.1)
            p.arm(".R", p.J("lowerleg01.R") + np.array([-0.1, 0.9, 0.8]), (-1, 0.6, 0.2))
        th0, th1 = (-50, 60) if kind == "external" else (66, -46)
        th = math.radians(lerp(th0, th1, t))
        u = np.array([0.12, -0.14, -1.0])
        f = np.array([math.sin(th), -math.cos(th), 0.03])
        W, palm = p.arm_dirs(".L", u, f)
        side = -1.0 if kind == "external" else 1.0
        E = p.J("lowerarm01.L")
        low = posture != "stand"
        anchor = np.array([side * (m.sh[0] + 6.5) + (0 if side < 0 else 1.0), E[1] - 0.6 * m.fore, m.F + 1.0 if low else palm[2]])
        if implement == "band":
            eq += kit.band(anchor, palm) + [("box", (anchor[0] + side * 0.3, anchor[1], m.F + 8.0), (0.6, 0.6, 16.0))]
            p.grip(".L", "handle", (0, 0, 1))
        else:
            eq += kit.cable(anchor, palm) + F.column(m, anchor[0] + side * 0.8, anchor[1], 12.0 if low else 19.0)
            p.grip(".L", "handle", np.cross(unit(palm - anchor), Z))
        return p.skin(), eq
    return fn


def side_lying_rotation():
    """On one side on a bench, upper elbow on the ribs and bent square: the dumbbell turns from in front up to the ceiling."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = Pose(g)
        p.all(ry(-90), np.zeros(3))                  # on the right side, head toward -x, facing -y
        S = p.J("upperarm01.R")
        p.move((0, 0, m.F + BENCH + 0.8 * k - S[2]))
        for s, sx in SIDES:
            p.leg_dirs(s, (1, -0.32, 0), (1, 0.3, 0))
        head = p.point("head", at="tail")
        p.arm(".R", (head[0] + 0.9 * k, -1.4 * k, m.F + BENCH + 0.5), (0.2, -1, -0.2))
        phi = math.radians(lerp(-18, 80, t))
        W, palm = p.arm_dirs(".L", (1, -0.1, -0.12), (0, -math.cos(phi), math.sin(phi)))
        p.grip(".L", "handle", (1, 0, 0))
        v = p.skin()
        x0, x1 = float(v[:, 0].min()), float(v[:, 0].max())
        eq = [("box", ((x0 + x1) / 2, 0.1, m.F + BENCH / 2), (x1 - x0 - 1.0, 3.4, BENCH))]
        return v, eq + kit.dumbbell(palm, (1, 0, 0))
    return fn


# ---------------------------------------------------------------- others
def steering_wheel():
    """A plate held out in front at arm's length, turned like a steering wheel."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = stand(g, 0, 0, 0, 0.3 * k)
        S = p.J("upperarm01.L")
        c = np.array([0, S[1] - m.arm * 0.86, S[2] - 0.3 * k])
        r = 1.5
        phi = math.radians(lerp(-52, 52, t))
        for s, sx in SIDES:
            tgt = c + sx * r * np.array([math.cos(phi), 0, math.sin(phi)]) + np.array([0, 0.75, 0])
            p.arm(s, tgt, (sx * 1, 0.2, -0.6))
            p.grip(s, "handle", (-math.sin(phi), 0, math.cos(phi)))
        return p.skin(), kit.plate(c, (0, 1, 0), r=r)
    return fn


def pirate_ship():
    """Wide stance, a kettlebell in both hands: it swings up to head height on one side, down, and up on the other."""
    def fn(g, t):
        m = measures(g); k = m.k
        w = 2 * t - 1
        p = stand(g, 4, 0.7 * k, 0.4 * k, 1.5 * k, knees=0.8, neck=0)
        p.apply("spine05", rz(22 * w), p.hipc())
        p.apply("spine03", rz(30 * w), p.J("spine03"))
        Rt = p.R["spine01"]
        a = math.radians(lerp(14, 104, abs(w)))
        dv = Rt @ np.array([0, -math.sin(a), -math.cos(a)])
        C = 0.5 * (p.J("upperarm01.L") + p.J("upperarm01.R"))
        palms = []
        for s, sx in SIDES:
            palms.append(p.arm(s, C + Rt @ np.array([sx * 0.45, 0, 0]) + dv * m.arm * 0.9, Rt @ np.array([sx * 1, 0.3, -0.5]))[1])
        close_hands(p, "handle", Rt @ np.array([1.0, 0, 0]))
        return p.skin(), kit.kettlebell(np.mean(palms, axis=0), down=dv)
    return fn


def iron_cross():
    """Dumbbells held out to the sides; squat down bringing the arms together in front, and back."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = stand(g, 30 * t, 3.3 * k * t, 2.5 * k * t, 0.7 * k, knees=0.45, neck=-18 * t)
        ph = math.radians(lerp(88, 8, t))
        eq = []
        for s, sx in SIDES:
            d = np.array([sx * math.sin(ph), -math.cos(ph), 0.0])
            W, palm = p.arm_dirs(s, d, d)
            eq += kit.dumbbell(palm, (0, 0, 1))
        close_hands(p, "handle", (0, 0, 1))
        return p.skin(), eq
    return fn


def rack_delivery():
    """Bar held high with the elbows up and out; the elbows whip round under it and it lands on the shoulders."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = stand(g)
        sp = p.R["spine01"]
        c1 = p.point("spine01", (0, -1.25 * k, -0.5 * k), at="tail")
        palms = []
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            x = sx * (m.sh[0] + 0.7 * k)
            lo = np.array([x, -(m.chest + 0.45), S[2] - 0.4 * m.fore])
            hi = c1 + sp @ np.array([x, 0.1, -0.7 * k])
            pole = lerp(np.array([sx * 1, 0.1, 0.9]), np.array([sx * 0.2, -1, -0.15]), t)
            palms.append(p.arm(s, lerp(lo, hi, t), pole)[1])
        close_hands(p)
        return p.skin(), kit.barbell(bar_centre(palms))
    return fn
