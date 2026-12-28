"""Movement families for the second round: chest. Same contract as families.py."""
import math
import numpy as np
from rig import Pose, SIDES, rx, ry, rz, unit, lerp
import kit
import families as F
from families import measures, close_hands, bar_centre, on_floor, shift, stand, lie, sit, seat, prone, BENCH, PLATE

X = np.array([1.0, 0, 0]); Y = np.array([0, 1.0, 0]); Z = np.array([0, 0, 1.0])


def short_bar(c, axis=X):
    return kit.barbell(c, axis, plates=1.6, half=7.2, px=5.4)


def racked_bell(palm, sx):
    """A kettlebell held for pressing: the bell rests on the outside of the forearm."""
    return kit.kettlebell(palm, down=(sx * 1.0, 0, -0.9))


def chain(m, palm, sx):
    """A handle with a chain hanging from its outer end onto a pile on the floor."""
    palm = np.asarray(palm, float)
    a = palm + np.array([sx * 0.75, 0, 0])
    foot = np.array([a[0], a[1], m.F])
    out = [("cyl", palm - 0.6 * X, palm + 0.6 * X, 0.13)]
    n = max(2, int((a[2] - foot[2]) / 0.55))
    for i in range(n):                                   # links, alternately thick and thin
        q0 = lerp(a, foot, i / n); q1 = lerp(a, foot, (i + 1) / n)
        out.append(("cyl", q0, q1, 0.13 if i % 2 == 0 else 0.07))
    out.append(("cyl", foot, foot + 0.28 * Z, 0.75))
    return out


# ---------------------------------------------------------------- lying presses
def lying_press(incline=0.0, implement="barbell", grip=1.2, to="chest"):
    """Bench press with more choices than families.bench_press: ez bar, chain handles, bar to the neck."""
    def fn(g, t):
        L = F.Lying(g, incline); p, m = L.p, L.m; k = m.k
        palms, eq = [], []
        if implement in ("chain", "cable"):
            for s, sx in SIDES:
                S = L.shoulder(s)
                out = lerp(0.35, 1.5, t) * k
                tgt = S - 0.6 * k * L.along + L.up * lerp(m.arm * 0.97 - 0.3, 0.9 * k, t) + np.array([sx * out, 0, 0])
                W, palm = p.arm(s, tgt, np.array([sx * 1.0, 0, 0]) - 0.45 * L.along - 0.5 * L.up)
                if implement == "chain":
                    eq += chain(m, palm, sx)
                    p.grip(s, "handle", (1, 0, 0))
                else:
                    anchor = np.array([sx * 8.5, S[1], m.F + 0.8])
                    eq += kit.cable(anchor, palm) + F.column(m, sx * 9.3, S[1], 10.0)
                    p.grip(s, "handle")
            return p.skin(), eq + L.bench
        if to == "neck":
            c0 = L.shoulder(".L") + 1.15 * k * L.along; c0[0] = 0
            low, pa = 0.25 * k, -0.05
        else:
            c0, low, pa = L.chest, 1.25 * k, -0.55
        reach = lerp(m.arm * 0.985 - 0.45, low, t)
        for s, sx in SIDES:
            W, palm = p.arm(s, c0 + L.up * reach + np.array([sx * (m.sh[0] + grip * k), 0, 0]),
                            np.array([sx * (1.0 if grip > 0 else 0.5), 0, 0]) + pa * L.along - 0.4 * L.up)
            palms.append(palm)
        close_hands(p)
        c = bar_centre(palms)
        return p.skin(), (kit.ez_bar(c) if implement == "ez" else kit.barbell(c)) + L.bench
    return fn


def jm_press():
    """Close grip on a bench: the elbows travel toward the feet as the bar comes down over the collarbone."""
    def fn(g, t):
        L = F.Lying(g); p, m = L.p, L.m
        palms = []
        for s, sx in SIDES:
            out = np.array([sx * -0.07, 0, 0])
            u = unit(lerp(L.up + 0.12 * L.along, 0.62 * L.up - 0.78 * L.along, t)) + out
            f = unit(lerp(L.up, 0.34 * L.up + 0.94 * L.along, t)) + out
            palms.append(p.arm_dirs(s, u, f)[1])
        close_hands(p)
        return p.skin(), kit.barbell(bar_centre(palms)) + L.bench
    return fn


