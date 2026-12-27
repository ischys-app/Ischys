"""Physique pass and arm weights for the standing body. Shared by the art tools."""
import math
import numpy as np


def arm_weight(b):
    """Per vertex, how much of its skinning weight belongs to the arms (0..1)."""
    n = len(b.rest)
    armw = np.zeros(n); tot = np.zeros(n)
    armbones = b.descendants("upperarm01.L") | b.descendants("upperarm01.R")
    for bone, (idx, w) in b.weights.items():
        tot[idx] += w
        if bone in armbones:
            armw[idx] += w
    return np.where(tot > 0, armw / np.maximum(tot, 1e-9), 0)


def sculpt(b, v, armw, sa, sb, sc):
    """Wider shoulders (sa), narrower waist (sb), thicker arms (sc), as fractions, on the standing pose."""
    sh = b.head("upperarm01.L"); hip = b.head("upperleg01.L")
    zs, zh = sh[2], hip[2]; zw = zh + 0.42 * (zs - zh)
    z = v[:, 2]
    sig = np.where(z > zs, 0.55, 0.55 * (zs - zw))
    wide = sa * np.exp(-0.5 * ((z - zs) / sig) ** 2)
    narrow = sb * np.exp(-0.5 * ((z - zw) / (0.45 * (zs - zw))) ** 2)
    sgn = np.sign(v[:, 0])
    v = v.copy()
    # thicken the arms about their own axes first
    for sx in (1.0, -1.0):
        side = ".L" if sx > 0 else ".R"
        S = b.head("upperarm01" + side); E0 = b.head("lowerarm01" + side)
        W0 = b.head("wrist" + side) if ("wrist" + side) in b.bones else b.tail("lowerarm02" + side)
        ar, fr = math.radians(17.0), math.radians(21.0)
        E = S + np.linalg.norm(E0 - S) * np.array([sx * math.sin(ar), 0.0, -math.cos(ar)])
        fd = np.array([sx * math.sin(fr), -0.06, -math.cos(fr)]); fd /= np.linalg.norm(fd)
        Wp = E + np.linalg.norm(W0 - E0) * fd
        m = (armw > 0.02) & (sgn == sx)
        P = v[m]
        def near(A, Bp):
            d = Bp - A; t = np.clip(((P - A) @ d) / (d @ d), 0, 1)
            return A + t[:, None] * d, t
        c1, t1 = near(S, E); c2, t2 = near(E, Wp)
        use2 = np.linalg.norm(P - c2, axis=1) < np.linalg.norm(P - c1, axis=1)
        c = np.where(use2[:, None], c2, c1)
        # full at the upper arm, easing off toward the wrist
        k = np.where(use2, 1.0 - 0.55 * t2, 1.0)
        v[m] = c + (P - c) * (1 + sc * k * armw[m])[:, None]
    dx = (1 - armw) * (wide - narrow) * v[:, 0] + armw * sgn * sa * abs(sh[0])
    v[:, 0] += dx
    return v
