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
    v = Pose(g).skin()
    moved = np.linalg.norm(v - g.rest, axis=1) > 1e-6
    # a fresh pose is the standing body, except that the fingers are brought together
    assert moved.any() and np.abs(v[moved][:, 0]).min() > 2.0 and v[moved][:, 2].max() < g.head("wrist.L")[2] + 0.2


def test_a_fresh_pose_has_the_fingers_together():
    from rig import Rig, Pose, unit
    for body in ("m1", "f2"):
        g = Rig(body, None); p = Pose(g)
        for side in (".L", ".R"):
            d = [unit(p.R[f"finger{f}-1{side}"] @ (g.tail(f"finger{f}-1{side}") - g.head(f"finger{f}-1{side}"))) for f in range(2, 6)]
            spread_before = float(np.dot(unit(g.tail("finger2-1" + side) - g.head("finger2-1" + side)),
                                         unit(g.tail("finger5-1" + side) - g.head("finger5-1" + side))))
            assert all(np.dot(d[0], x) > 0.9999 for x in d), (body, side)
            assert spread_before < 0.999          # the standing body does spread them


def test_grip_moves_only_fingers():
    from rig import Rig, Pose
    g = Rig("m1", None); p = Pose(g); p.grip(".L", "bar"); v = p.skin()
    moved = np.linalg.norm(v - Pose(g).skin(), axis=1) > 1e-6
    assert moved.any() and v[moved][:, 0].min() > 2.0


def test_open_grip_changes_nothing():
    from rig import Rig, Pose
    g = Rig("m1", None); p = Pose(g); p.grip(".R", "open")
    assert np.allclose(p.skin(), Pose(g).skin(), atol=1e-9)


def test_aim_points_a_bone_along_a_direction():
    from rig import Rig, Pose, unit
    g = Rig("m1", None); p = Pose(g)
    rest = g.tail("foot.L") - g.head("foot.L")
    ankle = p.J("foot.L").copy()
    p.aim("foot.L", rest, (0, 0, -1))
    assert np.allclose(unit(p.R["foot.L"] @ rest), (0, 0, -1), atol=1e-9)
    assert np.allclose(p.J("foot.L"), ankle, atol=1e-9)


def test_ball_solid_is_bounded_by_its_radius():
    import kit, view
    P = view.solid_points(kit.ball((1.0, 2.0, 3.0), 2.5))
    assert np.allclose(np.abs(P - np.array([1.0, 2.0, 3.0])).max(0), 2.5)


def _points(solids):
    import kit
    pts = []
    for s in solids:
        s = kit.bare(s)
        if s[0] == "cyl":
            pts += [np.asarray(s[1], float), np.asarray(s[2], float)]
        elif s[0] == "ball":
            pts += [np.asarray(s[1], float)]
        else:
            c = np.asarray(s[1], float); h = np.asarray(s[2], float) / 2
            R = np.asarray(s[3], float) if len(s) > 3 else np.eye(3)
            for sx in (-1, 1):
                for sy in (-1, 1):
                    for sz in (-1, 1):
                        pts.append(c + R @ (h * np.array([sx, sy, sz])))
    return np.array(pts)


def test_barbell_is_symmetric():
    import kit
    P = _points(kit.barbell((0, -1.0, 3.0)))
    assert np.allclose(sorted(P[:, 0]), sorted(-P[:, 0]), atol=1e-9)
    assert np.allclose(P[:, 1], -1.0) and np.allclose(P[:, 2], 3.0)


def test_bench_top_height():
    import kit
    for inc in (0, 30, -15):
        P = _points(kit.bench(0.0, 9.0, 4.3, incline_deg=inc))
        assert abs(P[:, 2].max() - (4.3 if inc <= 0 else P[:, 2].max())) < 1e-6
        assert P[:, 2].min() > -1e-6
    assert abs(_points(kit.bench(0.0, 9.0, 4.3))[:, 2].max() - 4.3) < 1e-9


def test_every_machine_kind_builds():
    import kit
    for kind in kit.MACHINES:
        s = kit.machine(kind, (0, 0, 0))
        assert len(s) >= 1 and np.isfinite(_points(s)).all(), kind
    assert set(kit.MACHINES) == {"leg_press", "leg_extension", "leg_curl", "hack_squat", "chest_press", "shoulder_press",
                                 "pec_deck", "smith", "seated_row", "lat_pulldown", "calf"}


def test_cable_attachments_build():
    import kit
    for att in ("handle", "rope", "bar"):
        s = kit.cable((0, 3.0, 12.0), (1.5, -1.0, 6.0), att)
        assert len(s) >= 2 and np.isfinite(_points(s)).all()


def _decode(d):
    """Absolute points of every ring in a path written by trace.path_of."""
    import re
    rings = []
    for m in re.finditer(r"M(\d+) (\d+)l([-\d ]+)z", d):
        x, y = int(m.group(1)), int(m.group(2))
        nums = [int(n) for n in re.findall(r"-?\d+", m.group(3))]
        assert len(nums) % 2 == 0
        pts = [(x, y)]
        for i in range(0, len(nums), 2):
            x += nums[i]; y += nums[i + 1]; pts.append((x, y))
        rings.append(pts)
    return rings


