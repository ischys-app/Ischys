"""Tests for the exercise-art tool. Run with Blender's Python: python3.13 test_rig.py"""
import os, sys, traceback
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE); sys.path.insert(0, os.path.dirname(HERE)); sys.path.insert(0, os.path.join(HERE, "pylib"))
import numpy as np


def test_arm_reaches_target():
    from rig import Rig, Pose
    g = Rig("m1", (0.14, 0.08, 0.18)); p = Pose(g)
    S = p.J("upperarm01.L"); tgt = S + np.array([0.5, -2.0, -2.5])
    W, palm = p.arm(".L", tgt, (0, 1, 0))
    assert np.linalg.norm(W - tgt) < 1e-6
    assert np.linalg.norm(p.J("wrist.L") - tgt) < 1e-6


def test_arm_clamps_when_out_of_reach():
    from rig import Rig, Pose
    g = Rig("m1", None); p = Pose(g)
    S = p.J("upperarm01.L")
    W, _ = p.arm(".L", S + np.array([0, 0, -50.0]), (0, 1, 0))
    assert np.linalg.norm(W - S) < 6.0


def test_planted_foot_stays_flat_and_put():
    from rig import Rig, Pose, rx
    g = Rig("m1", None); p = Pose(g)
    a = g.head("foot.L").copy()
    p.all(rx(30), p.hipc()); p.move((0, 2.0, -3.0)); p.leg(".L", a, (0.3, -1, 0))
    assert np.linalg.norm(p.J("foot.L") - a) < 1e-6
    assert np.allclose(p.R["foot.L"], np.eye(3), atol=1e-9)


def test_skin_identity_is_rest():
    from rig import Rig, Pose
    g = Rig("f2", None)
    assert np.allclose(Pose(g).skin(), g.rest, atol=1e-9)


def test_grip_moves_only_fingers():
    from rig import Rig, Pose
    g = Rig("m1", None); p = Pose(g); p.grip(".L", "bar"); v = p.skin()
    moved = np.linalg.norm(v - g.rest, axis=1) > 1e-6
    assert moved.any() and v[moved][:, 0].min() > 2.0


def test_open_grip_changes_nothing():
    from rig import Rig, Pose
    g = Rig("m1", None); p = Pose(g); p.grip(".R", "open")
    assert np.allclose(p.skin(), g.rest, atol=1e-9)


if __name__ == "__main__":
    only = sys.argv[1:]
    tests = [(k, v) for k, v in sorted(globals().items()) if k.startswith("test_") and (not only or k in only)]
    bad = 0
    for name, fn in tests:
        try:
            fn(); print("ok  ", name)
        except Exception:
            bad += 1; print("FAIL", name); traceback.print_exc(limit=3)
    print(f"{len(tests) - bad} passed, {bad} failed")
    sys.exit(1 if bad else 0)