def floor_press(implement="barbell", arms=2, alternate=False, legs="bent", roll=0.0, rest="side"):
    """Lying on the floor, pressing from the elbows on the floor to lockout. t = 0 arms locked out, t = 1 elbows down.
    implement: barbell, dumbbell, kettlebell, long (a barbell held along the body in one hand).
    legs: bent, straight, over (working leg laid across the other), knee-over (working knee bent across the body)."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = lie(g, 0.0)
        if roll:                                   # rolled toward the resting side, the working shoulder off the floor
            sp = p.point("spine02"); sp[2] = m.F
            p.all(ry(-roll), sp)
            p.move((0, 0, m.F - p.skin()[:, 2].min()))
        hy = p.hipc()[1]
        if legs == "bent":
            F.floor_legs(p, m, hy)
        elif legs == "over":
            p.leg_dirs(".L", unit((-0.34, -1, 0.17)), unit((-0.34, -1, 0.03)))
        elif legs == "knee-over":
            H = p.J("upperleg01.L")
            p.leg(".L", (-2.1 * k, H[1] - 2.9 * k, m.F + m.ankle + 0.1), (-0.25, -0.2, 1), flat=False)
            p.foot(".L", (-0.35, -1, -0.1))
        eq, palms = [], []
        flare = math.radians({"barbell": 40, "long": 22}.get(implement, 50))
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            if arms == 1 and s == ".R":
                d = (-0.8, -0.6, -0.1) if rest == "out" else (-0.32, -1, -0.12)
                p.arm_dirs(s, d, d)
                continue
            tt = 0.0 if (alternate and s == ".R") else t
            ez = min(-0.05, m.F + 0.5 - S[2])
            h = math.sqrt(max(m.upper ** 2 - ez ** 2, 0.1))
            E = S + np.array([sx * h * math.sin(flare), -h * math.cos(flare), ez])
            W1 = E + np.array([0, 0, m.fore])
            W0 = np.array([W1[0] if implement == "barbell" else S[0] + sx * 0.3 * k, S[1] - 0.5 * k, S[2] + m.arm * 0.97])
            W, palm = p.arm(s, lerp(W0, W1, tt), E - S)
            palms.append(palm)
            if implement == "dumbbell":
                eq += kit.dumbbell(palm, (1, 0, 0)); p.grip(s, "handle", (1, 0, 0))
            elif implement == "kettlebell":
                eq += racked_bell(palm, sx); p.grip(s, "handle", (0, 1, 0))
            elif implement == "long":
                eq += short_bar(palm, Y); p.grip(s, "bar", (0, 1, 0))
        if implement == "barbell":
            close_hands(p)
            eq += kit.barbell(bar_centre(palms))
        return p.skin(), eq
    return fn


# ---------------------------------------------------------------- pullovers and sweeps
def across_bench(g, drop=24.0):
    """Lying across a bench: only the shoulders on it, hips hanging lower, feet on the floor."""
    m = measures(g); k = m.k
    p = lie(g, BENCH)
    pivot = p.point("spine01") + np.array([0, 0, -m.back])
    hy1 = p.hipc()[1]
    p.all(rx(drop), pivot)
    p.apply("neck01", rx(-drop * 0.8), p.J("neck01"))
    for s, sx in SIDES:
        p.leg(s, (sx * 1.3 * k, hy1 - m.thigh * 0.98, m.F + m.ankle), (sx * 0.2, -0.2, 1))
    return p, m, [("box", (0, pivot[1] + 1.3, m.F + BENCH / 2), (9.0, 3.0, BENCH))]


def cross_bench(kind="straight"):
    """One dumbbell in both hands, lying across a bench. straight: straight arms sweep back over the head.
    bent: the same with the elbows held bent. press: the dumbbell goes down to the chest and up."""
    def fn(g, t):
        p, m, eq = across_bench(g); k = m.k
        palms = []
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            if kind == "press":
                W = S + np.array([0, -0.4 * k, lerp(m.arm * 0.95, 2.1 * k, t)]); W[0] = sx * 0.6 * k
                palms.append(p.arm(s, W, (sx * 1, -0.25, -0.5))[1])
            elif kind == "bent":
                A = math.radians(lerp(-32, 64, t)); B = A + math.radians(72)
                E = S + m.upper * unit((sx * 0.3, math.sin(A), math.cos(A)))
                W = S + m.upper * np.array([0, math.sin(A), math.cos(A)]) + m.fore * 0.93 * np.array([0, math.sin(B), math.cos(B)])
                W[0] = sx * 0.6 * k
                palms.append(p.arm(s, W, E - S)[1])
            else:
                a = math.radians(lerp(0, 98, t))
                W = S + m.arm * 0.93 * np.array([0, math.sin(a), math.cos(a)]); W[0] = sx * 0.6 * k
                palms.append(p.arm(s, W, (sx * 1, -0.3 * math.cos(a), 0.3 * math.sin(a)))[1])
        c = bar_centre(palms)
        Sm = 0.5 * (p.J("upperarm01.L") + p.J("upperarm01.R"))
        if kind == "press":
            d = Z
        elif kind == "bent":
            d = np.array([0, math.sin(B), math.cos(B)])
        else:
            d = unit(c - Sm)
        close_hands(p, "handle", d)
        return p.skin(), eq + kit.dumbbell(c - 0.55 * d, d, head=0.7)
    return fn


def around_the_world():
    """On a bench: straight arms sweep level with the body from beside the thighs, out wide, to over the head."""
    def fn(g, t):
        L = F.Lying(g); p, m = L.p, L.m
        eq = list(L.bench)
        a = math.radians(lerp(14, 166, t))
        for s, sx in SIDES:
            d = np.array([sx * math.sin(a), 0, 0]) - math.cos(a) * L.along + lerp(0.2, 0.05, min(1.0, 2 * t)) * L.up
            W, palm = p.arm_dirs(s, d, d)
            ax = np.cross(unit(d), L.up)
            eq += kit.dumbbell(palm, ax)
            p.grip(s, "handle", ax)
        return p.skin(), eq
    return fn


def lying_bar_sweep(incline=0.0, a0=16.0, a1=172.0, grip=0.0, world=False):
    """On a bench with a barbell in straight arms: the bar sweeps in an arc over the body.
    The angle is measured from pointing at the feet, through straight up (90), to pointing past the head.
    world: measure it from the floor and not from the bench."""
    def fn(g, t):
        L = F.Lying(g, incline); p, m = L.p, L.m; k = m.k
        a = math.radians(lerp(a0, a1, t))
        up, along = (Z, Y) if world else (L.up, L.along)
        d = -math.cos(a) * along + math.sin(a) * up
        palms = []
        for s, sx in SIDES:
            S = L.shoulder(s)
            W = S + m.arm * 0.95 * d + np.array([sx * grip * k, 0, 0])
            palms.append(p.arm(s, W, np.array([sx * 1.0, 0, 0]) - 0.3 * unit(np.cross(X, d)))[1])
        close_hands(p)
        return p.skin(), short_bar(bar_centre(palms)) + L.bench
    return fn


# ---------------------------------------------------------------- cables, bands, machines
def staggered(g, lean=8.0):
    m = measures(g); k = m.k
    p = stand(g, lean, 0.3 * k, 0.25 * k, 0.4 * k, neck=-0.4 * lean)
    a = g.head("foot.R").copy(); a += (0, 2.6 * k, 0.5)
    p.leg(".R", a, (-0.1, -1, -0.2), flat=False)
    return p


def cable_press(posture="seated"):
    """Two cables from behind at chest height: the handles go from beside the chest to together in front."""
    def fn(g, t):
        m = measures(g); k = m.k
        if posture == "seated":
            p = sit(g, recline=4); eq = seat(p, m, "upright")
        else:
            p = staggered(g); eq = []
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            W0 = S + np.array([sx * 1.5 * k, -0.8 * k, -1.0 * k])
            W1 = np.array([sx * 0.5 * k, S[1] - m.arm * 0.93, S[2] - 0.7 * k])
            W, palm = p.arm(s, lerp(W0, W1, t), (sx * 1, 0.4, -0.5))
            anchor = np.array([sx * 7.2, S[1] + 4.6, S[2] - 0.7 * k])
            eq += kit.cable(anchor, palm) + F.column(m, sx * 7.2, anchor[1] + 0.8, 19.0)
        close_hands(p, "handle")
        return p.skin(), eq
    return fn


def iron_cross():
    """Between two high pulleys: straight arms come down from a T to the sides."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = stand(g, 0, 0, 0, 0.5 * k)
        a = math.radians(lerp(2, 76, t))
        eq = []
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            d = np.array([sx * math.cos(a), -0.06, -math.sin(a)])
            W, palm = p.arm_dirs(s, d, d)
            anchor = np.array([sx * 10.6, S[1], m.F + 19.5])
            eq += kit.cable(anchor, palm) + F.column(m, sx * 11.4, S[1], 20.5)
        close_hands(p, "handle")
        return p.skin(), eq
    return fn


