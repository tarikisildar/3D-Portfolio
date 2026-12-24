"""Unwraps the flat into one lightmap, bakes every light group, exports GLB.

  blender -b -P models-src/apartment/bake.py -- [--size 3072] [--samples 1536]
      [--groups day,arc] [--out DIR] [--no-bake]

Writes DIR/apartment.raw.glb, DIR/<group>.png and DIR/light.json. Then run
`node scripts/pack-apartment.mjs DIR` to compress them for the site.
"""
import argparse
import json
import math
import os
import subprocess
import sys
import tempfile
import time

import bpy
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True

import build as flat  # noqa: E402
import cameras  # noqa: E402
import lights  # noqa: E402

# Things that glow or show pictures of their own; they still block light.
UNBAKED = ("bulb_", "glass", "mirror", "screen", "keep", "out")


def bucket(o):
    tag = str(o.get("tag", ""))
    if o.name.startswith("glass"):
        return "glass"
    if not tag:
        # Tall kitchen and hall furniture is sliced with the walls. Left whole
        # it would show its dark, never-lit back in the overview.
        box = [o.matrix_world @ Vector(c) for c in o.bound_box]
        if min(p.x for p in box) > -0.64 and max(p.z for p in box) > 1.32:
            return "cut"
    if tag in ("cut", "ceiling", "mirror"):
        return tag
    if tag == "boombox":
        return "object_boombox"
    if tag in ("keep", "screen"):
        return o.name.split(".")[0]
    if tag.startswith(("shade_", "bulb_", "glow_", "object_")):
        return tag
    if tag == "out":
        return "outside"
    return "static"


def drop_hidden(o):
    """Remove faces nobody can see, so they do not eat lightmap space."""
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(o.data)
    dead = []
    outer = o.name.startswith(("Wall N", "Wall S", "Wall W", "Wall E"))
    for f in bm.faces:
        c, n = f.calc_center_median(), f.normal
        if n.z < -0.9 and c.z < 0.012:
            dead.append(f)
        elif o.name.startswith(("Wall", "Storage")) and n.z > 0.9 and c.z > 2.5:
            dead.append(f)
        elif outer and ((o.name.startswith("Wall N") and n.y > 0.9) or (o.name.startswith("Wall S") and n.y < -0.9)
                        or (o.name.startswith("Wall W") and n.x < -0.9) or (o.name.startswith("Wall E") and n.x > 0.9)):
            dead.append(f)
        # Backs of the walls that face the private rooms: never on screen.
        elif (o.name.startswith("Wall kitchen back") and n.y < -0.9) or (o.name.startswith("Wall bedroom") and n.x > 0.9) \
                or (o.name.startswith("Wall bath") and n.y < -0.9) or (o.name.startswith("Storage") and n.z < -0.9):
            dead.append(f)
    if dead:
        bmesh.ops.delete(bm, geom=dead, context="FACES")
        bm.to_mesh(o.data)
    n = len(bm.faces)
    bm.free()
    return n


def cull_buried(obs):
    """Delete faces pressed against something else (backs of cupboards, book
    pages, table tops under a tray). A face goes only if every sample point on
    it is walled in, and big faces are always kept."""
    import bmesh
    import random
    from mathutils.bvhtree import BVHTree
    rng = random.Random(2)
    verts, polys = [], []
    for o in bpy.data.objects:
        if o.type == "MESH" and not str(o.get("tag", "")).startswith("bulb_"):
            k = len(verts)
            verts += [v.co[:] for v in o.data.vertices]
            polys += [[k + i for i in p.vertices] for p in o.data.polygons]
    tree = BVHTree.FromPolygons(verts, polys)
    dirs = []
    while len(dirs) < 14:
        d = Vector([rng.uniform(-1, 1) for _ in range(3)])
        if 0.1 < d.length < 1:
            dirs.append(d.normalized())
    gone = 0
    for o in obs:
        if str(o.get("tag", "")).startswith(("shade_", "cut", "ceiling")):
            continue
        bm = bmesh.new()
        bm.from_mesh(o.data)
        dead = []
        for f in bm.faces:
            if f.calc_area() > 0.35 or len(f.verts) > 60:
                continue
            c, n, open_ = f.calc_center_median(), f.normal, False
            for v in [c, *(c.lerp(v.co, 0.9) for v in f.verts)]:
                p = v + n * 0.0006
                for d in dirs:
                    q = d if d.dot(n) > 0 else -d
                    if tree.ray_cast(p, (q + n * 0.25).normalized(), 0.02)[0] is None:
                        open_ = True
                        break
                if open_:
                    break
            if not open_:
                dead.append(f)
        if dead and len(dead) < len(bm.faces):
            gone += len(dead)
            bmesh.ops.delete(bm, geom=dead, context="FACES")
            bm.to_mesh(o.data)
        bm.free()
    print("BAKE buried faces removed", gone)


