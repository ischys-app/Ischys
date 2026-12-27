"""Posed MakeHuman (CC0) body as numpy arrays and Blender objects. Shared by the art tools."""
import os, json, math
import numpy as np
from . import mhlib

MH = mhlib.MH


def _rot_between(a, b):
    """Shortest-arc rotation matrix taking unit vector a to unit vector b."""
    a = a / np.linalg.norm(a); b = b / np.linalg.norm(b)
    v = np.cross(a, b); c = float(np.dot(a, b)); s = np.linalg.norm(v)
    if s < 1e-9:
        return np.eye(3)
    k = v / s
    K = np.array([[0, -k[2], k[1]], [k[2], 0, -k[0]], [-k[1], k[0], 0]])
    return np.eye(3) + s * K + (1 - c) * (K @ K)


def _rot_axis(axis, ang):
    k = np.asarray(axis, float); k /= np.linalg.norm(k)
    K = np.array([[0, -k[2], k[1]], [k[2], 0, -k[0]], [-k[1], k[0], 0]])
    return np.eye(3) + math.sin(ang) * K + (1 - math.cos(ang)) * (K @ K)


class Body:
    def __init__(self, name):
        v0, self.faces = mhlib.load_obj()
        self.rest = mhlib.to_blender(mhlib.morph(v0, mhlib.BODIES[name]))
        sk = json.load(open(os.path.join(MH, "default.mhskel")))
        self.bones = sk["bones"]
        self.joint = {k: self.rest[idx].mean(0) for k, idx in sk["joints"].items()}
        w = json.load(open(os.path.join(MH, "default_weights.mhw")))["weights"]
        self.weights = {b: (np.array([p[0] for p in l]), np.array([p[1] for p in l])) for b, l in w.items()}

    def head(self, bone):
        return self.joint[self.bones[bone]["head"]]

    def tail(self, bone):
        return self.joint[self.bones[bone]["tail"]]

    def descendants(self, bone):
        out = {bone}
        grew = True
        while grew:
            grew = False
            for b, d in self.bones.items():
                if d["parent"] in out and b not in out:
                    out.add(b); grew = True
        return out

    def pose(self, arm_deg=17.0, fore_deg=21.0, fore_fwd=0.06, leg_in_deg=0.0):
        """Standing pose: arms straightened and brought down, legs optionally closer."""
        n = len(self.rest)
        # per-bone affine (R, t) in world space; start as identity
        R = {b: np.eye(3) for b in self.bones}
        T = {b: np.zeros(3) for b in self.bones}

        def apply(root, rot, pivot):
            for b in self.descendants(root):
                # new = rot @ (old - pivot) + pivot, composed after what is there
                R[b] = rot @ R[b]
                T[b] = rot @ (T[b] - pivot) + pivot

        def xf(b, p):
            return R[b] @ p + T[b]

        for side, sx in ((".L", 1.0), (".R", -1.0)):
            ua, la, hand = "upperarm01" + side, "lowerarm01" + side, "wrist" + side
            sh = self.head(ua); el = self.head(la)
            wr = self.head(hand) if hand in self.bones else self.tail("lowerarm02" + side)
            a = math.radians(arm_deg)
            tgt = np.array([sx * math.sin(a), 0.0, -math.cos(a)])
            apply(ua, _rot_between(el - sh, tgt), sh)
            el2 = xf(ua, el); wr2 = xf(la, wr)
            f = math.radians(fore_deg)
            tgt = np.array([sx * math.sin(f), -fore_fwd, -math.cos(f)])
            apply(la, _rot_between(wr2 - el2, tgt), el2)
            if leg_in_deg:
                ul = "upperleg01" + side
                hip = self.head(ul)
                apply(ul, _rot_axis([0, 1, 0], sx * math.radians(leg_in_deg)), hip)
                # keep the foot flat: counter-rotate it about the ankle
                ft = "foot" + side
                if ft in self.bones:
                    ank = xf(ft, self.head(ft))
                    apply(ft, _rot_axis([0, 1, 0], -sx * math.radians(leg_in_deg)), ank)

        acc = np.zeros((n, 3)); wsum = np.zeros(n)
        for b, (idx, w) in self.weights.items():
            if b not in self.bones:
                continue
            acc[idx] += w[:, None] * (self.rest[idx] @ R[b].T + T[b])
            wsum[idx] += w
        out = self.rest.copy()
        m = wsum > 1e-6
        out[m] = acc[m] / wsum[m][:, None]
        self.posed = out
        return out


# ---------------------------------------------------------------- Blender side
FRAME = dict(scale=18.0, cz=0.4653, res=2800)
PPU = FRAME["res"] / FRAME["scale"]


def make_object(bpy, verts, faces, name="body", levels=2):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts.tolist(), [], faces)
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    sub = ob.modifiers.new("sub", "SUBSURF")
    sub.levels = sub.render_levels = levels
    dg = bpy.context.evaluated_depsgraph_get()
    em = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    bpy.data.objects.remove(ob)
    ob2 = bpy.data.objects.new(name, em)
    bpy.context.scene.collection.objects.link(ob2)
    for p in em.polygons:
        p.use_smooth = True
    return ob2


def setup_scene(bpy):
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.render.resolution_x = sc.render.resolution_y = FRAME["res"]
    sc.render.film_transparent = True
    sc.view_settings.view_transform = "Standard"
    sc.world = bpy.data.worlds.new("w")
    sc.world.use_nodes = True
    sc.world.node_tree.nodes["Background"].inputs[0].default_value = (0.08, 0.08, 0.08, 1)
    cam = bpy.data.cameras.new("cam"); cam.type = "ORTHO"; cam.ortho_scale = FRAME["scale"]
    co = bpy.data.objects.new("cam", cam)
    sc.collection.objects.link(co); sc.camera = co
    return sc, co


def aim(co, view):
    cz = FRAME["cz"]
    if view == "front":
        co.location = (0, -40, cz); co.rotation_euler = (math.pi / 2, 0, 0)
    elif view == "back":
        co.location = (0, 40, cz); co.rotation_euler = (math.pi / 2, 0, math.pi)
    else:
        co.location = (40, 0, cz); co.rotation_euler = (math.pi / 2, 0, math.pi / 2)


def clay(bpy, sc, co, ob, out, views=("front", "back", "side"), samples=24):
    mat = bpy.data.materials.new("clay"); mat.use_nodes = True
    bs = mat.node_tree.nodes["Principled BSDF"]
    bs.inputs["Base Color"].default_value = (0.8, 0.8, 0.8, 1)
    bs.inputs["Roughness"].default_value = 0.6
    ob.data.materials.clear(); ob.data.materials.append(mat)
    sc.cycles.samples = samples
    sc.render.film_transparent = False
    sc.render.image_settings.file_format = "PNG"
    yaw = {"front": 50, "back": 230, "side": 140}
    for v in views:
        aim(co, v)
        l = bpy.data.lights.new("s", "SUN"); l.energy = 2.6; l.angle = 0.2
        lo = bpy.data.objects.new("s", l); lo.rotation_euler = (math.radians(62), 0, math.radians(yaw[v]))
        sc.collection.objects.link(lo)
        sc.render.filepath = os.path.join(out, f"clay_{v}.png")
        bpy.ops.render.render(write_still=True)
        bpy.data.objects.remove(lo)
