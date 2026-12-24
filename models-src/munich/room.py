"""The Munich room, rebuilt from the model it always was.

Furniture and layout come from ../rooms/munich.glb, which stays the source of
truth: nothing is added to it, left out or moved. What happens here is finish:

 - the model was built at about half size; it is brought to real metres and
   centred, so it shares the flat's units, ceiling height and camera scale,
 - every part gets one of the flat's materials (../apartment/lib.py), with its
   own colour and a little grain, weave or gloss,
 - hard edges are rounded so that they catch light,
 - walls, floor and windows are made again as clean, watertight geometry in
   exactly the places they had. The two sides the old model left open are
   closed, because light needs a room to bounce around in; they are drawn from
   the inside only, so the view from the open corner is unchanged.

Conventions as in lib.py: metres, Z up, -X is the window side.
"""
import math
import os
import random

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

import lib
from lib import box, box2, box_uv, finish, mat, quad, tex_material, use_collection

HERE = os.path.dirname(os.path.abspath(__file__))
SOURCE = os.path.join(HERE, "../rooms/munich.glb")
TEX = os.path.join(HERE, "textures", "")
FLAT_TEX = os.path.join(HERE, "../apartment/textures", "")

# The old model's units to metres, and the middle of its floor to the origin.
K = 2.1
CENTRE = Vector((0.925, 0.5815, 0.05))


def at(x, y, z):
    """A point of the old model in the new one."""
    return (Vector((x, y, z)) - CENTRE) * K


W, S, _ = at(-0.555, -0.900, 0)
E_, N, H = at(2.405, 2.063, 1.29)
T = 0.22    # walls, as thick as the flat's

WALL = "#60737f"
CEILING = "#eceae4"
SKIRT = "#54656f"
PINE = (0.70, 0.445, 0.262, 1)
R = random.Random(3)


# --- pictures -----------------------------------------------------------------
# name: (image in the old model, crop u0 v0 u1 v1 with v up, size in the atlas)
PICTURES = {
    "wallpaper": ("DSCF3826 (1)", (0, 0.08, 1, 0.924), (640, 360)),
    "meme": ("honest-work-meme-c7034f8bd7b11467e1bfbe14b87a5f6a14a5274b", (0, 0, 1, 1), (384, 220)),
    "board": ("Screenshot 2025-03-09 224743", (0, 0, 1, 1), (620, 346)),
    "kiss": ("The_Kiss_-_Gustav_Klimt_-_Google_Cultural_Institute", (0, 0, 1, 1), (330, 392)),
    "face": ("1446108_e405b75aa1", (0, 0, 1, 1), (200, 320)),
    "cv": ("Screenshot 2025-03-09 232739", (0, 0, 1, 1), (404, 510)),
    "tape": ("BoomBox tex", (0.30, 0.12, 0.64, 0.40), (174, 143)),
}
PLACES = {
    "wallpaper": (0, 0), "meme": (640, 0), "board": (0, 360), "kiss": (620, 360),
    "face": (0, 706), "cv": (200, 706), "tape": (640, 220),
}
ATLAS = (1024, 1216)


def pixels(img):
    w, h = img.size
    a = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(h, w, 4)[..., :3]


def resample(a, w, h):
    """Area average, by way of the running sum: no aliasing at any ratio."""
    for axis, n in ((0, h), (1, w)):
        m = a.shape[axis]
        s = np.concatenate([np.zeros_like(np.take(a, [0], axis), dtype=np.float64), np.cumsum(a, axis, dtype=np.float64)], axis)
        edge = np.linspace(0, m, n + 1)
        if n > m:   # enlarging: linear between texel centres
            c = np.clip((np.arange(n) + 0.5) * m / n - 0.5, 0, m - 1)
            i = np.minimum(c.astype(int), m - 2)
            f = (c - i).reshape([-1 if k == axis else 1 for k in range(3)])
            a = np.take(a, i, axis) * (1 - f) + np.take(a, i + 1, axis) * f
            continue
        i = np.minimum(edge.astype(int), m - 1)
        f = (edge - i).reshape([-1 if k == axis else 1 for k in range(3)])
        v = np.take(s, i, axis) * (1 - f) + np.take(s, i + 1, axis) * f
        a = np.diff(v, axis=axis) * n / m
    return a