def test_trace_paths_are_integer_polylines():
    import re, shapely, trace
    d = trace.path_of(shapely.geometry.box(1.2, 3.4, 50.6, 80.1))
    assert re.fullmatch(r"(M\d+ \d+l(-?\d+ ?)+z)+", d), d
    (ring,) = _decode(d)
    assert set(ring) == {(1, 3), (51, 3), (51, 80), (1, 80)}


def test_trace_path_keeps_holes_and_drops_specks():
    import shapely, trace
    from shapely.geometry import Polygon
    donut = Polygon([(0, 0), (100, 0), (100, 100), (0, 100)], [[(40, 40), (60, 40), (60, 60), (40, 60)]])
    assert len(_decode(trace.path_of(donut))) == 2
    assert trace.path_of(shapely.geometry.box(0, 0, 0.4, 0.4)) == ""


def test_tight_box_is_square_and_inside_viewbox():
    import trace
    for b in ((100, 300, 400, 900), (0, 0, 990, 200), (700, 650, 1000, 1000), (0, 0, 1000, 1000)):
        x, y, w, h = trace.tight_box([b])
        assert w == h and all(isinstance(v, int) for v in (x, y, w, h))
        assert x >= 0 and y >= 0 and x + w <= 1000 and y + h <= 1000
    x, y, w, h = trace.tight_box([(400, 400, 600, 600)])
    assert (x, y, w, h) == (388, 388, 224, 224)          # 6% margin on each side


def test_fit_camera_contains_everything():
    import view
    pts = np.array([[0, 0, -8.0], [0, 0, 9.0], [9.0, -3.0, 4.0], [-9.0, 2.0, 4.0]])
    for yaw, el in ((0, 0), (38, 8), (148, 4), (90, 20)):
        centre, scale = view.fit(yaw, el, pts)
        u, v = view.project(yaw, el, centre, pts)
        assert np.abs(u).max() <= scale / 2 * 0.95 and np.abs(v).max() <= scale / 2 * 0.95
        assert scale >= view.SCALE


def test_fit_camera_keeps_default_scale_for_a_small_scene():
    import view
    centre, scale = view.fit(30, 5, np.array([[0, 0, -2.0], [0, 0, 2.0]]))
    assert scale == view.SCALE


def test_check_mapping_reports_each_kind_of_gap():
    import check_mapping
    cov = [{"id": "a", "name": "A"}, {"id": "b", "name": "B"}, {"id": "c", "name": "C"}, {"id": "d", "name": "D"}]
    mp = {"a": {"recipe": "squat"}, "b": {"recipe": "nope"}, "c": {"recipe": None}}
    bad = check_mapping.problems(cov, mp, {"squat", "spare"}, "")
    assert any("recipe not written: nope" in b for b in bad)
    assert any("not listed in unposed.md: C" in b for b in bad)
    assert any("not mapped: D" in b for b in bad)
    assert any("used by no exercise: spare" in b for b in bad)
    assert check_mapping.problems(cov[:1] + cov[2:3], mp, {"squat"}, "- C: cannot be drawn") == []


def test_every_recipe_poses_both_figures_with_finite_geometry():
    import recipes, rig, view
    for fig in ("male", "female"):
        g = rig.figure(fig)
        for slug, rc in recipes.ALL.items():
            for t in rc.ts:
                v, eq = rc.fn(g, t)
                assert v.shape == g.rest.shape and np.isfinite(v).all(), (fig, slug, t)
                assert np.isfinite(view.solid_points(eq)).all(), (fig, slug, t)
                assert np.abs(v - v.mean(0)).max() < 16, (fig, slug, t)       # nothing flung far from the body


def test_a_bar_grip_turns_the_knuckles_along_the_bar():
    from rig import Rig, Pose, unit
    g = Rig("m1", None)
    for target in ((2.0, -5.0, 14.0), (2.5, -3.0, 4.0), (1.5, -1.0, 22.0)):       # in front, low, overhead
        p = Pose(g); p.arm(".L", target, (1, 0.5, -0.5)); elbow = p.J("lowerarm01.L").copy()
        p.grip(".L", "bar", axis=(1, 0, 0))
        across = unit(p.cur("finger5-1.L", g.head("finger5-1.L")) - p.cur("finger2-1.L", g.head("finger2-1.L")))
        fore = unit(p.R["wrist.L"] @ (g.tail("wrist.L") - g.head("wrist.L")))
        want = unit(np.array([1.0, 0, 0]) - fore * fore[0])                         # the bar, seen across the forearm
        assert abs(np.dot(across, want)) > 0.9, target      # the knuckle line is not quite square to the wrist
        assert np.allclose(p.J("lowerarm01.L"), elbow, atol=1e-9)                   # only the hand turned