def seldom_seen(c):
    """The hallway side of the flat, by the middle of a face."""
    return c.x > -1.32 and c.y < 0.86


def shrink_unseen(o):
    """Undersides and the closed-off corridor get a smaller share of the map."""
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(o.data)
    lay = bm.loops.layers.uv["Light"]
    seen = set()
    for f in bm.faces:
        if f in seen:
            continue
        isl, todo = [], [f]
        seen.add(f)
        while todo:
            g = todo.pop()
            isl.append(g)
            for l in g.loops:
                for m in l.edge.link_loops:
                    if m.face not in seen and (m[lay].uv - l.link_loop_next[lay].uv).length < 1e-6:
                        seen.add(m.face)
                        todo.append(m.face)
        area = sum(g.calc_area() for g in isl) or 1e-9
        nz = sum(g.normal.z * g.calc_area() for g in isl) / area
        c = sum((g.calc_center_median() * g.calc_area() for g in isl), Vector()) / area
        k = 1.0
        if nz < -0.7 and c.z < 2.5:
            k = 0.45
        if seldom_seen(c):
            k *= 0.5
        if k < 1:
            for g in isl:
                for l in g.loops:
                    l[lay].uv *= k
    bm.to_mesh(o.data)
    bm.free()


def select(obs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]


def join(obs, name):
    for o in obs:
        if o.data.users > 1:
            o.data = o.data.copy()
    select(obs)
    if len(obs) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = o.data.name = name
    return o


def unwrap(obs, size, a_margin=2.0, a_shape="CONCAVE"):
    """One non-overlapping UV set over all objects, scaled by their density."""
    for o in obs:
        uv = o.data.uv_layers
        if not uv.get("UVMap"):
            uv.new(name="UVMap")
        uv.active = uv.new(name="Light")
        # `density` as a per-face value survives the join below.
        a = o.data.attributes.new("density", "FLOAT", "FACE")
        a.data.foreach_set("value", [float(o.get("density", 1))] * len(o.data.polygons))
    # Small parts may stretch a little: fewer, larger pieces waste less margin.
    for small in (False, True):
        part = [o for o in obs if (max(o.dimensions) * float(o.get("density", 1)) < 0.35) == small]
        if not part:
            continue
        select(part)
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.uv.select_all(action="SELECT")
        bpy.ops.uv.smart_project(angle_limit=math.radians(80 if small else 60), island_margin=0, area_weight=0.6,
                                 correct_aspect=False, scale_to_bounds=False)
        bpy.ops.object.mode_set(mode="OBJECT")
    select(obs)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    # smart_project scales everything to fit; bring back real metres first.
    bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode="OBJECT")
    for o in obs:
        k = float(o.get("density", 1))
        layer = o.data.uv_layers["Light"].data
        a = np.zeros(len(layer) * 2, np.float32)
        layer.foreach_get("uv", a)
        layer.foreach_set("uv", a * k)
        shrink_unseen(o)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(rotate=True, rotate_method="AXIS_ALIGNED", scale=True, margin_method="FRACTION",
                            margin=a_margin / size, shape_method=a_shape)
    bpy.ops.object.mode_set(mode="OBJECT")


