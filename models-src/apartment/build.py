"""Builds the Nuremberg flat from scratch and renders previews.

  blender -b -P models-src/apartment/build.py -- [options]
    --views home,desk        preview cameras to render (see VIEWS), "all", or shot_<section>
    --light evening          day | dusk | evening, or a comma list of groups
    --out DIR                where previews go
    --only living,kitchen    build only these modules (shell is always built)
    --size 960x640  --samples 48
    --save FILE.blend        save the scene (never over ../rooms/rooms.blend)
"""
import argparse
import importlib
import math
import os
import sys
import time

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
import cameras  # noqa: E402

TEX = os.path.join(HERE, "textures", "")
MODULES = ("living", "kitchen", "hall")

# name: (camera position, look-at, lens mm)
VIEWS = {
    "home": ((-6.9, -6.3, 6.6), (-0.95, 0.25, 0.3), 32),
    "top": ((-0.6, 0.0, 13.5), (-0.6, 0.01, 0), 40),
    "desk": ((-2.75, 0.55, 1.50), (-1.75, 3.0, 0.95), 24),
    "shelf": ((-2.7, 1.2, 1.35), (-3.1, 3.1, 0.85), 26),
    "dining": ((-2.25, -0.1, 1.65), (-4.5, 2.4, 0.85), 22),
    "corner": ((-3.3, 1.2, 1.45), (-5.1, 2.9, 1.1), 24),
    "plants": ((-2.9, 0.2, 1.45), (-5.2, 1.6, 1.0), 24),
    "sofa": ((-4.6, 0.7, 1.75), (-1.9, -2.4, 0.4), 22),
    "tv": ((-1.7, -0.9, 1.45), (-5.0, -2.2, 0.7), 22),
    "hall": ((0.1, 2.75, 1.55), (0.1, 0.9, 1.05), 18),
    "hallback": ((0.1, 1.15, 1.55), (-0.2, 3.1, 1.0), 18),
    "kitchen": ((1.0, 1.75, 1.6), (4.2, 2.0, 1.0), 18),
    "kitchenback": ((4.0, 2.1, 1.6), (0.9, 2.0, 1.0), 18),
    "coffee": ((1.9, 2.5, 1.5), (2.4, 1.1, 1.15), 24),
    "washer": ((2.45, 1.60, 1.25), (3.50, 2.75, 0.62), 26),
    "niche": ((0.62, 1.62, 1.50), (-0.55, 2.35, 0.95), 20),
    "sink": ((1.9, 1.35, 1.5), (2.1, 3.1, 1.05), 24),
}
MOODS = {
    "day": ("day",), "dusk": ("dusk", "arc", "paper", "lantern"),
    "evening": ("night", "arc", "sage", "paper", "lantern", "kitchen", "hall"),
    "all": ("night", "arc", "sage", "paper", "lantern", "spots", "kitchen", "hall"),
}


def build(only=None):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    lib = importlib.import_module("lib")
    lib.use_collection("glass")
    lib.use_collection("room")
    t = time.time()
    foot = importlib.import_module("shell").build(TEX)
    for m in only or MODULES:
        if os.path.exists(os.path.join(HERE, m + ".py")):
            importlib.import_module(m).build(TEX)
        else:
            print("BUILD no module", m)
    bpy.context.view_layer.update()
    tris = sum(len(p.vertices) - 2 for o in bpy.data.objects if o.type == "MESH" for p in o.data.polygons)
    print(f"BUILD objects {len(bpy.data.objects)} tris {tris} in {time.time() - t:.1f}s")
    return foot


def glow():
    """Screens and little lights shine in previews."""
    for o in bpy.data.objects:
        tag = str(o.get("tag", ""))
        if o.type == "MESH" and (tag == "screen" or tag.startswith("glow_")):
            m = o.data.materials[0].copy()
            b = m.node_tree.nodes["Principled BSDF"]
            src = b.inputs["Base Color"].links
            if src:
                m.node_tree.links.new(src[0].from_socket, b.inputs["Emission Color"])
            b.inputs["Emission Strength"].default_value = 1.4
            o.data.materials[0] = m


