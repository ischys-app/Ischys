"""Movement families for the second round: core. Same contract as families.py."""
import math
import numpy as np
from rig import Pose, SIDES, rx, ry, rz, unit, lerp, rot_axis
import kit
import families as F
from families import measures, close_hands, bar_centre, on_floor, shift, stand, lie, sit, seat, prone, BENCH, PLATE

X = np.array([1.0, 0, 0]); Y = np.array([0, 1.0, 0]); Z = np.array([0, 0, 1.0])


def v3(*a):
    return np.array(a, float)


# ---------------------------------------------------------------- helpers
def twist(p, deg, bone="spine03"):
    """Turn the trunk about its own long axis from a spine bone up. Positive turns the chest to the body's left."""
    axis = unit(p.R["spine05"] @ Z)
    p.apply(bone, rot_axis(axis, math.radians(deg)), p.J(bone))


def side_flex(p, deg, bones=("spine05", "spine04", "spine03", "spine02")):
    """Bend the trunk sideways, spread over the spine. Positive bends toward the body's left."""
    for b in bones:
        axis = unit(p.R["root"] @ Y)
        p.apply(b, rot_axis(axis, math.radians(deg / len(bones))), p.J(b))


def hip_curl(p, deg):
    """Roll the pelvis and legs toward the chest about the low back; the trunk stays."""
    piv = p.J("spine04")
    R = p.R["root"]
    rot = R @ rx(-deg) @ R.T
    p.all(rot, piv)
    p.apply("spine04", rot.T, piv)


def sh_mid(p):
    return 0.5 * (p.J("upperarm01.L") + p.J("upperarm01.R"))


def reach_to(p, s, B, pole):
    """Straight-ish arm with the middle of the fist at B. Returns the palm."""
    S = p.J("upperarm01" + s)
    B = np.asarray(B, float)
    return p.arm(s, B - p.g.reach * unit(B - S), pole)[1]


def floor_it(p, m, top=0.0):
    """Drop (or lift) the posed body so its lowest point rests `top` above the floor."""
    v = p.skin()
    p.move((0, 0, m.F + top - float(v[:, 2].min())))


def arms_at_sides_lying(p, low=-0.1):
    for s, sx in SIDES:
        p.arm_dirs(s, (sx * 0.4, -1, low), (sx * 0.3, -1, low + 0.02))


def one_hand_by_head(p, m, s=".R"):
    sx = 1.0 if s == ".L" else -1.0
    p.arm(s, p.point("head", (sx * 0.95 * m.k, 0.5, 0.5 * m.k)), (sx * 1, 0.25, 0.1))


def bar_on_back(p, m, plates=2.2):
    """A bar across the upper back, hands on it. Turns with the shoulders."""
    k = m.k
    sp = p.R["spine01"]
    c = p.point("spine01", (0, 1.0 * k, -0.55 * k), at="tail")
    for s, sx in SIDES:
        p.arm(s, c + sp @ v3(sx * (m.sh[0] + 1.3 * k), -0.25, -0.75 * k), sp @ v3(sx * 0.25, 0.5, -1))
    close_hands(p, "bar", sp @ X)
    return kit.barbell(c, sp @ X, plates=plates)


def board(p, m, a, b, width=3.0, thick=0.6):
    """A flat pad under the back of a lying body, from a to b along it (0 at the hips, toward the head positive)."""
    R = p.R["root"].copy()
    along = R @ Z; down = R @ Y
    o = p.hipc() + down * (m.back - 0.15)
    c = o + along * (a + b) / 2 + down * thick / 2
    return [("box", c, (width, thick, b - a), R, "base")], o, along, down


def post(a, floor, r=0.2):
    a = np.asarray(a, float)
    return ("cyl", a, v3(a[0], a[1], floor + 0.1), r, "shade")


def decline(g, decl=20.0, top=5.0):
    """Lying head down on a decline board, knees hooked over the high end. Returns (pose, bench solids)."""
    m = measures(g); k = m.k
    p = lie(g, top, -decl)
    eq, o, along, down = board(p, m, -1.2 * k, 8.6 * k)
    for s, sx in SIDES:
        p.leg_dirs(s, -along + v3(sx * 0.04, 0, 0), (0, 0.22, -1))
        p.foot(s, (0, -0.8, -0.6))
    kn = 0.5 * (p.J("lowerleg01.L") + p.J("lowerleg01.R"))
    an = 0.5 * (p.J("foot.L") + p.J("foot.R"))
    roll_k = kn + down * 0.75 + v3(0, 0.35, 0)
    roll_a = an + v3(0, -0.85, 0.25)
    eq += [("cyl", roll_k - 1.9 * X, roll_k + 1.9 * X, 0.45), ("cyl", roll_a - 1.9 * X, roll_a + 1.9 * X, 0.45)]
    hi = o - along * 1.0 * k + down * 0.8
    lo = o + along * 8.0 * k + down * 0.8
    eq += [post(hi, m.F, 0.24), ("cyl", roll_k, roll_a, 0.16, "shade"), ("cyl", hi, roll_k, 0.2, "shade"),
           ("cyl", v3(0, hi[1], m.F + 0.17), v3(0, lo[1], m.F + 0.17), 0.17, "shade")]
    if lo[2] - m.F > 0.6:
        eq.append(post(lo, m.F))
    for y in (hi[1], lo[1]):
        eq.append(("cyl", v3(-1.5, y, m.F + 0.17), v3(1.5, y, m.F + 0.17), 0.17, "shade"))
    return p, eq


# ---------------------------------------------------------------- sit-ups
def sit_up(surface="floor", arms="head", rise=70.0, curl=26.0, start=0.0, turn=0.0, decl=20.0):
    """The whole trunk comes up from lying. surface: floor or decline. arms: head, plate (pressed up at the top),
    bar (pressed up at the top), bands, oblique (one hand by the head, the trunk turns)."""
    def fn(g, t):
        m = measures(g); k = m.k
        eq = []
        if surface == "floor":
            p = lie(g, 0.0)
            F.floor_legs(p, m, p.hipc()[1])
            base_tilt = 0.0
            toes = 0.5 * (p.point("foot.L", at="tail") + p.point("foot.R", at="tail"))
            if arms in ("head", "plate"):                      # something the feet are tucked under
                eq += [("cyl", toes + v3(-2.2, 0.5, 0.55), toes + v3(2.2, 0.5, 0.55), 0.22),
                       ("box", toes + v3(0, -0.2, 0.05 - (toes[2] - m.F) / 2), (5.4, 0.9, max(0.3, toes[2] - m.F + 0.1)), "shade")]
        else:
            p, eq = decline(g, decl)
            base_tilt = decl
        a = lerp(start, rise + base_tilt, t)
        c = curl * min(1.0, a / 35.0)
        p.apply("spine05", rx(a - c), p.hipc())
        F.curl_spine(p, c)
        if turn:
            twist(p, turn * t)
        sp = p.R["spine01"]
        if arms == "head":
            F.hands_behind_head(p, m)
        elif arms == "oblique":
            one_hand_by_head(p, m, ".R")
            p.arm(".L", p.J("lowerleg01.L") + v3(0.3, 0.9 * k, 0.2), (1, 0.5, -0.3))
        elif arms == "plate":
            c0 = p.point("spine01", (0, -m.chest - 0.5, -1.2 * k), at="tail")
            c1 = sh_mid(p) + sp @ v3(0, -0.4 * k, m.arm * 0.9)
            cc = lerp(c0, c1, t)
            for s, sx in SIDES:
                p.arm(s, cc + sp @ v3(sx * 1.3, 0, 0), sp @ v3(sx * 1, 0.1, -0.7))
            eq += kit.plate(cc, sp @ Y, r=1.5)
        elif arms == "bar":
            palms = []
            for s, sx in SIDES:
                S = p.J("upperarm01" + s)
                tgt = S + sp @ v3(sx * 0.9 * k, lerp(-1.3 * k, -0.1, t), lerp(0.1 * k, m.arm * 0.97, t))
                palms.append(p.arm(s, tgt, sp @ v3(sx * 0.6, -0.6, -0.7))[1])
            close_hands(p)
            eq += kit.barbell(bar_centre(palms), plates=1.7)
        elif arms == "bands":
            lo = p.point("head", at="tail")
            for s, sx in SIDES:
                S = p.J("upperarm01" + s)
                W, palm = p.arm(s, S + sp @ v3(-sx * 0.5 * k, -1.2 * k, -0.2 * k), sp @ v3(sx * 1, 0.3, -0.8))
                eq += kit.band(v3(sx * 1.3, base_y_low(eq), m.F + 0.25), palm)
            close_hands(p, "handle")
        return p.skin(), eq
    return fn


