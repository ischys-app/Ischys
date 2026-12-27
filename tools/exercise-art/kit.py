"""Equipment as simple solids. Recognisable, not detailed.

A solid is ("cyl", p0, p1, radius), ("box", centre, size), ("box", centre, size, rot3x3) or ("ball", centre, radius).
Units are decimetres, z up. `floor` is the height of the ground in the scene.
"""
import math
import numpy as np
from rig import rx, unit

X = np.array([1.0, 0, 0]); Y = np.array([0, 1.0, 0]); Z = np.array([0, 0, 1.0])


def _v(p):
    return np.asarray(p, float)


def _perp(axis):
    a = unit(axis)
    p = np.cross(a, Z)
    return unit(p) if np.linalg.norm(p) > 1e-6 else X.copy()


def plate(c, axis=X, r=2.2, w=0.45):
    c = _v(c); a = unit(axis)
    return [("cyl", c - a * w / 2, c + a * w / 2, r)]


def barbell(c, axis=X, plates=2.2, half=8.6, px=6.4, loaded=True):
    c = _v(c); a = unit(axis)
    out = [("cyl", c - half * a, c + half * a, 0.13)]
    for s in (1, -1):
        out.append(("cyl", c + s * (px - 0.25) * a, c + s * px * a, 0.3))
        if loaded:
            out.append(("cyl", c + s * px * a, c + s * (px + 0.45) * a, plates))
            out.append(("cyl", c + s * (px + 0.45) * a, c + s * (px + 0.8) * a, plates * 0.72))
    return out


def ez_bar(c, half=6.0, px=4.4, plates=1.5):
    c = _v(c)
    xs = [-half, -2.4, -1.5, -0.6, 0.6, 1.5, 2.4, half]
    ys = [0, 0, -0.3, 0.1, 0.1, -0.3, 0, 0]
    out = [("cyl", c + np.array([xs[i], ys[i], 0]), c + np.array([xs[i + 1], ys[i + 1], 0]), 0.13) for i in range(7)]
    for s in (1, -1):
        out.append(("cyl", c + s * px * X, c + s * (px + 0.45) * X, plates))
    return out


def trap_bar(c, plates=2.2):
    c = _v(c)
    hexp = [np.array(p) for p in ((3.2, 0, 0), (2.2, 2.6, 0), (-2.2, 2.6, 0), (-3.2, 0, 0), (-2.2, -2.6, 0), (2.2, -2.6, 0))]
    out = [("cyl", c + hexp[i], c + hexp[(i + 1) % 6], 0.13) for i in range(6)]
    for s in (1, -1):
        out.append(("cyl", c + s * 3.2 * X, c + s * 7.0 * X, 0.13))
        out.append(("cyl", c + s * 5.0 * X, c + s * 5.45 * X, plates))
        out.append(("cyl", c + s * 5.45 * X, c + s * 5.8 * X, plates * 0.72))
        # raised handles
        h = c + s * 2.7 * X
        out.append(("cyl", h + np.array([0, -0.9, 1.0]), h + np.array([0, 0.9, 1.0]), 0.13))
        for y in (-0.9, 0.9):
            out.append(("cyl", h + np.array([0, y, 0]), h + np.array([0, y, 1.0]), 0.1))
    return out


def dumbbell(c, axis=X, head=0.55):
    c = _v(c); a = unit(axis)
    out = [("cyl", c - 0.85 * a, c + 0.85 * a, 0.12)]
    for s in (1, -1):
        out.append(("cyl", c + s * 0.55 * a, c + s * 1.15 * a, head))
    return out


def kettlebell(c, r=0.95, down=(0, 0, -1)):
    """c is the middle of the handle; the bell hangs from it along `down`."""
    c = _v(c); d = unit(down)
    a = _perp(d)
    out = [("cyl", c - 0.55 * a, c + 0.55 * a, 0.12)]
    for s in (1, -1):
        out.append(("cyl", c + s * 0.55 * a, c + s * 0.45 * a + 0.7 * d, 0.12))
    out.append(("ball", c + (0.6 + r) * d, float(r)))
    return out


def band(p0, p1):
    return [("cyl", _v(p0), _v(p1), 0.06)]