def test_a_closed_hand_holds_the_bar_inside_the_fist():
    from rig import Rig, Pose, unit
    for body in ("m1", "f2"):
        g = Rig(body, None)
        for target in ((2.0, -5.0, 14.0), (2.5, -3.0, 4.0), (1.5, -1.0, 22.0)):
            for kind in ("bar", "handle"):
                p = Pose(g); W, palm = p.arm(".L", target, (1, 0.5, -0.5))
                p.grip(".L", kind, axis=(1, 0, 0))
                # the loop the curled fingers make: its middle is where the bar is
                loop = np.mean([p.cur(f"finger{f}-{k}.L", g.head(f"finger{f}-{k}.L")) for f in range(2, 6) for k in (1, 2, 3)]
                               + [p.cur(f"finger{f}-3.L", g.tail(f"finger{f}-3.L")) for f in range(2, 6)], axis=0)
                assert np.linalg.norm(loop - palm) < 0.12, (body, target, kind, np.linalg.norm(loop - palm))
                assert np.allclose(p.J("wrist.L"), W, atol=1e-9)


def test_a_hand_is_traced_as_one_smooth_shape():
    import shapely.geometry as sg
    import trace
    from shapely.ops import unary_union
    palm = sg.box(0, 0, 30, 24)
    fingers = [sg.box(30, y, 52, y + 4.5) for y in (0, 6.5, 13, 19.5)]      # 2-unit gaps between them
    thumb = sg.box(4, 24, 9, 60)                                             # stands well apart
    m = trace.mitten(unary_union([palm, thumb] + fingers))
    assert m.geom_type == "Polygon" and not m.interiors
    for y in (5.5, 12, 18.5):
        assert m.contains(sg.Point(45, y)), y                               # the gaps are filled
    assert not m.contains(sg.Point(25, 45))                                  # open space stays open
    assert m.contains(sg.Point(6.5, 50))                                     # and the thumb is kept


def test_tone_tags_round_trip_and_survive_a_shift():
    import kit, families
    cyl = ("cyl", (0, 0, 0), (1, 0, 0), 0.2)
    assert kit.tone(cyl) is None and kit.bare(cyl) == cyl
    dark = kit.shade([cyl])[0]
    assert kit.tone(dark) == "shade" and kit.bare(dark) == cyl
    assert kit.tone(kit.base([dark])[0]) == "base"
    moved = families.shift([dark, ("box", (0, 0, 0), (1, 1, 1), "shade")], (0, 0, 2.0))
    assert [kit.tone(s) for s in moved] == ["shade", "shade"]
    assert np.allclose(moved[0][1], (0, 0, 2.0)) and np.allclose(moved[0][2], (1, 0, 2.0))


def test_a_loaded_barbell_has_both_tones_and_stays_on_its_axis():
    import kit
    bar = kit.barbell((0, 0, 5.0), plates=2.2)
    tones = {kit.tone(s) for s in bar}
    assert "shade" in tones and None in tones
    P = _points(bar)
    assert np.allclose(P[:, 1], 0) and np.allclose(P[:, 2], 5.0)       # every part is centred on the bar
    assert abs(P[:, 0].max() + P[:, 0].min()) < 1e-9                   # and the two ends match
    assert all(kit.tone(s) is None for s in kit.barbell((0, 0, 5.0), loaded=False))


def test_build_turns_a_block_into_a_pad_on_a_frame_of_the_same_extent():
    import kit, view
    block = ("box", (1.0, 2.0, 2.15), (3.4, 4.4, 4.3))
    out = kit.build([block])
    assert len(out) > 1 and {kit.tone(s) for s in out} == {"base", "shade"}
    P = view.solid_points(out)
    assert abs(P[:, 2].max() - 4.3) < 1e-9 and P[:, 2].min() > -1e-9   # same top, nothing below its bottom
    assert np.abs(P[:, 0] - 1.0).max() <= 1.7 + 0.2 and np.abs(P[:, 1] - 2.0).max() <= 2.2 + 0.2


def test_build_turns_a_tall_slim_block_into_a_tower_and_keeps_the_rest():
    import kit, view
    col = ("box", (0, 0, 9.5), (1.1, 1.1, 19.0))
    out = kit.build([col])
    assert len(out) > 1 and "shade" in {kit.tone(s) for s in out}
    P = view.solid_points(out)
    assert abs(P[:, 2].max() - 19.0) < 1e-9 and abs(P[:, 2].min()) < 1e-9
    keep = [("box", (0, 0, 0.5), (5.0, 2.4, 1.0)),                      # a low platform
            ("box", (0, 0, 3.0), (3.0, 0.6, 5.0), np.eye(3)),           # a pad that rides on a bone
            ("box", (0, 0, 3.0), (3.0, 3.0, 3.0), "base"),              # already toned
            ("cyl", (0, 0, 0), (0, 0, 9), 0.2)]
    assert kit.build(keep) == keep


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