def section(z):
    """Slice the walls at height z like the site does, with dark tops."""
    import bmesh
    cap = bpy.data.materials.new("cap")
    cap.use_nodes = True
    cap.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.028, 0.035, 0.042, 1)
    for o in [o for o in bpy.data.objects if o.type == "MESH" and o.get("tag") == "cut"]:
        o.data.materials.append(cap)
        bm = bmesh.new()
        bm.from_mesh(o.data)
        r = bmesh.ops.bisect_plane(bm, geom=[*bm.verts, *bm.edges, *bm.faces], plane_co=(0, 0, z), plane_no=(0, 0, 1), clear_outer=True)
        edges = [g for g in r["geom_cut"] if isinstance(g, bmesh.types.BMEdge)]
        if edges:
            for f in bmesh.ops.contextual_create(bm, geom=edges)["faces"]:
                f.material_index = len(o.data.materials) - 1
        bm.to_mesh(o.data)
        bm.free()


def cycles(samples, size):
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    p = bpy.context.preferences.addons["cycles"].preferences
    p.compute_device_type = "METAL"
    p.get_devices()
    for d in p.devices:
        d.use = d.type == "METAL"
    sc.cycles.device = "GPU"
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.cycles.denoiser = "OPENIMAGEDENOISE"
    sc.cycles.max_bounces = 8
    sc.cycles.diffuse_bounces = 6
    sc.cycles.sample_clamp_indirect = 6
    sc.render.resolution_x, sc.render.resolution_y = size
    sc.view_settings.view_transform = "AgX"
    sc.view_settings.look = "AgX - Medium High Contrast"


def render(views, out, exposure, cut=None):
    sc = bpy.context.scene
    sc.view_settings.exposure = exposure
    cam = bpy.data.objects.new("preview", bpy.data.cameras.new("preview"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    os.makedirs(out, exist_ok=True)
    for v in views:
        if v.startswith(("shot_", "look_")):   # the cameras the site uses
            pos, look, fov = (cameras.SHOTS if v[0] == "s" else cameras.LOOKS)[v[5:]]
            lens = 12 / math.tan(math.radians(fov) / 2)
            cam.data.sensor_fit, cam.data.sensor_height = "VERTICAL", 24
        else:
            pos, look, lens = VIEWS[v]
            cam.data.sensor_fit = "AUTO"
        cam.location = pos
        cam.rotation_euler = (Vector(look) - Vector(pos)).to_track_quat("-Z", "Y").to_euler()
        cam.data.lens, cam.data.clip_start = lens, 0.02
        for o in bpy.data.objects:
            if o.get("tag") == "ceiling":
                o.visible_camera = pos[2] < 2.6
        sc.render.image_settings.file_format = "JPEG"
        sc.render.filepath = os.path.join(out, v + ".jpg")
        t = time.time()
        bpy.ops.render.render(write_still=True)
        print(f"VIEW {v} {time.time() - t:.1f}s")


if __name__ == "__main__":
    a = argparse.ArgumentParser()
    a.add_argument("--views", default="")
    a.add_argument("--light", default="evening")
    a.add_argument("--out", default="/tmp/apartment")
    a.add_argument("--only", default="")
    a.add_argument("--size", default="960x640")
    a.add_argument("--samples", type=int, default=48)
    a.add_argument("--exposure", type=float, default=0.6)
    a.add_argument("--cut", type=float, default=0, help="slice walls at this height")
    a.add_argument("--save", default="")
    o = a.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    build([x for x in o.only.split(",") if x] or None)
    if o.save:
        assert "rooms.blend" not in o.save
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(o.save))
    if o.views:
        import lights
        lights.setup()
        lights.enable(MOODS.get(o.light) or tuple(o.light.split(",")))
        glow()
        if o.cut:
            section(o.cut)
        cycles(o.samples, [int(x) for x in o.size.split("x")])
        render(list(VIEWS) if o.views == "all" else o.views.split(","), o.out, o.exposure)
