"""Movement families for the second round: legs. Same contract as families.py."""
import math
import numpy as np
from rig import Pose, SIDES, rx, ry, rz, unit, lerp
import kit
import families as F
from families import measures, close_hands, bar_centre, on_floor, shift, stand, lie, sit, seat, prone, BENCH, PLATE


def sd(deg):
    return math.sin(math.radians(deg))


def cd(deg):
    return math.cos(math.radians(deg))


def block(c, size):
    """A plain block that stays a block (a platform, a board)."""
    return [("box", np.asarray(c, float), np.asarray(size, float), "base")]


def post(m, x, y, h=16.0):
    """A plain upright to hold on to."""
    return [("box", (x, y, m.F + h / 2), (0.6, 0.6, h))]


def strap(a, b, r=0.09):
    return [("cyl", np.asarray(a, float), np.asarray(b, float), r)]


# ---------------------------------------------------------------- carrying a weight
def carry(p, m, g, load, reach=2.3):
    """Put a weight on a posed body and the hands where they hold it. Returns the equipment."""
    k = m.k
    sp = p.R["spine01"]
    eq = []
    if load in ("back", "smith"):
        c = p.point("spine01", (0, 1.0 * k, -0.55 * k), at="tail")
        for s, sx in SIDES:
            p.arm(s, c + sp @ np.array([sx * (m.sh[0] + 1.3 * k), -0.25, -0.75 * k]), (sx * 0.25, 0.5, -1))
        close_hands(p)
        eq = F.smith(m, c) if load == "smith" else kit.barbell(c)
    elif load == "dumbbells":
        eq = F.hold_dumbbells(p)
    elif load == "hips":
        F.hands_on_hips(p, m)
    elif load == "behind":                     # bar at arm's length behind the legs
        h = p.hipc()
        palms = []
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            y = h[1] + 1.9 * k
            dz = math.sqrt(max((m.arm * 0.97) ** 2 - (y - S[1]) ** 2, 1.0))
            palms.append(p.arm(s, (sx * (m.sh[0] + 0.7 * k), y, max(S[2] - dz, m.F + PLATE - 0.6)), (sx * 0.5, 1, 0.4))[1])
        close_hands(p)
        eq = kit.barbell(bar_centre(palms))
    elif load == "zercher":                    # bar in the crooks of the elbows
        for s, sx in SIDES:
            p.arm_dirs(s, sp @ np.array([sx * 0.25, -0.3, -1.0]), sp @ np.array([-sx * 0.62, -0.55, 0.7]))
        c = 0.5 * (p.J("lowerarm01.L") + p.J("lowerarm01.R")) + np.array([0, -0.3, 0.5])
        c[0] = 0
        eq = kit.barbell(c)
    elif load == "overhead":
        palms = []
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            palms.append(p.arm(s, S + np.array([sx * 2.1 * k, 0.5, m.arm * 0.9]), (sx * 1, 0.4, -0.3))[1])
        close_hands(p)
        eq = kit.barbell(bar_centre(palms))
    elif load == "kb-overhead":                # one bell locked out overhead, the other arm out for balance
        S = p.J("upperarm01.L")
        W, palm = p.arm(".L", S + np.array([0.3 * k, 0.4, m.arm * 0.95]), (1, 0.3, -0.2))
        p.grip(".L", "handle")
        eq = kit.kettlebell(palm, down=(0.75, 0.25, -0.6))
        p.arm_dirs(".R", (-1, -0.15, -0.35), (-1, -0.2, -0.25))
    elif load == "kb-rack":                    # a bell at each shoulder
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            W, palm = p.arm(s, S + sp @ np.array([sx * 0.15 * k, -1.25 * k, -0.45 * k]), (sx * 0.7, 0.2, -1))
            p.grip(s, "handle")
            eq += kit.kettlebell(palm, down=(sx * 0.85, 0.1, -0.5))
    elif load == "arms-forward":               # bar on the front of the shoulders, arms straight out under it
        c = p.point("spine01", (0, -1.25 * k, -0.42 * k), at="tail")
        for s, sx in SIDES:
            d = sp @ np.array([sx * 0.05, -1.0, -0.02])
            p.arm_dirs(s, d, d)
        eq = kit.barbell(c)
    elif load == "goblet":                     # a bell held by the horns in front of the chest
        c = p.point("spine01", (0, -reach * k, -1.2 * k), at="tail")
        for s, sx in SIDES:
            p.arm(s, c + sp @ np.array([sx * 0.55, 0.3, -0.75]), (sx * 0.8, 0.1, -1))
        close_hands(p, "handle")
        eq = kit.kettlebell(c)
    elif load == "plie":                       # one dumbbell hanging on end from both hands
        S = 0.5 * (p.J("upperarm01.L") + p.J("upperarm01.R"))
        c = np.array([0, S[1] - 0.9 * k, S[2] - m.arm * 0.9])
        for s, sx in SIDES:
            p.arm(s, c + np.array([sx * 0.4, 0, 0]), (sx * 1, 0.4, 0.1))
        close_hands(p, "handle", (0, 0, 1))
        eq = kit.dumbbell(c - np.array([0, 0, 1.35]), (0, 0, 1), head=0.7)
    elif load == "jefferson":                  # astride the bar, one hand in front and one behind
        h = p.hipc()
        palms = []
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            y = h[1] + sx * 1.6 * k
            dz = math.sqrt(max((m.arm * 0.95) ** 2 - (y - S[1]) ** 2 - S[0] ** 2, 1.0))
            palms.append(p.arm(s, (sx * 0.12, y, max(S[2] - dz, m.F + 1.7 + 0.8)), (sx * 1, 0.2 * sx, 0.3))[1])
        close_hands(p, "bar", (0, 1, 0))
        c = 0.5 * (palms[0] + palms[1]); c[0] = 0
        eq = kit.barbell(c, axis=(0, 1, 0), plates=1.7, half=7.6, px=5.6)
    elif load == "none":
        pass
    else:
        raise ValueError(load)
    return eq