def band_fly():
    """Back to a post with a band round it: straight arms sweep from a T to together in front."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = staggered(g, 6)
        b = math.radians(lerp(86, 12, t))
        Sm = 0.5 * (p.J("upperarm01.L") + p.J("upperarm01.R"))
        post_y = Sm[1] + 4.2
        anchor = np.array([0, post_y - 0.3, Sm[2] - 0.2])
        eq = [("box", (0, post_y, m.F + 8.5), (0.6, 0.6, 17.0))]
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            d = np.array([sx * math.sin(b), -math.cos(b), 0.02])
            W, palm = p.arm_dirs(s, d, d + np.array([0, 0.06, 0]))
            via = S + np.array([sx * 0.95 * k, 0.75 * k, 0.0])        # round the outside of the shoulder
            eq += [("cyl", anchor + np.array([sx * 0.3, 0, 0]), via, 0.09), ("cyl", via, palm, 0.09)]
        close_hands(p, "handle")
        return p.skin(), eq
    return fn


def lever_press(kind="incline"):
    """Plate-loaded press. incline: leaning back, the handles go forward and up. decline: they go forward and down."""
    def fn(g, t):
        m = measures(g); k = m.k
        inc = kind == "incline"
        p = sit(g, recline=24 if inc else 2)
        eq = seat(p, m, "upright")
        h = p.hipc()
        ty = h[1] + (5.4 if inc else 2.6)
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            if inc:
                d = unit((0, -0.72, 0.69)); W0 = S + np.array([sx * 1.4 * k, -1.0 * k, 0.0])
            else:
                d = unit((0, -0.84, -0.54)); W0 = S + np.array([sx * 1.4 * k, -1.0 * k, -1.7 * k])
            W1 = S + m.arm * 0.95 * d + np.array([sx * 1.1 * k, 0, 0])
            W, palm = p.arm(s, lerp(W0, W1, t), (sx * 1, 0.5, -0.3))
            eq.append(("cyl", palm - 0.55 * X, palm + 0.55 * X, 0.14))
            eq.append(("cyl", palm + sx * 0.55 * X, np.array([sx * 4.3, ty, m.F + 18.5]), 0.12))
        close_hands(p, "handle", (1, 0, 0))
        eq.append(("cyl", (-4.3, ty, m.F + 18.5), (4.3, ty, m.F + 18.5), 0.16))
        eq.append(("box", (0, ty, m.F + 9.5), (1.3, 1.3, 19.0)))
        return p.skin(), eq
    return fn


def machine_dip():
    """Seated: handles beside the hips are pushed down until the arms are straight."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = sit(g, recline=2)
        eq = seat(p, m, "upright")
        h = p.hipc()
        ty = h[1] + 3.2
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            W0 = S + np.array([sx * 0.9 * k, 0.7 * k, -1.2 * k])
            W1 = S + np.array([sx * 0.9 * k, -0.2 * k, -m.arm * 0.92])
            W, palm = p.arm(s, lerp(W0, W1, t), (sx * 0.25, 1, 0.3))
            eq.append(("cyl", palm - 0.6 * Y, palm + 0.6 * Y, 0.14))
            eq.append(("cyl", palm + 0.6 * Y, np.array([palm[0], ty, m.F + BENCH + 4.6 * k]), 0.12))
        close_hands(p, "handle", (0, 1, 0))
        z = m.F + BENCH + 4.6 * k
        x = m.sh[0] + 0.9 * k + 0.4
        eq.append(("cyl", (-x, ty, z), (x, ty, z), 0.16))
        eq.append(("box", (0, ty, m.F + 9.0), (1.3, 1.3, 18.0)))
        return p.skin(), eq
    return fn


