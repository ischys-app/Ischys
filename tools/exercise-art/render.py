"""blender -b --python render.py -- <male|female> <workdir> [slug ...]

Renders each recipe frame as lookup maps: for every pixel of the posed body, where that
point sits on the standing reference body (x, z), how much it belongs to the arm, and
whether it faces the front. Equipment is rendered as a separate mask.
Writes <workdir>/<slug>_<frame>.npz with cx, cz, armw, front, body, equip, shade (the darker equipment tone), hand (the hands, wrist to fingertips).
"""
import sys, os, math
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import bpy
import numpy as np
from mathutils import Vector, Matrix
import rig as RG
import recipes
import kit
import view

argv = sys.argv[sys.argv.index("--") + 1:]
fig, out = argv[0], argv[1]
names = argv[2:] or list(recipes.ALL)
os.makedirs(out, exist_ok=True)
RES = int(os.environ.get("RES", "1500"))
OFF = 20.0
g = RG.figure(fig)


def emission(name, attr=None, col=(0, 0, 0)):
    mat = bpy.data.materials.new(name); mat.use_nodes = True
    nt = mat.node_tree; nt.nodes.clear()
    emi = nt.nodes.new("ShaderNodeEmission"); o = nt.nodes.new("ShaderNodeOutputMaterial")
    if attr:
        a = nt.nodes.new("ShaderNodeAttribute"); a.attribute_name = attr
        nt.links.new(a.outputs["Vector"], emi.inputs["Color"])
    else:
        emi.inputs["Color"].default_value = (*col, 1)
    nt.links.new(emi.outputs[0], o.inputs["Surface"])
    return mat


def read(path):
    img = bpy.data.images.load(path)
    w, h = img.size
    px = np.empty(w * h * 4, np.float32); img.pixels.foreach_get(px)
    bpy.data.images.remove(img)
    return px.reshape(h, w, 4)[::-1]


def add_solid(item):
    if item[0] == "cyl":
        _, p0, p1, r = item
        p0 = Vector(p0); p1 = Vector(p1); d = p1 - p0
        bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=r, depth=d.length, location=(p0 + p1) / 2)
        o = bpy.context.object
        o.rotation_mode = "QUATERNION"; o.rotation_quaternion = d.to_track_quat("Z", "Y")
    elif item[0] == "ball":
        bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=item[2], location=Vector(item[1]))
        o = bpy.context.object
    else:
        bpy.ops.mesh.primitive_cube_add(size=1, location=Vector(item[1]))
        o = bpy.context.object; o.scale = Vector(item[2])
        if len(item) > 3:
            o.rotation_mode = "QUATERNION"
            o.rotation_quaternion = Matrix(np.asarray(item[3]).tolist()).to_quaternion()
    return o


for name in names:
    rc = recipes.ALL[name]
    yaw, el, scale, centre = rc.camera
    posed = [rc.fn(g, t) for t in rc.ts]
    centre, scale = view.fit(yaw, el, np.concatenate([np.concatenate([v, view.solid_points(eq)]) for v, eq in posed]),
                             scale, centre)
    for fi, (v, eq) in enumerate(posed):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        sc = bpy.context.scene
        me = bpy.data.meshes.new("body"); me.from_pydata(v.tolist(), [], g.faces); me.update()
        ca = np.stack([g.ref[:, 0] + OFF, g.ref[:, 2] + OFF, g.armw + 1.0], 1).astype(np.float32)
        cb = np.stack([g.front, np.zeros(len(v)), g.hand], 1).astype(np.float32)
        me.attributes.new("ca", "FLOAT_VECTOR", "POINT").data.foreach_set("vector", ca.ravel())
        me.attributes.new("cb", "FLOAT_VECTOR", "POINT").data.foreach_set("vector", cb.ravel())
        for p in me.polygons:
            p.use_smooth = True
        ob = bpy.data.objects.new("body", me); sc.collection.objects.link(ob)
        sub = ob.modifiers.new("sub", "SUBSURF"); sub.levels = sub.render_levels = 2
        mA, mB = emission("A", "ca"), emission("B", "cb")
        me.materials.append(mA)
        eA = emission("eA", col=(0, 0, 0))
        eB = {False: emission("eB", col=(0, 1, 0)), True: emission("eBs", col=(0, 1, 1))}
        eobs = []
        for item in eq:
            dark = kit.tone(item) == "shade"
            o = add_solid(kit.bare(item)); o.data.materials.append(eA); eobs.append((o, dark))
        sc.render.engine = "CYCLES"; sc.cycles.device = "CPU"
        sc.render.resolution_x = sc.render.resolution_y = RES
        sc.render.film_transparent = True
        sc.view_settings.view_transform = "Standard"
        sc.cycles.samples = 1; sc.cycles.use_adaptive_sampling = False; sc.cycles.use_denoising = False
        sc.cycles.pixel_filter_type = "BOX"; sc.cycles.max_bounces = 0
        sc.render.image_settings.file_format = "OPEN_EXR"; sc.render.image_settings.color_depth = "32"
        cam = bpy.data.cameras.new("cam"); cam.type = "ORTHO"; cam.ortho_scale = scale
        co = bpy.data.objects.new("cam", cam); sc.collection.objects.link(co); sc.camera = co
        d = Vector(view.basis(yaw, el)[0])
        co.location = Vector(centre) + 80 * d
        cam.clip_end = 400
        co.rotation_mode = "QUATERNION"; co.rotation_quaternion = (-d).to_track_quat("-Z", "Y")
        pa = os.path.join(out, f"{name}_{fi}_a.exr"); pb = os.path.join(out, f"{name}_{fi}_b.exr")
        sc.render.filepath = pa; bpy.ops.render.render(write_still=True)
        me.materials.clear(); me.materials.append(mB)
        for o, dark in eobs:
            o.data.materials.clear(); o.data.materials.append(eB[dark])
        sc.render.filepath = pb; bpy.ops.render.render(write_still=True)
        A = read(pa); Bm = read(pb)
        alpha = A[:, :, 3] > 0.5
        equip = alpha & (Bm[:, :, 1] > 0.5)
        body = alpha & ~equip
        np.savez_compressed(os.path.join(out, f"{name}_{fi}.npz"), cx=A[:, :, 0] - OFF, cz=A[:, :, 1] - OFF,
                            armw=A[:, :, 2] - 1.0, front=Bm[:, :, 0] > 0.5, body=body, equip=equip,
                            shade=equip & (Bm[:, :, 2] > 0.5), hand=body & (Bm[:, :, 2] > 0.5))
        os.remove(pa); os.remove(pb)
        print("FRAME", name, fi, int(body.sum()), int(equip.sum()))