# ---------------------------------------------------------------- squats
def squat(load="dumbbells", stance=0.7, depth=3.5, lean=36.0, knees=0.45, under=None, fwd=0.0, drop0=0.0, sit_back=1.0, turnout=0.0):
    """Squat with the loads families.squat does not have. fwd puts the feet forward of the bar (a Smith chair squat)."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = stand(g, lean * t, (drop0 + depth * t) * k, sit_back * 2.7 * k * t * depth / 3.5, stance * k, knees=knees, neck=-24 * t * lean / 36)
        if fwd or turnout:
            for s, sx in SIDES:
                a = g.head("foot" + s).copy(); a += (sx * stance * k, -fwd * k, 0)
                A = p.leg(s, a, (sx * knees, -1, 0.1))
                if turnout:
                    p.apply("foot" + s, rz(sx * turnout), A)
        eq = carry(p, m, g, load)
        if under == "bench":
            h = m.shank + m.ankle - 0.9 * k
            eq += [("box", (0, g.head("foot.L")[1] + 3.3 * k + 1.2, m.F + h / 2), (8.0, 3.0, h))]
        return p.skin(), eq
    return fn


def pistol(load="goblet", depth=4.3, lean=34.0, back=2.6):
    """One-legged squat: the free leg reaches forward as the hips go down."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = stand(g, lean * t, depth * k * t, back * k * t, 0.0, knees=0.3, neck=-0.5 * lean * t)
        a = lerp(14, 86, t)
        d = (-0.1, -sd(a), -cd(a))
        p.leg_dirs(".R", d, d)
        p.foot(".R", unit((0, -sd(a) - 0.9 * cd(a), -cd(a) + 0.9 * sd(a))))
        eq = carry(p, m, g, load, reach=3.0)
        return p.skin(), eq
    return fn


def kneel(g, thigh=0.0, lean=0.0, top=0.0, y0=0.0, toes=(0, 1, -0.3)):
    """On the knees, shanks along the floor behind. thigh > 0 sits the hips back, < 0 tips them forward; lean bows the torso."""
    m = measures(g)
    p = Pose(g)
    p.all(rx(lean), p.hipc())
    for s, sx in SIDES:
        p.leg_dirs(s, (sx * 0.05, -sd(thigh), -cd(thigh)), (0, 1, -0.04))
        p.foot(s, toes)
    kn = p.J("lowerleg01.L")
    p.move((0, y0 - kn[1], m.F + top + 0.6 - kn[2]))
    return p


def kneeling_squat():
    """On the knees with a bar on the back: sit back onto the calves and come up."""
    def fn(g, t):
        m = measures(g)
        p = kneel(g, 62 * t, 30 * t)
        p.neck(-14 * t)
        eq = carry(p, m, g, "back")
        kn = p.J("lowerleg01.L")
        eq += block((0, kn[1] + 1.6, m.F + 0.12), (6.0, 6.5, 0.24))
        return p.skin(), eq
    return fn


# ---------------------------------------------------------------- lunges and step-ups
def lunge(kind="forward", load="dumbbells", rear="bench", end="together", h=3.4):
    """forward: step forward and down. reverse: step back and down. deficit: step back off a low platform.
    split: rear foot on a bench or in a strap. step-up: up onto a box, ending feet together, knee raised, or leg hanging."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = Pose(g)
        f0 = {s: g.head("foot" + s).copy() for s, _ in SIDES}
        eq = []
        if kind == "step-up":
            box_y = f0[".L"][1] - 3.0 * k
            p.move((0, lerp(-1.3 * k, -3.0 * k, t), lerp(0.25 * k, h, t)))
            p.all(rx(lerp(14, 0, t)), p.hipc())
            p.leg(".L", (f0[".L"][0], box_y, m.F + h + m.ankle), (0.2, -1, 0.3))
            if end == "hang":
                if t < 0.01:
                    p.leg(".R", f0[".R"], (-0.2, -1, 0), flat=True)
                else:
                    p.leg_dirs(".R", (-0.06, lerp(0.3, 0.22, t), -1), (0, lerp(0.6, 0.75, t), -1))
            elif t < 0.99:
                p.leg(".R", f0[".R"] + np.array([0, lerp(0, -1.2 * k, t), lerp(0, h * 0.75, t) + 0.5 * t]), (-0.2, -1, 0), flat=(t == 0))
            elif end == "knee":
                p.leg_dirs(".R", (-0.06, -1, 0.12), (0, 0.12, -1))
            else:
                p.leg(".R", (f0[".R"][0], box_y + 0.15, m.F + h + m.ankle), (-0.2, -1, 0.1))
            eq += [("box", (0, box_y - 0.6, m.F + h / 2), (6.0, 5.0, h))]
            if end == "hang":
                S = p.J("upperarm01.R")
                top = np.array([-(m.sh[0] + 0.8 * k), box_y - 1.2 * k, m.F + h + 17.5])
                W, palm = p.arm(".R", (top[0], top[1], S[2] + 0.9 * k), (-0.6, 0.4, -1))
                p.grip(".R", "handle", (0, 0, 1))
                eq += strap(top, palm - np.array([0, 0, 0.7])) + [("cyl", top + np.array([-1.5, 0, 0]), top + np.array([3.5, 0, 0]), 0.16)]
                p.arm_dirs(".L", (0.1, 0.05, -1), (0.12, -0.08, -1))
                return p.skin(), eq
        else:
            hp = 0.0
            if kind == "split":
                rear_z = BENCH + 0.5 if rear == "bench" else 3.3
                drop, fwd, back, rear_h = lerp(0.9, 3.2, t) * k, 2.2 * k, 5.2 * k, rear_z
                p.move((0, 1.2 * k, -drop))
            elif kind == "forward":
                drop, fwd, back, rear_h = 3.3 * k * t, 6.2 * k * t, 0.0, m.ankle + 1.0 * t
                p.move((0, -3.3 * k * t, -drop))
            elif kind == "deficit":
                hp = 1.3
                drop, fwd, back, rear_h = (3.3 * k + hp * 0.9) * t, 0.0, 6.2 * k * t, m.ankle + hp * (1 - t) + 0.9 * t
                p.move((0, 2.9 * k * t, hp - drop))
            else:
                drop, fwd, back, rear_h = 3.3 * k * t, 0.0, 6.2 * k * t, m.ankle + 1.0 * t
                p.move((0, 2.9 * k * t, -drop))
            p.all(rx(8 * min(1.0, drop / (3.0 * k))), p.hipc())
            p.leg(".L", f0[".L"] + np.array([0, -fwd, hp]), (0.15, -1, 0.2))
            if drop > 0.05 or kind == "split":
                A = p.leg(".R", (f0[".R"][0], f0[".R"][1] + back, m.F + rear_h), (-0.1, -1, -0.45), flat=False)
                if kind == "split":
                    p.foot(".R", (0, 0.9, -0.35))
                    if rear == "bench":
                        eq += [("box", (0, f0[".R"][1] + back + 1.3, m.F + BENCH / 2), (9.0, 3.0, BENCH))]
                    else:
                        toe = p.point("foot.R", at="tail")
                        mid = 0.5 * (A + toe)
                        top = np.array([mid[0], mid[1] + 0.4, m.F + 21.0])
                        eq += strap(top, mid + np.array([0, 0, 0.9]), 0.07) + [("cyl", top + np.array([-2.5, 0, 0]), top + np.array([2.5, 0, 0]), 0.16)]
                        for dy in (-0.75, 0.75):
                            eq += strap(mid + np.array([0, 0, 0.9]), mid + np.array([0, dy, -0.55]), 0.07)
                        eq += [("cyl", mid + np.array([0, -0.8, -0.55]), mid + np.array([0, 0.8, -0.55]), 0.12)]
            elif hp:
                p.leg(".R", f0[".R"] + np.array([0, 0, hp]), (-0.15, -1, 0.2))
            if hp:
                eq += block((0, f0[".L"][1] - 0.5, m.F + hp / 2), (6.5, 4.6, hp))
        eq += carry(p, m, g, load or "hips")
        return p.skin(), eq
    return fn


def side_lunge(load="back"):
    """Feet wide apart; the hips go down and across over one bent knee, the other leg stays long."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = Pose(g)
        w = 2.5 * k
        f0 = {s: g.head("foot" + s).copy() for s, _ in SIDES}
        p.all(rx(24 * t), p.hipc())
        p.move((1.9 * k * t, 1.7 * k * t, -(0.45 + 2.7 * t) * k))
        A = p.leg(".L", f0[".L"] + np.array([w, 0, 0]), (0.9, -1, 0.1))
        p.apply("foot.L", rz(38), A)
        A = p.leg(".R", f0[".R"] + np.array([-w, 0, 0]), (-0.3, -1, 0.1))
        p.apply("foot.R", rz(-12), A)
        p.neck(-12 * t)
        return p.skin(), carry(p, m, g, load)
    return fn


