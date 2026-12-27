"""Lookup maps -> flat vector frames.

python3.13 trace.py [--work <dir>] <outdir> [slug ...]   writes or merges <outdir>/art.json
python3.13 trace.py --size <outdir>                      prints the size of what is there

art.json: {"viewBox": [0, 0, 1000, 1000], "art": {slug: {"tight": [x, y, w, h],
          "frames": [{"body": d, "equipment": d, "shade": d, "regions": {RegionName: d}}, ...]}}}
"shade" is the part of the equipment drawn in its darker tone, over "equipment".
Paths are closed polylines on the integer grid: "M x y l dx dy dx dy ... z".
"""
import sys, os, json
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "pylib")); sys.path.append(os.path.join(os.path.dirname(HERE), "muscle-map"))
import numpy as np
import shapely
from shapely.geometry import Polygon, MultiPolygon
from shapely.ops import unary_union

VB = 1000
GAP = 1.5          # channel between neighbouring muscles
MARGIN = 0.06      # around the tight box, each side (design README)
HAND_CLOSE = 5.5   # gaps between fingers narrower than twice this are filled
HAND_ROUND = 2.2   # and the hand's outline is rounded by this much


def parts(g):
    if g.is_empty:
        return []
    return list(g.geoms) if isinstance(g, (MultiPolygon, shapely.GeometryCollection)) else [g]


def _ring(coords):
    q = np.clip(np.rint(np.asarray(coords, float)[:-1]), 0, VB).astype(int)
    keep = [0]
    for i in range(1, len(q)):
        if (q[i] != q[keep[-1]]).any():
            keep.append(i)
    if len(keep) > 1 and (q[keep[-1]] == q[keep[0]]).all():
        keep.pop()
    if len(keep) < 3:
        return ""
    q = q[keep]
    out = [f"M{q[0, 0]} {q[0, 1]}l"]
    first = True
    for n in np.diff(q, axis=0).ravel():
        out.append(str(n) if first or n < 0 else " " + str(n))
        first = False
    return "".join(out) + "z"


def path_of(g, tol=1.2, amin=6.0):
    """Path data for a geometry: every polygon's outline and holes, simplified, on the integer grid."""
    out = []
    for poly in parts(g):
        if not isinstance(poly, Polygon) or poly.area < amin:
            continue
        poly = poly.simplify(tol)
        if poly.is_empty or not isinstance(poly, Polygon):
            continue
        ext = _ring(poly.exterior.coords)
        if not ext:
            continue
        out.append(ext)
        for h in poly.interiors:
            if Polygon(h).area >= amin:
                out.append(_ring(h.coords))
    return "".join(out)


def tight_box(bounds, margin=MARGIN):
    """Square box around every (x0, y0, x1, y1), with a margin, kept inside the view box. Integers."""
    b = np.asarray(bounds, float)
    x0, y0, x1, y1 = b[:, 0].min(), b[:, 1].min(), b[:, 2].max(), b[:, 3].max()
    side = min(int(round(max(x1 - x0, y1 - y0) * (1 + 2 * margin))), VB)
    x = int(round((x0 + x1) / 2 - side / 2)); y = int(round((y0 + y1) / 2 - side / 2))
    return [min(max(x, 0), VB - side), min(max(y, 0), VB - side), side, side]


def blur(a, sigma):
    r = int(3 * sigma) + 1
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma) ** 2); k /= k.sum()
    a = np.apply_along_axis(lambda m: np.convolve(m, k, mode="same"), 0, a)
    return np.apply_along_axis(lambda m: np.convolve(m, k, mode="same"), 1, a)


def mask_to_geom(mask, sigma=1.2):
    import contourpy
    rows = np.nonzero(mask.any(1))[0]; cols = np.nonzero(mask.any(0))[0]
    if len(rows) == 0:
        return Polygon()
    s = VB / mask.shape[0]
    pad = int(4 * sigma) + 3
    r0, r1 = max(rows[0] - pad, 0), min(rows[-1] + pad + 1, mask.shape[0])
    c0, c1 = max(cols[0] - pad, 0), min(cols[-1] + pad + 1, mask.shape[1])
    f = np.pad(blur(mask[r0:r1, c0:c1].astype(np.float32), sigma), 1)
    cg = contourpy.contour_generator(z=f, fill_type=contourpy.FillType.OuterOffset)
    polys = []
    pts_list, off_list = cg.filled(0.5, 10.0)
    for pts, offs in zip(pts_list, off_list):
        rings = [pts[offs[i]:offs[i + 1]] for i in range(len(offs) - 1)]
        conv = [np.stack([(r[:, 0] - 1 + c0 + 0.5) * s, (r[:, 1] - 1 + r0 + 0.5) * s], 1) for r in rings]
        if len(conv[0]) >= 4:
            polys.append(Polygon(conv[0], [h for h in conv[1:] if len(h) >= 4]).buffer(0))
    return unary_union(polys)