def paint_atlas():
    w, h = ATLAS
    out = np.full((h, w, 3), 0.5, np.float32)
    for name, (image, (u0, v0, u1, v1), (pw, ph)) in PICTURES.items():
        a = pixels(bpy.data.images[image])
        ih, iw = a.shape[:2]
        a = resample(a[int(v0 * ih):round(v1 * ih), int(u0 * iw):round(u1 * iw)], pw, ph)
        x, top = PLACES[name]
        out[h - top - ph:h - top, x:x + pw] = a
    im = bpy.data.images.new("atlas", w, h)
    px = np.ones((h, w, 4), np.float32)
    px[..., :3] = np.clip(out, 0, 1)
    im.pixels.foreach_set(px.ravel())
    im.filepath_raw, im.file_format = TEX + "atlas.png", "PNG"
    im.save()
    bpy.data.images.remove(im)


def region(name):
    """Where a picture lies in the atlas, half a texel in from its edge."""
    (x, top), (w, h) = PLACES[name], PICTURES[name][2]
    aw, ah = ATLAS
    return ((x + 0.5) / aw, 1 - (top + h - 0.5) / ah), ((x + w - 0.5) / aw, 1 - (top + 0.5) / ah)


def atlas():
    return tex_material("atlas", TEX + "atlas.png", 0.55)


def wood():
    return tex_material("wood", FLAT_TEX + "wood.png", 0.5)


def fabric():
    return tex_material("fabric", FLAT_TEX + "fabric.png", 0.95)


# --- finish -------------------------------------------------------------------
# old material, without its number: (kind, colour or None for its own)
def grey(v, tint=(1, 1, 1)):
    return (v * tint[0], v * tint[1], v * tint[2], 1)


LOOKS = {
    # furniture
    "795548": ("satin", grey(0.74, (1, 0.985, 0.95))),          # desk
    "wood.011": ("satin", grey(0.76, (1, 0.96, 0.88))),         # bookcase
    "wood": ("wood", PINE),
    "carpetBlue": ("fabric", grey(0.050, (1, 0.97, 1.05))),     # sofa
    "carpet.002": ("fabric", (0.80, 0.54, 0.42, 1)),            # bed cover
    "carpet.015": ("fabric", (0.80, 0.56, 0.51, 1)),           # rug
    "carpetDarker.001": ("fabric", (0.27, 0.185, 0.22, 1)),
    "carpet.006": ("satin", (0.040, 0.030, 0.029, 1)),          # office chair
    "carpetWhite": ("fabric", grey(0.76, (0.99, 1, 1))),
    "Mat.003": ("fabric", (0.022, 0.105, 0.032, 1)),            # cushions
    "Mat.004": ("fabric", (0.47, 0.38, 0.44, 1)),
    "fruitcrate": ("wood", (0.27, 0.112, 0.052, 1)),
    "fruitcrate.001": ("wood", (0.40, 0.165, 0.074, 1)),
    "Modern_Cof": ("wood", (0.50, 0.195, 0.062, 1)),
    "Modern_Cof_1": ("satin", (0.105, 0.160, 0.066, 1)),
    "metalLight": ("satin", grey(0.72, (0.97, 1, 0.985))),      # fridge
    "glass": ("satin", grey(0.62, (0.93, 1, 0.96))),
    # small things
    "metalMedium.016": ("metal", grey(0.62, (0.95, 1, 1))),     # toaster
    "metalDark.016": ("metal", grey(0.55, (0.94, 1, 1.02))),    # laptop
    "metalMedium.010": ("satin", grey(0.16)),
    "metalMedium": ("satin", (0.27, 0.34, 0.345, 1)),           # chair frame
    "Gray_lighter": ("metal", grey(0.55)),
    "transparent_plastic": ("gloss", (0.42, 0.47, 0.49, 1)),
    "Dark_gray": ("satin", grey(0.040)),
    "PorcelainCoffeCup1": ("gloss", (0.52, 0.27, 0.15, 1)),
    "_defaultMat.027": ("gloss", grey(0.78)),
    "MetalAirfryer1": ("satin", (0.030, 0.027, 0.023, 1)),
    "SteelBasket1Airfryer1": ("gloss", (0.040, 0.035, 0.034, 1)),
    "MetalBasket1Airfryer1": ("satin", (0.075, 0.066, 0.050, 1)),
    "PlasticMouse1": ("gloss", grey(0.014)),
    "Mousepad": ("matte", grey(0.018)),
    "GrayTone": ("satin", None),
    "plant": ("leaf", (0.105, 0.36, 0.19, 1)),
    "mat25": ("gloss", (0.03, 0.05, 0.09, 1)),                  # camera lens
    "FF5722": ("satin", (0.78, 0.062, 0.016, 1)),               # boombox
    "color_15308573": ("satin", None),
    "color_16768282": ("satin", None),
    "Material": ("satin", None),
    "Mat": ("satin", grey(0.76, (1, 0.99, 0.96))),              # radiator
    "Mat.002": ("satin", None),                                 # kitchen scale
    "Mat.006": ("satin", None),                                 # calculator
    "795548.001": ("matte", (0.150, 0.072, 0.040, 1)),          # monkey
    "FFCC88": ("matte", None),
    "phong1SG": ("wood", None),                                 # board frame
}
SCALE = {"wood": 1.0, "fabric": 3.0}