def lunge_pass():
    """Forward lunge passing a kettlebell under the front thigh from one hand to the other. t runs 0..2: down, then up."""
    def fn(g, t):
        m = measures(g); k = m.k
        u = t if t <= 1 else 2 - t                 # how deep the lunge is
        p = Pose(g)
        f0 = {s: g.head("foot" + s).copy() for s, _ in SIDES}
        drop = 3.3 * k * u
        p.move((0, -3.3 * k * u, -drop))
        p.all(rx(14 * u), p.hipc())
        p.leg(".L", f0[".L"] + np.array([0, -6.2 * k * u, 0]), (0.15, -1, 0.2))
        if drop > 0.05:
            p.leg(".R", (f0[".R"][0], f0[".R"][1], m.F + m.ankle + 1.0 * u), (-0.1, -1, -0.45), flat=False)
        hang = {s: p.J("upperarm01" + s) + np.array([sx * 0.4 * k, 0, -m.arm * 0.96]) for s, sx in SIDES}
        H = p.J("upperleg01.L"); K = p.J("lowerleg01.L")
        under = 0.5 * (H + K) + np.array([0, 0.2, -1.55 * k])
        holder = ".R" if t <= 1 else ".L"
        palm = None
        for s, sx in SIDES:
            if s == holder or u > 0.95:
                tgt = lerp(hang[s], under + np.array([sx * 0.45, 0, 0.5]), u)
                W, q = p.arm(s, tgt, (sx * 1, 0.6, 0.2))
                p.grip(s, "handle")
                if s == holder:
                    palm = q
            else:
                p.arm_dirs(s, (sx * 0.12, 0.05, -1), (sx * 0.12, -0.1, -1))
        return p.skin(), kit.kettlebell(palm)
    return fn