# ---------------------------------------------------------------- push-ups
def plank_body(g, sh, feet=0.0):
    """Face down in one line from the toes: toes `feet` above the floor, shoulders about `sh` above it."""
    m = measures(g)
    p = Pose(g)
    p.all(rx(90), np.zeros(3))
    toe = p.point("foot.L", at="tail"); toe[0] = 0
    S = p.J("upperarm01.L")
    span = abs(S[1] - toe[1])
    ang = math.degrees(math.asin(max(-0.9, min(0.9, (sh - feet - 0.4) / span))))
    p.all(rx(-ang), toe)
    p.move((0, 0, m.F + feet + 0.4 - toe[2]))
    p.neck(-22)
    return p


def flat_hands(p, m, s, sx, target):
    W, palm = p.arm(s, target, (sx * 1, 0.8, 0.25))
    p.hand(s, (sx * 0.1, -1, -0.12))


def ball_push_up(r=2.5):
    """Push-up with the feet up on an exercise ball."""
    def fn(g, t):
        m = measures(g); k = m.k
        feet = 2 * r
        p = plank_body(g, lerp(m.arm * 0.96 + 0.5, 1.9 * k, t), feet)
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            flat_hands(p, m, s, sx, (sx * (m.sh[0] + 0.9 * k), S[1] - 0.4 * k, m.F + 0.5))
        toe = p.point("foot.L", at="tail")
        return p.skin(), kit.ball((0, toe[1] - 0.9 * k, m.F + r - 0.12), r)
    return fn