# Rounding in metres, and in how many steps; by object. Anything else keeps
# the edges it was modelled with.
ROUND = {
    "Table_Large": (0.012, 2), "bookcaseClosed": (0.007, 1), "tableCoffeeSquare": (0.010, 2),
    "loungeDesignChair": (0.036, 3), "bedSingle": (0.014, 2), "cover": (0.045, 3), "pillow": (0.03, 2),
    "kitchenFridgeSmall": (0.012, 2), "doorFridge": (0.008, 1), "FruitCrate2": (0.004, 1),
    "chairDesk": (0.008, 1), "chair": (0.016, 2), "toaster": (0.006, 1), "laptop": (0.003, 1),
    "books": (0.003, 1), "rugRectangle": (0.004, 1), "Mousepad": (0.002, 1),
}


FRAMES = ("tableCoffeeSquare", "bookcaseClosed", "loungeDesignChair", "doorFridge")


def look_of(name):
    """The most specific entry: full name, without number, without digits."""
    base = name.rsplit(".", 1)[0] if name[-3:].isdigit() and "." in name else name
    for key in (name, base, base.rstrip("0123456789")):
        if key in LOOKS:
            return LOOKS[key]
    return "satin", None


def own_colour(material):
    b = material.node_tree.nodes["Principled BSDF"].inputs["Base Color"]
    image = next((l.from_node.image for l in b.links if l.from_node.type == "TEX_IMAGE"), None)
    return [min(max(c, 0.012), 0.78) for c in b.default_value[:3]] + [1], image


def islands(bm):
    seen, out = set(), []
    for f in bm.faces:
        if f in seen:
            continue
        part, todo = [], [f]
        seen.add(f)
        while todo:
            g = todo.pop()
            part.append(g)
            for e in g.edges:
                for o in e.link_faces:
                    if o not in seen:
                        seen.add(o)
                        todo.append(o)
        out.append(part)
    return out