def base_y_low(eq):
    """y of the low (head) end of a decline bench's floor rail."""
    return max(float(np.asarray(s[2])[1]) for s in eq if s[0] == "cyl" and kit.tone(s) == "shade")


# ---------------------------------------------------------------- crunches
def crunch(kind="overhead", amount=46.0):
    """Shoulders curl off the surface, the low back stays down.
    overhead: arms stretched past the head. ball-legs: calves on a ball. frog: knees fallen out, soles together.
    tuck: thighs upright, ankles crossed, arms folded. decline: head down on a decline bench.
    ball: lying back over an exercise ball. bosu: back over a dome, straight arms hold two low cables."""
    def fn(g, t):
        m = measures(g); k = m.k
        eq = []
        c = amount * t
        if kind == "decline":
            p, eq = decline(g)
            p.apply("spine05", rx(8 * t), p.hipc())
            F.curl_spine(p, c)
            F.hands_behind_head(p, m)
            return p.skin(), eq
        if kind == "ball":
            r = 3.0 * k
            off = 1.7 * k
            top = r + math.sqrt(r * r - off * off) - 0.1
            p = lie(g, top, 6)
            hy = p.hipc()[1]
            for s, sx in SIDES:
                p.leg(s, (sx * 1.5 * k, hy - m.thigh * 0.93, m.F + m.ankle), (sx * 0.25, -0.2, 1))
            F.curl_spine(p, lerp(-34, 36, t))
            F.cross_arms(p, m)
            return p.skin(), eq + kit.ball((0, hy + off, m.F + r), r)
        if kind == "bosu":
            a, h = 3.3 * k, 2.3 * k
            rho = (a * a + h * h) / (2 * h)
            p = lie(g, 0.35, 16)
            hy = p.hipc()[1]
            cy = hy + 2.9 * k
            n = 9
            for i in range(n):
                z0, z1 = h * i / n, h * (i + 1) / n
                rr = math.sqrt(max(rho * rho - (z0 + rho - h) ** 2, 0.01))
                eq.append(("cyl", v3(0, cy, m.F + z0), v3(0, cy, m.F + z1), rr))
            eq.append(("cyl", v3(0, cy, m.F - 0.02), v3(0, cy, m.F + 0.12), a + 0.12, "shade"))
            for s, sx in SIDES:
                p.leg(s, (sx * 2.6 * k, hy - m.thigh * 0.8, m.F + m.ankle), (sx * 0.5, -0.2, 1))
            F.curl_spine(p, lerp(-30, 12, t))
            sp = p.R["spine01"]
            for s, sx in SIDES:
                d = sp @ v3(-sx * 0.1, -0.45, -0.9)
                W, palm = p.arm_dirs(s, d, d)
                anchor = v3(sx * 8.5, hy + 5.2 * k, m.F + 0.8)
                eq += kit.cable(anchor, palm) + F.column(m, sx * 9.3, anchor[1], 12.0)
            close_hands(p, "handle")
            return p.skin(), eq
        p = lie(g, 0.0)
        hy = p.hipc()[1]
        if kind == "overhead":
            F.floor_legs(p, m, hy)
        elif kind == "frog":
            for s, sx in SIDES:
                p.leg(s, (sx * 0.45, hy - 2.7 * k, m.F + 0.75), (sx * 1, -0.1, 0.22), flat=False)
                p.foot(s, (-sx * 0.25, -1, 0.1))
        elif kind == "tuck":
            for s, sx in SIDES:
                p.leg_dirs(s, (sx * 0.08, 0.05, 1), (-sx * 0.16, -1, 0.06 + 0.12 * sx))
        elif kind == "ball-legs":
            for s, sx in SIDES:
                p.leg_dirs(s, (sx * 0.05, -0.17, 0.98), (0, -1, 0.0))
                p.foot(s, (0, -0.25, 1))
            kn = p.J("lowerleg01.L")
            r = (kn[2] - 0.62 * k - m.F) / 2
            eq += kit.ball((0, kn[1] - m.shank * 0.55, m.F + r), r)
        else:
            raise ValueError(kind)
        F.curl_spine(p, c)
        sp = p.R["spine01"]
        if kind == "overhead":
            for s, sx in SIDES:
                d = sp @ v3(-sx * 0.2, 0.05, 1)
                p.arm_dirs(s, sp @ v3(sx * 0.12, 0.05, 1), d)
        elif kind in ("frog", "tuck"):
            F.cross_arms(p, m)
        else:
            F.hands_behind_head(p, m)
        return p.skin(), eq
    return fn


def twist_crunch(kind="cross-body"):
    """Crunch with a turn: an elbow goes toward the opposite knee.
    cross-body: feet on the floor, the knee comes up to meet the elbow. crossed: one ankle resting on the other knee.
    feet-up: calves on a bench, the free hand on the floor. bicycle: legs pedal in the air, side to side."""
    def fn(g, t):
        m = measures(g); k = m.k
        eq = []
        p = lie(g, 0.0)
        hy = p.hipc()[1]
        tw, c = 34 * t, 44 * t
        if kind == "cross-body":
            F.floor_legs(p, m, hy)
            rest = v3(1.2 * k, hy - m.thigh * 0.78, m.F + m.ankle)
            if t > 0.02:
                p.leg(".L", lerp(rest, v3(1.1 * k, hy - 0.2 * m.thigh, m.F + m.ankle + 3.3 * k), t), (0.15, 0.3, 1), flat=False)
                p.foot(".L", (0, -1, 0.35 - 0.6 * (1 - t)))
        elif kind == "crossed":
            F.floor_legs(p, m, hy)
            kr = p.J("lowerleg01.R")
            p.leg(".L", kr + v3(0.25, -0.25, 0.75 * k), (1, 0.1, 0.5), flat=False)
            p.foot(".L", (-1, -0.4, 0.3))
        elif kind == "feet-up":
            for s, sx in SIDES:
                p.leg_dirs(s, (sx * 0.05, -0.17, 0.98), (0, -1, 0.0))
                p.foot(s, (0, -0.25, 1))
            kn = p.J("lowerleg01.L")
            h = kn[2] - 0.6 * k - m.F
            eq += [("box", (0, kn[1] - m.shank * 0.62, m.F + h / 2), (9.0, 3.2, h))]
        elif kind == "bicycle":
            c = 38.0
            tw = lerp(36, -36, t)
            for s, sx in SIDES:
                u = (1 - t) if s == ".L" else t
                a = math.radians(lerp(24, 108, u))
                sh_d = unit(lerp(v3(0, -math.cos(math.radians(24)), math.sin(math.radians(24))), v3(0, -1, 0.02), u))
                p.leg_dirs(s, (sx * 0.05, -math.cos(a), math.sin(a)), sh_d)
        else:
            raise ValueError(kind)
        F.curl_spine(p, c)
        twist(p, tw)
        if kind == "feet-up":
            one_hand_by_head(p, m, ".R")
            p.arm_dirs(".L", (0.75, -0.6, -0.12), (0.6, -0.8, -0.1))
        else:
            F.hands_behind_head(p, m)
        return p.skin(), eq
    return fn


