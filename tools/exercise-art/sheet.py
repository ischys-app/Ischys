"""Contact sheet of the art, for checking every movement by eye.

python3.13 sheet.py <male_dir> <female_dir> <out.html> [--png <file>] [--figs male,female] [--per-row N] [slug ...]

Each row is one movement: three frames of the male figure, three of the female, and the catalog
exercises that use it (from mapping.json). Lit muscles are those of the first exercise listed.
"""
import sys, os, json
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "pylib"))
ROOT = os.path.dirname(os.path.dirname(HERE))

# design README: body text3, equipment text2, idle text2 at 28%, helper accent at 45%, main accent
COL = dict(shade="#6F6F75", bg="#0A0A0B", card="#111113", body="#5B5B63", equip="#97979E", idle="#97979E", accent="#FF4A1C", text="#F4F4F5", sub="#97979E")
ALIASES = {"Soleus": ["Calves"], "Brachialis": ["Biceps"], "Serratus": ["Obliques"], "Abductors": ["Glutes"],
           "Shoulders": ["Front Delts", "Side Delts", "Rear Delts"]}


def uses():
    """slug -> [(exercise name, main regions, helper regions)] from mapping.json and the catalog."""
    path = os.path.join(HERE, "mapping.json")
    if not os.path.exists(path):
        return {}
    cat = json.load(open(os.path.join(ROOT, "frontend", "assets", "catalog", "catalog.json")))
    muscle = {m["id"]: m["name"] for m in cat["muscles"]}
    ex = {e["id"]: e for e in cat["exercises"]}
    region = lambda ids: [r for i in ids if i for r in ALIASES.get(muscle.get(i, ""), [muscle.get(i, "")])]
    out = {}
    for eid, row in json.load(open(path)).items():
        if row.get("recipe") and eid in ex:
            e = ex[eid]
            out.setdefault(row["recipe"], []).append((e["name"], region([e.get("primaryMuscleId")]), region(e.get("secondaryMuscleIds") or [])))
    return out


def frame_svg(f, main, helper, x, y, size, vb=1000):
    s = size / vb
    out = [f'<g transform="translate({x},{y}) scale({s})"><path d="{f["body"]}" fill="{COL["body"]}"/><path d="{f["equipment"]}" fill="{COL["equip"]}"/><path d="{f.get("shade", "")}" fill="{COL["shade"]}"/>']
    for want in (0, 1, 2):
        for r, d in f["regions"].items():
            role = 2 if r in main else 1 if r in helper else 0
            if role == want:
                fill, op = ((COL["idle"], 0.28), (COL["accent"], 0.45), (COL["accent"], 1))[want]
                out.append(f'<path d="{d}" fill="{fill}" fill-opacity="{op}"/>')
    return "".join(out) + "</g>"


def main(argv):
    png, figs, per_row = None, ("male", "female"), 1
    for flag in ("--png", "--figs", "--per-row"):
        if flag in argv:
            i = argv.index(flag); val = argv[i + 1]; argv = argv[:i] + argv[i + 2:]
            if flag == "--png": png = val
            elif flag == "--figs": figs = tuple(val.split(","))
            else: per_row = int(val)
    dirs = {"male": argv[0], "female": argv[1]}
    art = {fig: json.load(open(os.path.join(dirs[fig], "art.json")))["art"] if os.path.exists(os.path.join(dirs[fig], "art.json")) else {}
           for fig in figs}
    out = argv[2]
    slugs = argv[3:] or sorted(set().union(*[set(a) for a in art.values()]))
    used = uses()
    C, PAD, LABEL = (200, 8, 34) if per_row == 1 else (150, 6, 26)
    cellw = len(figs) * (3 * (C + PAD) + PAD)
    rows, y = [], 0
    for n, slug in enumerate(slugs):
        x0 = PAD + (n % per_row) * cellw
        names = used.get(slug, [])
        main_r, help_r = (names[0][1], names[0][2]) if names else ([], [])
        label = slug + ("  ·  " + " | ".join(nm for nm, _, _ in names) if names else "")
        if per_row > 1:
            label = label[:70]
        rows.append(f'<text x="{x0}" y="{y + LABEL - 10}" fill="{COL["text"]}" font-family="-apple-system,Helvetica,sans-serif" font-size="{14 if per_row == 1 else 12}">{label.replace("&", "&amp;")}</text>')
        x = x0
        for fig in figs:
            a = art[fig].get(slug)
            for i in range(3):
                rows.append(f'<rect x="{x}" y="{y + LABEL}" width="{C}" height="{C}" rx="12" fill="{COL["card"]}"/>')
                if a and i < len(a["frames"]):
                    rows.append(frame_svg(a["frames"][i], main_r, help_r, x, y + LABEL, C))
                x += C + PAD
            x += PAD
        if n % per_row == per_row - 1 or n == len(slugs) - 1:
            y += LABEL + C + PAD
    W = PAD + per_row * cellw
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {y}" width="{W}" height="{y}"><rect width="{W}" height="{y}" fill="{COL["bg"]}"/>{"".join(rows)}</svg>'
    open(out, "w").write(f'<!doctype html><meta charset="utf-8"><title>Exercise art</title><body style="margin:0;background:{COL["bg"]}">{svg}</body>')
    if png:
        import pymupdf
        pymupdf.open(stream=svg.encode(), filetype="svg")[0].get_pixmap(dpi=96).save(png)
    print("sheet", out, len(slugs), "movements")


if __name__ == "__main__":
    main(sys.argv[1:])
