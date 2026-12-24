"""Galley kitchen: worktop and coffee corner on the south side, sink, hob and
washing machine on the north side.

Positions were measured in the walkthrough video with fitted cameras. The real
room is a little shorter than the floor plan, so the spare length went into the
worktop between sink and hob and into the corner behind the washing machine.
"""
import json
import math
import random

from lib import *  # noqa: F403

BLACK = "#1b1b1e"
WHITE = "#f1efea"        # cabinet fronts
TOP = "#f6f5f1"          # laminate worktop
CREAM = "#ece5d2"        # the older appliances have yellowed
STEELC = "#b9babb"
LILAC = "#b58cc0"
R = random.Random(11)
A = {}

S_WALL, N_WALL = 1.01, 3.14
SZ, NZ = 0.905, 0.88     # worktop heights, south and north


# --- helpers ------------------------------------------------------------------
def W_():
    return tex_material("wood", TEX + "wood.png", 0.5)


def F_():
    return tex_material("fabric", TEX + "fabric.png", 0.95)


def wood(ob, scale=1.0, rotate=False):
    return box_uv(ob, scale, rotate, (R.random(), R.random()))


def pic(name, x0=0.0, y0=0.0, x1=1.0, y1=1.0):
    """Atlas rectangle, or a part of it (0..1, y down), as UVs."""
    x, y, w, h = A["rects"][name]
    s = A["size"]
    return (((x + w * x0) / s, 1 - (y + h * y1) / s), ((x + w * x1) / s, 1 - (y + h * y0) / s))


def patches(name, items, material="satin", **kw):
    """Many small flat rectangles in one mesh: (centre, normal, up, w, h, colour).

    Used for tiles, buttons and perforations, where a box each would waste
    triangles. Always lift them a little off the surface below."""
    bm = bmesh.new()
    layer = bm.loops.layers.float_color.new("Col")
    for c, n, up, w, h, col in items:
        c, n, up = Vector(c), Vector(n).normalized(), Vector(up)
        r = up.cross(n).normalized() * (w / 2)
        u = n.cross(r).normalized() * (h / 2)
        f = bm.faces.new([bm.verts.new(p) for p in (c - r - u, c + r - u, c + r + u, c - r + u)])
        rgba = srgb(col) if isinstance(col, str) else col
        for lp in f.loops:
            lp[layer] = rgba
    return finish(bm, name, material, **kw)


def ring(w, d, r, z, x=0.0, y=0.0, n=4):
    """Rounded rectangle as a list of points, n steps per corner."""
    r = max(min(r, w / 2 - 1e-4, d / 2 - 1e-4), 1e-4)
    out = []
    for k, (sx, sy) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))):
        cx, cy = x + sx * (w / 2 - r), y + sy * (d / 2 - r)
        for i in range(n + 1):
            a = math.pi / 2 * (k + i / n)
            out.append((cx + r * math.cos(a), cy + r * math.sin(a), z))
    return out


def loft(name, rings, color, material="satin", cap0=True, cap1=True, sharp=40, **kw):
    """Skin over a stack of equal-length rings, bottom to top."""
    bm = bmesh.new()
    vs = [[bm.verts.new(p) for p in r] for r in rings]
    n = len(vs[0])
    for a, b in zip(vs, vs[1:]):
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((a[i], a[j], b[j], b[i]))
    if cap0:
        bm.faces.new(vs[0][::-1])
    if cap1:
        bm.faces.new(vs[-1])
    return finish(bm, name, material, color, smooth=True, sharp=sharp, **kw)


def hoop(name, c, r, w, color, n=40, material="satin", **kw):
    """Flat printed circle, like the zones on a hob."""
    bm = bmesh.new()
    P = [[bm.verts.new((c[0] + q * math.cos(2 * math.pi * i / n), c[1] + q * math.sin(2 * math.pi * i / n), c[2]))
          for i in range(n)] for q in (r - w / 2, r + w / 2)]
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((P[0][i], P[1][i], P[1][j], P[0][j]))
    return finish(bm, name, material, color, **kw)


def handle(c, length, out, **kw):
    """Black bar handle along x, standing off its door by two posts."""
    x, y, z = c
    d = 0.032 * out
    tube("Bar handle", [(x - length / 2, y + d, z), (x + length / 2, y + d, z)], 0.0065, BLACK, n=6, **kw)
    for s in (-1, 1):
        tube("Bar handle post", [(x + s * length * 0.34, y, z), (x + s * length * 0.34, y + d, z)], 0.005, BLACK, n=5, cap=False, **kw)


def post(name, a, b, t, color):
    """Square bar without the bevels that lib.bar spends on every edge."""
    return box2(name, [min(p, q) - t / 2 for p, q in zip(a, b)], [max(p, q) + t / 2 for p, q in zip(a, b)], color, "satin", r=0)


def packet(name, c, s, color, rz=0.0, rx=0.0, ry=0.0, blobs=(), **kw):
    """Crumpled foil bag lying down; blobs are coloured areas (u, v, r, colour)."""
    rng = random.Random(name)
    ph = [rng.uniform(0, 6.28) for _ in range(3)]
    fq = 1.0 if blobs else 0.55          # the plain ones use a coarser mesh
    base = srgb(color)

    def fn(u, v):
        h = (max(0, 1 - abs(2 * u - 1) ** 3) * max(0, 1 - abs(2 * v - 1) ** 5)) ** 0.6
        w = 0.17 * s[2] * (math.sin(u * 17 * fq + ph[0]) + math.sin((v * 21 + u * 9) * fq + ph[1]))
        return ((u - 0.5) * s[0], (v - 0.5) * s[1] * (1 - 0.05 * h), 0.0015 + h * (s[2] + w))

    def col(u, v):
        for bu, bv, br, bc in blobs:
            if (u - bu) ** 2 + (v - bv) ** 2 < br * br:
                return srgb(bc)
        k = 1 + 0.45 * math.sin(u * 19 * fq + ph[2]) * math.sin((v * 17 + u * 5) * fq)
        return tuple(min(1, max(0, q * k)) for q in base[:3]) + (1,)
    with place(c, rz=rz, rx=rx, ry=ry):
        return grid(name, fn, *((14, 10) if blobs else (10, 7)), color, "gloss", colfn=col, **kw)