# ---------------------------------------------------------------- hinges
def hinge(kind="dumbbell-stiff"):
    """Hip hinges families.hinge does not have."""
    def fn(g, t):
        m = measures(g); k = m.k
        f_y = g.head("foot.L")[1]
        ybar = f_y - 1.25 * k
        eq = []
        if kind in ("smith-stiff", "dumbbell-stiff", "deficit"):
            top = {"smith-stiff": 74, "dumbbell-stiff": 80, "deficit": 84}[kind]
            lean = lerp(0, top, t)
            p = stand(g, lean, lerp(0, 0.45, t) * k, lerp(0, 2.4, t) * k, 0.0, 0.3, neck=-0.5 * lean)
            hp = 1.3 if kind == "deficit" else 0.0
            if hp:
                p.move((0, 0, hp))
                eq += block((0, f_y - 0.5, m.F + hp / 2), (6.5, 4.6, hp))
            zlow = m.F + {"smith-stiff": 0.3 * m.shank + m.ankle + 0.8, "dumbbell-stiff": 1.5, "deficit": PLATE + 0.75}[kind]
            palms = []
            for s, sx in SIDES:
                S = p.J("upperarm01" + s)
                zt = max(S[2] - m.arm * 0.985, zlow)
                yt = min(S[1], ybar) - 0.25 * (zt > m.F + hp + m.leg * 0.5)
                if kind == "dumbbell-stiff":
                    W, palm = p.arm(s, (sx * (m.sh[0] + 0.2 * k), min(S[1] - 0.3, ybar - 0.3), zt), (sx * 0.4, 1, 0))
                    eq += kit.dumbbell(palm, (1, 0, 0))
                else:
                    W, palm = p.arm(s, (sx * (m.sh[0] + 0.45 * k), yt, zt), (sx * 0.4, 1, 0))
                palms.append(palm)
            close_hands(p, "handle" if kind == "dumbbell-stiff" else "bar", (1, 0, 0))
            if kind == "smith-stiff":
                eq += F.smith(m, bar_centre(palms))
            elif kind == "deficit":
                eq += kit.barbell(bar_centre(palms))
            return p.skin(), eq
        if kind == "kb-one-leg":
            lean = 84 * t
            p = stand(g, lean, 0.3 * k * t, 1.0 * k * t, 0.0, 0.25, neck=-0.55 * lean)
            a = lean * 0.97
            d = (-0.06, sd(a), -cd(a))
            if t > 0.01:
                p.leg_dirs(".R", d, d)
                p.foot(".R", unit((0, -cd(a) + 0.2 * sd(a), -sd(a) - 0.2 * cd(a))))
            W, palm = p.arm_dirs(".L", (0.12, -0.04, -1), (0.1, -0.1, -1))
            p.grip(".L", "handle")
            p.arm_dirs(".R", (-0.25 - 0.5 * t, 0.0, -1), (-0.2 - 0.5 * t, -0.1, -1))
            return p.skin(), kit.kettlebell(palm)
        if kind in ("cable", "suitcase", "lever"):
            lean, depth, back = lerp(40, 0, t), lerp(3.0, 0, t) * k, lerp(2.3, 0, t) * k
            p = stand(g, lean, depth, back, 0.2 * k, 0.35, neck=-0.5 * lean)
            zmin = m.F + (PLATE + 0.8 if kind == "suitcase" else 2.4)
            for s, sx in SIDES:
                S = p.J("upperarm01" + s)
                if kind == "suitcase" and s == ".R":
                    p.arm_dirs(s, (-0.3, -0.1, -1), (-0.25, -0.35, -1))
                    continue
                zt = max(S[2] - m.arm * 0.985, zmin)
                W, palm = p.arm(s, (sx * (m.sh[0] + 1.1 * k), f_y - 0.2, zt), (sx * 0.4, 1, 0))
                if kind == "cable":
                    anchor = np.array([sx * 8.6, f_y - 0.2, m.F + 0.8])
                    eq += kit.cable(anchor, palm) + F.column(m, sx * 9.4, f_y - 0.2, 12.0)
                elif kind == "suitcase":
                    eq += kit.barbell(palm, axis=(0, 1, 0))
                else:
                    piv = np.array([sx * (m.sh[0] + 1.1 * k), f_y + 9.5, m.F + 2.6])
                    along = unit(palm - piv)
                    eq += [("cyl", piv, palm + along * 1.0, 0.16), ("cyl", piv, np.array([piv[0], piv[1], m.F]), 0.2, "shade")]
                    eq += kit.plate(palm - along * 3.4 + np.array([sx * 0.6, 0, 0]), (1, 0, 0), r=1.9)
                    eq += [("cyl", palm - along * 3.4, palm - along * 3.4 + np.array([sx * 1.0, 0, 0]), 0.14)]
            if kind == "lever":
                eq += [("cyl", (-(m.sh[0] + 1.1 * k), f_y + 9.5, m.F + 0.2), (m.sh[0] + 1.1 * k, f_y + 9.5, m.F + 0.2), 0.2, "shade")]
            close_hands(p, "handle" if kind == "cable" else "bar", (0, 1, 0))
            return p.skin(), eq
        if kind == "pull-through":
            lean = lerp(72, 0, t)
            p = stand(g, lean, lerp(0.9, 0, t) * k, lerp(2.5, 0, t) * k, 1.3 * k, 0.6, neck=-0.5 * lean)
            h = p.hipc()
            palms = []
            for s, sx in SIDES:
                tgt = h + lerp(np.array([sx * 0.3, 1.1 * k, -3.1 * k]), np.array([sx * 0.3, -1.5 * k, -0.9 * k]), t)
                palms.append(p.arm(s, tgt, (sx * 1, 0.2, 0.4))[1])
            close_hands(p, "handle")
            c = bar_centre(palms)
            anchor = np.array([0, f_y + 9.0, m.F + 0.8])
            mid = c + unit(anchor - c) * 1.2
            eq = [("cyl", anchor, mid, 0.05)] + [("cyl", mid, q, 0.11) for q in palms] + F.column(m, 0, anchor[1] + 0.8, 12.0)
            return p.skin(), eq
        if kind in ("band", "band-post"):
            lean = lerp(78, 3, t) if kind == "band" else lerp(0, 84, t)
            u = lean / 80.0
            p = stand(g, lean, 0.4 * k * u, 2.3 * k * u, 0.4 * k, 0.3, neck=-0.45 * lean)
            neck = p.point("spine01", (0, 0.75 * k, -0.15 * k), at="tail")
            for s, sx in SIDES:
                hold = p.point("spine01", (sx * m.sh[0] * 0.72, -0.75 * k, -0.55 * k), at="tail")
                W, palm = p.arm(s, hold, (sx * 0.8, 0.3, -1))
                p.grip(s, "handle")
                side = neck + p.R["spine01"] @ np.array([sx * 0.75 * k, -0.2, -0.1])
                if kind == "band":
                    foot = g.head("foot" + s) + np.array([sx * 0.4 * k, -0.7, -m.ankle + 0.1])
                    eq += strap(foot, palm, 0.07) + strap(palm, side, 0.07)
                else:
                    eq += strap(np.array([0, f_y + 8.5, m.F + 12.5]), side, 0.07) + strap(side, palm, 0.07)
            eq += strap(neck + p.R["spine01"] @ np.array([-0.75 * k, -0.2, -0.1]), neck + p.R["spine01"] @ np.array([0.75 * k, -0.2, -0.1]), 0.07)
            if kind == "band-post":
                eq += post(m, 0, f_y + 8.8, 14.0)
            return p.skin(), eq
        if kind == "swing":
            lean = lerp(54, 0, t)
            p = stand(g, lean, lerp(1.5, 0, t) * k, lerp(2.5, 0, t) * k, 1.0 * k, 0.6, neck=-0.5 * lean)
            a = lerp(-34, 168, t)
            d = np.array([0, -sd(a), -cd(a)])
            S = 0.5 * (p.J("upperarm01.L") + p.J("upperarm01.R"))
            c = S + d * m.arm * 0.9
            for s, sx in SIDES:
                p.arm(s, c + np.array([sx * 0.4, 0, 0]), (sx * 1, 0.25, 0.15))
            close_hands(p, "handle", d)
            return p.skin(), kit.dumbbell(c + d * 1.45, d, head=0.7)
        raise ValueError(kind)
    return fn