def ball(c, r):
    return [("ball", _v(c), float(r))]


def box(c, size):
    return [("box", _v(c), _v(size))]


def bench(y0, y1, top, incline_deg=0, width=3.0, floor=0.0, seat=3.2, thick=0.7):
    """A bench along y from y0 (hips) to y1 (head). incline_deg tilts the back pad up (+) or down (-)."""
    out = []
    if incline_deg == 0:
        out.append(("box", (0, (y0 + y1) / 2, top - thick / 2), (width, y1 - y0, thick)))
        for y in (y0 + 0.7, y1 - 0.7):
            out.append(("box", (0, y, (floor + top - thick) / 2), (width * 0.8, 0.5, top - thick - floor)))
        return out
    hinge = np.array([0, y0 + seat, top])
    L = (y1 - y0 - seat)
    R = rx(incline_deg)
    out.append(("box", (0, y0 + seat / 2, top - thick / 2), (width, seat, thick)))
    out.append(("box", hinge + R @ np.array([0, L / 2, -thick / 2]), (width, L, thick), R))
    for a in (hinge + np.array([0, -0.4, -thick]), hinge + R @ np.array([0, L * 0.8, -thick])):
        h = max(a[2] - floor, 0.4)
        out.append(("box", (0, a[1], floor + h / 2), (width * 0.8, 0.5, h)))
    return out


def pullup_bar(c, half=7.0):
    c = _v(c)
    out = [("cyl", c - half * X, c + half * X, 0.16)]
    for s in (1, -1):
        out.append(("cyl", c + s * half * X, c + s * half * X + 1.3 * Z, 0.14))
    return out


def dip_bars(c, gap=5.2, length=6.0, floor=0.0):
    """c is midway between the two bars, at bar height."""
    c = _v(c); out = []
    for s in (1, -1):
        p = c + s * gap / 2 * X
        out.append(("cyl", p - length / 2 * Y, p + length / 2 * Y, 0.16))
        back = p + length / 2 * Y
        out.append(("cyl", back, np.array([back[0], back[1], floor]), 0.16))
    return out


def cable_column(base, height, floor=0.0, width=1.2):
    b = _v(base)
    return [("box", (b[0], b[1], floor + height / 2), (width, width, height))]


def cable(anchor, hand, attachment="handle"):
    """A cable from a pulley to the hand, ending in a handle, a rope or a straight bar."""
    a = _v(anchor); h = _v(hand)
    d = unit(h - a)
    out = [("cyl", a, h, 0.05)]
    if attachment == "handle":
        p = _perp(d)
        out.append(("cyl", h - 0.6 * p, h + 0.6 * p, 0.13))
    elif attachment == "rope":
        p = _perp(d)
        for s in (1, -1):
            out.append(("cyl", h, h + 1.3 * d + s * 0.55 * p, 0.11))
    elif attachment == "bar":
        out.append(("cyl", h - 2.6 * X, h + 2.6 * X, 0.13))
    else:
        raise ValueError(attachment)
    return out


def _seat(anchor, back_deg=10, floor=0.0, width=3.0, back=5.5):
    """A seat under the hips with a back pad behind them. anchor is the hip centre; the sitter faces -y."""
    a = _v(anchor)
    seat_top = a[2] - 0.9
    R = rx(-back_deg)
    out = [("box", (a[0], a[1] - 1.2, seat_top - 0.3), (width, 4.0, 0.6)),
           ("box", np.array([a[0], a[1] + 1.0, seat_top]) + R @ np.array([0, 0.3, back / 2]), (width, 0.6, back), R),
           ("box", (a[0], a[1], (floor + seat_top - 0.6) / 2), (width * 0.6, 1.2, max(seat_top - 0.6 - floor, 0.3)))]
    return out


def _leg_press(a, floor):
    R = rx(-40)
    return [("box", a + np.array([0, 1.6, 0.6]) + R @ np.array([0, 0.3, 2.6]), (3.2, 0.6, 5.6), R),
            ("box", a + np.array([0, -0.6, -1.0]), (3.2, 3.0, 0.6)),
            ("box", a + np.array([0, -6.3, 3.6]), (4.2, 0.5, 4.2), rx(40)),
            ("cyl", a + np.array([2.4, -2.0, -0.6]), a + np.array([2.4, -8.5, 5.6]), 0.2),
            ("cyl", a + np.array([-2.4, -2.0, -0.6]), a + np.array([-2.4, -8.5, 5.6]), 0.2)]