def heel_touch():
    """Lying with the knees up, shoulders just off the floor, reaching for one heel then the other."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = lie(g, 0.0)
        hy = p.hipc()[1]
        feet = {}
        for s, sx in SIDES:
            feet[s] = p.leg(s, (sx * 2.2 * k, hy - m.thigh * 0.72, m.F + m.ankle), (sx * 0.3, -0.2, 1))
        F.curl_spine(p, 22)
        u = lerp(-1, 1, t)
        for b in ("spine05", "spine04", "spine03", "spine02"):
            p.apply(b, rz(u * 5.5), p.J(b))
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            near = max(0.0, -u * sx)                         # this side reaches when the trunk bends to it
            tgt = lerp(S + v3(sx * 0.9 * k, -m.arm * 0.82, -0.2), feet[s] + v3(sx * 0.9 * k, 0.75 * k, -0.25), near)
            tgt[2] = max(tgt[2], m.F + 0.45)
            p.arm(s, tgt, (sx * 1, 0.3, 0.3))
        return p.skin(), []
    return fn


# ---------------------------------------------------------------- knees or legs come in
def leg_pull(kind="floor"):
    """floor: flat on the back, straight legs pull in until the knees are over the chest. bench: the same on a bench.
    seated: on the end of a bench leaning back, knees and chest come together. cocoon: arms start past the head and
    crunch over as the knees come in. jackknife: straight legs and straight arms rise to meet. bottoms-up: knees tuck,
    then the legs go straight up and the hips leave the floor. cable: a low cable on the ankles. decline: head at the
    high end of a slanted board, hands holding its top. smith: feet under a Smith bar, the hips push it up."""
    def fn(g, t):
        m = measures(g); k = m.k
        eq = []
        deg = math.radians
        if kind == "seated":
            p = sit(g, recline=lerp(42, 12, t))
            h = p.hipc()
            a = deg(lerp(-8, 52, t))
            b = deg(lerp(-12, -78, t))
            for s, sx in SIDES:
                p.leg_dirs(s, (sx * 0.06, -math.cos(a), math.sin(a)), (0, -math.cos(b), math.sin(b)))
                p.arm(s, (sx * 1.55, h[1] + 1.9 * k, m.F + BENCH + 0.1), (sx * 0.5, 1, 0.4))
            close_hands(p, "handle")
            p.neck(lerp(20, 4, t))
            return p.skin(), on_floor(m, kit.bench(h[1] - 1.6 * k, h[1] + 8.0, BENCH))
        if kind == "decline":
            p = lie(g, 2.4, 24)
            eq, o, along, down = board(p, m, -1.0 * k, 9.6 * k)
            top = o + along * 9.3 * k
            eq += [post(o + along * 9.0 * k + down * 0.8, m.F, 0.24), post(o - along * 0.4 * k + down * 0.8, m.F),
                   ("cyl", v3(0, o[1] - 0.4, m.F + 0.17), v3(0, top[1], m.F + 0.17), 0.17, "shade"),
                   ("cyl", top - down * 0.1 - 2.0 * X, top - down * 0.1 + 2.0 * X, 0.14)]
            hip_curl(p, 26 * t)
            for s, sx in SIDES:
                th = unit(v3(0, -math.cos(deg(lerp(2, 128, t))), math.sin(deg(lerp(2, 128, t)))))
                p.leg_dirs(s, th + v3(sx * 0.05, 0, 0), unit(lerp(v3(0, -1, 0.02), v3(0, -0.95, -0.3), t)))
                p.arm(s, top - down * 0.1 + v3(sx * 1.3, 0, 0) - 0.35 * along, v3(sx * 1, 0, 0) - down * 0.6)
            close_hands(p)
            return p.skin(), eq
        if kind == "smith":
            L = F.Lying(g, feet="none"); p = L.p; eq = list(L.bench)
            hip_curl(p, 24 * t)
            h = p.hipc()
            for s, sx in SIDES:
                p.leg_dirs(s, (sx * 0.08, -0.1, 1), (0, -0.04, 1))
                p.foot(s, (0, 1, 0.12))
                p.arm(s, (sx * 1.55, h[1] + 3.6 * k, m.F + BENCH - 0.35), (sx * 1, 0.2, 0.4))
            close_hands(p, "handle")
            an = 0.5 * (p.J("foot.L") + p.J("foot.R"))
            return p.skin(), eq + F.smith(m, v3(0, an[1] - 0.45, an[2] + m.ankle + 0.25))
        if kind == "bench":
            L = F.Lying(g, feet="none"); p = L.p; eq = list(L.bench)
        else:
            p = lie(g, 0.0)
        if kind in ("floor", "bench"):
            a = deg(lerp(5, 112, t))
            for s, sx in SIDES:
                p.leg_dirs(s, (sx * 0.04, -math.cos(a), math.sin(a)), unit(lerp(v3(0, -math.cos(a), math.sin(a)), v3(0, -1, 0.02), min(1.0, 2.5 * t))))
                if kind == "floor":
                    p.arm_dirs(s, (sx * 0.4, -1, -0.1), (sx * 0.3, -1, -0.08))
                else:
                    p.arm_dirs(s, (sx * 0.35, -1, -0.15), (sx * 0.1, -1, -0.25))
        elif kind == "cocoon":
            hip_curl(p, 18 * t)
            F.curl_spine(p, 44 * t)
            a = deg(lerp(3, 124, t))
            sp = p.R["spine01"]
            b = deg(lerp(4, 112, t))
            for s, sx in SIDES:
                p.leg_dirs(s, (sx * 0.04, -math.cos(a), math.sin(a)), unit(lerp(v3(0, -math.cos(a), math.sin(a)), v3(0, -0.95, -0.25), min(1.0, 2.0 * t))))
                d = sp @ v3(sx * 0.14, -math.sin(b), math.cos(b))
                p.arm_dirs(s, d, d)
        elif kind == "jackknife":
            p.apply("spine05", rx(34 * t), p.hipc())
            F.curl_spine(p, 22 * t)
            a = deg(lerp(1, 44, t))
            gam = deg(lerp(2, 136, t))
            for s, sx in SIDES:
                d = v3(sx * 0.04, -math.cos(a), math.sin(a))
                p.leg_dirs(s, d, d)
                e = v3(sx * 0.1, math.cos(gam), math.sin(gam))
                p.arm_dirs(s, e, e)
        elif kind == "bottoms-up":
            u, w = min(1.0, 2 * t), max(0.0, 2 * t - 1)
            hip_curl(p, 26 * w)
            a = deg(lerp(lerp(2, 104, u), 90, w))
            lowd = unit(lerp(v3(0, -1, 0.03), v3(0, -0.95, -0.3), u))
            for s, sx in SIDES:
                p.leg_dirs(s, (sx * 0.04, -math.cos(a), math.sin(a)), unit(lerp(lowd, v3(0, 0.0, 1), w)))
            arms_at_sides_lying(p)
        elif kind == "cable":
            hip_curl(p, 24 * t)
            a = deg(lerp(86, 126, t))
            for s, sx in SIDES:
                p.leg_dirs(s, (sx * 0.04, -math.cos(a), math.sin(a)), unit(v3(0, -1, lerp(0.0, 0.3, t))))
            F.hands_behind_head(p, m)
            an = 0.5 * (p.J("foot.L") + p.J("foot.R"))
            hy = p.hipc()[1]
            anchor = v3(0, hy - m.leg - 4.0, m.F + 0.9)
            eq += [("cyl", anchor, an + v3(0, -0.3, 0), 0.05), ("cyl", an + v3(-1.5, 0, 0), an + v3(1.5, 0, 0), 0.5)]
            eq += F.column(m, 0, anchor[1] - 0.8, 12.0)
        else:
            raise ValueError(kind)
        return p.skin(), eq
    return fn


# ---------------------------------------------------------------- hanging
def hanging(kind="pike"):
    """From a bar. pike: knees bent at hip height, then straight legs go up to the bar.
    gorilla: a chin-up with the knees crunching to the chest. alternate: one knee up, then the other.
    chair: forearms on the pads of a vertical leg-raise station, straight legs rise to level."""
    def fn(g, t):
        m = measures(g); k = m.k
        deg = math.radians
        p = Pose(g)
        S0 = m.sh
        hb = S0[2] + m.arm * 0.97 + 0.8
        bar = v3(0, S0[1] - 0.1, hb)
        if kind == "chair":
            p.move((0, 0, 2.6))
            a = deg(lerp(3, 90, t))
            eq = F.back_pad(p, m, 6.0)
            for s, sx in SIDES:
                p.leg_dirs(s, (sx * 0.04, -math.sin(a), -math.cos(a)), (0, -math.sin(a), -math.cos(a)))
                W, palm = p.arm_dirs(s, (sx * 0.22, 0.12, -1), (sx * 0.02, -1, 0.04))
                E = p.J("lowerarm01" + s)
                mid = 0.5 * (E + W) + v3(0, 0, -0.62)
                eq += [("box", mid, (1.3, 3.0, 0.5), "base"),
                       ("cyl", palm + v3(0, 0, -0.9), palm + v3(0, 0, 0.7), 0.13),
                       ("cyl", mid + v3(0, -1.6, 0), v3(mid[0], m.back + 0.6, mid[2]), 0.16, "shade"),
                       ("cyl", v3(mid[0], m.back + 0.6, mid[2] + 6.5), v3(mid[0], m.back + 0.6, m.F), 0.2, "shade"),
                       ("cyl", v3(mid[0], m.back + 0.6, m.F + 0.17), v3(mid[0], -3.0, m.F + 0.17), 0.17, "shade")]
            close_hands(p, "handle", Z)
            top = p.J("lowerarm01.L")[2] - 0.62 + 6.5
            eq.append(("cyl", v3(-3.2, m.back + 0.6, top), v3(3.2, m.back + 0.6, top), 0.2, "shade"))
            return p.skin(), eq
        grip = 0.9
        if kind == "pike":
            p.all(rx(-26 * t), bar)
            hip_curl(p, 42 * t)
            h = p.hipc()
            end = unit(bar + v3(0, -0.9, -0.2) - h)
            a1 = math.atan2(-end[1], -end[2]) % (2 * math.pi)
            a = lerp(deg(90), a1, t); b = lerp(0.0, a1, t)
            for s, sx in SIDES:
                p.leg_dirs(s, (sx * 0.04, -math.sin(a), -math.cos(a)), (0, -math.sin(b), -math.cos(b)))
                p.foot(s, unit(v3(0, -math.sin(b), -math.cos(b)) + rx(-90) @ v3(0, -math.sin(b), -math.cos(b)) * 0.3))
        elif kind == "gorilla":
            grip = 0.35
            up = (m.arm * 0.97 - 1.25 * k) * t
            p.all(rx(-8 * t), p.hipc())
            p.move((0, 0, up))
            hip_curl(p, 30 * t)
            a = deg(lerp(4, 118, t))
            for s, sx in SIDES:
                p.leg_dirs(s, (sx * 0.05, -math.sin(a), -math.cos(a)), unit(lerp(v3(0, 1, -0.05), v3(0, 0.25, -1), t)))
        elif kind == "alternate":
            for s, sx in SIDES:
                u = max(0.0, 1 - 2 * abs(t - (0.5 if s == ".L" else 1.0)))
                a = deg(lerp(2, 112, u))
                p.leg_dirs(s, (sx * 0.05, -math.sin(a), -math.cos(a)), unit(lerp(v3(0, 0, -1), v3(0, 0.2, -1), u)))
        else:
            raise ValueError(kind)
        for s, sx in SIDES:
            p.arm(s, (sx * (m.sh[0] + grip * k), bar[1], hb - 0.8), (sx * 1.0, 0.35 if kind != "gorilla" else -0.8, -0.6))
        close_hands(p)
        return p.skin(), kit.pullup_bar(bar)
    return fn


# ---------------------------------------------------------------- face down on hands or forearms
def prone_fold(g, fold, anchor, r, feet=0.0, toe_y=None):
    """Face down with the toes `feet` above the floor and the hips folded by `fold` degrees, turned about the toes
    until the shoulders are r away from the anchor point (y, z): a hand or elbow that stays where it is."""
    m = measures(g)
    p = Pose(g)
    p.all(rx(90), np.zeros(3))
    if fold:
        hip_curl(p, fold)
    T = p.point("foot.L", at="tail"); T[0] = 0
    ty = T[1] if toe_y is None else toe_y
    p.move((0, ty - T[1], m.F + feet + 0.4 - T[2])); T[1] = ty; T[2] = m.F + feet + 0.4
    S = p.J("upperarm01.L")
    d = math.hypot(S[1] - T[1], S[2] - T[2])
    ey, ez = anchor[0] - T[1], anchor[1] - T[2]
    D = math.hypot(ey, ez)
    D = min(D, d + r - 1e-3)
    aa = (d * d - r * r + D * D) / (2 * D)
    hh = math.sqrt(max(d * d - aa * aa, 0.0))
    ux, uz = ey / D, ez / D
    cands = [(aa * ux - hh * uz * sg, aa * uz + hh * ux * sg) for sg in (1, -1)]
    sy, sz = max(cands, key=lambda q: q[1])
    cur = math.atan2(S[2] - T[2], -(S[1] - T[1])); tgt = math.atan2(sz, -sy)
    p.all(rx(math.degrees(cur - tgt)), T)
    return p


def straight_prone(g, sh, feet=0.0, fold=0.0):
    """Face down, toes on the floor (or `feet` above it), shoulders `sh` above the floor."""
    m = measures(g)
    p = Pose(g)
    p.all(rx(90), np.zeros(3))
    if fold:
        hip_curl(p, fold)
    T = p.point("foot.L", at="tail"); T[0] = 0
    S = p.J("upperarm01.L")
    d = math.hypot(S[1] - T[1], S[2] - T[2])
    cur = math.atan2(S[2] - T[2], -(S[1] - T[1]))
    tgt = math.asin(max(-0.95, min(0.95, (sh - feet - 0.4) / d)))
    p.all(rx(math.degrees(cur - tgt)), T)
    p.move((0, 0, m.F + feet + 0.4 - T[2]))
    return p


def hands_down(p, m, width=0.6, z=0.5, y=None):
    for s, sx in SIDES:
        S = p.J("upperarm01" + s)
        p.arm(s, (sx * (m.sh[0] + width * m.k), (S[1] - 0.4 * m.k) if y is None else y, m.F + z), (sx * 1, 0.8, 0.25))
        p.hand(s, (sx * 0.1, -1, -0.12))


def pike_plank():
    """On the forearms: the hips go from a straight plank up to a high bridge."""
    def fn(g, t):
        m = measures(g); k = m.k
        p0 = straight_prone(g, m.upper + 0.7)
        E = p0.J("upperarm01.L")
        ez = m.F + 0.7
        toe = p0.point("foot.L", at="tail")
        p = prone_fold(g, 62 * t, (E[1], ez), m.upper, toe_y=toe[1]) if t > 0 else p0
        p.neck(lerp(-20, 12, t))
        for s, sx in SIDES:
            p.arm(s, (sx * (m.sh[0] - 0.1), E[1] - m.fore, m.F + 0.5), (sx * 0.1, 1, -0.6))
        return p.skin(), []
    return fn


def rollout(kind="wheel"):
    """wheel: kneeling, an ab wheel rolls out until the body is long and low. barbell: the same with a barbell.
    bench: kneeling on a bench, the barbell on the floor. pike: from a push-up position on the barbell, the hips
    go up and the bar rolls in toward the feet, arms upright."""
    def fn(g, t):
        m = measures(g); k = m.k
        r = {"wheel": 0.9, "barbell": 1.25, "pike": 1.25, "bench": PLATE}[kind]
        zb = m.F + r
        eq = []
        if kind == "pike":
            p = straight_prone(g, r + g.reach + m.arm * 0.985, fold=74 * t)
            p.neck(lerp(-20, 14, t))
            palms = []
            for s, sx in SIDES:
                S = p.J("upperarm01" + s)
                palms.append(reach_to(p, s, (sx * (m.sh[0] + 0.5 * k), S[1], zb), (sx * 1, 0.4, 0.2)))
            close_hands(p)
            return p.skin(), kit.barbell(bar_centre(palms), plates=r)
        knee_z = m.F + 0.62 + (BENCH if kind == "bench" else 0.0)

        def pose(alpha, beta):
            p = Pose(g)
            p.all(rx(beta), p.hipc())
            a = math.radians(alpha)
            for s, sx in SIDES:
                p.leg_dirs(s, (sx * 0.03, math.cos(a), -math.sin(a)), (0, 1, -0.07))
                p.foot(s, (0, 1, -0.3))
            K = p.J("lowerleg01.L")
            p.move((0, -K[1], knee_z - K[2]))
            return p

        full = (r + g.reach + m.arm * 0.985)
        lo, hi = 20.0, 150.0                       # the lean at which straight arms hang exactly onto the bar
        for _ in range(30):
            mid = 0.5 * (lo + hi)
            if pose(84, mid).J("upperarm01.L")[2] - m.F > full:
                lo = mid
            else:
                hi = mid
        b0 = 0.5 * (lo + hi)
        a1, b1 = (34.0, 108.0) if kind == "bench" else (36.0, 97.0)
        p = pose(lerp(84, a1, t), lerp(b0, b1, t))
        p.neck(-24)
        palms = []
        half = 1.25 if kind == "wheel" else m.sh[0] + 0.3 * k
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            L = g.reach + m.arm * 0.985
            dz = min(L, S[2] - zb)
            palms.append(reach_to(p, s, (sx * half, S[1] - math.sqrt(max(L * L - dz * dz, 0.0)), zb), (sx * 0.6, 0.2, 1)))
        close_hands(p)
        c = bar_centre(palms)
        if kind == "wheel":
            eq += kit.plate(c, X, r=r, w=0.4) + [("cyl", c - 2.0 * X, c + 2.0 * X, 0.13)]
        else:
            eq += kit.barbell(c, plates=r)
        if kind == "bench":
            eq += [("box", (0, 1.2, m.F + BENCH / 2), (3.0, 7.5, BENCH))]
        return p.skin(), eq
    return fn


def knee_tuck(kind="ball"):
    """On the hands, feet raised, knees pull in under the body. ball: shins on an exercise ball that rolls in.
    straps: feet in two hanging straps."""
    def fn(g, t):
        m = measures(g); k = m.k
        r = 2.7 * k
        feet = (2 * r + 0.55) if kind == "ball" else 3.2
        sh = m.arm * 0.96 + 0.5
        p = straight_prone(g, sh, feet=feet - 0.4)
        A0 = 0.5 * (p.J("foot.L") + p.J("foot.R"))
        S = p.J("upperarm01.L")
        # hips rise a little as the knees come in: turn the body about the shoulders
        Sp = v3(0, S[1], S[2])
        p.all(rx((26 if kind == "ball" else 12) * t), Sp)
        F.curl_spine(p, 26 * t)
        h = p.hipc()
        pull = (3.7 if kind == "ball" else 4.7) * k * t
        ank = []
        for s, sx in SIDES:
            a0 = v3(sx * 1.0 * k, A0[1], A0[2])
            tgt = a0 + v3(0, -pull, 0.25 * t)
            ank.append(p.leg(s, tgt, (sx * 0.1, -1, -0.6) if kind == "ball" else (sx * 0.1, -0.5, -1), flat=False))
            if t > 0.02:
                p.foot(s, unit(lerp(v3(0, 0.3, -1), v3(0, 1, -0.3), t)))
        p.neck(-18)
        hands_down(p, m, y=S[1] - 0.4 * k)
        eq = []
        a = 0.5 * (ank[0] + ank[1])
        if kind == "ball":
            kn = 0.5 * (p.J("lowerleg01.L") + p.J("lowerleg01.R"))
            q = lerp(lerp(kn, a, 0.55), a + v3(0, -0.5, 0), t)
            eq += kit.ball((0, q[1], m.F + r), r)
        else:
            top = v3(0, A0[1] - 2.3 * k, m.F + 21.0)
            for s, sx in SIDES:
                q = p.J("foot" + s)
                loop = q + v3(0, -0.2, -0.9)
                eq += [("cyl", top + v3(sx * 0.5, 0, 0), q + v3(sx * 0.1, 0.0, 0.9), 0.07),
                       ("cyl", q + v3(sx * 0.1, 0, 0.9), loop + v3(-0.5, 0, 0), 0.07),
                       ("cyl", q + v3(sx * 0.1, 0, 0.9), loop + v3(0.5, 0, 0), 0.07),
                       ("cyl", loop + v3(-0.55, 0, 0), loop + v3(0.55, 0, 0), 0.13)]
            eq += [("cyl", top + v3(-2.5, 0, 0), top + v3(2.5, 0, 0), 0.18)]
        return p.skin(), eq
    return fn


def spider_crawl():
    """Held low in a push-up, one knee swings out and forward to the elbow."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = straight_prone(g, 2.3 * k)
        p.neck(-24)
        hands_down(p, m, width=0.9)
        if t > 0.02:
            H = p.J("upperleg01.L"); rest = p.J("foot.L")
            tgt = lerp(rest, v3(H[0] + 2.2 * k, H[1] - 0.9 * k, m.F + 0.95), t)
            p.leg(".L", tgt, unit(lerp(v3(0.2, 0, -1), v3(1, -0.7, 0.2), t)), flat=False)
            p.foot(".L", unit(lerp(v3(0, 0.1, -1), v3(0.6, 0.8, -0.25), t)))
        return p.skin(), []
    return fn