# ---------------------------------------------------------------- bridges and the floor
def bridge(kind="plain"):
    """plain: hips up from the floor, no weight. band: a band pinned across the hips. ball: shoulders on a ball.
    ball-curl: heels on a ball, hips up, the ball rolls in. slide: one heel slides in along the floor."""
    def fn(g, t):
        m = measures(g); k = m.k
        eq = []
        if kind == "ball":
            r = 2.7
            p = lie(g, 2 * r - 0.5)
            pivot = p.point("spine01") + np.array([0, 0, -m.back])
            ang = lerp(34, 4, t)
            hy1 = p.hipc()[1]
            p.all(rx(ang), pivot)
            p.apply("neck01", rx(-ang * 0.8), p.J("neck01"))
            for s, sx in SIDES:
                p.leg(s, (sx * 1.3 * k, hy1 - m.thigh * 0.98, m.F + m.ankle), (sx * 0.2, -0.2, 1))
            F.cross_arms(p, m)
            return p.skin(), kit.ball((0, pivot[1] + 0.9, m.F + r), r)
        p = lie(g, 0.0)
        pivot = p.point("spine01", at="tail") + np.array([0, 0, -m.back])
        hy1 = p.hipc()[1]
        if kind == "slide":
            for s, sx in SIDES:
                reach = lerp(0.985, 0.5, t) * m.leg if s == ".L" else 0.985 * m.leg
                H = p.J("upperleg01" + s)
                A = p.leg(s, (H[0] + sx * 0.3, H[1] - reach, m.F + m.ankle + 0.25), (sx * 0.15, -0.1, 1), flat=False)
                p.foot(s, (0, -0.45, 1))
                p.arm_dirs(s, (sx * 0.4, -1, -0.1), (sx * 0.3, -1, -0.08))
                if s == ".L":
                    eq += block(A + np.array([0, 0.25, -m.ankle - 0.12]), (1.8, 2.2, 0.22))
            return p.skin(), eq
        if kind == "ball-curl":
            r = 2.6
            az = m.F + 2 * r + 0.55
            reach = lerp(0.97, 0.56, t) * m.leg
            ang = -lerp(17, 30, t)
            p.all(rx(ang), pivot)
            p.apply("neck01", rx(-ang * 0.8), p.J("neck01"))
            h = p.hipc()
            ay = h[1] - math.sqrt(max(reach ** 2 - (az - h[2]) ** 2, 1.0))
            for s, sx in SIDES:
                p.leg(s, (sx * 0.9 * k, ay, az), (sx * 0.15, -0.2, 1), flat=False)
                p.foot(s, (0, -0.5, 1))
                p.arm_dirs(s, (sx * 0.45, -1, -0.1), (sx * 0.35, -1, 0.1))
            return p.skin(), kit.ball((0, ay - 0.1, m.F + r), r)
        ang = lerp(0, -26, t)
        p.all(rx(ang), pivot)
        p.apply("neck01", rx(-ang * 0.8), p.J("neck01"))
        feet_y = hy1 - m.thigh * 0.78
        for s, sx in SIDES:
            p.leg(s, (sx * 1.3 * k, feet_y, m.F + m.ankle), (sx * 0.2, -0.2, 1))
        if kind == "plain":
            for s, sx in SIDES:
                p.arm_dirs(s, (sx * 0.45, -1, -0.12), (sx * 0.3, -1, -0.1))
        else:
            c = p.hipc() + p.R["root"] @ np.array([0, -1.15 * k, 0.15 * k])
            pts = []
            for s, sx in SIDES:
                a = c + np.array([sx * 1.9 * k, 0, -0.1])
                W, palm = p.arm(s, a + np.array([sx * 0.5, 0, 0.2]), (sx * 1, 0.4, 0.3))
                pts.append(a)
                peg = np.array([sx * 6.2, hy1 - 0.2, m.F + 0.5])
                eq += strap(peg, a, 0.09) + [("box", (peg[0], peg[1], m.F + 0.7), (0.5, 0.5, 1.4))]
            close_hands(p, "handle")
            eq += strap(pts[0], pts[1], 0.09)
        return p.skin(), eq
    return fn