def convert(o, tag="", density=1.0, keep=None, name=None):
    """One object of the old model, in metres, with the flat's materials."""
    src = o.data
    bm = bmesh.new()
    bm.from_mesh(src)
    m = Matrix.Scale(K, 4) @ Matrix.Translation(-CENTRE) @ o.matrix_world
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
    if m.determinant() < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    names = [s.name for s in src.materials]
    if keep:
        gone = [f for f in bm.faces if not keep(names[f.material_index])]
        bmesh.ops.delete(bm, geom=gone, context="FACES")
    if not bm.faces:
        bm.free()
        return None
    uv = bm.loops.layers.uv.verify()
    looks = [look_of(n) for n in names]
    own = [own_colour(s) for s in src.materials]
    # The old model sinks things into the floor and the walls. What is out there
    # is lit by open sky, and shines back in along the edge.
    for co, no in (((0, 0, 0), (0, 0, 1)), ((W, 0, 0), (1, 0, 0)), ((E_, 0, 0), (-1, 0, 0)), ((0, S, 0), (0, 1, 0)), ((0, N, 0), (0, -1, 0))):
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=0.0004, plane_co=co, plane_no=no, clear_inner=True)
    if not bm.faces:
        bm.free()
        return None
    # The export split every edge and triangle; make solids of them again.
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0002)
    delimit = {"MATERIAL", "UV"} if any(i for _, i in own) else {"MATERIAL"}
    bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(0.8), verts=bm.verts, edges=bm.edges, delimit=delimit)
    r, seg = next((v for k, v in ROUND.items() if o.name.startswith(k)), (0, 0))
    if o.name.startswith(FRAMES):
        # A frame around an opening is no single polygon: cut it up again.
        bmesh.ops.triangulate(bm, faces=bm.faces, quad_method="BEAUTY", ngon_method="BEAUTY")
        bmesh.ops.join_triangles(bm, faces=bm.faces, cmp_seam=False, cmp_sharp=False, cmp_uvs=False, cmp_vcols=False,
                                 cmp_materials=True, angle_face_threshold=math.radians(1), angle_shape_threshold=math.radians(20))
    if r:
        bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=0.003)
        for part in islands(bm):
            # Parts that touch at a corner are rebuilt with their neighbour.
            part = [f for f in part if f.is_valid]
            edges = {e for f in part for e in f.edges if e.is_manifold and e.calc_face_angle(0) > math.radians(28)}
            if not edges:
                continue
            # Blender's own clamp gives up on the whole part where two flat faces
            # meet at a corner, so stay clear of the shortest edge instead.
            safe = min(r, 0.45 * min(e.calc_length() for f in part for e in f.edges))
            bmesh.ops.bevel(bm, geom=list(edges), offset=safe, segments=seg, profile=0.5, affect="EDGES", clamp_overlap=False, material=-1)
    # Slivers have no size to unwrap by, and throw the whole atlas off.
    if r:
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=min(0.0004, r * 0.06))
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=0.0002)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_area() < 5e-8], context="FACES")
    bm.normal_update()

    col = bm.loops.layers.float_color.new("Col")
    images = {i: pixels(im) for i, (_, im) in enumerate(own) if im and names[i] not in PICTURE_MATERIALS}
    for part in islands(bm):
        size = [max(v.co[k] for f in part for v in f.verts) - min(v.co[k] for f in part for v in f.verts) for k in range(3)]
        long = size.index(max(size))
        shift, vary = (R.random(), R.random()), R.uniform(0.93, 1.05)
        for f in part:
            i = f.material_index
            kind, colour = looks[i]
            if i in images and colour is None:
                a = images[i]
                u, v = (sum(l[uv].uv[k] for l in f.loops) / len(f.loops) for k in (0, 1))
                c = a[int(v % 1 * (a.shape[0] - 1)), int(u % 1 * (a.shape[1] - 1))]
                colour = [min(max(float(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4), 0.012), 0.78) for x in c] + [1]
            colour = list(colour or own[i][0])
            if kind == "wood":
                colour = [min(x * vary, 0.8) for x in colour[:3]] + [1]
            k = max(range(3), key=lambda j: abs(f.normal[j]))
            a, b = [j for j in range(3) if j != k]
            if a == long:
                a, b = b, a
            s = SCALE.get(kind, 1)
            for l in f.loops:
                l[col] = colour
                if names[i] not in PICTURE_MATERIALS:
                    l[uv].uv = (l.vert.co[a] * s + shift[0], l.vert.co[b] * s + shift[1])
                else:
                    (u0, v0), (u1, v1) = region("tape")
                    c0, c1 = PICTURES["tape"][1][:2], PICTURES["tape"][1][2:]
                    p = l[uv].uv
                    l[uv].uv = (u0 + (p[0] - c0[0]) / (c1[0] - c0[0]) * (u1 - u0), v0 + (p[1] - c0[1]) / (c1[1] - c0[1]) * (v1 - v0))

    me = bpy.data.meshes.new(name or o.name)
    slots = {}
    for f in bm.faces:
        n = names[f.material_index]
        kind = "atlas" if n in PICTURE_MATERIALS else looks[f.material_index][0]
        f.material_index = slots.setdefault(kind, len(slots))
    bm.to_mesh(me)
    bm.free()
    for kind in slots:
        me.materials.append({"wood": wood, "fabric": fabric, "atlas": atlas}.get(kind, lambda: mat(kind))())
    if me.uv_layers[0].name != "UVMap":
        me.uv_layers[0].name = "UVMap"
    me.shade_smooth()
    me.set_sharp_from_angle(angle=math.radians(40))
    ob = bpy.data.objects.new(name or o.name.replace("(Clone)", ""), me)
    ob["tag"], ob["density"] = tag, density
    bpy.data.collections["room"].objects.link(ob)
    if r:
        # Flat faces stay flat, and only the rounding carries the turn.
        w = ob.modifiers.new("normals", "WEIGHTED_NORMAL")
        w.keep_sharp, w.weight = True, 100
        with bpy.context.temp_override(object=ob, active_object=ob, selected_objects=[ob]):
            bpy.ops.object.modifier_apply(modifier=w.name)
    return ob