def fallout():
    """Leaning on two straps with straight arms; the arms open overhead as the body falls forward in one line."""
    def fn(g, t):
        m = measures(g); k = m.k

        def pose(tt):
            p = Pose(g)
            toe = p.point("foot.L", at="tail"); toe[0] = 0; toe[2] = m.F
            lean = lerp(24, 54, tt)
            p.all(rx(lean), toe)
            for s, sx in SIDES:
                p.foot(s, (0, -1, -0.12))
            R = rx(lean)
            b = math.radians(lerp(72, 168, tt))               # arm angle from "down along the body", toward the front
            d = R @ v3(0, -math.sin(b), -math.cos(b))
            palms = []
            for s, sx in SIDES:
                dd = unit(d + v3(sx * 0.07, 0, 0))
                palms.append(p.arm_dirs(s, dd, dd)[1])
            p.neck(-10)
            return p, palms

        (_, h0), (_, h1) = pose(0.0), pose(1.0)
        a0, a1 = 0.5 * (h0[0] + h0[1]), 0.5 * (h1[0] + h1[1])
        za = m.F + 22.0                                        # an anchor the same distance from both ends of the swing
        ya = ((a1[1] ** 2 - a0[1] ** 2) + (a1[2] - za) ** 2 - (a0[2] - za) ** 2) / (2 * (a1[1] - a0[1]))
        p, palms = pose(t)
        close_hands(p, "handle")
        eq = [("cyl", v3(-2.6, ya, za), v3(2.6, ya, za), 0.18)]
        for (s, sx), q in zip(SIDES, palms):
            eq += [("cyl", v3(sx * 0.6, ya, za), q, 0.06), ("cyl", q - 0.6 * X, q + 0.6 * X, 0.13)]
        return p.skin(), eq
    return fn