def glute_ham(kind="floor"):
    """Knees fixed, ankles held, the straight body tips forward from the knees and comes back.
    floor: on the floor, hands catch. pad: knees on a seat, ankles under a roller. machine: starts face down and level, ends upright."""
    def fn(g, t):
        m = measures(g); k = m.k
        top = {"floor": 0.0, "pad": BENCH + 0.9, "machine": 9.5}[kind]
        a = lerp(90, 2, t) if kind == "machine" else lerp(2, 74 if kind == "floor" else 78, t)
        toes = (0, 0.12, -1) if kind == "machine" else (0, 1, -0.3)
        p = kneel(g, -a, a, top, toes=toes)
        p.neck(-0.35 * a)
        kn = 0.5 * (p.J("lowerleg01.L") + p.J("lowerleg01.R"))
        an = 0.5 * (p.J("foot.L") + p.J("foot.R"))
        eq = []
        if kind == "floor":
            u = a / 74.0
            for s, sx in SIDES:
                S = p.J("upperarm01" + s)
                if u > 0.9:
                    p.arm(s, (sx * (m.sh[0] + 0.5 * k), S[1] - 0.3 * k, m.F + 0.5), (sx * 1, 0.8, 0.3))
                    p.hand(s, (sx * 0.1, -1, -0.12))
                else:
                    p.arm_dirs(s, (sx * 0.2, -0.25 - 0.4 * u, -1), (sx * -0.05, -1, 0.35 - 0.6 * u))
            eq += [("cyl", an + np.array([-2.6, 0.1, 0.85]), an + np.array([2.6, 0.1, 0.85]), 0.4)]
            for sx in (1, -1):
                eq += [("cyl", an + np.array([sx * 2.6, 0.1, 0.85]), np.array([sx * 2.6, an[1] + 0.1, m.F]), 0.16, "shade")]
            eq += block((0, kn[1] + 0.6, m.F + 0.12), (5.0, 3.6, 0.24))
        else:
            F.cross_arms(p, m)
            eq += [("cyl", an + np.array([-2.2, 0.0, 0.85]), an + np.array([2.2, 0.0, 0.85]), 0.45)]
            if kind == "pad":
                eq += [("box", (0, kn[1] + 1.5, m.F + top / 2), (3.6, 4.4, top))]
                eq += F.column(m, 0, an[1] + 3.2, 21.0) + [("box", (0, an[1] + 1.6, an[2] + 0.85), (0.5, 3.2, 0.4), "shade")]
            else:
                pz = m.F + top + 0.6
                eq += [("cyl", (-2.2, kn[1] - 1.9 * k, pz - 2.25), (2.2, kn[1] - 1.9 * k, pz - 2.25), 1.35)]       # the round pad
                eq += [("cyl", an + np.array([-2.2, -0.5, -1.0]), an + np.array([2.2, -0.5, -1.0]), 0.45)]          # lower roller
                eq += block((0, an[1] + 1.05, an[2] - 0.8), (4.4, 0.4, 3.4))                                        # foot plate
                eq += [("cyl", (0, kn[1] - 1.9 * k, pz - 3.4), (0, kn[1] - 1.9 * k, m.F), 0.3, "shade"),
                       ("cyl", (0, an[1] + 1.3, an[2] - 0.8), (0, an[1] + 1.3, m.F), 0.3, "shade"),
                       ("cyl", (0, kn[1] - 3.4 * k, m.F + 0.2), (0, an[1] + 2.4, m.F + 0.2), 0.22, "shade"),
                       ("cyl", (-2.6, kn[1] - 1.9 * k, m.F + 0.2), (2.6, kn[1] - 1.9 * k, m.F + 0.2), 0.2, "shade"),
                       ("cyl", (-2.6, an[1] + 1.3, m.F + 0.2), (2.6, an[1] + 1.3, m.F + 0.2), 0.2, "shade")]
        return p.skin(), eq
    return fn


