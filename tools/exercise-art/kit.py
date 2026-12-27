"""Equipment as simple solids. Recognisable, not detailed.

A solid is ("cyl", p0, p1, radius), ("box", centre, size), ("box", centre, size, rot3x3) or ("ball", centre, radius).
Units are decimetres, z up. `floor` is the height of the ground in the scene.

Equipment is drawn in two flat tones. A solid may end with a tone name: "base" (pads, bars, weights)
or "shade" (frames, recesses), which the picture draws darker. `build` turns the plain blocks the
movement families ask for into furniture: a block becomes a pad on a frame, a tall block a tower.
"""
import math
import numpy as np
from rig import rx, unit

X = np.array([1.0, 0, 0]); Y = np.array([0, 1.0, 0]); Z = np.array([0, 0, 1.0])


def _v(p):
    return np.asarray(p, float)


TONES = ("base", "shade")


def tone(item):
    """The tone a solid is tagged with, or None."""
    return item[-1] if isinstance(item[-1], str) and item[-1] in TONES else None


def bare(item):
    """The solid without its tone tag."""
    return item[:-1] if tone(item) else item


def toned(solids, name):
    return [bare(s) + (name,) for s in solids]


def shade(solids):
    return toned(solids, "shade")


def base(solids):
    return toned(solids, "base")


def _perp(axis):
    a = unit(axis)
    p = np.cross(a, Z)
    return unit(p) if np.linalg.norm(p) > 1e-6 else X.copy()


def plate(c, axis=X, r=2.2, w=0.45, faces=(1, -1)):
    """A weight plate: a disc with a recessed ring and a hub on the faces that show."""
    c = _v(c); a = unit(axis)
    out = [("cyl", c - a * w / 2, c + a * w / 2, r)]
    for s in faces:
        f = c + s * a * w / 2
        out.append(("cyl", f - s * a * 0.02, f + s * a * 0.04, r * 0.8, "shade"))
        out.append(("cyl", f - s * a * 0.02, f + s * a * 0.09, r * 0.34))
    return out


def _stack(c, a, s, x0, plates):
    """Plates on a sleeve from x0 outward (s = +1 or -1 along a): a big pair, a smaller one, a collar."""
    out = []
    x = x0
    sizes = [(plates, 0.36), (plates * 0.7, 0.28)]
    for i, (r, w) in enumerate(sizes):
        faces = (-s,) if i == 0 else (s,) if i == len(sizes) - 1 else ()
        out += plate(c + s * (x + w / 2) * a, a, r, w, faces)
        x += w
        if i < len(sizes) - 1:                      # a dark gap, so the plates read as separate
            out.append(("cyl", c + s * x * a, c + s * (x + 0.07) * a, r * 0.93, "shade"))
            x += 0.07
    out.append(("cyl", c + s * x * a, c + s * (x + 0.3) * a, 0.36, "shade"))      # collar
    return out


def barbell(c, axis=X, plates=2.2, half=8.6, px=6.4, loaded=True):
    c = _v(c); a = unit(axis)
    out = [("cyl", c - half * a, c + half * a, 0.13)]
    for s in (1, -1):
        out.append(("cyl", c + s * (px - 0.3) * a, c + s * px * a, 0.34))            # shoulder of the sleeve
        out.append(("cyl", c + s * px * a, c + s * half * a, 0.22))                  # sleeve
        if loaded:
            out += _stack(c, a, s, px, plates)
    return out


def ez_bar(c, half=6.0, px=4.4, plates=1.5):
    c = _v(c)
    xs = [-half, -2.4, -1.5, -0.6, 0.6, 1.5, 2.4, half]
    ys = [0, 0, -0.3, 0.1, 0.1, -0.3, 0, 0]
    out = [("cyl", c + np.array([xs[i], ys[i], 0]), c + np.array([xs[i + 1], ys[i + 1], 0]), 0.13) for i in range(7)]
    for s in (1, -1):
        out.append(("cyl", c + s * (px - 0.25) * X, c + s * px * X, 0.3))
        out.append(("cyl", c + s * px * X, c + s * half * X, 0.2))
        out += plate(c + s * (px + 0.22) * X, X, plates, 0.42)
        out.append(("cyl", c + s * (px + 0.44) * X, c + s * (px + 0.7) * X, 0.33, "shade"))
    return out