# ---------------------------------------------------------------- on the side
def side_lying(g):
    """On the left side, head toward +x, facing -y."""
    p = Pose(g)
    p.all(ry(90), np.zeros(3))
    return p


def side_crunch(kind="crunch"):
    """Lying on the side, top hand behind the head. crunch: the trunk lifts sideways. jackknife: the top leg lifts
    as well, to meet the elbow."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = side_lying(g)
        if kind == "crunch":
            for s, sx in SIDES:
                p.leg_dirs(s, (-1, -0.42, 0), (-1, 0.36, 0))
        else:
            a = math.radians(48 * t)
            p.leg_dirs(".R", (-math.cos(a), -0.05, math.sin(a)), (-math.cos(a), 0.0, math.sin(a)))
            p.leg_dirs(".L", (-1, -0.12, 0), (-1, 0.1, 0))
        floor_it(p, m)
        side_flex(p, -(34 if kind == "crunch" else 38) * t)
        p.arm(".R", p.point("head", (-0.95 * k, 0.5, 0.5 * k)), (0.2, 0.3, 1))
        if kind == "crunch":
            p.arm(".L", p.point("spine03", (-0.9 * k, -m.chest - 0.15, 0.2 * k)), (0.2, -1, -0.5))
        else:
            S = p.J("upperarm01.L")
            p.arm(".L", (S[0] - 1.6 * k, S[1] - 3.2 * k, m.F + 0.4), (0.3, -0.4, -1))
        return p.skin(), []
    return fn


def side_plank():
    """Body in one line on its side, propped on a forearm and the edge of the feet."""
    def fn(g, t):
        m = measures(g); k = m.k
        piv = g.head("foot.L") + v3(0.4, 0, -m.ankle)
        want = m.upper + 0.75

        def pose(th):
            p = Pose(g)
            p.all(ry(th), piv)
            return p
        lo, hi = 20.0, 89.0
        for _ in range(30):
            mid = 0.5 * (lo + hi)
            if pose(mid).J("upperarm01.L")[2] - m.F > want:
                lo = mid
            else:
                hi = mid
        p = pose(0.5 * (lo + hi))
        S = p.J("upperarm01.L")
        p.arm(".L", (S[0] - 0.1, S[1] - m.fore, m.F + 0.45), (0.3, 0.3, -1))
        p.hand(".L", (0, -1, -0.1))
        Hh = p.J("upperleg01.R")
        up = p.R["root"] @ v3(-1, 0, 0)
        p.arm(".R", Hh + up * 1.0 * k + p.R["root"] @ v3(0, -0.2, 0.9 * k), up + v3(0, 0.6, 0))
        return p.skin(), []
    return fn


def ball_side_bend():
    """Sideways over an exercise ball, feet on the floor, a plate held at the head: the trunk bends up sideways."""
    def fn(g, t):
        m = measures(g); k = m.k
        th = 56.0
        piv = g.head("foot.L") + v3(0.4, 0, -m.ankle)
        p = Pose(g)
        p.all(ry(th), piv)
        # feet split front and back on the floor
        fl = p.J("foot.L"); fr = p.J("foot.R")
        p.leg(".L", fl + v3(0, -1.5 * k, 0.1), (0.2, -1, 0.3), flat=False)
        p.leg(".R", v3(fl[0] + 0.3, fl[1] + 1.6 * k, fl[2] + 0.1), (0.2, -0.6, 1), flat=False)
        for s, _ in SIDES:
            p.foot(s, (-0.2, -1, -0.15))
        n = p.R["root"] @ X
        Q = p.point("upperleg01.L", (1.05 * k, 0, 0.9 * k))
        r = (Q[2] - m.F) / (1 - n[2])
        ball = Q + n * r
        side_flex(p, lerp(24, -26, t), bones=("spine04", "spine03", "spine02"))
        hd = p.R["head"]
        c = p.point("head", (-1.25 * k, 0.1, 0.75 * k))
        p.arm(".R", c + hd @ v3(-0.35, 0.1, 0.5), hd @ v3(-0.6, 0.5, 1))
        p.arm(".L", p.point("spine03", (-0.6 * k, -m.chest - 0.1, 0.2)), (0.3, -1, -0.4))
        eq = kit.ball(ball, r) + kit.plate(c, hd @ X, r=1.35, w=0.4)
        return p.skin(), eq
    return fn


# ---------------------------------------------------------------- standing and seated
def bar_bend(kind="side"):
    """A bar across the shoulders. side: standing, bending to one side then the other. twist: seated, turning."""
    def fn(g, t):
        m = measures(g); k = m.k
        u = lerp(-1, 1, t)
        if kind == "side":
            p = stand(g, stance=0.5 * k)
            side_flex(p, 26 * u)
            eq = []
            plates = 1.7
        else:
            p = sit(g, spread=0.6)
            eq = seat(p, m, "bench")
            twist(p, 16 * u, "spine05"); twist(p, 30 * u, "spine03")
            plates = 1.7
        eq = eq + bar_on_back(p, m, plates)
        return p.skin(), eq
    return fn


def cable_side_bend():
    """Side on to a high pulley, the handle held by the shoulder: the trunk crunches sideways toward the pulley."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = stand(g, stance=0.3 * k)
        side_flex(p, lerp(-6, 30, t))
        sp = p.R["spine01"]
        S = p.J("upperarm01.L")
        W, palm = p.arm(".L", S + sp @ v3(0.55 * k, -0.7 * k, 0.25 * k), sp @ v3(0.5, 0.2, -1))
        p.grip(".L", "handle")
        p.arm(".R", p.J("upperleg01.R") + v3(-1.0 * k, -0.2, 1.1 * k), (-1, 0.5, 0))
        anchor = v3(8.6, palm[1], m.F + 19.5)
        return p.skin(), kit.cable(anchor, palm) + F.column(m, 9.4, anchor[1], 20.5)
    return fn