def stats(obs):
    """Which objects eat the atlas: islands and area per name."""
    import bmesh
    from collections import Counter
    n, ar = Counter(), Counter()
    for o in obs:
        bm = bmesh.new()
        bm.from_mesh(o.data)
        lay = bm.loops.layers.uv["Light"]
        seen, key = set(), o.name.split(".")[0]
        for f in bm.faces:
            q = [l[lay].uv for l in f.loops]
            ar[key] += abs(sum(q[i].x * q[i - 1].y - q[i - 1].x * q[i].y for i in range(len(q)))) / 2
            if f in seen:
                continue
            n[key] += 1
            todo = [f]
            seen.add(f)
            while todo:
                g = todo.pop()
                for l in g.loops:
                    for m in l.edge.link_loops:
                        if m.face not in seen and ((m[lay].uv - l.link_loop_next[lay].uv).length < 1e-6 or (m[lay].uv - l[lay].uv).length < 1e-6):
                            seen.add(m.face)
                            todo.append(m.face)
        bm.free()
    print("BAKE islands", sum(n.values()), n.most_common(28))
    print("BAKE area %", [(k, round(v * 100, 1)) for k, v in ar.most_common(28)])


def coverage(obs, size):
    uv_area = real = 0.0
    for o in obs:
        me = o.data
        lay = me.uv_layers["Light"].data
        for p in me.polygons:
            q = [lay[i].uv for i in p.loop_indices]
            uv_area += abs(sum(q[i].x * q[i - 1].y - q[i - 1].x * q[i].y for i in range(len(q)))) / 2
            real += p.area
    print(f"BAKE surface {real:.0f} m2, atlas used {uv_area * 100:.0f}%, average {math.sqrt(uv_area / real) * size:.0f} px/m")


def denoise(img, path):
    """Run the baked image through OpenImageDenoise in the compositor."""
    sc = bpy.data.scenes.new("denoise")
    sc.use_nodes = True
    nt = sc.node_tree
    nt.nodes.clear()
    i = nt.nodes.new("CompositorNodeImage")
    i.image = img
    d = nt.nodes.new("CompositorNodeDenoise")
    d.use_hdr = True
    c = nt.nodes.new("CompositorNodeComposite")
    nt.links.new(i.outputs[0], d.inputs[0])
    nt.links.new(d.outputs[0], c.inputs[0])
    sc.render.resolution_x, sc.render.resolution_y = img.size
    sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = "OPEN_EXR"
    sc.render.image_settings.color_mode = "RGB"
    sc.render.image_settings.color_depth = "16"
    sc.render.filepath = path
    sc.view_settings.view_transform = "Standard"
    bpy.ops.render.render(write_still=True, scene=sc.name)
    bpy.data.scenes.remove(sc)


def fill(rgb, mask):
    """Flood the gaps between islands with nearby light (push-pull), so mipmaps
    do not darken the seams and the image compresses to a fraction."""
    if rgb.shape[0] <= 2:
        w = mask.sum()
        return np.where(mask[..., None] > 0, rgb, (rgb * mask[..., None]).sum((0, 1)) / max(w, 1e-6))
    if rgb.shape[0] % 2:   # sizes that are no power of two get odd on the way
        return fill(np.pad(rgb, ((0, 1), (0, 1), (0, 0))), np.pad(mask, ((0, 1), (0, 1))))[:-1, :-1]
    h, w = rgb.shape[0] // 2, rgb.shape[1] // 2
    m4 = mask.reshape(h, 2, w, 2)
    c4 = (rgb * mask[..., None]).reshape(h, 2, w, 2, 3)
    m = m4.sum((1, 3))
    small = c4.sum((1, 3)) / np.maximum(m, 1e-6)[..., None]
    small = fill(small, (m > 0).astype(np.float32))
    up = small.repeat(2, 0).repeat(2, 1)
    # A light blur keeps the blocks of the coarse levels out of the result.
    up = (up + np.roll(up, 1, 0) + np.roll(up, -1, 0) + np.roll(up, 1, 1) + np.roll(up, -1, 1)) / 5
    return np.where(mask[..., None] > 0, rgb, up)