def all_fours_kickback():
    """On hands and knees: one bent leg lifts until the thigh is level with the back."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = Pose(g)
        p.all(rx(84), p.hipc())
        b = lerp(0, 90, t)
        p.leg_dirs(".R", (-0.05, 0, -1), (0, 1, -0.04)); p.foot(".R", (0, 1, -0.3))
        p.leg_dirs(".L", (0.05, sd(b), -cd(b)), (0, cd(b), sd(b))); p.foot(".L", (0, cd(b) - 0.3 * sd(b), sd(b) + 0.3 * cd(b)))
        kn = p.J("lowerleg01.R")
        p.move((0, 0, m.F + 0.6 - kn[2]))
        for s, sx in SIDES:
            S = p.J("upperarm01" + s)
            p.arm(s, (sx * (m.sh[0] + 0.1 * k), S[1] - 0.15 * k, m.F + 0.5), (sx * 0.4, 1, 0.3))
            p.hand(s, (sx * 0.1, -1, -0.12))
        p.neck(-30)
        return p.skin(), []
    return fn


# ---------------------------------------------------------------- one leg against a band or cable
def standing_leg(kind="band-extension"):
    """Standing on one leg, the other works. band-extension and cable-kickback: facing the anchor, the leg goes back.
    leg-lift: holding a post, the heel curls up behind. band-flexion: back to the anchor, the knee comes up.
    band-side: side to the anchor, the far leg goes out. cable-adduction: the near leg sweeps across in front."""
    def fn(g, t):
        m = measures(g); k = m.k
        eq = []
        if kind in ("band-extension", "cable-kickback", "leg-lift"):
            lean = 4 if kind == "leg-lift" else 12
            p = stand(g, lean, 0.15 * k, 0.3 * k, neck=-0.3 * lean)
            S = p.J("upperarm01.L")
            ys = S[1] - m.arm * 0.8
            if kind == "band-extension":
                a = lerp(-6, 36, t); d = (0.05, sd(a), -cd(a))
                p.leg_dirs(".L", d, d)
            elif kind == "cable-kickback":
                a = lerp(-14, 34, t)
                p.leg_dirs(".L", (0.05, sd(a), -cd(a)), (0, sd(a + 16), -cd(a + 16)))
            else:
                a = lerp(4, 98, t)
                p.leg_dirs(".L", (0.04, 0.04, -1), (0, sd(a), -cd(a)))
            b = a + (16 if kind == "cable-kickback" else 0)
            p.foot(".L", unit((0, -cd(b), -sd(b) - 0.2)))
            grip_x = 0.62 if kind == "cable-kickback" else 0.3
            for s, sx in SIDES:
                p.arm(s, (sx * grip_x, ys, S[2] - 1.3 * k), (sx * 1, 0.3, -0.8))
            close_hands(p, "handle", (0, 0, 1))
            A = p.J("foot.L")
            if kind == "cable-kickback":
                eq += strap((0.3, ys - 0.4, m.F + 0.9), A + np.array([0, -0.5, 0.1]), 0.05) + F.column(m, 0, ys - 0.75, 19.0)
            else:
                eq += post(m, 0, ys - 0.75)
                if kind == "band-extension":
                    eq += strap((0.3, ys - 0.5, m.F + 1.0), A + np.array([0, -0.5, 0.1]), 0.08)
            return p.skin(), eq
        if kind == "band-flexion":
            p = stand(g, 0, 0, 0, neck=0)
            a = lerp(2, 88, t)
            p.leg_dirs(".L", (0.05, -sd(a), -cd(a)), (0, 0.12 * sd(a), -1))
            F.hands_on_hips(p, m)
            A = p.J("foot.L")
            h = p.hipc()
            eq += strap((0.4, h[1] + 7.6, m.F + 1.0), A + np.array([0, 0.5, 0.1]), 0.08) + post(m, 0.4, h[1] + 8.0, 12.0)
            return p.skin(), eq
        p = stand(g, 0, 0, 0, neck=0)
        S = p.J("upperarm01.L"); h = p.hipc()
        if kind == "band-side":
            px = -(m.sh[0] + 2.7 * k)
            a = lerp(2, 40, t)
            d = (sd(a), -0.04, -cd(a))
            p.leg_dirs(".L", d, d, flat=False)
            p.arm(".R", (px + 0.35, S[1] - 0.3, S[2] - 1.3 * k), (-0.3, 0.6, -1))
            p.grip(".R", "handle", (0, 0, 1))
            p.arm(".L", p.J("upperleg01.L") + np.array([1.0 * k, -0.3, 0.9 * k]), (1, 0.6, 0))
            A = p.J("foot.L")
            eq += strap((px + 0.3, h[1] - 1.0, m.F + 1.0), A + np.array([-0.45, -0.35, 0.1]), 0.08) + post(m, px, h[1] - 0.4)
        elif kind == "cable-adduction":
            px = m.sh[0] + 3.4 * k
            a = lerp(30, -20, t)
            d = (sd(a), -0.06 - 0.3 * max(0.0, -a) / 20, -cd(a))
            p.leg_dirs(".L", d, d, flat=False)
            p.arm(".L", (px - 0.5, S[1] - 0.4, S[2] - 0.9 * k), (0.3, 0.6, -1))
            p.grip(".L", "handle", (0, 0, 1))
            p.arm(".R", p.J("upperleg01.R") + np.array([-1.0 * k, -0.3, 0.9 * k]), (-1, 0.6, 0))
            A = p.J("foot.L")
            eq += strap((px - 0.6, h[1] - 0.6, m.F + 0.9), A + np.array([0.4, -0.2, 0.1]), 0.05) + F.column(m, px, h[1] - 0.4, 19.0)
        else:
            raise ValueError(kind)
        return p.skin(), eq
    return fn


def thigh_machine(out=True):
    """Seated, thighs level: out pushes the knees apart against pads, otherwise squeezes them together."""
    def fn(g, t):
        m = measures(g); k = m.k
        top = 5.2
        p = sit(g, top, recline=14)
        a = lerp(7, 38, t) if out else lerp(38, 7, t)
        h = p.hipc()
        eq = [("box", (0, h[1] - 0.9 * k, m.F + top / 2), (3.6, 3.8 * k, top))] + F.back_pad(p, m, 6.0) + F.column(m, 0, h[1] + 3.4, 15.0)
        for s, sx in SIDES:
            p.leg_dirs(s, (sx * sd(a), -cd(a), 0.04), (sx * sd(a) * 0.12, -0.12, -1), flat=True)
            side = sx if out else -sx
            kn = p.J("lowerleg01" + s)
            c = kn + np.array([side * 1.05 * k * cd(a), side * sx * 1.05 * k * sd(a), 0.1]) + np.array([sx * sd(a), -cd(a), 0]) * -0.5
            R = rz(sx * a)
            eq += [("box", c, (0.5, 2.0, 1.7), R, "base")]
            piv = np.array([sx * 0.9, h[1] - 0.2, m.F + top - 1.4])
            low = c + np.array([0, 0, -2.2])
            eq += [("cyl", c + np.array([0, 0, -1.2]), low, 0.14, "shade"), ("cyl", low, piv, 0.14, "shade")]
            ft = p.J("foot" + s)
            eq += [("box", ft + np.array([0, -0.5, -m.ankle - 0.12]), (1.5, 2.6, 0.24), R, "base")]
            p.arm(s, p.J("upperleg01" + s) + np.array([sx * 1.7 * k, 0.4, -0.5]), (sx * 1, 1, 0))
        close_hands(p, "handle")
        return p.skin(), eq
    return fn


def seated_band_curl():
    """Sitting on a bench, a band from a low anchor in front to the ankles: the knees bend, heels come back."""
    def fn(g, t):
        m = measures(g); k = m.k
        top = BENCH + 1.6
        p = sit(g, top, recline=10)
        a = lerp(74, -12, t)                      # shank angle forward of straight down
        for s, sx in SIDES:
            p.leg_dirs(s, (sx * 0.06, -1, -0.04), (0, -sd(a), -cd(a)))
            p.foot(s, unit((0, -sd(a) - 0.9 * cd(a), -cd(a) + 0.9 * sd(a))))
            p.arm(s, p.J("upperleg01" + s) + np.array([sx * 1.4 * k, 0.6, -0.6]), (sx * 1, 1, 0))
        close_hands(p, "handle")
        h = p.hipc()
        eq = on_floor(m, kit.bench(h[1] - 2.3 * k, h[1] + 2.6, top, width=6.0))
        anchor = np.array([0, h[1] - 14.5, m.F + 1.4])
        for s, sx in SIDES:
            A = p.J("foot" + s)
            eq += strap(anchor, A + np.array([0, 0.45, 0.15]), 0.08)
        eq += post(m, 0, anchor[1] - 0.35, 6.0)
        return p.skin(), eq
    return fn


# ---------------------------------------------------------------- calves
def calf(kind="barbell"):
    """Standing heel raises. barbell: bar on the back. rocking: up on the toes, flat, then back on the heels.
    dumbbells: toes on a board. smith-reverse: heels on a block, the toes lift."""
    def fn(g, t):
        m = measures(g); k = m.k
        if kind == "rocking":
            up, toe = max(0.0, 1 - 2 * t), max(0.0, 2 * t - 1) * 24
        elif kind == "smith-reverse":
            up, toe = 0.0, lerp(-14, 24, t)
        else:
            up, toe = t, 0.0
        th = math.radians(40 * up)
        rise = 1.25 * k * math.sin(th)
        p = stand(g, 0, 0, 0, neck=0)
        p.move((0, 0, rise))
        for s, _ in SIDES:
            p.foot(s, (0, -math.cos(th), -math.sin(th)) if not toe else (0, -cd(toe), sd(toe)))
        toe_y = g.tail("foot.L")[1]
        eq = []
        if kind == "dumbbells":
            eq += F.hold_dumbbells(p) + [("box", (0, toe_y - 0.2, m.F - 0.4), (5.0, 2.4, 0.8))]
        elif kind == "smith-reverse":
            eq += carry(p, m, g, "smith") + block((0, g.head("foot.L")[1] + 0.2, m.F - 0.5), (5.0, 2.2, 1.0))
        else:
            eq += carry(p, m, g, "back")
        return p.skin(), eq
    return fn


def seated_calf(kind="barbell"):
    """Sitting, balls of the feet on a block, the weight on the knees. barbell: both heels. dumbbell: one."""
    def fn(g, t):
        m = measures(g); k = m.k
        th = math.radians(40 * t)
        p = sit(g)
        for s, sx in SIDES:
            on = kind == "barbell" or s == ".L"
            rise = 1.25 * k * math.sin(th) if on else 0.0
            a = p.J("foot" + s) + np.array([0, 0, rise])
            p.leg(s, a, (sx * 0.2, -0.3, 1), flat=False)
            tilt = math.sin(th) if on else 0.0
            p.aim("foot" + s, g.tail("foot" + s) - g.head("foot" + s), unit(np.array([0, -math.cos(th) if on else -1.0, -tilt - 0.38])))
        kn = {s: p.J("lowerleg01" + s) for s, _ in SIDES}
        mid = 0.5 * (kn[".L"] + kn[".R"])
        eq = seat(p, m, "stool") + [("box", (0, mid[1] - 1.6, m.F + 0.3), (4.4, 2.0, 0.6))]
        if kind == "barbell":
            c = mid + np.array([0, 1.0, 1.05 * k]); c[0] = 0
            for s, sx in SIDES:
                p.arm(s, c + np.array([sx * (abs(kn[s][0]) + 1.3 * k), 0.25, 0.45]), (sx * 1, 0.6, 0.2))
            close_hands(p)
            eq += kit.barbell(c, plates=1.6, half=7.2, px=5.4)
        else:
            c = kn[".L"] + np.array([0, 0.9, 1.5 * k])
            W, palm = p.arm(".L", c + np.array([0.1, 0.5, 0.75]), (1, 0.6, 0.2))
            p.grip(".L", "handle")
            p.arm(".R", kn[".R"] + np.array([0, 0.5, 1.2]), (-1, 0.6, 0.2))
            eq += kit.dumbbell(c, (1, 0, 0))
        return p.skin(), eq
    return fn


def calf_press():
    """In the leg press with straight legs: only the ankles move, the balls of the feet push the plate."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = Pose(g)
        p.all(rx(-52.0), p.hipc())
        p.move((0, 0, m.F + 3.4 - p.hipc()[2]))
        d = unit((0, -1, 0.95)); upd = unit((0, 0.95, 1))
        toe = unit(upd + d * lerp(-0.42, 0.62, t))
        balls = []
        for s, sx in SIDES:
            H = p.J("upperleg01" + s)
            p.leg(s, H + 0.955 * m.leg * d + np.array([sx * 0.25, 0, 0]), (sx * 0.5, 0.3, 1), flat=False)
            p.foot(s, toe)
            balls.append(p.point("foot" + s, at="tail"))
        for s, sx in SIDES:
            H = p.J("upperleg01" + s)
            p.arm(s, H + np.array([sx * 1.5 * k, 0.2, -0.3]), (sx * 1, 1, 0))
        close_hands(p, "handle")
        c = 0.5 * (balls[0] + balls[1]) + d * 0.75 + upd * 2.0
        eq = F.back_pad(p, m, 6.5) + F.pad(p, "root", (0, 0.6, -1.3), (3.4, 4.2, 0.6))
        eq += [("box", c, (5.4, 0.5, 5.0), rx(46.5))]
        h = p.hipc()
        for sx in (1, -1):
            a = np.array([sx * 3.2, h[1] - 1.0, m.F + 0.6])
            eq.append(("cyl", a, a + d * 14.5, 0.2))
        return p.skin(), eq
    return fn