def chop(kind="high"):
    """Both hands on one handle, straight arms. high: from a high pulley at one side down across to the far knee.
    low: from a low pulley up across to overhead on the far side."""
    def fn(g, t):
        m = measures(g); k = m.k
        if kind == "high":
            tw, dep, lean = lerp(42, -48, t), lerp(0.2, 1.7, t) * k, lerp(0, 16, t)
        else:
            tw, dep, lean = lerp(46, -40, t), lerp(2.3, 0.0, t) * k, lerp(20, 0, t)
        p = stand(g, lean, dep, 0.55 * dep, 1.0 * k, knees=0.55, neck=0)
        twist(p, tw * 0.35, "spine05"); twist(p, tw * 0.65, "spine03")
        sm = sh_mid(p)
        h = p.hipc()
        if kind == "high":
            H0 = sm + v3(4.3 * k, -1.6 * k, 3.6 * k)
            H1 = v3(-3.6 * k, h[1] - 2.6 * k, m.F + m.shank + m.ankle + 0.4)
            anchor = v3(9.4, h[1] - 0.8, m.F + 19.5)
        else:
            H0 = v3(3.9 * k, h[1] - 2.4 * k, m.F + m.shank + 0.2)
            H1 = sm + v3(-3.9 * k, -1.6 * k, 4.2 * k)
            anchor = v3(9.4, h[1] - 0.8, m.F + 0.9)
        H = lerp(H0, H1, t) + v3(0, -2.2 * k * math.sin(math.pi * t), 0)
        Rt = p.R["spine01"]
        palms = []
        for s, sx in SIDES:
            palms.append(reach_to(p, s, H + Rt @ v3(sx * 0.3, 0, 0), Rt @ v3(sx * 1, 0.2, -0.6)))
        close_hands(p, "handle")
        c = 0.5 * (palms[0] + palms[1])
        return p.skin(), kit.cable(anchor, c) + F.column(m, 10.2, anchor[1], 20.5)
    return fn


