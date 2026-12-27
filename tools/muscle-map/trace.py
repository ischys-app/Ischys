"""python3.13 trace.py <dir>  : id maps -> vector shapes (bodymap.json) + preview SVG/PNG."""
import sys, os, json
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE); sys.path.insert(0, os.path.join(HERE, "pylib"))
import numpy as np
import contourpy
import shapely
from shapely.geometry import Polygon, MultiPolygon
from shapely.ops import unary_union

D = sys.argv[1]
RES = 2800; PPU = RES / 18.0; CZ = 0.4653
K = 12.0            # viewBox units per decimetre
ZTOP = 9.3; CX = 50.0; VB_W = 100.0; VB_H = 212.0
INSET = 0.05        # muscles stop short of the body outline
GAP = 0.085         # channel between neighbouring muscles
ROUND = 0.07        # corner rounding
import shapes as S


def blur(a, sigma):
    r = int(3 * sigma) + 1
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma) ** 2); k /= k.sum()
    a = np.apply_along_axis(lambda m: np.convolve(m, k, mode="same"), 0, a)
    return np.apply_along_axis(lambda m: np.convolve(m, k, mode="same"), 1, a)


def mask_to_geom(mask, sx, sigma):
    """Boolean image -> shapely geometry in body coordinates."""
    rows = np.nonzero(mask.any(1))[0]; cols = np.nonzero(mask.any(0))[0]
    if len(rows) == 0:
        return Polygon()
    pad = int(4 * sigma) + 3
    r0, r1 = max(rows[0] - pad, 0), min(rows[-1] + pad + 1, mask.shape[0])
    c0, c1 = max(cols[0] - pad, 0), min(cols[-1] + pad + 1, mask.shape[1])
    f = blur(mask[r0:r1, c0:c1].astype(np.float32), sigma)
    f = np.pad(f, 1)
    cg = contourpy.contour_generator(z=f, fill_type=contourpy.FillType.OuterOffset)
    polys = []
    pts_list, off_list = cg.filled(0.5, 10.0)
    for pts, offs in zip(pts_list, off_list):
        rings = [pts[offs[i]:offs[i + 1]] for i in range(len(offs) - 1)]
        conv = []
        for ring in rings:
            col = ring[:, 0] - 1 + c0 + 0.5; row = ring[:, 1] - 1 + r0 + 0.5
            x = sx * (col - RES / 2) / PPU; z = CZ + (RES / 2 - row) / PPU
            conv.append(np.stack([x, z], 1))
        if len(conv[0]) >= 4:
            polys.append(Polygon(conv[0], [h for h in conv[1:] if len(h) >= 4]).buffer(0))
    return unary_union(polys)


def parts(g):
    if g.is_empty:
        return []
    return list(g.geoms) if isinstance(g, (MultiPolygon, shapely.GeometryCollection)) else [g]


def ring_path(coords, mirror=False):
    p = np.asarray(coords)[:-1]
    X = CX + K * p[:, 0] * (-1 if mirror else 1); Y = K * (ZTOP - p[:, 1])
    q = np.stack([X, Y], 1)
    n = len(q)
    if n < 3:
        return ""
    f = lambda v: ("%.2f" % v).rstrip("0").rstrip(".")
    d = [f"M{f(q[0,0])} {f(q[0,1])}"]
    for i in range(n):
        p0, p1, p2, p3 = q[i - 1], q[i], q[(i + 1) % n], q[(i + 2) % n]
        seg = np.linalg.norm(p2 - p1) / 3
        h1 = (p2 - p0) / 6; h2 = (p3 - p1) / 6
        n1 = np.linalg.norm(h1); n2 = np.linalg.norm(h2)
        if n1 > seg: h1 = h1 * seg / n1
        if n2 > seg: h2 = h2 * seg / n2
        c1 = p1 + h1; c2 = p2 - h2
        d.append(f"C{f(c1[0])} {f(c1[1])} {f(c2[0])} {f(c2[1])} {f(p2[0])} {f(p2[1])}")
    return "".join(d) + "Z"


def geom_path(g, tol=0.008):
    out = []
    for poly in parts(g):
        if not isinstance(poly, Polygon) or poly.area < 0.004:
            continue
        poly = poly.simplify(tol)
        out.append(ring_path(poly.exterior.coords))
        for h in poly.interiors:
            out.append(ring_path(h.coords))
    return "".join(out)


result = {"viewBox": [0, 0, VB_W, VB_H], "views": {}}
for view, lst in (("front", S.FRONT), ("back", S.BACK)):
    z = np.load(os.path.join(D, f"canon_{view}.npz"))
    cx, cz, armw, alpha = z["cx"], z["cz"], z["armw"], z["alpha"]
    sx = 1 if view == "front" else -1
    sil = mask_to_geom(alpha, sx, 1.6)
    if view == "front":   # fit every body to the same viewBox height
        _, zmin, _, zmax = sil.bounds
        K = (VB_H - 4.0) / (zmax - zmin); ZTOP = zmax + 2.0 / K
        globals()["K"] = K; globals()["ZTOP"] = ZTOP
    sil_in = sil.buffer(-INSET)
    half = alpha & (cx > 0)
    shapes = []
    for region, name, part, poly in S.resolved(lst):
        x0, z0, x1, z1 = poly.bounds
        m = half & (cx >= x0) & (cx <= x1) & (cz >= z0) & (cz <= z1)
        if part == "torso":
            m &= armw < 0.55
        elif part == "arm":
            m &= armw > 0.45
        rr, cc = np.nonzero(m)
        inside = shapely.contains_xy(poly, cx[rr, cc].astype(float), cz[rr, cc].astype(float))
        mask = np.zeros_like(alpha); mask[rr[inside], cc[inside]] = True
        g = mask_to_geom(mask, sx, 1.4)
        if sx < 0:
            pass
        g = g.intersection(sil_in)
        g = g.buffer(-0.025).buffer(0.05).buffer(-0.025)
        g = unary_union([p for p in parts(g) if isinstance(p, Polygon) and p.area > 0.01])
        d = geom_path(g)
        if d:
            shapes.append({"region": region, "name": name, "d": d})
        else:
            print("EMPTY", view, name)
    result["views"][view] = {"outline": geom_path(sil.simplify(0.01), tol=0.01), "shapes": shapes}
    print(view, "shapes", len(shapes), "bytes", sum(len(s["d"]) for s in shapes), "outline", len(result["views"][view]["outline"]))
json.dump(result, open(os.path.join(D, "bodymap.json"), "w"))