PICTURE_MATERIALS = {"lambert6SG.002", "lambert6SG.003"}   # cassette sleeves
REBUILT = ("wall", "window", "floorFull", "Plane")         # shell and pictures
FANS = ("group1207655705", "group1403192981", "group1882511964", "group614062749")
DENSE = {"Boombox": 2.2, "Monkey": 2.0, "CasseteTape": 2, "a": 2, "Headphones": 2, "books": 2, "bookcase": 1.5,
         "ExpressoMachine": 1.6, "CoffeeCup": 2, "Node": 2, "cup": 2, "Table_Large": 1.4, "laptop": 2, "Calculator": 2,
         "Radiator": 0.8, "Kitchen_Scale": 1.5, "Blackboard": 1.6}


def furniture(old):
    seen = set()
    for o in old:
        if o.name.startswith(REBUILT):
            continue
        # The mouse mat is in the file twice, in the same place. One surface
        # inside another bakes black.
        pts = [o.matrix_world @ Vector(c) for c in o.bound_box]
        key = (len(o.data.polygons), *(round(sum(p[i] for p in pts), 3) for i in range(3)),
               *(round(max(p[i] for p in pts), 3) for i in range(3)))
        if key in seen:
            print("ROOM duplicate dropped", o.name)
            continue
        seen.add(key)
        dense = next((v for k, v in DENSE.items() if o.name.split(".")[0].split("_")[0] == k or (len(k) > 3 and o.name.startswith(k))), 1.0)
        # Clear panels of the PC case: the site draws no see-through things in
        # a room, and clean glass is best shown by what is behind it.
        solid = lambda n: n != "mat24"
        if o.name in FANS:
            convert(o, tag="bulb_pc", keep=lambda n: n == "mat8", name=o.name + " rings")
            convert(o, keep=lambda n: n not in ("mat8", "mat24"))
        elif o.name.startswith("Boombox"):
            convert(o, tag="boombox", density=dense)
        else:
            convert(o, density=dense, keep=solid)