def body_up():
    """From a plank on the forearms, press up onto the hands; the hands stay where they are."""
    def fn(g, t):
        m = measures(g); k = m.k
        low = m.upper + 0.7
        high = math.sqrt(max((m.arm * 0.97) ** 2 - m.fore ** 2, 1.0)) + 0.5
        y0 = plank_body(g, low).J("upperarm01.L")[1]
        p = plank_body(g, lerp(low, high, t))
        for s, sx in SIDES:
            p.arm(s, (sx * (m.sh[0] - 0.15 * k), y0 - m.fore * 0.98, m.F + 0.45), (sx * 0.15, 0.5, -1))
            p.hand(s, (sx * 0.05, -1, -0.1))
        return p.skin(), []
    return fn


def wiper_push_up():
    """Wide push-up position: the body sinks over one hand, comes up through the middle, sinks over the other."""
    def fn(g, t):
        m = measures(g); k = m.k
        u = 2 * t - 1
        p = plank_body(g, m.arm * 0.96 + 0.5 - 2.0 * k * abs(u))
        toe = p.point("foot.L", at="tail"); toe[0] = 0
        S = p.J("upperarm01.L")
        y = S[1] - 0.4 * k
        p.all(rz(math.degrees(math.atan2(u * 1.9 * k, abs(S[1] - toe[1])))), toe)
        for s, sx in SIDES:
            flat_hands(p, m, s, sx, (sx * (m.sh[0] + 1.5 * k), y, m.F + 0.5))
        return p.skin(), []
    return fn