def trap_bar(c, plates=2.2):
    c = _v(c)
    hexp = [np.array(p) for p in ((3.2, 0, 0), (2.2, 2.6, 0), (-2.2, 2.6, 0), (-3.2, 0, 0), (-2.2, -2.6, 0), (2.2, -2.6, 0))]
    out = [("cyl", c + hexp[i], c + hexp[(i + 1) % 6], 0.13) for i in range(6)]
    for s in (1, -1):
        out.append(("cyl", c + s * 3.2 * X, c + s * 7.0 * X, 0.13))
        out += _stack(c, X, s, 5.0, plates)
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
        out.append(("cyl", c + s * 0.47 * a, c + s * 0.56 * a, head * 0.62, "shade"))      # collar
        out.append(("cyl", c + s * 0.55 * a, c + s * 1.15 * a, head))
        out.append(("cyl", c + s * 1.13 * a, c + s * 1.18 * a, head * 0.7, "shade"))       # end face
        out.append(("cyl", c + s * 1.13 * a, c + s * 1.22 * a, head * 0.26))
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


def _frame(c, top, floor, long_axis, length, across, post=0.22):
    """A bench frame under a pad: a spine, two posts and two feet across. Shade."""
    c = _v(c); a = unit(long_axis)
    x = unit(np.cross(Z, a))
    out = [("cyl", np.array([c[0], c[1], top - 0.2]) - a * length * 0.42, np.array([c[0], c[1], top - 0.2]) + a * length * 0.42, 0.24)]
    for s in (1, -1):
        q = np.array([c[0], c[1], 0.0]) + s * a * length * 0.34
        out.append(("cyl", q + Z * (top - 0.2), q + Z * (floor + 0.15), post))
        out.append(("cyl", q + Z * (floor + 0.17) - x * across / 2, q + Z * (floor + 0.17) + x * across / 2, 0.17))
    return shade(out)


def _stool_frame(c, top, floor, w, d):
    c = _v(c)
    q = np.array([c[0], c[1], 0.0])
    out = [("cyl", q + Z * top, q + Z * (floor + 0.15), 0.3)]
    for ax, n in ((X, w), (Y, d)):
        out.append(("cyl", q + Z * (floor + 0.17) - ax * n * 0.5, q + Z * (floor + 0.17) + ax * n * 0.5, 0.17))
    return shade(out)


PAD = 0.6       # how thick a pad is


def table(c, size):
    """A block as furniture: a pad the size of its top on a frame down to its bottom. c is the block's centre."""
    c = _v(c); w, d, h = (float(v) for v in size)
    top = c[2] + h / 2; floor = c[2] - h / 2
    out = [("box", (c[0], c[1], top - PAD / 2), (w, d, PAD), "base")]
    if max(w, d) / min(w, d) < 1.6:
        return out + _stool_frame(c, top - PAD, floor, w * 0.9, d * 0.9)
    long_axis, length, across = (Y, d, w) if d >= w else (X, w, d)
    return out + _frame(c, top - PAD, floor, long_axis, length, across * 0.95)


def tower(c, size):
    """A tall block as a machine tower: two uprights, a weight stack between them, a cap and a foot."""
    c = _v(c); w, d, h = (float(v) for v in size)
    z0 = c[2] - h / 2
    out = []
    for s in (1, -1):
        out.append(("box", (c[0] + s * 0.62, c[1], c[2]), (0.26, 0.4, h), "base"))
    out.append(("box", (c[0], c[1], z0 + h - 0.2), (1.6, 0.6, 0.4), "base"))
    out.append(("box", (c[0], c[1], z0 + 0.14), (2.2, 1.5, 0.28), "base"))
    out.append(("box", (c[0], c[1], z0 + 0.3 + h * 0.21), (0.94, 0.5, h * 0.42), "shade"))
    return out