def pallof_rotation():
    """Side on to a chest-high cable: hands press out from the chest, then the straight arms turn away from it."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = stand(g, 4, 0.5 * k, 0.3 * k, 0.6 * k, neck=0)
        u, w = min(1.0, 2 * t), max(0.0, 2 * t - 1)
        tw = 50 * w
        twist(p, tw * 0.3, "spine05"); twist(p, tw * 0.7, "spine03")
        Rt = p.R["spine01"]
        sm = sh_mid(p)
        palms = []
        for s, sx in SIDES:
            tgt = sm + Rt @ v3(sx * 0.25, -lerp(1.5 * k, m.arm * 0.93, u) + 0.2, -1.3 * k)
            palms.append(p.arm(s, tgt, Rt @ v3(sx * 1, 0.3, -0.7))[1])
        close_hands(p, "handle")
        c = 0.5 * (palms[0] + palms[1])
        anchor = v3(-9.0, p.hipc()[1] - 1.2 * k, c[2])
        return p.skin(), kit.cable(anchor, c) + F.column(m, -9.8, anchor[1], 19.0)
    return fn


def standing_cable_crunch():
    """Back to a high pulley, the rope held over the shoulders at the chest: the trunk curls down."""
    def fn(g, t):
        m = measures(g); k = m.k
        lean = lerp(2, 34, t)
        p = stand(g, lean, 0.3 * k, lerp(0, 1.3, t) * k, 0.4 * k, neck=0)
        F.curl_spine(p, lerp(0, 52, t))
        sp = p.R["spine01"]
        anchor = v3(0, p.hipc()[1] + 5.4, m.F + 19.5)
        eq = F.column(m, 0, anchor[1] + 0.8, 20.5)
        back = p.point("neck01", (0, 1.5 * k, 0.2))
        eq.append(("cyl", anchor, back, 0.05))
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            W, palm = p.arm(s, p.point("spine01", (sx * 0.95 * k, -m.chest - 0.15, -1.0 * k), at="tail"), sp @ v3(sx * 1, 0.5, -0.9))
            over = S + sp @ v3(-sx * 0.95 * k, -0.1, 1.05 * k)
            eq += [("cyl", back, over, 0.1), ("cyl", over, palm, 0.1)]
        close_hands(p, "handle")
        return p.skin(), eq
    return fn


def kneeling_cable_twist_crunch():
    """Kneeling under a high pulley, rope at the ears: crunch down turning one elbow to the opposite knee."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = Pose(g)
        for s, sx in SIDES:
            p.leg_dirs(s, (sx * 0.05, -0.12, -1), (0, 1, -0.05))
            p.foot(s, (0, 0.6, -0.8))
        p.move((0, 0, m.F + 0.6 - p.J("lowerleg01.L")[2]))
        p.apply("spine05", rx(lerp(8, 32, t)), p.hipc())
        anchor = v3(0, p.hipc()[1] - 3.5, m.F + 19.0)
        F.curl_spine(p, lerp(4, 60, t))
        twist(p, 40 * t)
        palms = []
        for s, sx in SIDES:
            palms.append(p.arm(s, p.point("head", (sx * 1.0 * k, -0.6, 0.4 * k)), p.R["spine01"] @ v3(sx * 1, 0.2, -0.8))[1])
        close_hands(p, "handle")
        c = 0.5 * (palms[0] + palms[1])
        eq = [("cyl", anchor, c, 0.05)] + [("cyl", c, q, 0.11) for q in palms] + F.column(m, 0, anchor[1] - 0.8, 20.0)
        return p.skin(), eq
    return fn