def rolling_bar_fly():
    """Push-up position with each hand on a loaded bar lying along the body: the bars roll apart and back."""
    def fn(g, t):
        m = measures(g); k = m.k
        bz = 1.5
        x = lerp(1.65, m.sh[0] + 2.4 * k, t)
        reach = m.arm * 0.97 + g.reach
        dx = x - m.sh[0]
        p = plank_body(g, bz + math.sqrt(reach ** 2 - dx ** 2))
        eq = []
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            B = np.array([sx * x, S[1] - 0.2 * k, m.F + bz])
            p.arm(s, B + unit(S - B) * g.reach, (sx * 1, 0.8, 0.25))
            eq.append(("cyl", B - 4.3 * Y, B + 4.3 * Y, 0.13))
            for e in (1, -1):
                eq += kit.plate(B + e * 3.4 * Y, Y, r=1.45, w=0.42)
                eq.append(("cyl", B + e * 3.6 * Y, B + e * 3.9 * Y, 0.3, "shade"))
        close_hands(p, "bar", (0, 1, 0))
        return p.skin(), eq
    return fn


def suspended_push_up(hands=1.6):
    """Push-up with the hands in the handles of two straps hanging from overhead."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = plank_body(g, hands + lerp(m.arm * 0.96 + 0.5, 2.2 * k, t))
        eq = []
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            W, palm = p.arm(s, (sx * (m.sh[0] + lerp(0.2, 1.0, t) * k), S[1] - 0.3 * k, m.F + hands + g.reach), (sx * 1, 0.8, 0.25))
            top = np.array([sx * 1.2, palm[1] + 0.3, m.F + 20.5])
            eq.append(("cyl", palm - 0.65 * X, palm + 0.65 * X, 0.14))
            apex = palm + unit(top - palm) * 1.5
            eq += [("cyl", palm - 0.65 * X, apex, 0.06), ("cyl", palm + 0.65 * X, apex, 0.06), ("cyl", apex, top, 0.07)]
        close_hands(p, "handle", (1, 0, 0))
        eq.append(("cyl", (-2.6, eq[0][1][1] + 0.3, m.F + 20.5), (2.6, eq[0][1][1] + 0.3, m.F + 20.5), 0.16))
        return p.skin(), eq
    return fn


def push_up_to_side_plank():
    """Bottom of a push-up, top of it, then turned onto one hand with the other arm straight up."""
    def fn(g, t):
        if t < 0.75:
            return F.push_up()(g, max(0.0, 1 - 2 * t))
        m = measures(g); k = m.k
        p = Pose(g)
        p.all(rx(90), np.zeros(3))
        p.all(ry(-90), np.zeros(3))                       # right side down, chest toward +x
        A = p.J("foot.R")
        S = p.J("upperarm01.R")
        ang = math.degrees(math.asin(min(0.9, (m.arm * 0.97 + 0.1) / abs(S[1] - A[1]))))
        p.all(rx(-ang), A)
        p.move((0, 0, m.F + 0.5 - p.J("foot.R")[2]))
        S = p.J("upperarm01.R")
        p.arm(".R", (S[0], S[1] - 0.15, m.F + 0.5), (0, 1, 0.2))
        p.hand(".R", (0.2, -1, -0.12))
        p.arm_dirs(".L", (0, -0.05, 1), (0, -0.05, 1))
        p.neck(0)
        return p.skin(), []
    return fn


# ---------------------------------------------------------------- standing squeezes
def squeeze(kind="palms"):
    """palms: the palms pressed together in front of the chest, held. plates: two plates squeezed between
    the palms go from the chest straight out in front."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = stand(g)
        palms = []
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            if kind == "palms":
                W, palm = p.arm(s, (sx * 0.3 * k, S[1] - 1.5 * k, S[2] - 1.1 * k), (sx * 1, 0.5, -0.6))
            else:
                W, palm = p.arm(s, (sx * 0.5 * k, S[1] - lerp(1.5 * k, m.arm * 0.9, t), S[2] - 0.8 * k), (sx * 1, 0.3, -0.55))
            p.hand(s, (-sx * 0.12, -1, 0.05))
            palms.append(W)
        if kind == "palms":
            return p.skin(), []
        c = bar_centre(palms) + np.array([0, -0.75 * k, 0.05])
        return p.skin(), kit.plate(c + 0.13 * X, X, r=1.15, w=0.22, faces=(1,)) + kit.plate(c - 0.13 * X, X, r=1.15, w=0.22, faces=(-1,))
    return fn