# ---------------------------------------------------------------- balance and bands
def balance_board():
    """Standing on a board that rocks on a roller."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = stand(g, 8, 0.9 * k, 0.6 * k, 1.1 * k, knees=0.5, neck=-4)
        up = 1.25
        p.move((0, 0, up))
        for s, sx in SIDES:
            p.arm_dirs(s, (sx * 1, -0.15, -0.55), (sx * 1, -0.35, -0.3))
        y = g.head("foot.L")[1] - 0.6
        eq = block((0, y, m.F + up - 0.16), (8.6, 3.0, 0.32)) + [("cyl", (0, y - 1.7, m.F + 0.46), (0, y + 1.7, m.F + 0.46), 0.46)]
        return p.skin(), eq
    return fn


def ball_prone_balance():
    """Face down over a ball, hands on the floor: the legs lift until the body is one line."""
    def fn(g, t):
        m = measures(g); k = m.k
        r = 2.9
        p = prone(g, 2 * r - 0.35)
        a = lerp(44, -3, t)
        for s, sx in SIDES:
            d = (sx * 0.06, cd(a), -sd(a))
            p.leg_dirs(s, d, d)
            p.foot(s, (0, 0.25, -1))
            S = p.J("upperarm01" + s)
            p.arm(s, (sx * (m.sh[0] + 0.2 * k), S[1] - 0.25 * k, m.F + 0.5), (sx * 0.5, 1, 0.4))
            p.hand(s, (sx * 0.1, -1, -0.12))
        p.neck(-24)
        h = p.hipc()
        return p.skin(), kit.ball((0, h[1] - 1.9 * k, m.F + r), r)
    return fn


def monster_walk():
    """Half squat with a band round the knees and one round the ankles: short steps forward."""
    def fn(g, t):
        m = measures(g); k = m.k
        p = stand(g, 16, 1.2 * k, 0.9 * k, 0.8 * k, knees=0.55, neck=-6)
        step = 1.9 * k
        p.move((0, -0.5 * step * t, 0))
        a = g.head("foot.L").copy(); a += (0.8 * k, -step * t, 0.9 * k * math.sin(math.pi * t))
        p.leg(".L", a, (0.55, -1, 0.1))
        b = g.head("foot.R").copy(); b += (-0.8 * k, 0, 0)
        p.leg(".R", b, (-0.55, -1, 0.1))
        F.hands_on_hips(p, m)
        eq = []
        for bone, dz in (("foot", 0.5), ("lowerleg01", 0.75)):
            L, R = p.J(bone + ".L"), p.J(bone + ".R")
            for dy in (-0.55, 0.55):
                eq += strap(L + np.array([0.3, dy, dz]), R + np.array([-0.3, dy, dz]), 0.1)
        return p.skin(), eq
    return fn