def _hack_squat(a, floor):
    R = rx(-25)
    return [("box", a + np.array([0, 1.3, 0]) + R @ np.array([0, 0.3, 3.0]), (3.4, 0.6, 7.5), R),
            ("box", (a[0], a[1] - 2.2, floor + 0.5), (4.4, 4.0, 1.0), rx(18)),
            ("cyl", a + np.array([2.3, 3.4, -5.5]), a + np.array([2.3, -1.2, 7.5]), 0.2),
            ("cyl", a + np.array([-2.3, 3.4, -5.5]), a + np.array([-2.3, -1.2, 7.5]), 0.2)]


def _smith(a, floor):
    out = []
    for s in (1, -1):
        out.append(("cyl", np.array([s * 8.6, a[1], floor]), np.array([s * 8.6, a[1], floor + 21.0]), 0.22))
    out.append(("box", (0, a[1], floor + 21.0), (17.6, 0.5, 0.5)))
    return out


def _lat_pulldown(a, floor):
    return _seat(a, 0, floor, back=0.1)[:1] + [
        ("box", (a[0], a[1] - 1.0, a[2] + 0.5), (3.6, 1.4, 0.7)),
        ("box", (a[0], a[1] + 3.2, floor + 11.0), (1.2, 1.2, 22.0)),
        ("box", (a[0], a[1] + 1.2, floor + 21.6), (1.0, 5.2, 0.8)),
        ("box", (a[0], a[1], (floor + a[2] - 1.2) / 2), (1.8, 1.2, max(a[2] - 1.2 - floor, 0.3)))]


MACHINES = {
    "leg_press": _leg_press,
    "leg_extension": lambda a, f: _seat(a, 12, f) + [("cyl", a + np.array([-1.9, -4.6, -4.4]), a + np.array([1.9, -4.6, -4.4]), 0.45)],
    "leg_curl": lambda a, f: _seat(a, 12, f) + [("cyl", a + np.array([-1.9, -8.0, -1.9]), a + np.array([1.9, -8.0, -1.9]), 0.45),
                                                ("box", a + np.array([0, -3.0, 1.0]), (3.4, 1.6, 0.7))],
    "hack_squat": _hack_squat,
    "chest_press": lambda a, f: _seat(a, 8, f) + [("box", (a[0], a[1] + 2.6, f + 9.0), (1.4, 1.4, 18.0))],
    "shoulder_press": lambda a, f: _seat(a, 5, f, back=6.5) + [("box", (a[0], a[1] + 2.6, f + 10.0), (1.4, 1.4, 20.0))],
    "pec_deck": lambda a, f: _seat(a, 4, f, back=6.5) + [("box", (a[0], a[1] + 2.4, f + 10.0), (1.4, 1.4, 20.0))],
    "smith": _smith,
    "seated_row": lambda a, f: [("box", (a[0], a[1] - 1.0, a[2] - 1.2), (3.0, 4.6, 0.6)),
                               ("box", (a[0], a[1] - 9.5, f + 5.0), (1.4, 1.4, 10.0)),
                               ("box", (a[0], a[1] - 7.6, a[2] - 2.6), (3.6, 0.6, 2.6), rx(-20)),
                               ("box", (a[0], a[1] - 4.5, (f + a[2] - 1.5) / 2), (1.2, 7.0, max(a[2] - 1.5 - f, 0.3)))],
    "lat_pulldown": _lat_pulldown,
    "calf": lambda a, f: [("box", (a[0], a[1] - 0.4, f + 0.5), (4.4, 2.2, 1.0)),
                          ("box", (a[0], a[1] + 3.0, f + 9.5), (1.4, 1.4, 19.0))],
}


def machine(kind, anchor, floor=0.0):
    """Blocks for a machine, placed from the hip centre (anchor); the user faces -y."""
    return MACHINES[kind](_v(anchor), floor)
