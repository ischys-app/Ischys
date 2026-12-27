"""blender -b --python build.py -- <body> <outdir> [levels]
Pose the body and render, per view, a map of where each visible surface point sits on the
reference body (the posed male). The muscle shapes are authored in that reference space, so
any body with the same topology — another build, another pose — can look them up per pixel.
"""
import sys, os
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE); sys.path.insert(0, os.path.dirname(HERE)); sys.path.insert(0, os.path.join(HERE, "pylib"))
import bpy
import numpy as np
from bodylib import body as B, physique

argv = sys.argv[sys.argv.index("--") + 1:]
name, out = argv[0], argv[1]
levels = int(argv[2]) if len(argv) > 2 else 2
os.makedirs(out, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)

POSE = dict(leg_in_deg=4.0)
b = B.Body(name)
v = b.pose(**POSE)
ref = v if name == "male" else B.Body("male").pose(**POSE)

armw = physique.arm_weight(b)

# Optional physique pass: SCULPT="shoulders,waist,arms" as fractions (wider, narrower, thicker).
if os.environ.get("SCULPT"):
    v = physique.sculpt(b, v, armw, *(float(t) for t in os.environ["SCULPT"].split(",")))


me = bpy.data.meshes.new("base")
me.from_pydata(v.tolist(), [], b.faces); me.update()
OFF = 20.0
canon = np.stack([ref[:, 0] + OFF, ref[:, 2] + OFF, armw + 1.0], 1).astype(np.float32)
a = me.attributes.new("canon", "FLOAT_VECTOR", "POINT"); a.data.foreach_set("vector", canon.ravel())
for p in me.polygons:
    p.use_smooth = True
ob = bpy.data.objects.new("body", me); bpy.context.scene.collection.objects.link(ob)
sub = ob.modifiers.new("sub", "SUBSURF"); sub.levels = sub.render_levels = levels

sc, co = B.setup_scene(bpy)
mat = bpy.data.materials.new("canon"); mat.use_nodes = True
nt = mat.node_tree; nt.nodes.clear()
attr = nt.nodes.new("ShaderNodeAttribute"); attr.attribute_name = "canon"
emi = nt.nodes.new("ShaderNodeEmission"); outn = nt.nodes.new("ShaderNodeOutputMaterial")
nt.links.new(attr.outputs["Vector"], emi.inputs["Color"]); nt.links.new(emi.outputs[0], outn.inputs["Surface"])
me.materials.append(mat)
sc.cycles.samples = 1
sc.cycles.use_adaptive_sampling = False
sc.cycles.use_denoising = False
sc.cycles.pixel_filter_type = "BOX"
sc.cycles.max_bounces = 0
sc.render.film_transparent = True
sc.render.image_settings.file_format = "OPEN_EXR"
sc.render.image_settings.color_depth = "32"
for view in ("front", "back"):
    B.aim(co, view)
    path = os.path.join(out, f"canon_{view}.exr")
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(path)
    w, h = img.size
    px = np.empty(w * h * 4, np.float32); img.pixels.foreach_get(px)
    px = px.reshape(h, w, 4)[::-1]
    alpha = px[:, :, 3] > 0.5
    np.savez_compressed(os.path.join(out, f"canon_{view}.npz"), cx=px[:, :, 0] - OFF, cz=px[:, :, 1] - OFF,
                        armw=px[:, :, 2] - 1.0, alpha=alpha)
    print("VIEW", view, "x", float(px[:, :, 0][alpha].min() - OFF), float(px[:, :, 0][alpha].max() - OFF),
          "z", float(px[:, :, 1][alpha].min() - OFF), float(px[:, :, 1][alpha].max() - OFF))
