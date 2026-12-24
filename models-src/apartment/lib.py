"""Small modelling kit for the Nuremberg apartment.

Everything in the flat is built from these helpers, so the whole room can be
rebuilt with one command and tweaked by editing numbers. Conventions:

 - 1 unit = 1 metre, Z up, -X is the window side, +Y is the desk wall.
 - Flat colours are stored per corner in the `Col` attribute, which lets
   hundreds of objects share a handful of materials (and draw calls).
 - `density` scales an object's share of the lightmap.
"""
import math
import random

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

RNG = random.Random(7)
_COL = "Col"


# --- colour -----------------------------------------------------------------
def srgb(hexstr):
    """'#rrggbb' to linear RGBA."""
    h = hexstr.lstrip("#")
    out = []
    for i in (0, 2, 4):
        c = int(h[i:i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (*out, 1.0)


def shade(hexstr, f):
    r, g, b, _ = srgb(hexstr)
    return (min(r * f, 1), min(g * f, 1), min(b * f, 1), 1.0)


# --- materials --------------------------------------------------------------
_mats = {}


def flat_material(name, rough, metallic=0.0, emission=None):
    """Material that takes its colour from the Col attribute."""
    if name in _mats:
        return _mats[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metallic
    col = nt.nodes.new("ShaderNodeVertexColor")
    col.layer_name = _COL
    nt.links.new(col.outputs["Color"], bsdf.inputs["Base Color"])
    if emission:
        nt.links.new(col.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = emission
    _mats[name] = m
    return m


def tex_material(name, path, rough=0.6):
    """Texture times the Col attribute, which is also what glTF does."""
    if name in _mats:
        return _mats[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = rough
    img = nt.nodes.new("ShaderNodeTexImage")
    img.image = bpy.data.images.load(path, check_existing=True)
    col = nt.nodes.new("ShaderNodeVertexColor")
    col.layer_name = _COL
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type, mix.blend_type = "RGBA", "MULTIPLY"
    mix.inputs[0].default_value = 1.0
    nt.links.new(img.outputs["Color"], mix.inputs[6])
    nt.links.new(col.outputs["Color"], mix.inputs[7])
    nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])
    _mats[name] = m
    return m


def mat(kind):
    return {
        "wall": lambda: flat_material("wall", 0.95),
        "matte": lambda: flat_material("matte", 0.92),
        "satin": lambda: flat_material("satin", 0.5),
        "gloss": lambda: flat_material("gloss", 0.16),
        "metal": lambda: flat_material("metal", 0.32, 1.0),
        "leaf": lambda: flat_material("leaf", 0.55),
    }[kind]()


# --- object plumbing ----------------------------------------------------------
_collection = None
_group = {"density": 1.0, "tag": "", "matrix": Matrix.Identity(4)}


def use_collection(name):
    global _collection
    c = bpy.data.collections.get(name)
    if not c:
        c = bpy.data.collections.new(name)
        bpy.context.scene.collection.children.link(c)
    _collection = c


class place:
    """with place((x, y, z), rz=deg): build things in local coordinates."""

    def __init__(self, loc=(0, 0, 0), rz=0.0, rx=0.0, ry=0.0, scale=1.0, density=None, tag=None):
        self.m = (Matrix.Translation(loc)
                  @ Euler((math.radians(rx), math.radians(ry), math.radians(rz))).to_matrix().to_4x4()
                  @ Matrix.Scale(scale, 4))
        self.density, self.tag = density, tag

    def __enter__(self):
        self.prev = dict(_group)
        _group["matrix"] = _group["matrix"] @ self.m
        if self.density is not None:
            _group["density"] = self.density
        if self.tag is not None:
            _group["tag"] = self.tag

    def __exit__(self, *a):
        _group.update(self.prev)


def finish(bm, name, material, color=None, smooth=False, density=None, tag=None, sharp=40):
    """bmesh to object, in the current placement."""
    me = bpy.data.meshes.new(name)
    bmesh.ops.transform(bm, matrix=_group["matrix"], verts=bm.verts)
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    if isinstance(material, str):
        material = mat(material)
    me.materials.append(material)
    if _COL not in me.color_attributes:
        layer = me.color_attributes.new(_COL, "FLOAT_COLOR", "CORNER")
        c = srgb(color) if isinstance(color, str) else (color or (1, 1, 1, 1))
        layer.data.foreach_set("color", list(c) * len(me.loops))
    if smooth:
        me.shade_smooth()
        me.set_sharp_from_angle(angle=math.radians(sharp))
    ob = bpy.data.objects.new(name, me)
    ob["density"] = density if density is not None else _group["density"]
    ob["tag"] = tag if tag is not None else _group["tag"]
    _collection.objects.link(ob)
    return ob


def _bevel(bm, r, seg):
    if r > 0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=r, segments=seg, profile=0.5,
                        affect="EDGES", clamp_overlap=True)


# --- primitives ---------------------------------------------------------------
def box(name, c, s, color="#ffffff", material="satin", r=0.006, seg=1, rot=(0, 0, 0), **kw):
    """Box by centre and size, with rounded edges so it catches light."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=s, verts=bm.verts)
    _bevel(bm, min(r, min(s) * 0.45), seg)
    m = Matrix.Translation(c) @ Euler([math.radians(a) for a in rot]).to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
    return finish(bm, name, material, color, smooth=r > 0, **kw)


def box2(name, a, b, *args, **kw):
    """Box by min and max corner."""
    c = [(a[i] + b[i]) / 2 for i in range(3)]
    return box(name, c, [abs(b[i] - a[i]) for i in range(3)], *args, **kw)


def lathe(name, profile, c=(0, 0, 0), color="#ffffff", material="satin", n=24, rot=(0, 0, 0),
          closed=False, **kw):
    """Spin (radius, z) pairs around Z. Radius 0 closes the end."""
    bm = bmesh.new()
    rings = []
    for r, z in profile:
        if r <= 1e-6:
            rings.append([bm.verts.new((0, 0, z))])
        else:
            rings.append([bm.verts.new((r * math.cos(2 * math.pi * i / n),
                                        r * math.sin(2 * math.pi * i / n), z)) for i in range(n)])
    pairs = list(zip(rings, rings[1:]))
    if closed:
        pairs.append((rings[-1], rings[0]))
    for a, b in pairs:
        for i in range(n):
            j = (i + 1) % n
            if len(a) == 1 and len(b) == 1:
                continue
            if len(a) == 1:
                bm.faces.new((a[0], b[j], b[i]))
            elif len(b) == 1:
                bm.faces.new((a[i], a[j], b[0]))
            else:
                bm.faces.new((a[i], a[j], b[j], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    m = Matrix.Translation(c) @ Euler([math.radians(a) for a in rot]).to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
    return finish(bm, name, material, color, smooth=True, **kw)


def cyl(name, c, r, h, color="#ffffff", material="satin", n=20, r2=None, bev=0.004, rot=(0, 0, 0), **kw):
    """Cylinder standing on its centre point c (c is the middle)."""
    r2 = r if r2 is None else r2
    b = min(bev, h * 0.3, min(r, r2) * 0.5)
    p = [(0, -h / 2), (r - b, -h / 2), (r, -h / 2 + b), (r2, h / 2 - b), (r2 - b, h / 2), (0, h / 2)]
    if b <= 0:
        p = [(0, -h / 2), (r, -h / 2), (r2, h / 2), (0, h / 2)]
    return lathe(name, p, c, color, material, n, rot, **kw)


def ball(name, c, r, color="#ffffff", material="satin", squash=(1, 1, 1), sub=2, **kw):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
    bmesh.ops.scale(bm, vec=squash, verts=bm.verts)
    bmesh.ops.translate(bm, vec=c, verts=bm.verts)
    return finish(bm, name, material, color, smooth=True, sharp=180, **kw)


def tube(name, pts, r, color="#ffffff", material="satin", n=8, cap=True, closed=False, **kw):
    """Round bar through a list of points."""
    P = [Vector(p) for p in pts]
    bm = bmesh.new()
    rings = []
    up = Vector((0, 0, 1))
    prev = None
    count = len(P)
    for i, p in enumerate(P):
        if closed:
            t = (P[(i + 1) % count] - P[i - 1]).normalized()
        else:
            t = (P[min(i + 1, count - 1)] - P[max(i - 1, 0)]).normalized()
        a = prev if prev is not None else (up if abs(t.z) < 0.9 else Vector((1, 0, 0)))
        u = (a - t * a.dot(t))
        if u.length < 1e-5:
            u = t.orthogonal()
        u.normalize()
        prev = u
        v = t.cross(u)
        rr = r[i] if isinstance(r, (list, tuple)) else r
        rings.append([bm.verts.new(p + (u * math.cos(2 * math.pi * k / n)
                                        + v * math.sin(2 * math.pi * k / n)) * rr) for k in range(n)])
    pairs = list(zip(rings, rings[1:])) + ([(rings[-1], rings[0])] if closed else [])
    for a, b in pairs:
        for k in range(n):
            bm.faces.new((a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]))
    if cap and not closed:
        bm.faces.new(rings[0][::-1])
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return finish(bm, name, material, color, smooth=True, sharp=60, **kw)


def bar(name, a, b, t, color="#222222", material="satin", **kw):
    """Square steel section from a to b, thickness t (axis aligned)."""
    lo = [min(a[i], b[i]) - t / 2 for i in range(3)]
    hi = [max(a[i], b[i]) + t / 2 for i in range(3)]
    return box2(name, lo, hi, color, material, r=0.002, **kw)


def arc(p0, p1, height, n=12, axis=(0, 0, 1)):
    """Points of a parabola between two points, bulging along axis."""
    a, b, k = Vector(p0), Vector(p1), Vector(axis)
    return [a.lerp(b, i / n) + k * height * 4 * (i / n) * (1 - i / n) for i in range(n + 1)]


def bezier(p0, p1, p2, p3, n=14):
    a, b, c, d = map(Vector, (p0, p1, p2, p3))
    out = []
    for i in range(n + 1):
        t = i / n
        s = 1 - t
        out.append(a * s ** 3 + b * 3 * s * s * t + c * 3 * s * t * t + d * t ** 3)
    return out


def grid(name, fn, nu, nv, color="#ffffff", material="matte", colfn=None, uvfn=None,
         thickness=0.0, smooth=True, face=None, **kw):
    """Surface from fn(u, v) -> point, u and v in 0..1.

    `face` is the local direction the front should point. It matters for thin
    sheets: light is baked for the front side only.
    """
    bm = bmesh.new()
    vs = [[bm.verts.new(fn(i / nu, j / nv)) for j in range(nv + 1)] for i in range(nu + 1)]
    uv = bm.loops.layers.uv.new("UVMap") if uvfn else None
    cl = bm.loops.layers.float_color.new(_COL) if colfn else None
    for i in range(nu):
        for j in range(nv):
            f = bm.faces.new((vs[i][j], vs[i + 1][j], vs[i + 1][j + 1], vs[i][j + 1]))
            for l, (a, b) in zip(f.loops, ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))):
                if uv:
                    l[uv].uv = uvfn(a / nu, b / nv)
                if cl:
                    l[cl] = colfn(a / nu, b / nv)
    if face:
        bm.normal_update()
        if sum((f.normal.dot(Vector(face)) * f.calc_area() for f in bm.faces), 0.0) < 0:
            bmesh.ops.reverse_faces(bm, faces=bm.faces)
    if thickness:
        bmesh.ops.solidify(bm, geom=list(bm.faces), thickness=thickness)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return finish(bm, name, material, color, smooth=smooth, sharp=60, **kw)


def quad(name, c, w, h, material, normal="-y", uv=((0, 0), (1, 1)), color=None, **kw):
    """Upright or flat rectangle with 0..1 UVs, for pictures and screens."""
    ax = {"-y": ((1, 0, 0), (0, 0, 1)), "+y": ((-1, 0, 0), (0, 0, 1)),
          "+x": ((0, 1, 0), (0, 0, 1)), "-x": ((0, -1, 0), (0, 0, 1)),
          "+z": ((1, 0, 0), (0, 1, 0))}[normal]
    R, U, C = Vector(ax[0]), Vector(ax[1]), Vector(c)
    bm = bmesh.new()
    layer = bm.loops.layers.uv.new("UVMap")
    pts = [C - R * w / 2 - U * h / 2, C + R * w / 2 - U * h / 2,
           C + R * w / 2 + U * h / 2, C - R * w / 2 + U * h / 2]
    f = bm.faces.new([bm.verts.new(p) for p in pts])
    (u0, v0), (u1, v1) = uv
    for l, t in zip(f.loops, ((u0, v0), (u1, v0), (u1, v1), (u0, v1))):
        l[layer].uv = t
    return finish(bm, name, material, color, **kw)


def box_uv(ob, scale=1.0, rotate=False, offset=(0, 0)):
    """World-space planar UVs per face, for tiling wood and fabric."""
    me = ob.data
    layer = me.uv_layers.get("UVMap") or me.uv_layers.new(name="UVMap")
    for p in me.polygons:
        n = p.normal
        k = max(range(3), key=lambda i: abs(n[i]))
        for li in p.loop_indices:
            v = me.vertices[me.loops[li].vertex_index].co
            a, b = {0: (v.y, v.z), 1: (v.x, v.z), 2: (v.x, v.y)}[k]
            if rotate:
                a, b = b, a
            layer.data[li].uv = (a * scale + offset[0], b * scale + offset[1])
    return ob


def cushion(name, c, s, color, rot=(0, 0, 0), puff=0.5, material="matte", n=10, wrinkle=0.0, **kw):
    """Soft pillow: a grid pinched at the seams."""
    rng = random.Random(name)
    ph = [rng.uniform(0, 6.28) for _ in range(4)]
    bm = bmesh.new()
    top, bot = {}, {}
    for i in range(n + 1):
        for j in range(n + 1):
            u, v = i / n * 2 - 1, j / n * 2 - 1
            h = ((1 - abs(u) ** 2.6) * (1 - abs(v) ** 2.6)) ** puff
            # Corners stay out, edges pull in: that is what reads as "pillow".
            pull = 1 - 0.07 * (1 - (u * v) ** 2) * max(abs(u), abs(v)) ** 6
            w = wrinkle * (math.sin(u * 5 + ph[0]) * math.cos(v * 4 + ph[1])
                           + 0.5 * math.sin(v * 9 + ph[2] + u * 3)) * h
            x, y = u * s[0] / 2 * pull, v * s[1] / 2 * pull
            top[i, j] = bm.verts.new((x, y, h * s[2] / 2 + w))
            edge = i in (0, n) or j in (0, n)
            bot[i, j] = top[i, j] if edge else bm.verts.new((x, y, -h * s[2] / 2 + w * 0.4))
    for i in range(n):
        for j in range(n):
            bm.faces.new((top[i, j], top[i + 1, j], top[i + 1, j + 1], top[i, j + 1]))
            bm.faces.new((bot[i, j + 1], bot[i + 1, j + 1], bot[i + 1, j], bot[i, j]))
    m = Matrix.Translation(c) @ Euler([math.radians(a) for a in rot]).to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
    return finish(bm, name, material, color, smooth=True, sharp=180, **kw)


def softbox(name, c, s, color, r=0.07, sag=0.0, material="matte", rot=(0, 0, 0), seg=3, cuts=5, **kw):
    """Upholstered block: rounded, subdivided, slightly swollen."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=s, verts=bm.verts)
    _bevel(bm, min(r, min(s) * 0.45), seg)
    long_edges = [e for e in bm.edges if e.calc_length() > 0.18]
    bmesh.ops.subdivide_edges(bm, edges=long_edges, cuts=cuts, use_grid_fill=True)
    for v in bm.verts:
        x, y, z = (v.co[i] / (s[i] / 2) for i in range(3))
        if z > 0:
            v.co.z += sag * (1 - x * x) * (1 - y * y)
        v.co.y += 0.25 * sag * (1 - x * x) * (1 - z * z) * (1 if y > 0 else -1)
    m = Matrix.Translation(c) @ Euler([math.radians(a) for a in rot]).to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
    return finish(bm, name, material, color, smooth=True, sharp=70, **kw)


def leaf(bm, layer, base, direction, length, width, droop, color, color2, seg=5, fold=0.25):
    """One leaf blade with a centre fold, added to an existing bmesh."""
    d = Vector(direction).normalized()
    side = d.cross(Vector((0, 0, 1)))
    if side.length < 1e-3:
        side = Vector((1, 0, 0))
    side.normalize()
    pts, p = [], Vector(base)
    dirv = d.copy()
    for i in range(seg + 1):
        t = i / seg
        w = width * math.sin(math.pi * min(t * 0.92 + 0.08, 1)) ** 0.75 * (1 - 0.25 * t)
        if i == seg:
            w = 0.0008
        up = side.cross(dirv).normalized()
        pts.append((bm.verts.new(p - side * w / 2 + up * w * fold), bm.verts.new(p),
                    bm.verts.new(p + side * w / 2 + up * w * fold)))
        p = p + dirv * (length / seg)
        dirv = (dirv + Vector((0, 0, -droop / seg))).normalized()
    for a, b in zip(pts, pts[1:]):
        for k, c in ((0, color), (1, color2)):
            f = bm.faces.new((a[k], a[k + 1], b[k + 1], b[k]))
            f.normal_update()
            if f.normal.z < 0:   # leaves are lit from above
                f.normal_flip()
            f.smooth = True
            for l in f.loops:
                l[layer] = c


def leaves(name, specs, **kw):
    """Object from a list of leaf() argument dicts."""
    bm = bmesh.new()
    layer = bm.loops.layers.float_color.new(_COL)
    for s in specs:
        leaf(bm, layer, **s)
    return finish(bm, name, "leaf", smooth=False, **kw)


def text(name, body, c, size, color, normal_rot=(90, 0, 0), material="matte", depth=0.0, align="CENTER",
         bold=False, **kw):
    """Flat lettering turned into mesh."""
    cu = bpy.data.curves.new(name, "FONT")
    cu.body, cu.size, cu.extrude = body, size, depth
    cu.align_x, cu.align_y = align, "CENTER"
    cu.resolution_u = 2
    if bold:
        cu.offset = size * 0.02
    ob = bpy.data.objects.new(name, cu)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.update()
    me = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    bm = bmesh.new()
    bm.from_mesh(me)
    bpy.data.objects.remove(ob)
    m = Matrix.Translation(c) @ Euler([math.radians(a) for a in normal_rot]).to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
    return finish(bm, name, material, color, **kw)