# --- pictures and screens -------------------------------------------------------
def hung(name, plane, key, depth):
    """A picture where the old model had a bare plane, given its thickness."""
    p = [plane.matrix_world @ v.co for v in plane.data.vertices]
    a = at(min(v.x for v in p), min(v.y for v in p), min(v.z for v in p))
    b = at(max(v.x for v in p), max(v.y for v in p), max(v.z for v in p))
    y = max(a.y, S + depth)
    if depth > 0.005:
        box2(name + " canvas", (a.x, S + 0.001, a.z), (b.x, y - 0.0008, b.z), "#d8d2c4", "matte", r=0.002, density=1.5)
    quad(name, ((a.x + b.x) / 2, y, (a.z + b.z) / 2), b.x - a.x, b.z - a.z, atlas(), normal="+y", uv=region(key), density=2.5)


def monitor_screen(name, body, material, uv):
    """A 16:9 picture laid on the front of a monitor of the old model."""
    pts = [body.matrix_world @ v.co for v in body.data.vertices]
    # The front runs between the outermost corners that face the room.
    top, low = max(p.z for p in pts), min(p.z for p in pts)
    ends = [max((p for p in pts if abs(p.y - y) < 0.004), key=lambda p: p.x) for y in (min(p.y for p in pts), max(p.y for p in pts))]
    a, b = at(ends[0].x, ends[0].y, low), at(ends[1].x, ends[1].y, low)
    along = (b - a).normalized()
    width, height = (b - a).length, (top - low) * K
    out = along.cross(Vector((0, 0, 1)))
    if out.x < 0:
        out = -out
    side = 0.008
    w = width - 2 * side
    h = w * 9 / 16
    rim = min(0.010, (height - h) / 2)
    o = a + along * side + Vector((0, 0, height - h - rim)) + out * 0.0012
    up = Vector((0, 0, h))
    bm = bmesh.new()
    layer = bm.loops.layers.uv.new("UVMap")
    f = bm.faces.new([bm.verts.new(p) for p in (o, o + along * w, o + along * w + up, o + up)])
    (u0, v0), (u1, v1) = uv
    for l, t in zip(f.loops, ((u0, v0), (u1, v0), (u1, v1), (u0, v1))):
        l[layer].uv = t
    f.normal_update()
    assert f.normal.x > 0
    print(f"ROOM {name} {w:.3f} x {h:.3f} m on a panel of {width:.3f} x {height:.3f}")
    return finish(bm, name, material, tag="screen")


def pictures():
    d = bpy.data.objects
    hung("Red portrait", d["Plane"], "face", 0.018)
    hung("The Kiss", d["Plane.001"], "kiss", 0.018)
    hung("Blackboard", d["Plane.004"], "board", 0)
    monitor_screen("screen_desk", d["group941242678.001"], atlas(), region("wallpaper"))
    monitor_screen("screen_procrastinate", d["group941242678"], mat("gloss"), ((0, 0), (1, 1)))
    # Laptop lid and the sheet on the clipboard: as they were, a hair off the
    # surface below them.
    for name, plane, key, tag in (("screen_laptop", "Plane.005", "meme", "screen"), ("Work stuff", "Plane.006", "cv", "")):
        o = d[plane]
        f = o.data.polygons[0]
        n = (o.matrix_world.to_3x3().inverted().transposed() @ f.normal).normalized()
        if n.x + n.z < 0:
            n = -n
        uv = o.data.uv_layers.active.data
        corner = {}
        for p in o.data.polygons:
            for l in p.loop_indices:
                corner[tuple(round(x) for x in uv[l].uv)] = at(*(o.matrix_world @ o.data.vertices[o.data.loops[l].vertex_index].co)) + n * 0.001
        (u0, v0), (u1, v1) = region(key)
        bm = bmesh.new()
        layer = bm.loops.layers.uv.new("UVMap")
        ring = ((0, 0), (1, 0), (1, 1), (0, 1))
        face = bm.faces.new([bm.verts.new(corner[c]) for c in ring])
        for l, c in zip(face.loops, ring):
            l[layer].uv = (u1 if c[0] else u0, v1 if c[1] else v0)
        face.normal_update()
        if face.normal.dot(n) < 0:
            face.normal_flip()
        finish(bm, name, atlas(), tag=tag, density=2.5)