def mitten(hand):
    """A hand's outline with the gaps between its fingers filled and its corners rounded."""
    return hand.buffer(HAND_CLOSE).buffer(-HAND_CLOSE - HAND_ROUND).buffer(HAND_ROUND)


def trace_frame(z, lists):
    """One frame's lookup maps -> ({"body", "equipment", "regions"}, bounds)."""
    cx, cz, armw, front, body, equip = (z[k] for k in ("cx", "cz", "armw", "front", "body", "equip"))
    ax = np.abs(cx)
    res = body.shape[0] / VB
    sil = mask_to_geom(body, 1.4 * res)
    mitt = None
    if "hand" in z and z["hand"].any():
        # Fingers are too small to draw one by one: close the gaps between them, so a hand is one
        # smooth shape (a mitten when open, a fist when it grips).
        hand = mask_to_geom(z["hand"], 1.2 * res)
        mitt = mitten(hand)
        sil = unary_union([sil, mitt])
    sil_in = sil.buffer(-1.75)
    by_region = {}
    for isfront, lst in lists.items():
        base = body & (front == isfront)
        for region, sname, part, poly in lst:
            x0, z0, x1, z1 = poly.bounds
            m = base & (ax >= x0) & (ax <= x1) & (cz >= z0) & (cz <= z1)
            if part == "torso":
                m &= armw < 0.55
            elif part == "arm":
                m &= armw > 0.45
            rr, cc = np.nonzero(m)
            if len(rr) == 0:
                continue
            inside = shapely.contains_xy(poly, ax[rr, cc].astype(float), cz[rr, cc].astype(float))
            for sgn in (1, -1):
                k = inside & (np.sign(cx[rr, cc]) == sgn)
                if k.sum() < 12 * res * res:
                    continue
                mask = np.zeros_like(body); mask[rr[k], cc[k]] = True
                gm = mask_to_geom(mask, 1.1 * res).intersection(sil_in)
                gm = gm.buffer(-GAP).buffer(GAP * 0.55)
                if not gm.is_empty:
                    by_region.setdefault(region, []).append(gm)
    eq = mask_to_geom(equip, 1.0 * res)
    if mitt is not None:
        eq = eq.difference(mitt.buffer(0.3))        # what the hand holds does not show through the fingers
    regions = {}
    for region, gs in by_region.items():
        d = "".join(path_of(x) for x in gs)
        if d:
            regions[region] = d
    sh = mask_to_geom(z["shade"], 1.0 * res).intersection(eq.buffer(-0.4)) if "shade" in z else Polygon()
    frame = {"body": path_of(sil, tol=1.0), "equipment": path_of(eq, tol=0.6, amin=1.5),
             "shade": path_of(sh, tol=0.6, amin=2.5), "regions": regions}
    bounds = [g.bounds for g in (sil, eq) if not g.is_empty]
    return frame, bounds


def frame_bytes(f):
    return len(f["body"]) + len(f["equipment"]) + len(f.get("shade", "")) + sum(len(k) + len(d) + 6 for k, d in f["regions"].items())


def load(outdir):
    p = os.path.join(outdir, "art.json")
    return json.load(open(p)) if os.path.exists(p) else {"viewBox": [0, 0, VB, VB], "art": {}}


def size(outdir):
    art = load(outdir)["art"]
    total = sum(frame_bytes(f) for a in art.values() for f in a["frames"])
    n = sum(len(a["frames"]) for a in art.values())
    print(f"{outdir}: {len(art)} movements, {n} frames, {total} bytes, {total / max(n, 1):.0f} bytes a frame")
    return total


def main(argv):
    if argv and argv[0] == "--size":
        size(argv[1]); return
    work = None
    if argv and argv[0] == "--work":
        work, argv = argv[1], argv[2:]
    outdir, names = argv[0], argv[1:]
    work = work or outdir
    import shapes as S
    lists = {True: list(S.resolved(S.FRONT)), False: list(S.resolved(S.BACK))}
    if not names:
        names = sorted({f.rsplit("_", 1)[0] for f in os.listdir(work) if f.endswith(".npz")})
    doc = load(outdir)
    for name in names:
        frames, bounds = [], []
        fi = 0
        while os.path.exists(os.path.join(work, f"{name}_{fi}.npz")):
            f, b = trace_frame(np.load(os.path.join(work, f"{name}_{fi}.npz")), lists)
            frames.append(f); bounds += b; fi += 1
        if not frames:
            raise SystemExit(f"no lookup maps for {name} in {work}")
        doc["art"][name] = {"tight": tight_box(bounds), "frames": frames}
        print(name, "frames", len(frames), "regions", [len(f["regions"]) for f in frames], "bytes", [frame_bytes(f) for f in frames])
    doc["art"] = dict(sorted(doc["art"].items()))
    os.makedirs(outdir, exist_ok=True)
    json.dump(doc, open(os.path.join(outdir, "art.json"), "w"), separators=(",", ":"))


if __name__ == "__main__":
    main(sys.argv[1:])
