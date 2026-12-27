"""Camera maths shared by the renderer and the tests: where the camera sits and what it must fit."""
import math
import numpy as np

SCALE = 22.0     # default width of the view, decimetres: a standing figure fills about 80% of the frame
FILL = 0.92      # how much of the frame the scene may use when the view has to grow


def basis(yaw, el):
    """(toward camera, right, up) for a camera circling the body: yaw 0 looks at its front, 180 at its back."""
    ya, e = math.radians(yaw), math.radians(el)
    d = np.array([math.sin(ya) * math.cos(e), -math.cos(ya) * math.cos(e), math.sin(e)])
    right = np.cross(-d, [0, 0, 1.0]); right /= np.linalg.norm(right)
    up = np.cross(right, -d)
    return d, right, up


def project(yaw, el, centre, pts):
    _, right, up = basis(yaw, el)
    q = np.asarray(pts, float) - np.asarray(centre, float)
    return q @ right, q @ up


def solid_points(solids):
    """Points that bound each solid."""
    out = []
    for s in solids:
        if isinstance(s[-1], str) and len(s) > 1:      # a tone tag
            s = s[:-1]
        if s[0] == "cyl":
            p0, p1, r = np.asarray(s[1], float), np.asarray(s[2], float), s[3]
            a = p1 - p0; a /= np.linalg.norm(a) + 1e-12
            n1 = np.cross(a, [0, 0, 1.0])
            if np.linalg.norm(n1) < 1e-6:
                n1 = np.array([1.0, 0, 0])
            n1 /= np.linalg.norm(n1); n2 = np.cross(a, n1)
            for p in (p0, p1):
                for k in range(8):
                    out.append(p + r * (math.cos(k * math.pi / 4) * n1 + math.sin(k * math.pi / 4) * n2))
        elif s[0] == "ball":
            c = np.asarray(s[1], float)
            for ax in np.eye(3):
                out += [c + s[2] * ax, c - s[2] * ax]
        else:
            c = np.asarray(s[1], float); h = np.asarray(s[2], float) / 2
            R = np.asarray(s[3], float) if len(s) > 3 else np.eye(3)
            for sx in (-1, 1):
                for sy in (-1, 1):
                    for sz in (-1, 1):
                        out.append(c + R @ (h * np.array([sx, sy, sz])))
    return np.array(out) if out else np.zeros((0, 3))


def fit(yaw, el, pts, scale=None, centre=None):
    """Centre the view on the points and widen it only if they do not fit. Returns (centre, scale)."""
    _, right, up = basis(yaw, el)
    u, v = project(yaw, el, (0, 0, 0), pts)
    if centre is None:
        centre = right * (u.min() + u.max()) / 2 + up * (v.min() + v.max()) / 2
    if scale is None:
        scale = max(SCALE, max(u.max() - u.min(), v.max() - v.min()) / FILL)
    return np.asarray(centre, float), float(scale)