# --- shell ----------------------------------------------------------------------
# Openings of the two windows in the old model: y0, y1 and z0, z1 of the glass
# side of the casing.
WINDOWS = [(-0.606, -0.214), (0.4185, 0.8075)]
SILL, HEAD = at(0, 0, 0.393).z, at(0, 0, 1.057).z
# Tops of the walls the old model had, for the section: x0, y0, x1, y1.
FOOT = []


# The outside of a model is card, as in the flat. Warm, because by night only a
# blue sky lights it.
CARD = (0.40, 0.31, 0.225, 1)


def wall_panel(name, a, b):
    ob = box2(name, a, b, WALL, "wall", r=0, tag="cut", density=0.8)
    col = ob.data.color_attributes["Col"].data
    for p in ob.data.polygons:
        if p.center.x > E_ + 0.01 or p.center.y > N + 0.01:
            for i in p.loop_indices:
                col[i].color = CARD


def shell(old):
    n_end, e_end = at(0.455, 0, 0).x, at(0, 0.045, 0).y
    holes = [(at(0, a, 0).y, at(0, b, 0).y) for a, b in WINDOWS]
    cur = S - T
    for a, b in holes:
        wall_panel("Wall W pier", (W - T, cur, 0), (W, a, H))
        FOOT.append((W - T, cur, W, a))
        wall_panel("Wall W sill", (W - T, a, 0), (W, b, SILL))
        wall_panel("Wall W lintel", (W - T, a, HEAD), (W, b, H))
        cur = b
    wall_panel("Wall W pier", (W - T, cur, 0), (W, N + T, H))
    FOOT.append((W - T, cur, W, N + T))
    wall_panel("Wall S", (W, S - T, 0), (E_ + T, S, H))
    FOOT.append((W, S - T, E_ + T, S))
    wall_panel("Wall N", (W, N, 0), (n_end, N + T, H))
    FOOT.append((W, N, n_end, N + T))
    wall_panel("Wall E", (E_, S, 0), (E_ + T, e_end, H))
    FOOT.append((E_, S, E_ + T, e_end))
    # The open sides, seen from the inside only.
    for nm, p in (("Side N", ((n_end, N), (E_, N))), ("Side E", ((E_, N), (E_, e_end)))):
        bm = bmesh.new()
        (x0, y0), (x1, y1) = p
        bm.faces.new([bm.verts.new(v) for v in ((x0, y0, 0), (x1, y1, 0), (x1, y1, H), (x0, y0, H))])
        bm.normal_update()
        f = bm.faces[:][0] if hasattr(bm.faces, "ensure_lookup_table") and not bm.faces.ensure_lookup_table() else None
        if f.normal.dot(-f.calc_center_median()) < 0:
            f.normal_flip()
        finish(bm, nm, "wall", WALL, tag="cut", density=0.3)

    # Skirting along the old walls, in their colour.
    t, h = 0.014, 0.07
    kw = dict(r=0.003, density=0.8)
    box2("Skirting", (W, S, 0), (W + t, N, h), SKIRT, "satin", **kw)
    box2("Skirting", (W + t, S, 0), (E_ - t, S + t, h), SKIRT, "satin", **kw)
    box2("Skirting", (W + t, N - t, 0), (n_end, N, h), SKIRT, "satin", **kw)
    box2("Skirting", (E_ - t, S, 0), (E_, e_end, h), SKIRT, "satin", **kw)

    bm = bmesh.new()
    bm.faces.new([bm.verts.new(v) for v in ((W, S, 0), (E_, S, 0), (E_, N, 0), (W, N, 0))])
    box_uv(finish(bm, "Floor", tex_material("floor", TEX + "floor.png", 0.42), density=1.25), 1 / 2.0)
    bm = bmesh.new()
    bm.faces.new([bm.verts.new(v) for v in ((W, N, H), (E_, N, H), (E_, S, H), (W, S, H))])
    finish(bm, "Ceiling", "matte", CEILING, tag="ceiling", density=0.35)

    for i, (a, b) in enumerate(holes):
        window(i, a, b)