def scrub(size, out, halves, keep=False):
    """Take the grain out along the surfaces of the room; see clean.c."""
    tool = os.path.join(tempfile.gettempdir(), "apartment-clean")
    src = os.path.join(HERE, "clean.c")
    if not os.path.exists(tool) or os.path.getmtime(tool) < os.path.getmtime(src):
        subprocess.run(["cc", "-O3", "-ffast-math", "-o", tool, src, "-lpthread"], check=True)
    names = [os.path.join(out, n + ".f32") for n in ("pos", "nor", *halves, "clean")]
    subprocess.run([tool, str(size), *names], check=True)
    px = np.fromfile(names[-1], np.float32).reshape(size, size, 4)
    for n in names[-1:] if keep else names[2:]:
        os.remove(n)
    return px


def inner(mask, by):
    """Texels at least `by` away from the edge of their island."""
    m = mask > 0
    for _ in range(by):
        m = m & np.roll(m, 1, 0) & np.roll(m, -1, 0) & np.roll(m, 1, 1) & np.roll(m, -1, 1)
    return m


CURVE = 3


def encode(path, rgb, mask):
    """Light to 8 bit: cube root over a fixed range, dithered against banding.

    By day the sun patches are a thousand times brighter than the hallway. A
    square root left the hallway six of the 255 steps, which showed as blocks."""
    h, w = mask.shape
    rgb = np.maximum(rgb, 0)
    top = float(np.percentile(rgb[mask > 0].max(1), 99.7))
    v = np.clip(rgb / top, 0, 1) ** (1 / CURVE) * 255
    noise = np.random.default_rng(1).random((h, w, 1), np.float32) - 0.5
    out = np.ones((h, w, 4), np.float32)
    out[..., :3] = np.clip(np.round(v + noise * 0.6), 0, 255) / 255
    im = bpy.data.images.new("enc", w, h, is_data=True)
    im.pixels.foreach_set(out.ravel())
    im.filepath_raw, im.file_format = path, "PNG"
    im.save()
    bpy.data.images.remove(im)
    return round(top, 5)


def main(a):
    os.makedirs(a.out, exist_ok=True)
    foot = flat.build()
    cameras.build()
    for o in bpy.data.objects:
        if o.name.split(".")[0] == "Tall unit":
            box = [o.matrix_world @ Vector(c) for c in o.bound_box]
            foot.append((min(p.x for p in box), min(p.y for p in box), max(p.x for p in box), max(p.y for p in box)))
    lights.setup()
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    groups = {}
    for o in meshes:
        if drop_hidden(o) == 0:
            bpy.data.objects.remove(o)
            continue
        groups.setdefault(bucket(o), []).append(o)
    print("BAKE nodes", {k: len(v) for k, v in groups.items()})
    baked = [o for k, v in groups.items() if not k.startswith(UNBAKED) and k != "outside" for o in v]
    t = time.time()
    cull_buried(baked)
    baked = [o for o in baked if len(o.data.polygons)]
    unwrap(baked, a.size)
    coverage(baked, a.size)
    if a.stats:
        stats(baked)
        return
    print(f"BAKE unwrap {time.time() - t:.0f}s")
    at = {}
    for name, (tag, *_) in lights.LAMPS.items():
        obs = lights.tagged(lights.SHADE_OF.get(name, tag))
        if obs:
            p = lights.centre(obs)
            at[name] = [round(p.x, 3), round(p.z, 3), round(-p.y, 3)]
    nodes = {k: join(v, k) for k, v in groups.items()}
    bake_groups(nodes, at, a)
    export(nodes, foot, os.path.join(a.out, "apartment.raw.glb"))