def build(solids):
    """Turn the plain upright blocks in a movement's equipment into furniture.

    Only untagged boxes that stand square (no rotation) and are at least 1.4 high are changed:
    slim ones (1.0 to 1.6 across) become towers, wider ones tables. Everything else is kept.
    """
    out = []
    for s in solids:
        if s[0] != "box" or tone(s) or len(s) > 3:
            out.append(s); continue
        w, d, h = (float(v) for v in s[2])
        if h < 1.4 or max(w, d) < 1.0:
            out.append(s)
        elif max(w, d) <= 1.6 and h >= 6.0:
            out += tower(s[1], s[2])
        elif min(w, d) >= 1.9:
            out += table(s[1], s[2])
        else:
            out.append(s)
    return out


def bench(y0, y1, top, incline_deg=0, width=3.0, floor=0.0, seat=3.2, thick=PAD):
    """A bench along y from y0 (hips) to y1 (head). incline_deg tilts the back pad up (+) or down (-)."""
    if incline_deg == 0:
        c = (0, (y0 + y1) / 2, (floor + top) / 2)
        return table(c, (width, y1 - y0, top - floor))
    hinge = np.array([0, y0 + seat, top])
    L = (y1 - y0 - seat)
    R = rx(incline_deg)
    out = [("box", (0, y0 + seat / 2 - 0.1, top - thick / 2), (width, seat - 0.2, thick), "base"),
           ("box", hinge + R @ np.array([0, L / 2, -thick / 2]), (width, L, thick), R, "base")]
    under = top - thick
    back = hinge + R @ np.array([0, L * 0.78, -thick])
    yb = max(back[1], y0 + seat + 1.0)
    frame = [("cyl", np.array([0, y0 + 0.5, under - 0.2]), np.array([0, yb, under - 0.2]) if incline_deg > 0 else np.array([0, y0 + seat, under - 0.2]), 0.24)]
    if incline_deg > 0:
        frame.append(("cyl", back, np.array([0, yb, floor + 0.15]), 0.2))                     # prop behind the back pad
        feet_y = (y0 + 0.8, yb)
        frame.append(("cyl", np.array([0, y0 + 0.8, floor + 0.17]), np.array([0, yb, floor + 0.17]), 0.17))
    else:
        feet_y = (y0 + 0.8, back[1])
        frame.append(("cyl", np.array([0, y0 + seat, under - 0.2]), back, 0.24))
        frame.append(("cyl", back, np.array([0, back[1], floor + 0.15]), 0.2))
    frame.append(("cyl", np.array([0, y0 + 0.8, under - 0.2]), np.array([0, y0 + 0.8, floor + 0.15]), 0.22))
    for y in feet_y:
        frame.append(("cyl", np.array([-width * 0.48, y, floor + 0.17]), np.array([width * 0.48, y, floor + 0.17]), 0.17))
    return out + shade(frame)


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
    return tower((b[0], b[1], floor + height / 2), (width, width, height))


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
           ("cyl", np.array([a[0], a[1] - 1.0, seat_top - 0.6]), np.array([a[0], a[1] - 1.0, floor + 0.15]), 0.3, "shade"),
           ("cyl", np.array([a[0] - width * 0.5, a[1] - 1.0, floor + 0.17]), np.array([a[0] + width * 0.5, a[1] - 1.0, floor + 0.17]), 0.17, "shade"),
           ("cyl", np.array([a[0], a[1] - 3.0, floor + 0.17]), np.array([a[0], a[1] + 2.4, floor + 0.17]), 0.17, "shade")]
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