# ---------------------------------------------------------------- neck
def neck_hold(kind="front"):
    """Standing, pushing the head against the hands without moving. front: both hands on the forehead. side: one hand on the side of the head."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = stand(g)
        if kind == "front":
            for s, sx in SIDES:
                p.arm(s, p.point("head", (sx * 0.95 * k, -1.45 * k, 0.55 * k)), (sx * 1, 0.1, -0.7))
                p.hand(s, (-sx * 1, 0.25, 0.45))
        else:
            p.arm(".L", p.point("head", (1.2 * k, -0.35 * k, -0.25 * k)), (1, 0.15, -0.5))
            p.hand(".L", (-0.12, 0.05, 1))
            p.arm_dirs(".R", (-0.1, 0.05, -1), (-0.12, -0.08, -1))
        return p.skin(), []
    return fn


def plate_neck(kind="prone"):
    """Lying on a bench with the head off its end, a plate held on the head: the head nods down and up.
    prone: face down, plate on the back of the head. supine: face up, plate on the forehead."""
    def fn(g, t):
        m = measures(g); k = m.k
        if kind == "prone":
            p = prone(g, BENCH)
            p.neck(lerp(-16, 34, t))
            S = p.J("upperarm01.L"); h = p.hipc()
            eq = on_floor(m, kit.bench(S[1] + 0.5 * k, h[1] + m.leg + 0.6, BENCH))
            c, n, wy, pole = (0, 1.1 * k + 0.32, 0.85 * k), Y, 1.15 * k, (0, 0, -0.3)
        else:
            p = lie(g, BENCH)
            p.neck(lerp(-32, 18, t))
            S = p.J("upperarm01.L"); h = p.hipc()
            eq = on_floor(m, kit.bench(h[1] - m.leg - 0.6, S[1] + 0.2 * k, BENCH))
            c, n, wy, pole = (0, -1.2 * k - 0.32, 1.0 * k), -Y, -1.3 * k, (0, 0, -0.3)
        R = p.R["head"]
        for s, sx in SIDES:
            p.arm(s, p.point("head", (sx * 1.25 * k, wy, c[2] - 0.1 * k)), np.array([sx * 1.0, 0, 0]) + np.array(pole))
            p.hand(s, R @ np.array([-sx * 1.0, 0.25 * n[1], 0.15]))
        return p.skin(), eq + kit.plate(p.point("head", c), R @ n, r=1.45, w=0.4)
    return fn


def harness_neck():
    """Seated, leaning a little forward, hands on the knees, a weight hanging from a head harness: the chin drops and lifts."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = sit(g, spread=0.7)
        p.apply("spine05", rx(16), p.hipc())
        p.neck(lerp(-12, 34, t))
        for s, sx in SIDES:
            p.arm(s, p.J("lowerleg01" + s) + np.array([0, 0.5, 1.1]), (sx * 1, 0.6, 0.2))
        eq = seat(p, m, "bench")
        a = [p.point("head", (sx * 1.02 * k, -1.2 * k, 0.95 * k)) for sx in (1, -1)]
        b = [p.point("head", (sx * 1.02 * k, 0.75 * k, 0.75 * k)) for sx in (1, -1)]
        eq += [("cyl", a[0], a[1], 0.16), ("cyl", b[0], b[1], 0.16)]
        mid = 0.5 * (a[0] + a[1])
        pc = np.array([0, mid[1] - 0.7 * k, mid[2] - 5.0 * k])
        for i in (0, 1):
            eq += [("cyl", a[i], b[i], 0.16), ("cyl", a[i], pc + np.array([0, 0, 1.2]), 0.07)]
        eq += kit.plate(pc, Y, r=1.25, w=0.4)
        return p.skin(), eq
    return fn
