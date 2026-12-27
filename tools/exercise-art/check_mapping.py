"""Every exercise that had a picture must map to a recipe that exists, or be listed in unposed.md.

python3.13 check_mapping.py     exits non-zero and says what is wrong
"""
import sys, os, json
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE); sys.path.insert(0, os.path.dirname(HERE))


def problems(coverage, mapping, recipes, unposed_text):
    out = []
    for c in coverage:
        row = mapping.get(c["id"])
        if row is None:
            out.append(f'not mapped: {c["name"]} ({c["id"]})')
        elif row.get("recipe") is None:
            if c["name"] not in unposed_text:
                out.append(f'no picture and not listed in unposed.md: {c["name"]}')
        elif row["recipe"] not in recipes:
            out.append(f'recipe not written: {row["recipe"]} (for {c["name"]})')
    used = {r.get("recipe") for r in mapping.values()}
    out += [f"recipe used by no exercise: {r}" for r in sorted(set(recipes) - used)]
    return out


if __name__ == "__main__":
    import recipes
    cov = json.load(open(os.path.join(HERE, "coverage.json")))
    mp = json.load(open(os.path.join(HERE, "mapping.json")))
    up = os.path.join(HERE, "unposed.md")
    bad = problems(cov, mp, set(recipes.ALL), open(up).read() if os.path.exists(up) else "")
    print("\n".join(bad) if bad else f"ok: {len(cov)} exercises, {len(recipes.ALL)} recipes")
    sys.exit(1 if bad else 0)
