"""python3.13 compose.py <dir> [scale] : bodymap.json -> preview.svg + preview.png in the app's dark theme."""
import sys, os, json
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "pylib"))
import pymupdf

D = sys.argv[1]
SCALE = float(sys.argv[2]) if len(sys.argv) > 2 else 4.0
bm = json.load(open(os.path.join(D, "bodymap.json")))
W, H = bm["viewBox"][2], bm["viewBox"][3]
C = dict(bg="#0A0A0B", s1="#111113", s2="#17171A", s3="#212127", t1="#F4F4F5", t2="#97979E", t3="#5B5B63", warn="#FFC24B")
TINT = {"none": C["s3"], "low": C["t3"], "medium": C["t2"], "high": C["t1"]}
# made-up training week: a push-heavy lifter who skips legs a bit
DEMO = {"Chest": "high", "Front Delts": "high", "Triceps": "medium", "Side Delts": "medium", "Abs": "low",
        "Biceps": "medium", "Lats": "high", "Upper Back": "medium", "Traps": "low", "Rear Delts": "low",
        "Quads": "medium", "Glutes": "low", "Hamstrings": "none", "Calves": "none", "Forearms": "low",
        "Lower Back": "medium", "Obliques": "none", "Adductors": "none", "Neck": "none"}
NEGLECTED = {"Hamstrings", "Calves"}
MODE = sys.argv[3] if len(sys.argv) > 3 else "demo"
def hash_(n): return sum(ord(c) for c in n)


def body(view, ox):
    v = bm["views"][view]
    out = [f'<g transform="translate({ox},0)">', f'<path d="{v["outline"]}" fill="{C["s2"]}"/>']
    for half in ("", f' transform="translate({W},0) scale(-1,1)"'):
        out.append(f"<g{half}>")
        for s in v["shapes"]:
            t = DEMO.get(s["region"], "none") if MODE == "demo" else ["low", "medium", "high"][hash_(s["name"]) % 3]
            st = f' stroke="{C["warn"]}" stroke-width="0.5" stroke-dasharray="1.6 1.4"' if (MODE == "demo" and s["region"] in NEGLECTED) else ""
            out.append(f'<path d="{s["d"]}" fill="{TINT[t]}"{st}/>')
        out.append("</g>")
    out.append("</g>")
    return "\n".join(out)


PAD = 8
tw = 2 * W + 3 * PAD; th = H + 2 * PAD
svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {tw} {th}" width="{tw*SCALE}" height="{th*SCALE}">'
       f'<rect width="{tw}" height="{th}" fill="{C["bg"]}"/>'
       f'<g transform="translate(0,{PAD})">{body("front", PAD)}{body("back", W + 2 * PAD)}</g></svg>')
open(os.path.join(D, f"preview_{MODE}.svg"), "w").write(svg)
doc = pymupdf.open(stream=svg.encode(), filetype="svg")
doc[0].get_pixmap(dpi=72).save(os.path.join(D, f"preview_{MODE}.png"))
print("ok", tw * SCALE, th * SCALE)