def bake_groups(nodes, at, a):
    """Every light group in lights.GROUPS to DIR/<group>.png, and light.json."""
    info = {"size": a.size, "half": a.size // 2, "curve": CURVE, "groups": {}}
    if not a.no_bake:
        # One object to bake: the light sees the same scene, in one pass.
        parts = []
        for k, o in nodes.items():
            if k.startswith(UNBAKED) or k == "outside":
                continue
            c = o.copy()
            c.data = o.data.copy()
            bpy.context.scene.collection.objects.link(c)
            parts.append(c)
            o.hide_render = True
        one = join(parts, "bake_all")
        one.data.uv_layers.active = one.data.uv_layers["Light"]
        flat.cycles(a.samples, (64, 64))
        sc = bpy.context.scene
        sc.render.bake.use_clear = True
        # No margin here: smearing noisy border texels outwards is what makes
        # speckled seams. The gaps are filled before denoising instead.
        sc.render.bake.margin = 0
        sc.render.bake.use_pass_direct = sc.render.bake.use_pass_indirect = True
        sc.render.bake.use_pass_color = False
        sc.cycles.max_bounces = 10
        sc.cycles.diffuse_bounces = 8
        sc.cycles.glossy_bounces = 2
        # Light focused by a lamp's metal foot is what makes sparks in the grain.
        sc.cycles.caustics_reflective = sc.cycles.caustics_refractive = False
        sc.cycles.sample_clamp_indirect = 3

        def raw(name, kind, samples, seed=0, **how):
            img = bpy.data.images.new("bake_" + name, a.size, a.size, alpha=True, float_buffer=True, is_data=True)
            for s in one.material_slots:
                nt = s.material.node_tree
                n = nt.nodes.get("BAKE") or nt.nodes.new("ShaderNodeTexImage")
                n.name, n.image = "BAKE", img
                nt.nodes.active = n
            sc.cycles.samples, sc.cycles.seed = samples, seed
            select([one])
            bpy.ops.object.bake(type=kind, **how)
            px = np.empty(a.size * a.size * 4, np.float32)
            img.pixels.foreach_get(px)
            px.tofile(os.path.join(a.out, name + ".f32"))
            bpy.data.images.remove(img)

        # Where in the room every texel is, and which way it faces.
        raw("pos", "POSITION", 1)
        raw("nor", "NORMAL", 1, normal_space="OBJECT")
        for g in a.groups or lights.GROUPS:
            if g in lights.LAMPS and g not in at:
                continue
            t = time.time()
            lights.enable((g,))
            for seed, half in enumerate(("a", "b"), 1):
                raw(half, "DIFFUSE", a.samples // 2, seed)
            px = scrub(a.size, a.out, ("a", "b"), a.keep)
            mask = (px[..., 3] > 0.5).astype(np.float32)
            clean = fill(px[..., :3], mask)
            img = bpy.data.images.new("clean_" + g, a.size, a.size, alpha=True, float_buffer=True, is_data=True)
            px[..., :3], px[..., 3] = clean, 1
            img.pixels.foreach_set(px.ravel())
            img.update()
            path = os.path.join(a.out, g + ".exr")
            # What is left on walls and floors is broad and faint, which is what
            # an image denoiser is good at. Narrow pieces are kept out of it.
            denoise(img, path)
            smooth = bpy.data.images.load(path)
            wide = np.empty(a.size * a.size * smooth.channels, np.float32)
            smooth.pixels.foreach_get(wide)
            wide = wide.reshape(a.size, a.size, -1)[..., :3]
            bpy.data.images.remove(smooth)
            bpy.data.images.remove(img)
            os.remove(path)
            rgb = np.where(inner(mask, 8)[..., None], wide, clean)
            col = lights.LAMPS[g][1] if g in lights.LAMPS else lights.SKY[g][0]
            info["groups"][g] = {"range": encode(path[:-4] + ".png", rgb, mask), "kind": "lamp" if g in lights.LAMPS else "natural", "color": [round(x, 3) for x in col],
                                 **({"at": at[g]} if g in at else {})}
            print(f"BAKE {g} {time.time() - t:.0f}s", flush=True)
        for n in () if a.keep else ("pos", "nor"):
            os.remove(os.path.join(a.out, n + ".f32"))
        for o in nodes.values():
            o.hide_render = False
        bpy.data.objects.remove(one)
    json.dump(info, open(os.path.join(a.out, "light.json"), "w"), indent=1)


# Floor outlines of the bedroom and the bathroom.
PRIVATE = ((0.88, -3.14, 4.20, 0.94), (-1.16, -3.14, 0.88, -1.45))


def export(nodes, foot, path, private_rooms=PRIVATE):
    import bmesh
    # Poche: the solid tops of the walls where the section plane cuts them.
    bm = bmesh.new()
    for x0, y0, x1, y1 in foot:
        bm.faces.new([bm.verts.new(p) for p in ((x0, y0, 0), (x1, y0, 0), (x1, y1, 0), (x0, y1, 0))])
    me = bpy.data.meshes.new("cut_cap")
    bm.to_mesh(me)
    bm.free()
    cap = bpy.data.objects.new("cut_cap", me)
    bpy.context.scene.collection.objects.link(cap)
    me.materials.append(bpy.data.materials.new("cap"))
    # The rooms nobody is shown around: only their outline, for hatching.
    bm = bmesh.new()
    for x0, y0, x1, y1 in private_rooms:
        bm.faces.new([bm.verts.new(p) for p in ((x0, y0, 0), (x1, y0, 0), (x1, y1, 0), (x0, y1, 0))])
    pm = bpy.data.meshes.new("private")
    bm.to_mesh(pm)
    bm.free()
    private = bpy.data.objects.new("private", pm)
    bpy.context.scene.collection.objects.link(private)
    pm.materials.append(bpy.data.materials["cap"])
    # Colour lives in COLOR_0, so materials only carry their texture.
    for m in bpy.data.materials:
        if not m.use_nodes or m.name in ("cap", "bake_shade"):
            continue
        nt = m.node_tree
        b = nt.nodes.get("Principled BSDF")
        if not b:
            continue
        for l in list(b.inputs["Base Color"].links):
            nt.links.remove(l)
        b.inputs["Base Color"].default_value = (1, 1, 1, 1)
        for n in nt.nodes:
            if n.type == "TEX_IMAGE" and n.name != "BAKE" and n.image:
                nt.links.new(n.outputs[0], b.inputs["Base Color"])
        # Walls and ceiling vanish from behind, everything else is two-sided.
        m.use_backface_culling = m.name == "wall"
    for o in nodes.values():
        for att in ("density",):
            if att in o.data.attributes:
                o.data.attributes.remove(o.data.attributes[att])
        if "Col" in o.data.color_attributes:
            o.data.color_attributes.active_color = o.data.color_attributes["Col"]
            o.data.color_attributes.render_color_index = o.data.color_attributes.active_color_index
        if o.data.uv_layers.get("UVMap"):
            o.data.uv_layers.active = o.data.uv_layers["UVMap"]
    site = list(bpy.data.collections["site"].objects)
    select([*nodes.values(), cap, *([private] if private_rooms else []), *site])
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_cameras=True, export_apply=False,
                              export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_extras=False,
                              export_animations=False, export_lights=False, export_yup=True, export_image_format="AUTO")
    print("BAKE exported", round(os.path.getsize(path) / 1e6, 1), "MB")


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--size", type=int, default=3072)
    p.add_argument("--samples", type=int, default=1536)
    p.add_argument("--groups", default="")
    p.add_argument("--out", required=True)
    p.add_argument("--stats", action="store_true")
    p.add_argument("--no-bake", action="store_true")
    p.add_argument("--keep", action="store_true", help="leave the raw halves, to try clean.c on")
    args = p.parse_args(sys.argv[sys.argv.index("--") + 1:])
    args.groups = [g for g in args.groups.split(",") if g]
    main(args)
