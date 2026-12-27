"""Load the MakeHuman CC0 base mesh and targets. Shared by the art tools."""
import os
import numpy as np

MH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "muscle-map", "mh")


def load_obj(group="body"):
    verts, faces = [], []
    cur = None
    with open(os.path.join(MH, "base.obj")) as f:
        for line in f:
            if line.startswith("v "):
                _, x, y, z = line.split()
                verts.append((float(x), float(y), float(z)))
            elif line.startswith("g "):
                cur = line.split()[1]
            elif line.startswith("f ") and cur == group:
                faces.append([int(p.split("/")[0]) - 1 for p in line.split()[1:]])
    return np.array(verts, dtype=np.float64), faces


def load_target(name):
    idx, d = [], []
    with open(os.path.join(MH, name + ".target")) as f:
        for line in f:
            if line.startswith("#") or not line.strip():
                continue
            p = line.split()
            idx.append(int(p[0]))
            d.append((float(p[1]), float(p[2]), float(p[3])))
    return np.array(idx, dtype=np.int64), np.array(d, dtype=np.float64).reshape(-1, 3)


def morph(verts, weights):
    v = verts.copy()
    for name, w in weights.items():
        if w == 0:
            continue
        idx, d = load_target(name)
        v[idx] += w * d
    return v


def to_blender(v):
    """MakeHuman is Y-up, facing +Z, decimetres. Blender: Z-up, facing -Y."""
    out = np.empty_like(v)
    out[:, 0] = v[:, 0]
    out[:, 1] = -v[:, 2]
    out[:, 2] = v[:, 1]
    return out


BODIES = {
    "male": {
        "universal-male-young-maxmuscle-averageweight": 1.0,
        "caucasian-male-young": 1 / 3,
        "asian-male-young": 1 / 3,
        "african-male-young": 1 / 3,
    },
    "athlete": {
        "universal-male-young-maxmuscle-averageweight": 0.68,
        "universal-male-young-maxmuscle-maxweight": 0.32,
        "caucasian-male-young": 1 / 3,
        "asian-male-young": 1 / 3,
        "african-male-young": 1 / 3,
    },
    "m1": {
        "universal-male-young-maxmuscle-averageweight": 0.75,
        "universal-male-young-maxmuscle-minweight": 0.45,
        "caucasian-male-young": 1 / 3,
        "asian-male-young": 1 / 3,
        "african-male-young": 1 / 3,
    },
    "m2": {
        "universal-male-young-maxmuscle-averageweight": 1.35,
        "caucasian-male-young": 1 / 3,
        "asian-male-young": 1 / 3,
        "african-male-young": 1 / 3,
    },
    "m3": {
        "universal-male-young-maxmuscle-averageweight": 0.9,
        "universal-male-young-maxmuscle-minweight": 0.6,
        "caucasian-male-young": 1 / 3,
        "asian-male-young": 1 / 3,
        "african-male-young": 1 / 3,
    },
    "athlete_f": {
        "universal-female-young-maxmuscle-averageweight": 0.75,
        "universal-female-young-maxmuscle-maxweight": 0.25,
        "caucasian-female-young": 1 / 3,
        "asian-female-young": 1 / 3,
        "african-female-young": 1 / 3,
    },
    "f2": {
        "universal-female-young-maxmuscle-averageweight": 0.6,
        "universal-female-young-averagemuscle-averageweight": 0.4,
        "caucasian-female-young": 1 / 3,
        "asian-female-young": 1 / 3,
        "african-female-young": 1 / 3,
    },
    "female": {
        "universal-female-young-maxmuscle-averageweight": 1.0,
        "caucasian-female-young": 1 / 3,
        "asian-female-young": 1 / 3,
        "african-female-young": 1 / 3,
    },
}