def drape(name, fn, cu, cv, **kw):
    """Kitchen towel of cu x cv checks: white cloth with thin woven lines."""
    nu, nv = cu * 3 + 1, cv * 3 + 1

    def even(t, n):
        """Grid line t of n, squeezed so that every third strip is a thin one."""
        i = round(t * n)
        return (i // 3 + (0, 0.12, 0.56)[i % 3]) / ((n - 1) // 3 + 0.12)

    # One colour per face, not per corner, or the thin lines bleed into the checks
    bm = bmesh.new()
    cl = bm.loops.layers.float_color.new("Col")
    vs = [[bm.verts.new(fn(even(i / nu, nu), even(j / nv, nv))) for j in range(nv + 1)] for i in range(nu + 1)]
    for i in range(nu):
        for j in range(nv):
            f = bm.faces.new((vs[i][j], vs[i + 1][j], vs[i + 1][j + 1], vs[i][j + 1]))
            c = srgb("#55575b" if i % 3 == 0 or j % 3 == 0 else "#ece9e0")
            for l in f.loops:
                l[cl] = c
    bmesh.ops.solidify(bm, geom=list(bm.faces), thickness=0.0025)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return finish(bm, name, "matte", None, smooth=True, sharp=60, **kw)


# --- south side -----------------------------------------------------------------
def south_units():
    y0, yf = S_WALL, 1.52
    x0, xb, xt, xm, x1 = 0.90, 2.43, 3.02, 3.62, 3.98
    # Worktop, with a rounded front edge and a low strip against the wall
    box2("Worktop", (x0, y0, SZ - 0.034), (xt - 0.002, 1.53, SZ), TOP, "satin", r=0, density=3)
    box2("Worktop nose", (x0, 1.53, SZ - 0.034), (xt - 0.002, 1.548, SZ), TOP, "satin", r=0.008, seg=2, density=1.5)
    # One drawer unit next to the fridge
    box2("Base unit", (xb, y0 + 0.01, 0.09), (xt - 0.004, yf, SZ - 0.035), "#e6e3dc", "satin", r=0.002)
    box2("Base plinth", (xb + 0.01, y0 + 0.05, 0), (xt - 0.004, 1.46, 0.089), "#2b2a2a", "matte", r=0)
    box2("Drawer front", (xb + 0.002, yf + 0.001, 0.742), (xt - 0.006, yf + 0.019, 0.862), WHITE, "satin", r=0.003, density=1.4)
    box2("Base door", (xb + 0.002, yf + 0.001, 0.10), (xt - 0.006, yf + 0.019, 0.736), WHITE, "satin", r=0.003, density=1.4)
    handle((2.69, yf + 0.019, 0.812), 0.19, 1)
    handle((2.72, yf + 0.019, 0.688), 0.19, 1)
    # The rest of the worktop stands on thin white legs with a rail between them
    for x in (2.385, 0.945):
        post("Worktop leg", (x, 1.485, 0.0125), (x, 1.485, SZ - 0.047), 0.024, "#eeece6")
        post("Worktop leg", (x, y0 + 0.05, 0.0125), (x, y0 + 0.05, SZ - 0.047), 0.024, "#eeece6")
        post("Leg rail", (x, y0 + 0.075, 0.14), (x, 1.46, 0.14), 0.02, "#eeece6")
    # Tall unit: flap on top, fridge door, freezer door
    f = 1.545
    box2("Tall unit", (xt, y0 + 0.005, 0.09), (x1, f, 2.0), "#ebe8e2", "satin", r=0.002, density=1.2)
    box2("Tall plinth", (xt + 0.01, y0 + 0.05, 0), (x1 - 0.01, 1.48, 0.089), "#2b2a2a", "matte", r=0)
    for a, b in ((0.10, 0.918), (0.925, 1.738), (1.746, 1.998)):
        box2("Tall door", (xt + 0.001, f + 0.001, a), (xm - 0.003, f + 0.021, b), WHITE, "satin", r=0.003, density=1.4)
    for z in (1.79, 0.965, 0.878):
        handle((3.43, f + 0.021, z), 0.17, 1)
    # Narrow neighbour: its lower door never quite shuts
    box2("Tall door", (xm, f + 0.001, 0.925), (x1 - 0.001, f + 0.021, 1.998), WHITE, "satin", r=0.003, density=1.4)
    with place((x1 - 0.004, f + 0.012, 0), rz=-7):
        box2("Ajar door", (-0.352, 0.002, 0.10), (0, 0.020, 0.915), WHITE, "satin", r=0.003, density=1.4)
        box2("Ajar door seal", (-0.345, -0.010, 0.11), (-0.007, 0.001, 0.905), "#26262a", "matte", r=0.002)
        handle((-0.235, 0.020, 0.868), 0.17, 1)
        # Towel thrown over the door: short end inside, one corner hanging low outside
        def towel(u, v):
            s = u - 0.5
            w = 0.088 + 0.13 * max(0, v - 0.2)                       # bunched on top, spreading below
            x = -0.225 + 0.10 * max(0, v - 0.2) + 2 * w * s
            fold = math.sin(u * 15 + v * 4) * 0.007 + math.sin(u * 27 - v * 6) * 0.003
            if v < 0.2:                                              # inside, then over the edge
                k = v / 0.2
                return (x, -0.021 + 0.038 * k * k + 0.4 * fold * (1 - k), 0.850 + 0.074 * math.sin(k * math.pi / 2) + 0.4 * fold * k)
            k = (v - 0.2) / 0.8
            lift = 0.050 * math.exp(-((k - 0.20) / 0.24) ** 2) + 0.008 * min(1, k * 6)  # over the handle
            corner = 0.13 * max(0, 1 - abs(u - 0.38) / 0.45) + 0.05 * u
            return (x, 0.019 + lift + fold * k + 0.004 * k, 0.924 - k * (0.185 + corner))
        drape("Towel", towel, 5, 9, density=1.4)
    # Ironing board and a roll of blue bags in the gap by the balcony door
    with place((4.115, 1.42, 0), rx=-2):
        box("Ironing board", (0, 0, 0.60), (0.045, 0.32, 1.16), "#ded4ba", "matte", r=0.02, seg=2)
        box("Ironing board foot", (0, 0, 0.03), (0.03, 0.26, 0.05), "#c9c9c9", "satin", r=0.006)
    packet("Blue bag", (4.105, 1.52, 1.18), (0.13, 0.17, 0.080), "#24408f", 8, blobs=((0.5, 0.3, 0.2, "#e9e9ee"),))
    packet("Clear bag", (4.095, 1.60, 1.11), (0.10, 0.15, 0.05), "#c9ccd6", 0, 72)
    # Blank card taped to the side of the fridge
    with place((xt - 0.0012, 1.40, 1.32)):
        box("Card", (0, 0, 0), (0.0015, 0.145, 0.10), "#f6f5f1", "matte", r=0)
        patches("Card marks", [((-0.0014, 0.035 - 0.022 * i, 0.014 - 0.009 * i), (-1, 0, 0), (0, 0, 1), 0.011, 0.008, "#8d8f93") for i in range(4)], "matte")
    # Skirting only where the wall is really visible, under the open worktop
    box2("Skirting", (0.894, y0, 0), (xb, y0 + 0.014, 0.058), "#4b392e", "satin", r=0.003)


def bins():
    # Tall grey-beige one with a lid grip
    with place((2.10, 1.27, 0), rz=2, density=1.2):
        c = "#a9a69b"
        loft("Bin", [ring(0.235, 0.37, 0.03, z) if z else ring(0.215, 0.35, 0.03, 0) for z in (0, 0.02, 0.54)], c, sharp=50)
        loft("Bin rim", [ring(0.25, 0.385, 0.035, 0.541), ring(0.25, 0.385, 0.035, 0.575), ring(0.235, 0.37, 0.03, 0.586), ring(0.20, 0.33, 0.02, 0.588)], "#b4b1a6", sharp=50)
        box("Bin grip", (0, 0.192, 0.50), (0.11, 0.012, 0.022), "#dedbd1", "satin", r=0.004)
        lathe("Bin hinge", [(0, 0), (0.022, 0), (0.018, 0.012), (0, 0.014)], (0.05, 0.11, 0.588), "#cdcabf", n=12)
    # Round dark pedal bin
    with place((1.68, 1.25, 0), density=1.2):
        lathe("Pedal bin", [(0, 0), (0.135, 0), (0.138, 0.03), (0.145, 0.44), (0.149, 0.445), (0.149, 0.475), (0.12, 0.515), (0, 0.525)], color="#4c4e53", material="satin", n=24)
        lathe("Pedal bin band", [(0.1435, 0.03), (0.146, 0.034), (0.146, 0.05), (0.1435, 0.054)], color="#26272a", n=24, closed=True)
        box("Pedal", (0, 0.158, 0.018), (0.07, 0.05, 0.012), "#26272a", "satin", r=0.004)


def crate(c, w, d, h, slats, printed, col):
    """Wooden fruit crate, open top. printed: slat index to atlas strip."""
    gap = 0.012
    sh = (h - gap * (slats - 1)) / slats
    with place(c, density=1.8):
        for i in range(slats):
            z = sh / 2 + i * (sh + gap)
            for y in (-d / 2 + 0.006, d / 2 - 0.006):
                wood(box("Crate slat", (0, y, z), (w, 0.011, sh), col, W_(), r=0), 1.3, False)
            for x in (-w / 2 + 0.006, w / 2 - 0.006):
                wood(box("Crate slat", (x, 0, z), (0.011, d - 0.026, sh), col, W_(), r=0), 1.3, False)
            if i in printed:
                quad("Crate print", (0, d / 2 + 0.0012, z), w * 0.93, sh * 0.96, tex_material("atlas", TEX + "atlas.png", 0.55),
                     normal="+y", uv=pic("crate", *printed[i]))
        for x in (-w / 2 + 0.022, w / 2 - 0.022):
            for y in (-d / 2 + 0.022, d / 2 - 0.022):
                box("Crate post", (x, y, h / 2), (0.02, 0.02, h - 0.004), "#c9a06b", "matte", r=0)
        box("Crate floor", (0, 0, 0.006), (w - 0.03, d - 0.03, 0.006), "#b58f5f", "matte", r=0)


def yellow_mug(c, rz, s=1.0):
    """Seventies mustard mug with a band of brown flowers."""
    with place(c, rz=rz, scale=s, density=1.6):
        lathe("Mustard mug", [(0, 0), (0.030, 0), (0.0335, 0.006), (0.034, 0.066), (0.031, 0.066), (0.030, 0.012), (0, 0.010)], color="#dfae35", material="gloss", n=14)
        tube("Mustard mug handle", [(0.032, 0, 0.054), (0.050, 0, 0.052), (0.055, 0, 0.036), (0.048, 0, 0.018), (0.032, 0, 0.016)], 0.0045, "#dfae35", "gloss", n=6)
        it = []
        for i in range(7):
            a = 2 * math.pi * (i + 0.5) / 7
            n = (math.cos(a), math.sin(a), 0)
            it.append(((0.0347 * n[0], 0.0347 * n[1], 0.037 + 0.006 * (i % 2)), n, (0.5, 0.5, 1), 0.017, 0.017, "#7a3f1a"))
            it.append(((0.0351 * n[0], 0.0351 * n[1], 0.037 + 0.006 * (i % 2)), n, (0, 0, 1), 0.007, 0.007, "#f3dc92"))
        patches("Mug flowers", it, "gloss")


def shelf():
    x0, x1, y0, y1 = 1.36, 2.985, S_WALL, 1.295
    z0, z1, z2, t = 1.452, 1.728, 2.012, 0.022
    with place(tag="cut"):
        for z in (z0, z1, z2):
            box2("Wall shelf", (x0, y0 + 0.001, z - t), (x1, y1, z), "#212024", "satin", r=0.002, density=1.6)
        box2("Wall shelf back", (x0 + 0.018, y0 + 0.001, z0 + 0.001), (x1 - 0.018, y0 + 0.007, z2 - t - 0.001), "#19191c", "matte", r=0)
        for x in (x0, x1 - 0.018):
            for a, b in ((z0, z1 - t), (z1, z2 - t)):
                box2("Wall shelf end", (x, y0 + 0.001, a + 0.0005), (x + 0.018, y1 - 0.002, b - 0.0005), "#212024", "satin", r=0)
        shelf_top(z2)
        shelf_middle(z1)
        shelf_bottom(z0)
        # White cable that comes off the top and loops down past the fridge
        tube("White cable", bezier((2.60, 1.20, z2 + 0.004), (2.95, 1.28, z2 + 0.004), (3.003, 1.31, z2 + 0.02), (3.002, 1.31, 1.80), 10)
             + bezier((3.002, 1.31, 1.75), (3.00, 1.33, 1.45), (3.00, 1.33, 1.36), (2.80, 1.03, 1.335), 12), 0.0035, "#f1efe9", n=5)


def shelf_top(z):
    with place((2.955, 1.17, z)):
        lathe("Glass bottle", [(0, 0), (0.034, 0), (0.038, 0.008), (0.038, 0.13), (0.034, 0.155), (0.015, 0.20), (0.0135, 0.245), (0.017, 0.247), (0.017, 0.262), (0, 0.264)], color="#c8d3d2", material="gloss", n=14)
        lathe("Bottle label", [(0.0385, 0.045), (0.0389, 0.046), (0.0389, 0.088), (0.0385, 0.089)], color="#e9e4d2", material="satin", n=14, closed=True)
        patches("Bottle fruit", [((-0.024, 0.0315, 0.075), (-0.6, 0.8, 0), (0, 0, 1), 0.02, 0.018, "#c5433b"), ((-0.036, 0.0165, 0.06), (-0.9, 0.42, 0), (0, 0, 1), 0.016, 0.02, "#a9bf4b")])
    # Teal tea box with a red picture on it, slightly turned
    with place((2.60, 1.165, z), rz=74, density=2):
        box("Tea box", (0, 0, 0.15), (0.205, 0.075, 0.298), "#1f5a4c", "satin", r=0.002)
        f = 0.0381
        patches("Tea box print", [((-0.004, f, 0.185), (0, 1, 0), (0, 0, 1), 0.185, 0.175, "#27597c"),
                                  ((0.0, f + 0.0006, 0.262), (0, 1, 0), (0.06, 0, 1), 0.15, 0.022, "#b23a3f")]
                + [((0.045 * math.cos(i * 2.4) * (0.3 + i / 9), f + 0.0006 + i * 0.0002, 0.165 + 0.034 * math.sin(i * 2.4) * (0.3 + i / 9)), (0, 1, 0), (0.3 * i, 0, 1), 0.036, 0.028,
                    ("#c8453f", "#d9775f", "#5b3b6e", "#e8d3b5")[i % 4]) for i in range(9)]
                + [((0.1031, 0, 0.245), (1, 0, 0), (0, 0, 1), 0.05, 0.05, "#c8453f"), ((0.1031, 0.012, 0.09), (1, 0, 0), (0, 0, 1), 0.02, 0.10, "#e2b23c"),
                   ((0.1031, -0.012, 0.08), (1, 0, 0), (0, 0, 1), 0.02, 0.08, "#ece6d6")])
        box("Tea box flap", (0, 0.004, 0.302), (0.19, 0.06, 0.004), "#ddd8c8", "matte", r=0, rot=(6, 0, 0))
    # Spray bottle with a blue collar, then the tall printed tin
    with place((2.335, 1.15, z), rz=30):
        lathe("Spray bottle", [(0, 0), (0.027, 0), (0.029, 0.01), (0.029, 0.07), (0.018, 0.09), (0, 0.092)], color="#dfe3e6", material="gloss", n=12)
        cyl("Spray collar", (0, 0, 0.105), 0.021, 0.034, "#2a5fae", "satin", n=12)
        box("Spray head", (0, 0.004, 0.131), (0.026, 0.05, 0.018), "#2a5fae", "satin", r=0.005)
        tube("Can opener", [(0.006, -0.03, 0.002), (0.002, -0.034, 0.12), (-0.012, -0.03, 0.20)], [0.006, 0.007, 0.011], STEELC, "metal", n=6)
        ball("Can opener head", (-0.014, -0.03, 0.208), 0.017, STEELC, "metal", squash=(1, 0.5, 1.2), sub=1)
    with place((2.235, 1.155, z), density=1.8):
        def tin(u, v):
            a = u * 2 * math.pi
            return (0.056 * math.cos(a), 0.056 * math.sin(a), 0.006 + v * 0.232)

        def leafy(u, v):
            q = math.sin(u * 31 + 3 * math.sin(v * 9)) * math.cos(v * 17 + 2 * math.sin(u * 19))
            if abs(v - 0.35) < 0.05:
                return srgb("#cf9d6d")
            return srgb("#8f9a58") if q > 0.45 else srgb("#b9b277") if q > -0.2 else srgb("#cdc596")
        grid("Tall tin", tin, 20, 10, None, "satin", colfn=leafy)
        for zz in (0.0, 0.234):
            lathe("Tin rim", [(0, zz), (0.057, zz), (0.0585, zz + 0.004), (0.0575, zz + 0.009), (0, zz + 0.008)], color="#b9ad7e", material="metal", n=22)
    # Black blender cups stacked into a tower
    with place((1.86, 1.155, z), density=1.4):
        zz = 0.0
        for r, h, c in ((0.092, 0.075, "#17171a"), (0.075, 0.13, "#26252b"), (0.082, 0.055, "#17171a"), (0.066, 0.12, "#232228"), (0.074, 0.05, "#17171a")):
            lathe("Black stack", [(0, zz), (r, zz), (r + 0.004, zz + 0.006), (r + 0.004, zz + 0.016), (r - 0.004, zz + 0.022), (r - 0.007, zz + h - 0.003), (0, zz + h)], color=c, material="gloss", n=18)
            zz += h + 0.0005


def shelf_middle(z):
    lathe("Pink dish", [(0, 0), (0.024, 0), (0.034, 0.024), (0.031, 0.024), (0.022, 0.005), (0, 0.005)], (2.935, 1.225, z), "#d99a8c", "gloss", n=12)
    with place((2.862, 1.21, z)):
        lathe("Brown jar", [(0, 0), (0.031, 0), (0.034, 0.008), (0.034, 0.05), (0.030, 0.056), (0, 0.056)], color="#d9a739", material="gloss", n=14)
        lathe("Jar band", [(0.0343, 0.018), (0.0352, 0.02), (0.0352, 0.03), (0.0343, 0.032)], color="#7a3f1a", material="gloss", n=14, closed=True)
        lathe("Jar lid", [(0, 0.0565), (0.029, 0.0565), (0.032, 0.066), (0.028, 0.084), (0.012, 0.088), (0.012, 0.098), (0, 0.10)], color="#4a2415", material="gloss", n=14)
    yellow_mug((2.775, 1.205, z), 60)
    yellow_mug((2.777, 1.203, z + 0.0665), 150)
    yellow_mug((2.773, 1.206, z + 0.133), 20)
    # Yellow bag, rolled shut
    with place((2.680, 1.185, z), rz=48, density=1.6):
        loft("Yellow bag", [ring(0.075, 0.055, 0.012, 0), ring(0.082, 0.062, 0.014, 0.03), ring(0.08, 0.058, 0.014, 0.15), ring(0.07, 0.03, 0.01, 0.185), ring(0.045, 0.012, 0.004, 0.212)], "#e3b13a", "gloss", sharp=70)
        patches("Bag panel", [((0, 0.0318, 0.092), (0, 1, 0), (0, 0, 1), 0.066, 0.135, "#e4e2da")]
                + [((0, 0.0323, 0.055 + 0.012 * i), (0, 1, 0), (0, 0, 1), 0.044, 0.0025, "#a9a7a0") for i in range(7)])
    # Two books lying flat with cans on them
    box("Flat book", (2.455, 1.185, z + 0.010), (0.235, 0.17, 0.019), "#e6dfd2", "satin", r=0.002, density=1.4)
    box("Flat book", (2.462, 1.18, z + 0.0275), (0.215, 0.155, 0.015), "#f0ece3", "satin", r=0.002, rot=(0, 0, 3), density=1.4)
    zz = z + 0.0355
    with place((2.475, 1.17, zz)):
        lathe("Red can", [(0, 0), (0.031, 0), (0.032, 0.004), (0.032, 0.062), (0.031, 0.066), (0, 0.066)], color="#b8322d", material="gloss", n=14)
        lathe("Marshmallow jar", [(0, 0.0665), (0.030, 0.0665), (0.031, 0.075), (0.031, 0.13), (0.024, 0.14), (0, 0.141)], color="#dccfc6", material="gloss", n=14)
        patches("Can label", [((-0.012, 0.0305, 0.035), (-0.36, 0.93, 0), (0, 0, 1), 0.017, 0.036, "#f1ece4")])
    with place((2.395, 1.18, zz)):
        lathe("Beige can", [(0, 0), (0.030, 0), (0.031, 0.004), (0.031, 0.12), (0.028, 0.128), (0, 0.128)], color="#c0ab8d", material="satin", n=14)
        patches("Can label", [((-0.012, 0.0296, 0.095), (-0.36, 0.93, 0), (0, 0, 1), 0.03, 0.03, "#efe9de"), ((-0.0122, 0.0299, 0.099), (-0.36, 0.93, 0), (0, 0, 1), 0.02, 0.006, "#b8322d")])
    # Cookbook leaning on the back, a dark bag slumped against it, two jars
    with place((2.355, 1.050, z), rx=7, density=1.4):
        box("Cookbook", (0, 0, 0.115), (0.185, 0.018, 0.23), "#e6e0d6", "satin", r=0.002)
        patches("Cookbook cover", [((0, 0.0097, 0.10), (0, 1, 0), (0, 0, 1), 0.165, 0.17, "#8c6f62"), ((0, 0.0097, 0.208), (0, 1, 0), (0, 0, 1), 0.15, 0.014, "#8a2f2a"),
                                   ((0.03, 0.0102, 0.11), (0, 1, 0), (0.4, 0, 1), 0.06, 0.05, "#d8c4ad"), ((-0.03, 0.0102, 0.06), (0, 1, 0), (0.2, 0, 1), 0.07, 0.04, "#b1473a")])
    with place((2.235, 1.125, z + 0.004), ry=17, rz=24, density=1.4):
        loft("Popcorn bag", [ring(0.12, 0.05, 0.02, 0), ring(0.135, 0.07, 0.025, 0.05), ring(0.125, 0.055, 0.02, 0.15), ring(0.085, 0.018, 0.006, 0.205), ring(0.08, 0.006, 0.002, 0.232)], "#33191c", "gloss", sharp=70)
        patches("Popcorn print", [((0, 0.0362, 0.09), (0, 1, 0.1), (0.2, 0, 1), 0.05, 0.05, "#a3322c"), ((0, 0.0368, 0.09), (0, 1, 0.1), (0.2, 0, 1), 0.03, 0.016, "#e9dfd2"),
                                  ((0, 0.021, 0.178), (0, 1, 0.45), (0, 0, 1), 0.036, 0.022, "#b9b2ab")])
    for x, y in ((2.150, 1.235), (2.092, 1.225)):
        lathe("Spice jar", [(0, 0), (0.020, 0), (0.021, 0.055), (0.019, 0.06), (0, 0.06)], (x, y, z), "#8c2f26", "gloss", n=12)
        lathe("Spice lid", [(0, 0.0605), (0.0215, 0.0605), (0.0215, 0.078), (0.019, 0.081), (0, 0.081)], (x, y, z), "#f0eee8", "satin", n=12)
    crate((1.73, 1.19, z), 0.56, 0.29, 0.262, 3, {}, "#ffe2b4")


def shelf_bottom(z):
    # Glass jug and two tall glasses
    with place((2.905, 1.15, z)):
        lathe("Glass jug", [(0, 0), (0.05, 0), (0.054, 0.01), (0.058, 0.20), (0.055, 0.20), (0.050, 0.014), (0, 0.012)], color="#3a3f44", material="gloss", n=16)
        tube("Jug handle", [(-0.02, 0.054, 0.185), (-0.032, 0.094, 0.18), (-0.036, 0.102, 0.13), (-0.03, 0.085, 0.07), (-0.018, 0.052, 0.045)], 0.007, "#4a5056", "gloss", n=6)
    for x in (2.80, 2.735):
        lathe("Tall glass", [(0, 0), (0.026, 0), (0.031, 0.165), (0.029, 0.165), (0.024, 0.01), (0, 0.01)], (x, 1.09, z), "#5a6064", "gloss", n=12)
    lathe("Small lid", [(0, 0), (0.044, 0), (0.046, 0.006), (0.044, 0.011), (0, 0.009)], (2.895, 1.255, z), "#dcdad4", "gloss", n=16)
    lathe("Small lid", [(0, 0.0115), (0.040, 0.0115), (0.042, 0.017), (0.040, 0.021), (0, 0.019)], (2.89, 1.253, z), "#ebe9e3", "gloss", n=16)
    with place((2.635, 1.065, z), scale=1.15):
        yellow_mug((0, 0, 0.055), 150, 1.05)
        lathe("Mug box", [(0, 0), (0.035, 0), (0.035, 0.054), (0, 0.054)], color="#2a2320", material="matte", n=12)
    # Sandwich press
    with place((2.70, 1.195, z), rz=4, density=1.6):
        for s in (-1, 1):
            for y in (-0.05, 0.05):
                box("Press foot", (s * 0.10, y, 0.005), (0.018, 0.018, 0.010), "#0f0f11", r=0)
        loft("Press base", [ring(0.25, 0.15, 0.03, 0.0105), ring(0.262, 0.162, 0.035, 0.02), ring(0.262, 0.162, 0.035, 0.036), ring(0.25, 0.15, 0.03, 0.042)], "#141416", "gloss")
        loft("Press lid", [ring(0.25, 0.15, 0.03, 0.045), ring(0.262, 0.162, 0.035, 0.05), ring(0.258, 0.158, 0.035, 0.066), ring(0.21, 0.115, 0.03, 0.08)], "#1b1b1e", "gloss")
        box("Press trim", (0.04, 0.083, 0.056), (0.13, 0.006, 0.014), "#b9babd", "metal", r=0.002)
        tube("Press handle", bezier((-0.11, 0.07, 0.055), (-0.11, 0.115, 0.13), (0.11, 0.115, 0.13), (0.11, 0.07, 0.055), 12), 0.006, "#121214", "gloss", n=6)
    # Mint tray full of bread, onions in a net, a bag
    with place((2.31, 1.175, z), rz=-2, density=1.8):
        mint = "#a9c4b6"
        loft("Mint tray", [ring(0.24, 0.15, 0.03, 0), ring(0.262, 0.172, 0.035, 0.062), ring(0.268, 0.178, 0.036, 0.064), ring(0.268, 0.178, 0.036, 0.068), ring(0.252, 0.162, 0.03, 0.068), ring(0.235, 0.145, 0.026, 0.014)], mint, "gloss", sharp=50)
        ball("Bread roll", (-0.055, 0.01, 0.075), 0.062, "#c08a55", "matte", squash=(1.15, 0.9, 0.72))
        ball("Bread roll", (-0.02, -0.035, 0.07), 0.05, "#a9713f", "matte", squash=(1.2, 0.8, 0.7))
        packet("Red net", (0.075, 0.0, 0.055), (0.13, 0.13, 0.06), "#b8322d", 20, 22, blobs=((0.7, 0.3, 0.13, "#e8e2d8"),))
        packet("Red net top", (0.075, -0.01, 0.085), (0.075, 0.12, 0.03), "#c74a3c", 60, 62)
        cyl("White cap", (0.02, 0.045, 0.08), 0.014, 0.05, "#eeece6", "satin", rot=(70, 0, 40), n=12)
        box("Blue pack", (0.055, 0.048, 0.062), (0.05, 0.02, 0.05), "#3f86b5", "satin", r=0.002, rot=(20, 0, 10))
    box("Dark pack", (2.118, 1.20, z + 0.055), (0.055, 0.07, 0.108), "#1c1c20", "satin", r=0.003)
    patches("Pack bars", [((2.1 + 0.008 * i, 1.2352, z + 0.03), (0, 1, 0), (0, 0, 1), 0.004, 0.022, "#dedcd6") for i in range(4)])
    # The printed crate, with its loose lid and something green on it
    crate((1.735, 1.19, z), 0.58, 0.29, 0.186, 3, {2: (0, 0.12, 1, 0.50), 1: (0, 0.50, 1, 0.82)}, "#f3cf98")
    wood(box("Crate lid", (1.735, 1.193, z + 0.202), (0.60, 0.30, 0.030), "#f3cf98", W_(), r=0.002, density=1.6), 1.3)
    packet("Green cloth", (1.80, 1.20, z + 0.2175), (0.36, 0.22, 0.012), "#1f3d30", 4)


def coffee_corner():
    z = SZ
    # Zipped black case with a red tag
    with place((2.922, 1.385, z), rz=-6, density=2):
        loft("Zip case", [ring(0.15, 0.165, 0.035, 0.0), ring(0.17, 0.185, 0.045, 0.012), ring(0.172, 0.187, 0.045, 0.045), ring(0.155, 0.17, 0.045, 0.072), ring(0.10, 0.115, 0.03, 0.080)], "#1d1d20", "matte", sharp=60)
        loft("Zip", [ring(0.1755, 0.1905, 0.046, 0.029), ring(0.1755, 0.1905, 0.046, 0.034)], "#3a3a3f", "satin")
        box("Red tag", (-0.055, 0.045, 0.076), (0.05, 0.018, 0.006), "#c5302c", "satin", r=0.001, rot=(0, -14, 0))
    # Scale
    with place((2.765, 1.494, z), rz=-5, density=2):
        box("Scale", (0, 0, 0.010), (0.135, 0.085, 0.018), "#161618", "gloss", r=0.005, seg=2)
        patches("Scale marks", [((-0.045 + 0.013 * i, 0.030, 0.0195), (0, 0, 1), (0, 1, 0), 0.006, 0.006, "#8f9298") for i in range(3)])
    # Hand grinder with its crank and wooden knob
    with place((2.640, 1.478, z), rz=48, density=2.5, tag="object_grinder"):
        lathe("Grinder", [(0, 0), (0.024, 0), (0.0265, 0.004), (0.0265, 0.060), (0.0255, 0.062), (0.0255, 0.065), (0.0265, 0.067), (0.0265, 0.158), (0.025, 0.163), (0, 0.163)], color="#19191c", material="satin", n=18)
        lathe("Grinder ring", [(0.0268, 0.150), (0.0275, 0.151), (0.0275, 0.155), (0.0268, 0.156)], color="#77787c", material="metal", n=18, closed=True)
        lathe("Grinder cap", [(0, 0.1635), (0.017, 0.1635), (0.017, 0.170), (0.006, 0.174), (0.005, 0.183), (0, 0.183)], color="#c4c5c8", material="metal", n=14)
        tube("Grinder crank", [(0, 0, 0.180), (0.022, -0.012, 0.182), (0.075, -0.045, 0.150), (0.105, -0.064, 0.136)], 0.0042, "#c4c5c8", "metal", n=6)
        tube("Grinder pin", [(0.105, -0.064, 0.132), (0.105, -0.064, 0.154)], 0.004, "#c4c5c8", "metal", n=6)
        ball("Grinder knob", (0.105, -0.064, 0.162), 0.0165, "#5a3322", "gloss", squash=(1, 1, 0.85))
    # Pour-over: glass carafe with a black funnel on top
    with place((2.768, 1.385, z), density=2.5):
        lathe("Carafe", [(0, 0), (0.046, 0), (0.050, 0.008), (0.050, 0.125), (0.044, 0.150), (0.024, 0.190), (0.021, 0.215), (0.025, 0.232), (0.022, 0.232), (0.017, 0.215), (0, 0.205)], color="#bac6c9", material="gloss", n=22)
        lathe("Coffee in carafe", [(0.0503, 0.008), (0.0508, 0.012), (0.0508, 0.052), (0.0503, 0.055)], color="#2a140b", material="gloss", n=22, closed=True)
        patches("Carafe mark", [((-0.030, 0.0405, 0.136), (-0.6, 0.78, 0.18), (0, 0, 1), 0.010, 0.020, "#2f7fd8")], "gloss")
        lathe("Funnel", [(0.012, 0.222), (0.017, 0.222), (0.019, 0.255), (0.036, 0.275), (0.056, 0.318), (0.060, 0.320), (0.060, 0.326), (0.054, 0.326), (0.034, 0.282), (0.012, 0.262)], color="#17171a", material="satin", n=22, closed=True)
        for i in range(4):
            a = math.pi / 2 * i + 0.5
            box("Funnel foot", (0.024 * math.cos(a), 0.024 * math.sin(a), 0.243), (0.006, 0.010, 0.026), "#17171a", "satin", r=0.001, rot=(0, 0, math.degrees(a)))
        for q, zz in ((0.0365, 0.2795), (0.0455, 0.299)):
            lathe("Funnel rib", [(q - 0.004, zz + 0.004), (q - 0.0055, zz + 0.007), (q - 0.0025, zz + 0.007)], color="#2b2b2f", n=22, closed=True)
    # Coffee bags, the front one with a picture window
    for x, y, rz, h, front in ((2.948, 1.090, 40, 0.225, False), (2.875, 1.170, 50, 0.205, True)):
        with place((x, y, z), rz=rz, density=2):
            loft("Coffee bag", [ring(0.105, 0.062, 0.008, 0), ring(0.110, 0.068, 0.010, 0.02), ring(0.110, 0.060, 0.010, h * 0.72), ring(0.110, 0.022, 0.006, h * 0.90), ring(0.110, 0.008, 0.002, h)], "#17171a", "satin", sharp=60)
            if front:
                f = 0.0335
                patches("Coffee bag front", [((0, f, 0.078), (0, 1, 0.03), (0, 0, 1), 0.076, 0.100, "#a5653b"),
                                             ((-0.014, f + 0.0006, 0.055), (0, 1, 0.03), (0.4, 0, 1), 0.034, 0.030, "#e3b98d"), ((0.014, f + 0.0004, 0.070), (0, 1, 0.03), (-0.5, 0, 1), 0.030, 0.028, "#d08d5c"),
                                             ((-0.010, f + 0.0002, 0.096), (0, 1, 0.03), (0.8, 0, 1), 0.032, 0.026, "#ece0d2"), ((0.016, f + 0.0004, 0.103), (0, 1, 0.03), (0.2, 0, 1), 0.026, 0.026, "#8a4b2a")], "satin")
                cyl("Bag seal", (0, 0.0305, 0.140), 0.009, 0.003, "#dcd9d2", "satin", n=12, rot=(-83, 0, 0), bev=0)
    # Milk jug
    with place((2.535, 1.425, z), rz=-150, density=2.5):
        lathe("Milk jug", [(0, 0), (0.036, 0), (0.0385, 0.004), (0.037, 0.03), (0.030, 0.085), (0.029, 0.098), (0.031, 0.102), (0.020, 0.110), (0, 0.112)], color="#29282b", material="satin", n=18)
        ball("Jug knob", (0, 0, 0.118), 0.0085, "#1a1a1d", "satin", sub=1)
        tube("Jug spout", [(0.030, 0, 0.055), (0.048, 0, 0.078), (0.056, 0, 0.100)], [0.010, 0.0075, 0.006], "#29282b", n=6)
        tube("Jug handle", [(-0.028, 0, 0.092), (-0.056, 0, 0.090), (-0.064, 0, 0.070), (-0.056, 0, 0.036), (-0.034, 0, 0.026)], 0.0045, "#29282b", n=6)
    # Sugar bowl with a spoon, a jar of oats behind the kettle
    with place((2.60, 1.315, z), density=2):
        lathe("Sugar bowl", [(0, 0), (0.022, 0), (0.027, 0.012), (0.026, 0.034), (0.023, 0.034), (0.022, 0.028), (0, 0.027)], color="#b98270", material="gloss", n=14)
        lathe("Sugar lid", [(0.0245, 0.0345), (0.024, 0.041), (0.010, 0.048), (0.004, 0.055), (0, 0.056)], color=STEELC, material="metal", n=14)
        tube("Sugar spoon", [(0.008, 0.0, 0.046), (-0.020, 0.012, 0.062), (-0.034, 0.018, 0.070)], 0.0022, STEELC, "metal", n=6)
    with place((2.69, 1.085, z), density=1.8):
        lathe("Oat jar", [(0, 0), (0.042, 0), (0.044, 0.006), (0.044, 0.062), (0.040, 0.068), (0, 0.068)], color="#8a6a42", material="gloss", n=16)
        lathe("Oat jar lid", [(0, 0.0685), (0.043, 0.0685), (0.043, 0.082), (0.040, 0.085), (0, 0.085)], color="#dcdbd6", material="metal", n=16)
    # The white kettle. Its grey handle points at the room.
    with place((2.485, 1.175, z), rz=128, density=3, tag="object_kettle"):
        lathe("Kettle base", [(0, 0), (0.080, 0), (0.082, 0.004), (0.080, 0.016), (0.070, 0.020), (0, 0.020)], color="#e4e2dc", material="satin", n=24)
        lathe("Kettle", [(0, 0.0205), (0.077, 0.0205), (0.080, 0.028), (0.0785, 0.090), (0.072, 0.185), (0.068, 0.215), (0.060, 0.232), (0.052, 0.238), (0, 0.238)], color="#f4f2ec", material="gloss", n=28)
        lathe("Kettle lid", [(0, 0.2385), (0.050, 0.2385), (0.051, 0.244), (0.044, 0.250), (0, 0.252)], color="#a5a7ab", material="satin", n=22)
        box("Kettle button", (0.026, 0, 0.253), (0.022, 0.014, 0.006), "#6d6f74", "satin", r=0.002)
        # Flat strap handle, bridging lid and foot
        P = [(0.046, 0.243), (0.074, 0.240), (0.100, 0.222), (0.110, 0.190), (0.110, 0.110), (0.104, 0.075), (0.080, 0.062)]
        for (a, b), (c, d) in zip(P, P[1:]):
            L_ = math.hypot(c - a, d - b)
            box("Kettle handle", ((a + c) / 2, 0, (b + d) / 2), (L_ + 0.010, 0.026, 0.014), "#9b9da2", "satin", r=0.005, rot=(0, -math.degrees(math.atan2(d - b, c - a)), 0))
        loft("Kettle spout", [ring(0.030, 0.050, 0.012, 0.185, -0.062), ring(0.044, 0.050, 0.014, 0.215, -0.068), ring(0.050, 0.044, 0.012, 0.234, -0.070)], "#f4f2ec", "gloss", sharp=60)
        patches("Kettle light", [((0.0, -0.0776, 0.10), (0, -1, 0.05), (0, 0, 1), 0.012, 0.05, "#3f7fe0"), ((0.0, 0.0776, 0.10), (0, 1, 0.05), (0, 0, 1), 0.012, 0.05, "#3f7fe0")], "gloss")
    # Dark canister with a wooden lid, a pill bottle, a little cup
    with place((2.345, 1.085, z), density=1.8):
        lathe("Canister", [(0, 0), (0.044, 0), (0.046, 0.004), (0.046, 0.125), (0.043, 0.128), (0, 0.128)], color="#1f1f22", material="satin", n=18)
        lathe("Canister lid", [(0, 0.1285), (0.045, 0.1285), (0.045, 0.142), (0.042, 0.145), (0, 0.145)], color="#c99a61", material="satin", n=18)
    lathe("White bottle", [(0, 0), (0.019, 0), (0.020, 0.004), (0.020, 0.054), (0.013, 0.062), (0.013, 0.066), (0.016, 0.066), (0.016, 0.084), (0, 0.085)], (2.285, 1.165, z), "#e9e8e4", "satin", n=12, density=2)
    with place((2.345, 1.255, z), density=2):
        lathe("Small cup", [(0, 0), (0.028, 0), (0.030, 0.004), (0.030, 0.046), (0.027, 0.046), (0.026, 0.03), (0, 0.03)], color="#1c1c1f", material="satin", n=16)
        lathe("Cup rim", [(0.0303, 0.044), (0.0312, 0.046), (0.0312, 0.052), (0.027, 0.052), (0.027, 0.047)], color=STEELC, material="metal", n=16, closed=True)
    # Cling film roll, a blue packet, and the perforated tray lying across it
    cyl("Film roll", (2.33, 1.385, z + 0.0185), 0.0185, 0.15, "#eeeeec", "gloss", n=12, rot=(90, 0, 62), density=2)
    packet("Blue packet", (2.225, 1.305, z), (0.17, 0.13, 0.014), "#2c5fae", -24, blobs=((0.62, 0.55, 0.26, "#d5dde4"), (0.2, 0.3, 0.16, "#27504a")), density=2)
    with place((2.145, 1.255, z + 0.024), rz=-16, rx=-3, ry=3, density=2):
        box("Drip tray", (0, 0, 0), (0.17, 0.215, 0.006), "#eeedea", "satin", r=0.002)
        patches("Tray holes", [((-0.077 + 0.011 * i, -0.0995 + 0.011 * j, 0.0036), (0, 0, 1), (0, 1, 0), 0.0058, 0.0058, "#4a4b4d") for i in range(15) for j in range(19)], "matte", density=0.3)
    # Steel holder with the black utensils
    with place((2.20, 1.075, z), density=2):
        lathe("Utensil pot", [(0, 0), (0.050, 0), (0.052, 0.003), (0.052, 0.148), (0.054, 0.151), (0.050, 0.152), (0.048, 0.146), (0.047, 0.01), (0, 0.008)], color=STEELC, material="metal", n=22)
        it = []
        for i in range(18):
            for j in range(6):
                a = 2 * math.pi * (i + 0.5 * (j % 2)) / 18
                it.append(((0.0528 * math.cos(a), 0.0528 * math.sin(a), 0.030 + 0.018 * j), (math.cos(a), math.sin(a), 0), (0, 0, 1), 0.0062, 0.0062, "#222225"))
        patches("Pot holes", it, "matte", density=0.3)
        tube("Ladle stem", [(0.0, 0.0, 0.02), (0.020, 0.036, 0.15), (0.040, 0.066, 0.215)], 0.0042, BLACK, n=6)
        lathe("Ladle", [(0, -0.026), (0.020, -0.020), (0.032, -0.004), (0.036, 0.012), (0.033, 0.012), (0.028, -0.002), (0, -0.020)], (0.046, 0.086, 0.215), BLACK, "satin", n=14, rot=(-62, 0, -28))
        tube("Turner stem", [(0.0, -0.01, 0.02), (0.018, 0.018, 0.16), (0.034, 0.024, 0.25)], 0.004, BLACK, n=6)
        box("Turner", (0.043, 0.026, 0.285), (0.012, 0.048, 0.085), BLACK, "satin", r=0.003, rot=(0, 16, 24))
        for dx, dy, h, c in ((-0.02, 0.012, 0.235, "#c89a62"), (-0.030, -0.02, 0.245, "#a87443")):
            tube("Wooden spoon", [(0, 0, 0.015), (dx * 1.0, dy, 0.15), (dx * 1.6, dy * 1.6, h - 0.03)], 0.0048, c, "matte", n=6)
            ball("Wooden spoon", (dx * 1.75, dy * 1.75, h), 0.026, c, "matte", squash=(1, 0.42, 1.5))
        tube("Whisk stem", [(0.0, 0.005, 0.02), (-0.028, 0.02, 0.17)], 0.004, STEELC, "metal", n=6)
    mat_and_fryer()
    # Kitchen glove on its hook, sockets, and the cables that feed the corner
    with place((2.545, S_WALL + 0.026, 1.155), rz=0, rx=0, ry=-8, density=1.6):
        loft("Oven glove", [[(px * k, y, pz * k) for px, pz in GLOVE] for k, y in ((0.93, 0.022), (1.0, 0.010), (1.0, -0.006), (0.94, -0.018))],
             "#232327", F_(), sharp=80)
        patches("Glove stitching", [((0.0, 0.0226, -0.06 + 0.03 * i), (0, 1, 0), (0.6 * s, 0, 1), 0.0016, 0.10, "#3b3b41") for i in range(4) for s in (-1, 1)], "matte")
        tube("Glove loop", [(0.045, 0.0, 0.135), (0.060, 0.0, 0.155), (0.072, 0.0, 0.135)], 0.003, "#232327", n=6)
    for i, x in enumerate((2.79, 2.725)):
        box("Socket", (x, S_WALL + 0.005, 1.272), (0.064, 0.009, 0.072), "#f1eee6", "satin", r=0.003)
        lathe("Socket well", [(0.021, 0.0), (0.024, 0.0), (0.024, 0.003), (0.021, 0.003)], (x, S_WALL + 0.0095, 1.272), "#dcd8cd", "satin", 14, (-90, 0, 0), closed=True)
    cyl("Plug", (2.725, S_WALL + 0.030, 1.272), 0.018, 0.036, "#161618", "satin", n=12, rot=(90, 0, 0))
    tube("Black cable", bezier((2.725, 1.055, 1.272), (2.68, 1.10, 1.32), (2.50, 1.025, 1.315), (2.44, 1.022, 1.26), 10)
         + bezier((2.425, 1.020, 1.20), (2.39, 1.018, 1.02), (2.42, 1.02, 0.96), (2.255, 1.022, SZ + 0.006), 10) + [Vector((2.12, 1.025, SZ + 0.006))], 0.0045, "#161618", n=6)
    for dx in (0.0, 0.018):
        tube("White cable", bezier((2.79 - dx, 1.022, 1.235), (2.79 - dx, 1.03, 1.10), (2.74, 1.022, 1.00), (2.62 + dx, 1.026, SZ + 0.005), 10), 0.003, "#e6e3da", n=5)
    booklet()


# Outline of the hanging glove, seen from the front
GLOVE = [(0.055, 0.135), (0.0, 0.140), (-0.062, 0.122), (-0.088, 0.085), (-0.090, 0.010), (-0.080, -0.060), (-0.052, -0.110),
         (-0.010, -0.130), (0.035, -0.128), (0.062, -0.100), (0.074, -0.040), (0.080, 0.030), (0.080, 0.090), (0.074, 0.125)]


def mat_and_fryer():
    z = SZ
    with place((1.865, 1.292, z), rz=-3, density=2.5):
        loft("Leather mat", [ring(0.56, 0.36, 0.022, 0.0004), ring(0.565, 0.365, 0.024, 0.0016), ring(0.56, 0.36, 0.022, 0.0032)], "#5e3a28", "satin", sharp=60)
    with place((1.965, 1.185, z + 0.0034), rz=-9, scale=0.98, density=2.5):
        g, dk = "#4a4e56", "#26272b"
        loft("Air fryer foot", [ring(0.216, 0.235, 0.09, 0, n=8), ring(0.225, 0.244, 0.095, 0.022, n=8)], "#17171a", "satin")
        loft("Air fryer", [ring(0.230, 0.248, 0.098, 0.0225, n=8), ring(0.247, 0.265, 0.098, 0.045, n=8), ring(0.250, 0.269, 0.099, 0.15, n=8), ring(0.241, 0.259, 0.102, 0.265, n=8), ring(0.234, 0.252, 0.099, 0.283, n=8)], g, "satin", sharp=60)
        loft("Air fryer lid", [ring(0.230, 0.248, 0.098, 0.2835, n=8), ring(0.236, 0.254, 0.10, 0.289, n=8), ring(0.234, 0.252, 0.099, 0.303, n=8), ring(0.217, 0.236, 0.092, 0.314, n=8), ring(0.166, 0.184, 0.064, 0.317, n=8)], dk, "satin", sharp=60)
        # One smooth shell; the drawer only shows by its handle and red-brown thumb pad
        with place((0, -0.012, 0)):
            loft("Fryer handle", [ring(0.036, 0.024, 0.010, 0.066, 0, 0.196), ring(0.040, 0.032, 0.012, 0.084, 0, 0.192), ring(0.042, 0.046, 0.012, 0.154, 0, 0.178), ring(0.042, 0.072, 0.012, 0.184, 0, 0.166)], g, "satin", sharp=60)
            box("Fryer thumb pad", (0, 0.167, 0.1865), (0.038, 0.064, 0.006), "#6f3429", "satin", r=0.002)
        patches("Fryer display", [((0.0, 0.02, 0.3176), (0, 0, 1), (0, 1, 0), 0.10, 0.03, "#111113")] + [((-0.045 + 0.03 * i, 0.064, 0.3176), (0, 0, 1), (0, 1, 0), 0.008, 0.003, "#6d7076") for i in range(4)], "gloss")
        patches("Fryer light", [((0.052, 0.062, 0.3180), (0, 0, 1), (0, 1, 0), 0.012, 0.007, "#ffe83a")], "gloss")
        patches("Fryer badge", [((0.0, 0.1335, 0.245), (0, 1, 0.05), (0, 0, 1), 0.04, 0.005, "#8d9096")], "satin")


def booklet():
    """A recipe leaflet on a blank sheet, and the blender at the near end."""
    z = SZ
    box("Blank sheet", (1.685, 1.375, z + 0.0038), (0.21, 0.297, 0.0008), "#f4f3f0", "matte", r=0, rot=(0, 0, 64), density=2)
    with place((1.815, 1.425, z + 0.0045), rz=-112, scale=0.70, density=3):
        box("Leaflet", (0, 0, 0.0025), (0.15, 0.215, 0.004), "#a33a38", "satin", r=0)
        n, u = (0, 0, 1), (0, 1, 0)
        patches("Leaflet cover", [((0.004, -0.012, 0.0050), n, u, 0.138, 0.185, "#1d3a40"), ((0.0, 0.055, 0.0053), n, u, 0.13, 0.045, "#d98d80"),
                                  ((-0.03, 0.028, 0.0056), n, (0.4, 1, 0), 0.055, 0.05, "#29553f"), ((0.012, 0.018, 0.0059), n, (0.5, 1, 0), 0.026, 0.07, "#e07a35"),
                                  ((0.024, 0.040, 0.0062), n, (-0.7, 1, 0), 0.016, 0.045, "#ec9a4a"), ((0.018, -0.030, 0.0056), n, (0.3, 1, 0), 0.04, 0.05, "#49708a"),
                                  ((-0.045, -0.055, 0.0056), n, u, 0.014, 0.014, "#e8e2d6"), ((0.05, -0.080, 0.0056), n, u, 0.016, 0.016, "#e8e2d6")])
    with place((1.42, 1.17, z), rz=20, density=1.6):
        loft("Blender base", [ring(0.15, 0.16, 0.03, 0), ring(0.155, 0.165, 0.035, 0.02), ring(0.125, 0.135, 0.035, 0.11), ring(0.105, 0.105, 0.04, 0.125)], "#18181b", "gloss", sharp=60)
        lathe("Blender collar", [(0.045, 0.1255), (0.052, 0.128), (0.052, 0.150), (0.046, 0.153)], color=STEELC, material="metal", n=18, closed=True)
        lathe("Blender jar", [(0, 0.150), (0.044, 0.1535), (0.050, 0.18), (0.064, 0.34), (0.060, 0.34), (0.045, 0.17), (0, 0.166)], color="#4d5358", material="gloss", n=18)
        lathe("Blender lid", [(0, 0.3405), (0.066, 0.3405), (0.067, 0.352), (0.060, 0.362), (0.022, 0.364), (0.020, 0.378), (0, 0.380)], color="#18181b", n=18)
        tube("Blender handle", [(0.052, 0, 0.31), (0.095, 0, 0.31), (0.102, 0, 0.29), (0.092, 0, 0.20), (0.050, 0, 0.19)], 0.009, "#18181b", n=6)
        lathe("Blender dial", [(0, 0), (0.017, 0), (0.016, 0.012), (0, 0.013)], (0, 0.0745, 0.055), STEELC, "metal", 14, (-80, 0, 0))


# --- north side -------------------------------------------------------------------
def tiles():
    """Cream wall tiles, 20 x 15 cm, with pale grout."""
    z0, z1 = NZ + 0.045, 1.485
    rows = 4
    h = (z1 - z0) / rows
    grout, body = "#f1ede5", "#e2dcd0"
    it = []
    def panel(p, along, n, length):
        k = max(1, round(length / 0.2))
        w = length / k
        for i in range(k):
            for j in range(rows):
                f = 1 + R.uniform(-0.035, 0.035)
                c = Vector(p) + Vector(along) * (w * (i + 0.5)) + Vector((0, 0, z0 + h * (j + 0.5))) + Vector(n) * 0.0088
                it.append((c, n, (0, 0, 1), w - 0.004, h - 0.004, shade(body, f)))
    with place(tag="cut"):
        box2("Tile bed", (1.10, N_WALL - 0.008, z0 - 0.02), (4.192, N_WALL - 0.0005, z1 + 0.004), grout, "matte", r=0)
        panel((1.108, N_WALL, 0), (1, 0, 0), (0, -1, 0), 3.084)
        box2("Tile bed", (4.192, 2.585, z0 - 0.02), (4.1995, N_WALL - 0.0005, z1 + 0.004), grout, "matte", r=0)
        panel((4.2, 2.587, 0), (0, 1, 0), (-1, 0, 0), 0.544)
        box2("Tile bed", (1.1005, 2.605, z0 - 0.02), (1.108, N_WALL - 0.0085, z1 + 0.004), grout, "matte", r=0)
        panel((1.10, 2.607, 0), (0, 1, 0), (1, 0, 0), 0.523)
        patches("Tiles", it, "satin", density=1.0)


def sink_run():
    x0, x1, yf = 1.102, 2.478, 2.507
    zt = NZ - 0.036
    bx0, bx1, by0, by1 = 1.235, 1.575, 2.675, 3.015      # basin hole
    # Worktop around the basin
    for a, b in (((x0, yf + 0.02), (bx0, 3.13)), ((bx1, yf + 0.02), (x1, 3.13)), ((bx0, yf + 0.02), (bx1, by0)), ((bx0, by1), (bx1, 3.13))):
        box2("Worktop", (*a, zt), (*b, NZ), TOP, "satin", r=0, density=2.5)
    box2("Worktop nose", (x0, yf, zt), (x1, yf + 0.02, NZ), TOP, "satin", r=0.008, seg=2)
    box2("Wall strip", (x0 + 0.007, 3.113, NZ + 0.0005), (3.10, 3.1295, NZ + 0.022), "#eeebe2", "satin", r=0.005)
    # Units below: a plain door, then the dishwasher
    box2("Sink unit", (x0, 2.548, 0.09), (1.855, 3.12, 0.700), "#e6e3dc", "satin", r=0)   # low, the bowl hangs above it
    box2("Sink door", (x0 + 0.003, 2.528, 0.10), (1.852, 2.547, zt - 0.014), WHITE, "satin", r=0.003, density=1.2)
    box2("Sink plinth", (x0, 2.60, 0), (1.855, 3.0, 0.089), "#2b2a2a", "matte", r=0)
    dx0, dx1 = 1.862, 2.440
    box2("Dishwasher", (dx0, 2.55, 0.02), (dx1, 3.12, zt - 0.001), "#8f9092", "satin", r=0)
    box2("Dishwasher door", (dx0, 2.490, 0.10), (dx1, 2.549, 0.706), "#efece5", "satin", r=0.004, density=1.2)
    box2("Dishwasher panel", (dx0, 2.480, 0.710), (dx1, 2.549, 0.838), CREAM, "satin", r=0.006, seg=2, density=1.6)
    box("Dishwasher grip", ((dx0 + dx1) / 2 - 0.02, 2.4785, 0.735), (0.13, 0.006, 0.026), "#d8d0bb", "satin", r=0.002)
    patches("Dishwasher grip shade", [(((dx0 + dx1) / 2 - 0.02, 2.4750, 0.742), (0, -1, 0), (0, 0, 1), 0.11, 0.007, "#6d6759")])
    patches("Dishwasher buttons", [((dx0 + 0.05 + 0.034 * i, 2.4792, 0.790), (0, -1, 0), (0, 0, 1), 0.022, 0.010, "#bdb5a0") for i in range(3)]
            + [((dx1 - 0.05 - 0.030 * i, 2.4792, 0.790), (0, -1, 0), (0, 0, 1), 0.018, 0.010, "#bdb5a0") for i in range(5)]
            + [((dx0 + 0.21, 2.4792, 0.790), (0, -1, 0), (0, 0, 1), 0.08, 0.014, "#4a473f")])
    box2("Gap", (dx1 + 0.001, 2.56, 0.0), (2.490, 3.10, zt - 0.001), "#1a1a1b", "matte", r=0)
    cyl("Dishwasher foot", (dx1 - 0.03, 2.58, 0.01), 0.014, 0.02, BLACK, n=10)
    box2("Dishwasher plinth", (dx0 + 0.01, 2.60, 0.0), (dx1 - 0.05, 2.62, 0.095), "#2b2a2a", "matte", r=0)
    sink((bx0, bx1, by0, by1))
    by_the_sink()


def sink(b):
    bx0, bx1, by0, by1 = b
    st = "#a3a19c"
    z = NZ + 0.0035
    cx, cy, w, d = (bx0 + bx1) / 2, (by0 + by1) / 2, bx1 - bx0, by1 - by0
    X0, X1, Y0, Y1 = 1.155, 2.035, 2.595, 3.075
    with place(density=2.5):
        # Pressed steel: a rim, then the bowl dropping through the hole
        # Seen from the inside, and light is baked for the front side only
        bowl = loft("Sink bowl", [ring(w + 0.012, d + 0.012, 0.001, z, cx, cy), ring(w - 0.004, d - 0.004, 0.055, z - 0.0005, cx, cy), ring(w - 0.018, d - 0.018, 0.06, z - 0.010, cx, cy),
                           ring(w - 0.04, d - 0.04, 0.065, z - 0.13, cx, cy), ring(w - 0.09, d - 0.09, 0.06, z - 0.152, cx, cy), ring(0.09, 0.09, 0.0449, z - 0.158, cx, cy)][::-1], st, "metal", cap1=False, sharp=60)
        bowl.data.flip_normals()
        for a, c in (((X0, Y0), (bx0 - 0.006, Y1)), ((bx1 + 0.006, Y0), (X1, Y1)), ((bx0 - 0.006, Y0), (bx1 + 0.006, by0 - 0.006)), ((bx0 - 0.006, by1 + 0.006), (bx1 + 0.006, Y1))):
            box2("Sink plate", (*a, NZ + 0.0002), (*c, z), st, "metal", r=0)
        for a, c in (((X0 - 0.005, Y0 - 0.005), (X1 + 0.005, Y0)), ((X0 - 0.005, Y1), (X1 + 0.005, Y1 + 0.005)), ((X0 - 0.005, Y0), (X0, Y1)), ((X1, Y0), (X1 + 0.005, Y1))):
            box2("Sink lip", (*a, NZ + 0.0002), (*c, z + 0.0025), "#b5b3ae", "metal", r=0.0012)
        # Drainer grooves, slightly fanned towards the bowl
        for i in range(10):
            y = 2.655 + i * 0.029
            tube("Drainer rib", [(1.655, y, z + 0.0002), (1.67, y, z + 0.0022), (1.955, y + 0.004 * (i - 4.5), z + 0.0022), (1.97, y + 0.004 * (i - 4.5), z + 0.0002)], 0.0042, "#c3c1bc", "metal", n=5, cap=False)
        lathe("Drain", [(0, 0), (0.034, 0), (0.038, 0.003), (0.034, 0.005), (0.026, 0.002), (0, 0.002)], (cx, cy, z - 0.1575), "#c9c8c4", "metal", n=16)
        patches("Drain holes", [((cx + 0.014 * math.cos(i * 1.047), cy + 0.014 * math.sin(i * 1.047), z - 0.1550), (0, 0, 1), (0, 1, 0), 0.006, 0.006, "#1a1a1a") for i in range(6)], "matte")


def by_the_sink():
    z = NZ + 0.0035
    # Arched tap with a pull-out spray head
    with place((1.635, 2.99, z), scale=1.12, density=2):
        st = "#aaa7a0"
        cyl("Tap foot", (0, 0, 0.006), 0.028, 0.012, st, "metal", n=16)
        cyl("Tap body", (0, 0, 0.055), 0.020, 0.086, st, "metal", n=14)
        tube("Tap neck", [(0, 0, 0.09), (0, 0, 0.235)] + [(-0.082 * (1 - math.cos(a)), -0.028 * (1 - math.cos(a)), 0.235 + 0.095 * math.sin(a)) for a in [math.pi * i / 12 for i in range(1, 13)]]
             + [(-0.166, -0.057, 0.215)], 0.0115, st, "metal", n=12)
        tube("Spray head", [(-0.166, -0.057, 0.225), (-0.170, -0.058, 0.185), (-0.174, -0.0595, 0.140), (-0.175, -0.060, 0.132)], [0.0125, 0.0155, 0.0185, 0.016], "#8d8a84", "metal", n=14)
        tube("Tap lever", [(0.018, -0.004, 0.06), (0.040, -0.010, 0.066), (0.082, -0.022, 0.090)], [0.010, 0.0065, 0.0055], st, "metal", n=8)
    # Bottle brush, washing-up liquid, red bottle
    tube("Brush", [(1.545, 3.045, z), (1.545, 3.05, z + 0.17)], 0.0045, BLACK, n=6)
    lathe("Brush head", [(0, 0.165), (0.013, 0.168), (0.015, 0.19), (0.010, 0.21), (0, 0.212)], (1.545, 3.05, z), "#232326", "matte", n=12)
    lathe("Red bottle", [(0, 0), (0.021, 0), (0.022, 0.005), (0.022, 0.085), (0.010, 0.105), (0.010, 0.125), (0, 0.126)], (1.735, 3.05, z), "#93524a", "gloss", n=12)
    with place((1.825, 3.035, z), scale=1.15, density=1.5):
        lathe("Washing-up liquid", [(0, 0), (0.029, 0), (0.031, 0.006), (0.030, 0.06), (0.032, 0.10), (0.024, 0.135), (0.012, 0.15), (0, 0.151)], color="#c2ccc8", material="gloss", n=14)
        lathe("Liquid cap", [(0, 0.1515), (0.013, 0.1515), (0.012, 0.170), (0.006, 0.172), (0.005, 0.183), (0, 0.184)], color="#eceae4", n=12)
        patches("Liquid label", [((0.008, -0.0312, 0.055), (0.25, -1, 0), (0, 0, 1), 0.030, 0.05, "#5f8a7a")])
    # Two boards leaning on the tiles
    for x, y, w, h, c, rx in ((2.03, 3.030, 0.245, 0.42, "#c9b394", -11), (2.045, 3.064, 0.25, 0.38, "#7d614a", -9)):
        with place((x, y, NZ + 0.0008), rx=rx, ry=2, density=1.8):
            t = 0.020
            ob = loft("Chopping board", [[(p[0], yy, p[1] + h / 2) for p in [(q[0], q[1]) for q in ring(w, h, 0.022, 0)]] for yy in (t / 2, -t / 2)], c, W_(), sharp=40)
            wood(ob, 1.1, True)
            if rx == -11:
                loft("Board grip", [[(p[0], yy, p[1] + h - 0.032) for p in ring(0.075, 0.018, 0.009, 0)] for yy in (-t / 2 - 0.0004, -t / 2 - 0.0012)], "#5d3f25", "matte")
                tube("Board ring", [(0.032 * math.cos(a), -t / 2 - 0.004, h - 0.036 + 0.014 * math.sin(a)) for a in [math.pi * i / 8 for i in range(9)]], 0.0022, "#77736b", "metal", n=5)
    # Sponge, glass, carton, syrup
    with place((1.985, 2.90, z + 0.0002), rz=-25, density=1.5):
        box("Sponge", (0, 0, 0.012), (0.095, 0.062, 0.024), "#e6c53c", "matte", r=0.004)
        box("Sponge scourer", (0, 0, 0.0285), (0.095, 0.062, 0.008), "#2f6e4e", "matte", r=0.002)
    lathe("Glass jar", [(0, 0), (0.030, 0), (0.033, 0.006), (0.033, 0.055), (0.027, 0.066), (0.029, 0.074), (0.026, 0.074), (0.024, 0.066), (0, 0.055)], (2.21, 2.925, NZ), "#c6d0d1", "gloss", n=16, density=1.5)
    with place((2.275, 3.005, NZ), rz=-14, scale=1.1, density=1.8):
        box("Carton", (0, 0, 0.082), (0.072, 0.066, 0.164), "#e9edf0", "satin", r=0.002)
        box("Carton gable", (0, 0, 0.176), (0.070, 0.034, 0.024), "#e9edf0", "satin", r=0.002)
        box("Carton fin", (0, 0, 0.196), (0.072, 0.004, 0.018), "#dfe5ea", "satin", r=0)
        f = -0.0336
        patches("Carton print", [((0, f, 0.034), (0, -1, 0), (0, 0, 1), 0.070, 0.062, "#5fa8d6"), ((0, f, 0.115), (0, -1, 0), (0, 0, 1), 0.070, 0.092, "#23437c")]
                + [((-0.016 + 0.016 * (i % 3), f - 0.0005, 0.085 + 0.022 * (i // 3)), (0, -1, 0), (0.3 * (i % 2), 0, 1), 0.012, 0.015, "#e9edf0") for i in range(9)]
                + [((0.0366, 0, 0.034), (1, 0, 0), (0, 0, 1), 0.064, 0.062, "#5fa8d6"), ((0.0366, 0, 0.115), (1, 0, 0), (0, 0, 1), 0.064, 0.092, "#23437c")])
    with place((2.372, 3.030, NZ), scale=1.1, density=1.5):
        lathe("Syrup", [(0, 0), (0.024, 0), (0.026, 0.005), (0.026, 0.060), (0.020, 0.080), (0.011, 0.100), (0.011, 0.118), (0, 0.118)], color="#a2561f", material="gloss", n=12)
        lathe("Syrup cap", [(0, 0.1185), (0.013, 0.1185), (0.013, 0.136), (0, 0.137)], color="#3a2015", n=12)
        lathe("Syrup label", [(0.0262, 0.020), (0.0268, 0.021), (0.0268, 0.050), (0.0262, 0.051)], color="#d9a13c", n=12, closed=True)
    # Shut-off valves on the tiled side of the pipe box
    for zz, r in ((1.225, 0.048), (1.395, 0.026)):
        lathe("Valve", [(0, 0), (r, 0), (r * 1.05, 0.004), (r * 0.7, 0.016), (r * 0.45, 0.020), (r * 0.4, 0.034), (0, 0.035)], (1.1092, 2.945, zz), "#a7a7a5", "metal", 16, (0, 90, 0), tag="cut")


def wall_units():
    y0, y1, z0, z1 = 2.795, N_WALL - 0.0005, 1.505, 2.105
    with place(tag="cut", density=1.3):
        for a, b, hx in ((1.103, 1.80, 1.69), (1.80, 2.50, 1.91), (2.50, 3.08, 2.635)):
            box2("Wall unit", (a + 0.0005, y0, z0), (b - 0.0005, y1 - 0.009, z1), "#e9e6df", "satin", r=0.001)
            box2("Wall unit door", (a + 0.002, y0 - 0.020, z0 - 0.004), (b - 0.002, y0 - 0.001, z1), WHITE, "satin", r=0.003, density=1.8)
            handle((hx, y0 - 0.020, z0 + 0.034), 0.19, -1)
        box("Junction box", (2.92, N_WALL - 0.020, 2.20), (0.085, 0.038, 0.085), "#eeebe3", "satin", r=0.004)


def cooker():
    x0, x1, yf = 2.492, 3.078, 2.535
    white = "#f0ede6"
    with place(tag="object_oven", density=1.4):
        box2("Cooker", (x0, yf + 0.012, 0.06), (x1, 3.11, NZ - 0.030), "#dcd9d2", "satin", r=0)
        box2("Cooker drawer", (x0 + 0.002, yf - 0.006, 0.075), (x1 - 0.002, yf + 0.011, 0.185), white, "satin", r=0.004)
        # Oven door: white frame around brown glass
        for a, b in (((x0 + 0.002, 0.19), (x0 + 0.062, 0.715)), ((x1 - 0.062, 0.19), (x1 - 0.002, 0.715)), ((x0 + 0.062, 0.19), (x1 - 0.062, 0.262)), ((x0 + 0.062, 0.63), (x1 - 0.062, 0.715))):
            box2("Oven door", (a[0], yf - 0.014, a[1]), (b[0], yf + 0.011, b[1]), white, "satin", r=0.003)
        box2("Oven glass", (x0 + 0.0625, yf - 0.007, 0.2625), (x1 - 0.0625, yf + 0.011, 0.6295), "#2a211d", "gloss", r=0)
        box2("Oven glass inner", (x0 + 0.105, yf - 0.0085, 0.300), (x1 - 0.105, yf - 0.0072, 0.592), "#15110f", "gloss", r=0)
        # Control strip and its six white knobs
        box("Control strip", ((x0 + x1) / 2, yf + 0.006, 0.782), (x1 - x0 - 0.004, 0.030, 0.118), "#e6e2d8", "satin", r=0.004, rot=(-7, 0, 0))
        for i, x in enumerate((2.545, 2.608, 2.812, 2.876, 2.940, 3.004)):
            with place((x, yf - 0.0085, 0.785), rx=83):
                lathe("Knob", [(0, 0), (0.0215, 0), (0.0205, 0.013), (0.0165, 0.016), (0.0145, 0.026), (0, 0.027)], color="#f6f4ee", material="gloss", n=14)
                box("Knob grip", (0, 0, 0.026), (0.0085, 0.034, 0.012), "#f6f4ee", "gloss", r=0.003, rot=(0, 0, (0, 0, 35, 0, 0, 0)[i]))
        patches("Clock", [((2.71, yf - 0.0095, 0.795), (0, -1, -0.12), (0, 0, 1), 0.085, 0.028, "#2a2c30")], "gloss")
        # Rail across the door, with the grip bowing out of it on the left
        box2("Oven rail", (x0 + 0.004, yf - 0.020, 0.690), (x1 - 0.004, yf - 0.0145, 0.712), "#f6f4ee", "gloss", r=0.002)
        tube("Oven handle", [(x0 + 0.045 + 0.33 * i / 14, yf - 0.020 - 0.030 * math.sin(math.pi * i / 14) ** 0.6, 0.698 - 0.030 * math.sin(math.pi * i / 14) ** 1.5) for i in range(15)],
             [0.007 + 0.005 * math.sin(math.pi * i / 14) for i in range(15)], "#f6f4ee", "gloss", n=8)
        box2("Cooker plinth", (x0 + 0.01, 2.60, 0), (x1 - 0.01, 3.0, 0.059), "#26262a", "matte", r=0)
    # Enamel top and the glass hob
    with place(density=2):
        box2("Hob surround", (x0, yf - 0.022, NZ - 0.029), (x1, 3.112, NZ), "#f0ede4", "gloss", r=0.009, seg=2)
        box2("Hob glass", (x0 + 0.032, 2.595, NZ + 0.0002), (x1 - 0.032, 3.075, NZ + 0.0046), "#0e0e11", "gloss", r=0.0015, density=2.5)
        z = NZ + 0.0052
        for x, y, r in ((2.655, 2.745, 0.092), (2.655, 2.745, 0.064), (2.925, 2.725, 0.082), (2.645, 2.965, 0.066), (2.905, 2.965, 0.082)):
            hoop("Cooking zone", (x, y, z), r, 0.0018, "#77787a", density=0.4)
        patches("Hob marks", [((2.79 + 0.022 * i, 2.622, z), (0, 0, 1), (0, 1, 0), 0.006, 0.003, "#77787a") for i in range(-3, 4)] + [((2.785, 2.645, z), (0, 0, 1), (0.8, 1, 0), 0.0022, 0.022, "#8f9092")])
    teapots((2.905, 2.955, NZ + 0.0048))


def teapots(c):
    """Turkish double teapot: water below, tea above, lilac handles."""
    st = "#bdbab4"
    with place(c, rz=-112, density=2.5, tag="object_moka"):
        lathe("Lower pot", [(0, 0), (0.052, 0), (0.060, 0.006), (0.066, 0.030), (0.063, 0.058), (0.052, 0.080), (0.044, 0.086), (0.044, 0.091), (0, 0.091)], color=st, material="metal", n=22)
        lathe("Pot band", [(0.0665, 0.027), (0.0674, 0.030), (0.0665, 0.033), (0.064, 0.030)], color="#8f8c86", material="metal", n=22, closed=True)
        lathe("Upper pot", [(0, 0.0915), (0.041, 0.0915), (0.046, 0.098), (0.050, 0.116), (0.046, 0.136), (0.034, 0.150), (0, 0.150)], color=st, material="metal", n=22)
        lathe("Teapot lid", [(0, 0.1505), (0.034, 0.1505), (0.035, 0.154), (0.026, 0.164), (0.010, 0.168), (0, 0.169)], color="#cbc8c2", material="metal", n=18)
        lathe("Lid knob", [(0, 0.1695), (0.005, 0.1695), (0.006, 0.176), (0.011, 0.181), (0.009, 0.189), (0, 0.191)], color=LILAC, material="gloss", n=12)
        for r0, z0, s in ((0.060, 0.030, 1.0), (0.046, 0.108, 0.78)):
            tube("Teapot spout", [(-r0 + 0.004, 0, z0), (-r0 - 0.020 * s, 0, z0 + 0.014 * s), (-r0 - 0.034 * s, 0, z0 + 0.040 * s), (-r0 - 0.046 * s, 0, z0 + 0.050 * s)], [0.012 * s, 0.009 * s, 0.0065 * s, 0.0055 * s], st, "metal", n=8)
        # Flat plastic grips that hang down from a steel lug, never quite in line
        for r0, zt, L_, turn in ((0.052, 0.082, 0.078, 22), (0.040, 0.150, 0.084, -14)):
            with place(rz=turn):
                tube("Handle lug", [(r0 - 0.006, 0, zt - 0.004), (r0 + 0.022, 0, zt + 0.002)], 0.0055, st, "metal", n=6)
                loft("Teapot handle", [ring(0.013, 0.018, 0.005, zt - L_, r0 + 0.050, n=2), ring(0.017, 0.026, 0.007, zt - L_ * 0.6, r0 + 0.045, n=2), ring(0.018, 0.026, 0.007, zt - 0.012, r0 + 0.033, n=2),
                                       ring(0.022, 0.020, 0.007, zt + 0.007, r0 + 0.024, n=2)], LILAC, "satin", sharp=70)


def washer():
    x0, x1, yf, yb, h = 3.092, 3.687, 2.575, 3.115, 0.868
    cx = (x0 + x1) / 2
    w = "#f3f3f1"
    with place(density=1.5):
        # Front built around the porthole, so the drum can sink into the machine
        box2("Washer", (x0, yf + 0.20, 0.02), (x1, yb, h - 0.030), w, "satin", r=0.004)
        cz, hr = 0.475, 0.215
        for a, b in (((x0, 0.02), (cx - hr, h - 0.031)), ((cx + hr, 0.02), (x1, h - 0.031)), ((cx - hr, 0.02), (cx + hr, cz - hr)), ((cx - hr, cz + hr), (cx + hr, h - 0.031))):
            box2("Washer front", (a[0], yf, a[1]), (b[0], yf + 0.199, b[1]), w, "satin", r=0)
        # Fills the corners between that square hole and the round porthole
        bm = bmesh.new()
        k = 40
        rim = []
        for i in range(k):
            a = 2 * math.pi * i / k
            q = hr / max(abs(math.cos(a)), abs(math.sin(a)))
            rim.append([bm.verts.new((cx + m * math.cos(a), yf, cz + m * math.sin(a))) for m in (0.205, q)])
        for a, b in zip(rim, rim[1:] + rim[:1]):
            bm.faces.new((a[0], a[1], b[1], b[0]))
        finish(bm, "Washer front", "satin", w)
        box2("Washer top", (x0 - 0.002, yf - 0.008, h - 0.030), (x1 + 0.002, yb, h), "#f7f7f5", "satin", r=0.007, seg=2, density=2)
        for x in (x0 + 0.05, x1 - 0.05):
            cyl("Washer foot", (x, yf + 0.04, 0.01), 0.018, 0.02, BLACK, n=10)
        f = yf - 0.0006
        patches("Washer lines", [((cx, f, 0.712), (0, -1, 0), (0, 0, 1), x1 - x0 - 0.01, 0.003, "#c6c6c4"), ((cx, f, 0.105), (0, -1, 0), (0, 0, 1), x1 - x0 - 0.01, 0.003, "#c6c6c4"),
                                 ((x0 + 0.205, f, 0.773), (0, -1, 0), (0, 0, 1), 0.0025, 0.112, "#cfcfcd")]
                + [((cx - 0.060 - 0.0, f, 0.748 + 0.0125 * i), (0, -1, 0), (0, 0, 1), 0.030, 0.003, "#a5a6a8") for i in range(5)]
                + [((cx + 0.075, f, 0.748 + 0.0125 * i), (0, -1, 0), (0, 0, 1), 0.030, 0.003, "#a5a6a8") for i in range(5)])
        box("Soap drawer", (x0 + 0.103, yf - 0.003, 0.752), (0.150, 0.006, 0.044), "#e3e3e1", "satin", r=0.002)
        patches("Soap drawer shade", [((x0 + 0.103, yf - 0.0066, 0.745), (0, -1, 0), (0, 0, 1), 0.120, 0.018, "#9b9c9e")])
        lathe("Washer dial", [(0, 0), (0.031, 0), (0.031, 0.006), (0.025, 0.010), (0.023, 0.026), (0.020, 0.028), (0, 0.028)], (cx + 0.008, yf - 0.0003, 0.775), "#d5d6d8", "metal", 22, (90, 0, 0))
        box("Dial mark", (cx + 0.008, yf - 0.029, 0.789), (0.003, 0.002, 0.012), "#55565a", "satin", r=0)
        box("Washer display", (x1 - 0.095, yf - 0.002, 0.785), (0.125, 0.005, 0.044), "#121316", "gloss", r=0.002)
        patches("Washer buttons", [((x1 - 0.145 + 0.025 * i, f, 0.742), (0, -1, 0), (0, 0, 1), 0.014, 0.005, "#b5b6b8") for i in range(5)])
    # Porthole. Local z points out of the machine, so this can turn as one piece.
    with place((cx, yf, 0.475), rx=90, density=2, tag="object_washer"):
        drum = lathe("Drum", [(0.2045, 0.0002), (0.190, -0.180), (0.150, -0.192), (0, -0.194)], color="#77797c", material="metal", n=36)
        drum.data.flip_normals()        # seen from the inside, like the sink bowl
        for i in range(3):
            a = 2 * math.pi * i / 3 + 0.5
            box("Drum paddle", (0.172 * math.cos(a), 0.172 * math.sin(a), -0.10), (0.030, 0.024, 0.15), "#9a9c9f", "satin", r=0.006, rot=(0, 0, math.degrees(a)))
        patches("Drum holes", [((q * math.cos(a), q * math.sin(a), -0.1905 - 0.0014 * (q < 0.14)), (0, 0, 1), (0, 1, 0), 0.007, 0.007, "#242527")
                               for q, k in ((0.05, 8), (0.09, 14), (0.13, 20)) for a in [2 * math.pi * i / k for i in range(k)]], "matte", density=0.3)
        ball("Laundry", (0.035, -0.088, -0.115), 0.092, "#5f86b8", "matte", squash=(1.25, 0.75, 0.62))
        ball("Laundry", (-0.075, -0.070, -0.100), 0.074, "#f1e9d8", "matte", squash=(1.1, 0.8, 0.8))
        ball("Laundry", (0.108, -0.040, -0.105), 0.060, "#d2503f", "matte", squash=(1.1, 0.9, 0.8))
        lathe("Porthole", [(0.224, 0.0004), (0.229, 0.014), (0.222, 0.030), (0.205, 0.036), (0.192, 0.033), (0.187, 0.024), (0.187, 0.0004)], color="#f6f6f4", material="gloss", n=40, closed=True)
        lathe("Porthole gasket", [(0.1868, 0.0225), (0.180, 0.0235), (0.154, 0.018), (0.146, 0.004), (0.146, -0.020), (0.186, -0.020)], color="#19191c", material="gloss", n=40, closed=True)
        box("Porthole grip", (0.207, 0.0, 0.034), (0.022, 0.070, 0.008), "#dcdcda", "satin", r=0.003)
        for y in (-0.045, 0.045):
            box("Porthole hinge", (-0.222, y, 0.012), (0.016, 0.020, 0.020), "#3c3d40", "satin", r=0.002)
    on_the_washer(h)


def on_the_washer(h):
    with place((3.387, 2.90, h), density=2.2):
        wd = "#dcc6a4"
        lathe("Fruit bowl", [(0, 0), (0.070, 0), (0.078, 0.006), (0.118, 0.048), (0.138, 0.098), (0.133, 0.101), (0.127, 0.098), (0.108, 0.052), (0.070, 0.014), (0, 0.012)], color=wd, material="satin", n=36)
        for x, y, z, r, c, q in ((-0.055, -0.045, 0.072, 0.040, "#e58a24", (1, 1, 0.95)), (-0.020, 0.055, 0.074, 0.040, "#e07a1e", (1, 1, 0.95)), (0.052, 0.012, 0.074, 0.041, "#e6801f", (1, 1, 0.95)),
                                 (-0.078, 0.022, 0.078, 0.032, "#2d3524", (1.0, 1.0, 1.25)), (-0.005, -0.030, 0.082, 0.029, "#6d5a33", (1.35, 1, 1)), (0.045, 0.070, 0.080, 0.036, "#c9402f", (1, 1, 0.9)),
                                 (0.015, -0.085, 0.074, 0.030, "#8fae5a", (1.5, 1, 0.9))):
            ball("Fruit", (x, y, z), r, c, "satin", squash=q, sub=2 if r > 0.035 else 1)
        for k in range(2):
            pts = [(-0.045 + 0.105 * t, 0.062 + 0.026 * k - 0.05 * math.sin(math.pi * t), 0.098 + 0.010 * k + 0.016 * math.sin(math.pi * t)) for t in [i / 8 for i in range(9)]]
            tube("Banana", pts, [0.005, 0.012, 0.0155, 0.0165, 0.0165, 0.0165, 0.0155, 0.011, 0.005], ("#e2b53a", "#d9a72f", "#e6c04a")[k], "satin", n=6)
    # Onions in a net behind the bowl
    for x, y, z, r, c in ((3.540, 3.040, 0.034, 0.041, "#7d4636"), (3.617, 3.035, 0.033, 0.039, "#6f3c30"), (3.572, 2.962, 0.032, 0.038, "#8a5140"), (3.580, 3.012, 0.082, 0.037, "#784234")):
        ball("Onion", (x, y, h + z + 0.004), r, c, "gloss", squash=(1, 1, 0.94), sub=2 if z > 0.05 else 1)
        tube("Onion tip", [(x, y, h + z + r * 0.86), (x + 0.004, y, h + z + r * 1.35)], [0.007, 0.002], "#c49a6a", "matte", n=6)
    ball("White ball", (3.613, 2.840, h + 0.040), 0.042, "#d3d4d8", "satin", density=1.5)
    # Small carton, packets, a crumpled paper
    with place((3.160, 3.00, h), rz=-8, density=1.8):
        box("Tea carton", (0, 0, 0.055), (0.060, 0.045, 0.110), "#7d1f3f", "satin", r=0.002)
        patches("Carton print", [((0, -0.0231, 0.028), (0, -1, 0), (0, 0, 1), 0.056, 0.050, "#d9d2b0"), ((0, -0.0231, 0.075), (0, -1, 0), (0, 0, 1), 0.040, 0.034, "#ece6ea"), ((0, -0.0236, 0.075), (0, -1, 0), (1, 0, 1), 0.020, 0.020, "#2f7a50"),
                                 ((-0.004, -0.0236, 0.026), (0, -1, 0), (0.4, 0, 1), 0.026, 0.020, "#6e9a4f")])
    packet("Blue sachet", (3.170, 2.790, h), (0.115, 0.075, 0.013), "#2f78c4", 8, blobs=((0.75, 0.4, 0.13, "#dfe8ee"),), density=2)
    packet("White wrapper", (3.245, 2.850, h), (0.11, 0.095, 0.024), "#e8e4e0", 40, density=2)
    packet("Mocha packet", (3.345, 2.700, h), (0.135, 0.100, 0.015), "#6e3f3a", -6, blobs=((0.55, 0.45, 0.10, "#c9a14a"), (0.40, 0.40, 0.16, "#e4dbcd"), (0.68, 0.66, 0.20, "#e4dbcd"), (0.2, 0.75, 0.14, "#e4dbcd")), density=2)
    packet("Maroon packet", (3.505, 2.735, h), (0.165, 0.120, 0.019), "#532430", 24, blobs=((0.36, 0.5, 0.15, "#6f8456"), (0.56, 0.42, 0.20, "#aaa08c"), (0.70, 0.62, 0.14, "#8c8070")), density=2)


def north_corner():
    """Double socket, waste bin and cleaning things by the balcony door."""
    with place(tag="cut"):
        box("Socket", (3.67, N_WALL - 0.0145, 1.205), (0.150, 0.010, 0.080), "#f3f0e8", "satin", r=0.004)
        for x in (3.635, 3.707):
            lathe("Socket well", [(0.021, 0.0), (0.025, 0.0), (0.025, 0.003), (0.021, 0.003)], (x, N_WALL - 0.0197, 1.205), "#dedacf", "satin", 14, (90, 0, 0), closed=True)
        box("Plug", (3.635, N_WALL - 0.036, 1.178), (0.046, 0.030, 0.066), "#eeebe3", "satin", r=0.006)
        cyl("Plug", (3.707, N_WALL - 0.036, 1.205), 0.019, 0.032, "#dcd9d0", "satin", n=12, rot=(90, 0, 0))
    for x, dx in ((3.635, 0.0), (3.707, -0.03)):
        tube("White cable", bezier((x, N_WALL - 0.045, 1.15), (x, N_WALL - 0.05, 1.02), (x + dx, N_WALL - 0.03, 0.95), (3.712 + dx * 0.4, N_WALL - 0.018, 0.80), 10), 0.0035, "#e2dfd6", n=5)
    # Black bin on a stand, so its rim sits just above the machine
    with place((3.885, 2.945, 0), density=1.3):
        lathe("Black bin", [(0, 0), (0.115, 0), (0.120, 0.01), (0.158, 0.80), (0.166, 0.805), (0.166, 0.830), (0.156, 0.832), (0.150, 0.80), (0.118, 0.20), (0, 0.19)], color="#232428", material="satin", n=24)
        lathe("Bin bag", [(0.1665, 0.800), (0.171, 0.790), (0.172, 0.822), (0.160, 0.841), (0.147, 0.828), (0.143, 0.77)], color="#111113", material="gloss", n=24)
        tube("Bin handle", [(-0.16, -0.05, 0.80), (-0.10, -0.150, 0.81), (0.02, -0.176, 0.80), (0.12, -0.125, 0.79)], 0.005, "#3a3b3f", n=6)
    # Blue bag, dustpan and yellow cloth hanging in front of the bin
    packet("Blue shopper", (3.855, 2.735, 0.42), (0.17, 0.44, 0.06), "#1c3a86", 0, 84, density=1.2)
    with place((3.975, 2.700, 0.50), rz=-20, rx=-8):
        box("Dustpan", (0, 0, 0), (0.15, 0.018, 0.17), "#17181b", "satin", r=0.004)
        box("Dustpan lip", (0, -0.030, -0.080), (0.15, 0.060, 0.012), "#17181b", "satin", r=0.004)
        tube("Dustpan handle", [(0, 0, 0.08), (0, 0.004, 0.20)], 0.012, "#2350a8", "satin", n=8)
    packet("Yellow cloth", (3.850, 2.690, 0.24), (0.14, 0.20, 0.05), "#d9ab22", 10, 80, density=1.2)
    # Black bag with small bright packets poking out, on the floor by the step
    with place((3.900, 2.585, 0), rz=12, density=1.4):
        def sack(u, v):
            a, b = u * 2 * math.pi, v
            r = (0.105 + 0.014 * math.sin(a * 3 + 1) + 0.010 * math.sin(a * 7 + b * 6)) * (1 - 0.35 * b ** 3) * (0.86 + 0.5 * b * (1 - b))
            return (r * math.cos(a) * 1.15, r * math.sin(a) * 0.80, 0.001 + 0.19 * b + 0.012 * math.sin(a * 4) * b)
        grid("Black bag", sack, 24, 8, "#131316", "gloss")
        for x, y, z, rz, c in ((-0.02, -0.01, 0.165, 20, "#3f8fc0"), (0.045, 0.02, 0.160, -30, "#d9a72f"), (-0.055, 0.02, 0.155, 50, "#b5432f"), (0.0, 0.035, 0.170, 5, "#dcdcd8")):
            box("Small pack", (x, y, z), (0.050, 0.012, 0.060), c, "gloss", r=0.002, rot=(-20, 10, rz))


# --- walls and ceiling -----------------------------------------------------------------
def walls():
    # Thin wooden pole that never got its curtain, in two steel clips
    with place(tag="cut"):
        wood(box("Wooden pole", (4.176, 2.606, 1.585), (0.012, 0.022, 1.21), "#c4a878", W_(), r=0.002), 1.0)
        for z in (2.192, 0.978):
            box("Pole clip", (4.176, 2.606, z), (0.018, 0.028, 0.022), "#4d463a", "satin", r=0.002)
        box("Pole foot", (4.186, 2.606, 0.945), (0.0115, 0.040, 0.034), "#efeade", "satin", r=0.002)
        for y in (2.715, 1.545):
            box("Curtain hook plate", (4.196, y, 2.262), (0.007, 0.018, 0.050), BLACK, "satin", r=0.002)
            tube("Curtain hook", [(4.193, y, 2.272), (4.150, y, 2.300), (4.128, y, 2.325)], [0.007, 0.008, 0.009], BLACK, n=6)
    # Paper bag by the step
    with place((3.93, 1.690, 0), rz=9, density=1.6):
        c, w, d, h = "#a08260", 0.17, 0.27, 0.40
        t = 0.003
        for x, s in ((-w / 2, 1), (w / 2, -1)):
            box("Paper bag", (x, 0, h / 2), (t, d, h), c, "matte", r=0, rot=(0, 1.5 * s, 0))
        for y in (-d / 2 + 0.0015, d / 2 - 0.0015):
            box("Paper bag", (0, y, h / 2 - 0.002), (w - 0.005, t, h - 0.006), "#8a7054", "matte", r=0)
            box("Paper bag fold", (0, y + (0.0022 if y > 0 else -0.0022), h * 0.45), (0.003, 0.0015, h * 0.88), "#755e45", "matte", r=0)
        box("Paper bag floor", (0, 0, 0.004), (w - 0.008, d - 0.008, 0.004), "#7c5f43", "matte", r=0)
        for x in (-w / 2 + 0.012, w / 2 - 0.012):
            tube("Paper bag handle", arc((x, -0.045, h - 0.02), (x * 0.8, 0.045, h - 0.02), 0.075, 10), 0.0028, "#c79c6c", "matte", n=6)
    # Round opal ceiling light
    with place((2.45, 2.06, 0)):
        lathe("Ceiling light foot", [(0, 2.599), (0.150, 2.599), (0.154, 2.594), (0.154, 2.572), (0.146, 2.568), (0, 2.568)], color="#ece9e1", material="satin", n=30, tag="cut")
        lathe("bulb kitchen", [(0.145, 2.5675), (0.147, 2.560), (0.138, 2.532), (0.112, 2.506), (0.072, 2.489), (0.034, 2.482), (0, 2.481)], color="#fff1da", material="satin", n=40, tag="bulb_kitchen")
    # Skirting where no units stand: door wall, pipe box, balcony wall
    for a, b in (((0.88, 1.010, 0), (0.894, 1.238, 0.058)), ((0.88, 2.182, 0), (0.894, 2.60, 0.058)), ((0.894, 2.586, 0), (1.095, 2.60, 0.058)),
                 ((4.186, 1.010, 0), (4.20, 1.598, 0.058)), ((4.186, 2.552, 0), (4.20, 3.14, 0.058))):
        box2("Skirting", a, b, "#4b392e", "satin", r=0.003)


def build(tex):
    global TEX
    TEX = tex
    A.update(json.load(open(tex + "atlas.json")))
    use_collection("room")
    south_units(); bins(); shelf(); coffee_corner()
    tiles(); sink_run(); wall_units(); cooker(); washer(); north_corner()
    walls()