def pine(name, a, b, along, r=0.006, **kw):
    ob = box2(name, a, b, tuple(c * R.uniform(0.95, 1.05) for c in PINE[:3]) + (1,), wood(), r=r, seg=2, tag="cut", **kw)
    # The grain runs up the texture.
    return box_uv(ob, 1.0, rotate=along == "y", offset=(R.random(), R.random()))


def window(i, y0, y1):
    """The old model's window: a broad pine casing on the wall, a second frame
    in the opening, one pane."""
    c = 0.052 * K
    x1 = at(-0.536, 0, 0).x
    # Casing on the wall.
    pine(f"Casing {i}", (W, y0 - c, SILL - c), (x1, y0, HEAD + c), "z")
    pine(f"Casing {i}", (W, y1, SILL - c), (x1, y1 + c, HEAD + c), "z")
    pine(f"Casing {i}", (W, y0, HEAD), (x1 - 0.002, y1, HEAD + c), "y")
    pine(f"Casing {i}", (W, y0, SILL - c), (x1 - 0.002, y1, SILL), "y")
    # Boards lining the reveal, which is as deep as the wall.
    d, t = T - 0.02, 0.016
    pine(f"Lining {i}", (W - d, y0, SILL), (W + 0.004, y0 + t, HEAD), "z", 0.002)
    pine(f"Lining {i}", (W - d, y1 - t, SILL), (W + 0.004, y1, HEAD), "z", 0.002)
    pine(f"Lining {i}", (W - d, y0 + t, HEAD - t), (W + 0.004, y1 - t, HEAD), "y", 0.002)
    pine(f"Lining {i}", (W - d, y0 + t, SILL), (W + 0.004, y1 - t, SILL + t), "y", 0.002)
    # The sash.
    f = 0.049 * K - t
    x0, x2 = W - 0.17, W - 0.11
    a, b, lo, hi = y0 + t, y1 - t, SILL + t, HEAD - t
    pine(f"Sash {i}", (x0, a, lo), (x2, a + f, hi), "z")
    pine(f"Sash {i}", (x0, b - f, lo), (x2, b, hi), "z")
    pine(f"Sash {i}", (x0, a + f, hi - f), (x2 - 0.001, b - f, hi), "y")
    pine(f"Sash {i}", (x0, a + f, lo), (x2 - 0.001, b - f, lo + f), "y")
    use_collection("glass")
    quad(f"glass {i}", (W - 0.14, (a + b) / 2, (lo + hi) / 2), b - a - 2 * f + 0.004, hi - lo - 2 * f + 0.004, "gloss", normal="+x", color="#20262c")
    use_collection("room")


def ceiling_light():
    """The one thing that was not in the model: a plain opal disc, because a
    room has a ceiling light. Nothing about it claims to be the real one."""
    lib.lathe("Ceiling light", [(0.160, 0), (0.168, -0.030), (0.150, -0.062), (0.09, -0.076), (0, -0.080)], (0, 0, H - 0.001),
              "#fbf6ea", "satin", n=32, tag="bulb_ceiling")


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    lib._mats.clear()
    use_collection("glass")
    use_collection("room")
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=SOURCE)
    old = sorted((o for o in bpy.data.objects if o not in before and o.type == "MESH"), key=lambda o: o.name)
    bpy.context.view_layer.update()
    os.makedirs(TEX, exist_ok=True)
    paint_atlas()
    shell(old)
    furniture(old)
    pictures()
    ceiling_light()
    for o in [o for o in bpy.data.objects if o not in before and "tag" not in o.keys()]:
        bpy.data.objects.remove(o)
    for block in (bpy.data.meshes, bpy.data.materials, bpy.data.images):
        for b in [b for b in block if b.users == 0]:
            block.remove(b)
    bpy.context.view_layer.update()
    tris = sum(len(p.vertices) - 2 for o in bpy.data.objects if o.type == "MESH" for p in o.data.polygons)
    print(f"ROOM {E_ - W:.2f} x {N - S:.2f} x {H:.2f} m, {len(bpy.data.objects)} objects, {tris} triangles")
    return FOOT