def landmine_twist():
    """The free end of an anchored bar held out in front with straight arms, swung down to one hip then the other."""
    def fn(g, t):
        m = measures(g); k = m.k
        u = lerp(-1, 1, t)
        p = stand(g, 2, 0.6 * k, 0.2 * k, 1.3 * k, knees=0.6, neck=0)
        tw = 46 * u
        twist(p, tw * 0.4, "spine05"); twist(p, tw * 0.6, "spine03")
        sm = sh_mid(p)
        h = p.hipc()
        Lb = 16.0 * k
        A = v3(0, 0, m.F + 0.3)
        z0 = m.sh[2] - 0.4 * k                                # hands at the top of the arc
        e0 = math.asin((z0 - A[2]) / Lb)
        A[1] = (m.sh[1] - m.arm * 0.9) - Lb * math.cos(e0)
        z1 = h[2] + 0.6 * k
        e1 = math.asin((z1 - A[2]) / Lb)
        az1 = math.asin(min(0.9, 4.3 * k / (Lb * math.cos(e1))))
        e = e0 + (e1 - e0) * u * u; az = az1 * u
        H = A + Lb * v3(math.cos(e) * math.sin(az), math.cos(e) * math.cos(az), math.sin(e))
        bd = unit(H - A)
        Rt = p.R["spine01"]
        for s, sx in SIDES:
            reach_to(p, s, H - bd * (0.35 + 0.5 * sx), Rt @ v3(sx * 1, 0.2, -0.6))
        close_hands(p, "bar", bd)
        eq = [("cyl", A, H + bd * 0.5, 0.14), ("box", A + v3(0, -0.3, -0.05), (1.6, 1.6, 0.5), "shade")]
        eq += kit.plate(H - bd * 2.3, bd, r=1.6) + [("cyl", H - bd * 2.0, H - bd * 1.7, 0.36, "shade")]
        return p.skin(), eq
    return fn


def spell_caster():
    """A dumbbell in each hand, straight arms: both swing from beside one hip across to beside the other."""
    def fn(g, t):
        m = measures(g); k = m.k
        u = lerp(-1, 1, t)
        p = stand(g, 3, 0.4 * k, 0.1 * k, 1.1 * k, knees=0.55, neck=0)
        tw = 58 * u
        twist(p, tw * 0.4, "spine05"); twist(p, tw * 0.6, "spine03")
        Rt = p.R["spine01"]
        b = math.radians(lerp(58, 24, u * u))                 # arms higher in front, lower by the hip
        eq = []
        for s, sx in SIDES:
            d = Rt @ v3(sx * 0.02 + 0.28 * u, -math.sin(b), -math.cos(b))
            W, palm = p.arm_dirs(s, d, d)
            eq += kit.dumbbell(palm, Rt @ X)
        close_hands(p, "handle", Rt @ X)
        return p.skin(), eq
    return fn


def plate_twist():
    """Sitting leaned back on the floor, feet off it and crossed, a plate swung down to the floor on each side."""
    def fn(g, t):
        m = measures(g); k = m.k
        u = lerp(-1, 1, t)
        p = Pose(g)
        p.apply("spine05", rx(-40), p.hipc())
        p.move((0, 0, m.F + 0.95 * k - p.hipc()[2]))
        h = p.hipc()
        for s, sx in SIDES:
            p.leg_dirs(s, (sx * 0.12, -1, 0.62), (-sx * 0.14, -1, 0.1 + 0.07 * sx))
        tw = 46 * u
        twist(p, tw)
        Rt = p.R["spine01"]
        c = v3(4.1 * k * u, h[1] - lerp(4.2, 0.9, u * u) * k, m.F + lerp(4.3, 1.5, u * u))
        ax = unit(Rt @ v3(0, 1, 0) * v3(1, 1, 0))
        side = unit(np.cross(ax, Z))
        for s, sx in SIDES:
            p.arm(s, c + side * (-sx * 1.3) + v3(0, 0, 0.3), Rt @ v3(sx * 1, 0.3, -0.6))
        p.neck(26)
        return p.skin(), kit.plate(c, ax, r=1.5)
    return fn


def ball_cable_twist():
    """Shoulders on an exercise ball, hips held up, straight arms over the chest holding a cable from one side:
    the trunk turns away from the pulley."""
    def fn(g, t):
        m = measures(g); k = m.k
        r = 2.75 * k
        p = lie(g, 2 * r - 0.25)
        hy = p.hipc()[1]
        for s, sx in SIDES:
            p.leg(s, (sx * 1.7 * k, hy - m.thigh * 0.97, m.F + m.ankle), (sx * 0.2, -0.2, 1))
        sy = p.J("upperarm01.L")[1]
        tw = lerp(-8, 62, t)
        twist(p, tw * 0.35, "spine05"); twist(p, tw * 0.65, "spine03")
        Rt = p.R["spine01"]
        sm = sh_mid(p)
        palms = []
        for s, sx in SIDES:
            palms.append(p.arm(s, sm + Rt @ v3(sx * 0.25, -m.arm * 0.95, -0.5 * k), Rt @ v3(sx * 1, 0, -0.5))[1])
        close_hands(p, "handle")
        c = 0.5 * (palms[0] + palms[1])
        anchor = v3(-9.0, sy - 0.5 * k, sm[2] + m.arm * 0.8)
        eq = kit.ball((0, sy + 0.2 * k, m.F + r), r) + kit.cable(anchor, c) + F.column(m, -9.8, anchor[1], 19.0)
        return p.skin(), eq
    return fn


def ab_machine():
    """Seated crunch machine: elbows on pads, hands on the top handles, feet under a roller; chest and knees close."""
    def fn(g, t):
        m = measures(g); k = m.k
        top = 5.2
        p = sit(g, top, recline=10)
        h = p.hipc()
        eq = [("box", (0, h[1] - 0.6 * k, m.F + top / 2), (3.4, 4.4, top))] + F.back_pad(p, m, 3.2, 3.0)
        F.curl_spine(p, 50 * t)
        a = math.radians(lerp(-4, 22, t))
        for s, sx in SIDES:
            p.leg_dirs(s, (sx * 0.1, -math.cos(a), math.sin(a)), (0, lerp(0.12, 0.3, t), -1))
        an = 0.5 * (p.J("foot.L") + p.J("foot.R"))
        roll = an + v3(0, -0.8, 0.35)
        eq += [("cyl", roll - 2.0 * X, roll + 2.0 * X, 0.45), ("cyl", roll, v3(0, h[1] - 1.9 * k, m.F + top - 0.8), 0.14, "shade")]
        sp = p.R["spine01"]
        piv = v3(0, h[1] + 2.9, m.F + top + 6.0 * k)
        for s, sx in SIDES:
            u = sp @ v3(sx * 0.12, -1, 0.1)
            f = sp @ v3(-sx * 0.08, -0.12, 1)
            W, palm = p.arm_dirs(s, u, f)
            E = p.J("lowerarm01" + s); S = p.J("upperarm01" + s)
            eq += [("box", 0.5 * (S + E) + sp @ v3(0, 0, -0.6), (1.2, 0.5, 2.2), sp @ rx(90), "base"),
                   ("cyl", palm - 0.6 * (sp @ X), palm + 0.6 * (sp @ X), 0.14),
                   ("cyl", palm + sx * 0.6 * (sp @ X), piv + v3(sx * 1.9, 0, 0), 0.12, "shade")]
        close_hands(p, "handle", sp @ X)
        eq += [("box", (0, h[1] + 3.3, m.F + 9.0), (1.3, 1.3, 18.0))]
        return p.skin(), eq
    return fn
