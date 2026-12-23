"""Hall: shelf and poster over the radiator, bags on the floor, and the coat
niche behind the short wall, which stays messy on purpose."""
import json
import math
import random

from lib import *  # noqa: F403

BLACK = "#1b1b1e"
R = random.Random(5)
A = {}


def W_():
    return tex_material("wood", TEX + "wood.png", 0.5)


def F_():
    return tex_material("fabric", TEX + "fabric.png", 0.95)


def picture(obj_name, key, c, w, h, normal, **kw):
    x, y, pw, ph = A["rects"][key]
    s = A["size"]
    uv = ((x / s, 1 - (y + ph) / s), ((x + pw) / s, 1 - y / s))
    return quad(obj_name, c, w, h, tex_material("atlas", TEX + "atlas.png", 0.55), normal=normal, uv=uv, **kw)


# --- radiator wall ------------------------------------------------------------------
def radiator_shelf():
    y0, z = 0.982, 0.930
    with place(density=2):
        box_uv(box2("Radiator shelf", (0.135, y0, z - 0.020), (0.757, 1.215, z), "#94765a", W_(), r=0.003), 1.0, False, (0.3, 0.6))
        for x in (0.24, 0.70):
            box("Shelf bracket", (x, 1.085, z - 0.0265), (0.018, 0.19, 0.012), "#b7b4ab", "satin", r=0.002)
    vase((0.672, 1.095, z))
    # Book lying flat with its ribbon out, amber candle jar, shoehorn with a blue strap
    with place((0.510, 1.105, z), rz=-6, density=2):
        box("Hall book pages", (0, 0.002, 0.017), (0.186, 0.118, 0.026), "#e9dfc8", "matte", r=0)
        for zz in (0.002, 0.0322):
            box("Hall book cover", (0, 0, zz), (0.194, 0.128, 0.0038), "#26272b", "satin", r=0.001)
        box("Hall book spine", (0, -0.0625, 0.017), (0.194, 0.003, 0.030), "#26272b", "satin", r=0.001)
        for i, (dx, dy, w, h, c) in enumerate(((0.0, 0.0, 0.12, 0.066, "#b9b04e"), (0.02, 0.006, 0.05, 0.04, "#d8cf7a"), (-0.066, 0.02, 0.022, 0.03, "#ded9cb"))):
            box("Hall book print", (dx, dy, 0.0343 + 0.0004 * i), (w, h, 0.0004), c, "satin", r=0, rot=(0, 0, 8 * i))
        box("Book ribbon", (0.02, 0.074, 0.006), (0.012, 0.030, 0.001), "#2f6b4d", "matte", r=0, rot=(-14, 0, 12))
    with place((0.365, 1.10, z), density=2.5):
        lathe("Amber jar", [(0, 0), (0.026, 0), (0.028, 0.004), (0.028, 0.056), (0.024, 0.062), (0, 0.062)], color="#3a1a0c", material="gloss", n=24)
        lathe("Amber jar lid", [(0, 0.0625), (0.026, 0.0625), (0.027, 0.066), (0.026, 0.080), (0, 0.081)], color="#141315", material="satin", n=24)
        grid("Amber jar label", lambda u, v: (0.0285 * math.cos(1.0 + 1.5 * u), 0.0285 * math.sin(1.0 + 1.5 * u), 0.012 + 0.034 * v), 10, 1, "#dcd8cc", "matte")
    with place((0.235, 1.105, z), rz=8, density=1.5):
        box("Shoehorn", (0.03, 0, 0.004), (0.12, 0.030, 0.005), "#9a9a92", "satin", r=0.002, rot=(0, 0, -6))
        box("Shoehorn grip", (-0.050, 0.008, 0.005), (0.055, 0.020, 0.008), "#5b5c5a", "satin", r=0.003, rot=(0, 0, -6))
        tube("Blue strap", bezier((-0.06, 0.012, 0.012), (-0.09, 0.05, 0.02), (-0.04, 0.07, 0.006), (-0.075, 0.075, 0.005), 8), 0.005, "#2f78b0", n=6)


def vase(c):
    """Two smoky glass bubbles, one on the other, with dried grass."""
    with place(c, density=2.5):
        lathe("Smoky vase", [(0, 0), (0.044, 0), (0.054, 0.006), (0.060, 0.030), (0.057, 0.070), (0.043, 0.108), (0.029, 0.128), (0.027, 0.136), (0.034, 0.146), (0.048, 0.164), (0.053, 0.186), (0.049, 0.212),
                              (0.046, 0.212), (0.050, 0.186), (0.045, 0.166), (0.024, 0.142), (0, 0.140)], color="#747c82", material="gloss", n=28)
        lathe("Vase base glow", [(0.0545, 0.0062), (0.0608, 0.030), (0.0606, 0.034), (0.0600, 0.030)], color="#3a4046", material="gloss", n=28, closed=True)
    rng = random.Random(21)
    bm = bmesh.new()
    layer = bm.loops.layers.float_color.new("Col")
    cols = [srgb(h) for h in ("#6d3b2c", "#83503a", "#9a6a4c", "#5a2f28", "#a98262")]

    def strand(P, r, col):
        # Three-sided stalk: enough at this size
        rings = []
        for i, p in enumerate(P):
            rr = r * (1 - 0.6 * i / (len(P) - 1))
            rings.append([bm.verts.new(p + Vector((math.cos(a), math.sin(a), 0)) * rr) for a in (0, 2.09, 4.19)])
        for a, b in zip(rings, rings[1:]):
            for k in range(3):
                f = bm.faces.new((a[k], a[(k + 1) % 3], b[(k + 1) % 3], b[k]))
                for lp in f.loops:
                    lp[layer] = col
    for i in range(24):
        a = rng.uniform(0, 6.28)
        out, h = rng.uniform(0.05, 0.27), rng.uniform(0.28, 0.46)
        dx, dy = math.cos(a) * out, math.sin(a) * out * 0.55
        dx = min(dx, 0.060)                                  # the kitchen wall is right there
        dy = max(dy, -0.085)
        base = Vector((c[0] + 0.012 * math.cos(a), c[1] + 0.012 * math.sin(a), c[2] + 0.143))
        tip = Vector((c[0] + dx, c[1] + dy, c[2] + h))
        P = bezier(base, base + Vector((0, 0, 0.12)), tip - Vector((dx * 0.5, dy * 0.5, 0.05)), tip, 5)
        col = rng.choice(cols)
        strand(P, 0.0016, col)
        # Feathery head: short barbs along the last half
        for k in range(13):
            t = 0.45 + 0.55 * k / 13
            j = min(int(t * 5), 4)
            q = P[j].lerp(P[j + 1], t * 5 - j)
            for s in (-1, 1):
                d = Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(0.2, 1.2))).normalized() * rng.uniform(0.018, 0.045)
                e = q + d
                e.x, e.y = min(e.x, 0.752), max(e.y, 0.986)
                n = d.cross(Vector((s, 0.4, 0.2))).normalized() * 0.0030
                f = bm.faces.new([bm.verts.new(p) for p in (q - n, q + n, e)])
                for lp in f.loops:
                    lp[layer] = col
    finish(bm, "Dried grass", "matte", density=0.5)


def poster():
    # Frame of four bars, picture set back a little, all of it on the wall
    x, z, w, h, y = 0.432, 1.545, 0.430, 0.602, 0.9805
    with place(tag="cut", density=2.5):
        picture("Poster", "poster", (x, y + 0.008, z), w - 0.018, h - 0.018, "+y")
        box("Poster back", (x, y + 0.003, z), (w - 0.01, 0.005, h - 0.01), "#17171a", "matte", r=0)
        for s in (-1, 1):
            box("Poster frame", (x + s * (w / 2 - 0.006), y + 0.010, z), (0.012, 0.020, h), "#141416", "satin", r=0.002)
            box("Poster frame", (x, y + 0.010, z + s * (h / 2 - 0.006)), (w - 0.024, 0.020, 0.012), "#141416", "satin", r=0.002)


# --- floor -----------------------------------------------------------------------------
def backpack():
    """Black backpack that slid down against the radiator."""
    with place((0.375, 1.365, 0.0), rz=-14, scale=1.12, density=1.8):
        def body(u, v):
            a, b = u * 2 * math.pi, v * math.pi
            sx, sy = math.cos(a), math.sin(a)
            e = 0.72
            r = math.sin(b) ** 0.55
            x = 0.235 * math.copysign(abs(sx) ** e, sx) * r
            y = 0.150 * math.copysign(abs(sy) ** e, sy) * r
            t = (1 - math.cos(b)) / 2
            # Leans back and sags on one side, with soft creases
            crease = 0.007 * math.sin(a * 5 + b * 4) * math.sin(b) + 0.004 * math.sin(a * 11 - b * 7) * math.sin(b)
            z = 0.004 + 0.265 * t * (1 - 0.25 * (x / 0.235)) + crease * (1 if t > 0.1 else 0)
            return (x + 0.03 * t + crease, y - 0.055 * t * t, z)
        box_uv(grid("Backpack", body, 32, 16, "#26282d", F_(), density=1.8), 4)
        # Front pocket, zips, straps and the grab handle
        def pocket(u, v):
            b = body(0.12 + 0.26 * u, 0.42 + 0.30 * v)
            k = 0.020 * (math.sin(math.pi * u) * math.sin(math.pi * v)) ** 0.4
            return (b[0] * (1 + k), b[1] + 0.002 + k, b[2] + 0.004 + k * 0.7)
        box_uv(grid("Backpack pocket", pocket, 14, 10, "#2e3036", F_()), 4)
        for du, c, r in ((0.0, "#5a5d66", 0.0032), (0.05, "#5a5d66", 0.0030)):
            P = [Vector(body(0.08 + 0.34 * t, 0.36 - du + 0.05 * math.sin(math.pi * t))) for t in [i / 14 for i in range(15)]]
            tube("Backpack zip", [p + Vector((0, 0.003, 0.004)) for p in P], r, c, "satin", n=5)
        P = [Vector(body(0.17 + 0.05 * t, 0.50 + 0.2 * t)) + Vector((0, 0.026, 0.018)) for t in (0, 0.33, 0.66, 1)]
        tube("Backpack stripe", P, 0.0045, "#a3a7ae", "satin", n=5)
        tube("Backpack strap", bezier((0.17, 0.05, 0.17), (0.245, 0.09, 0.12), (0.245, 0.13, 0.012), (0.12, 0.165, 0.0145), 12), 0.013, "#17181b", F_(), n=8)
        tube("Backpack strap", bezier((-0.17, 0.05, 0.17), (-0.250, 0.09, 0.12), (-0.250, 0.14, 0.012), (-0.15, 0.185, 0.0145), 12), 0.013, "#17181b", F_(), n=8)
        tube("Backpack handle", arc((-0.045, -0.045, 0.262), (0.055, -0.045, 0.255), 0.035, 8), 0.007, "#17181b", n=6)


def shopping_bag():
    """Black paper carrier with a white band, open, half full."""
    with place((0.665, 1.165 + 0.17, 0), rz=4, density=1.6):
        w, d, h, t = 0.125, 0.28, 0.30, 0.004
        for s in (-1, 1):
            box("Carrier side", (s * (w / 2 - t / 2), 0, h / 2 + 0.001), (t, d, h), "#17171a", "satin", r=0, rot=(0, 2 * s, 0))
            box("Carrier end", (0, s * (d / 2 - t / 2 - 0.001), h / 2 + 0.001), (w - 2 * t - 0.004, t, h - 0.004), "#1c1c20", "satin", r=0)
            box("Carrier band", (s * (w / 2 + 0.0016), 0, h - 0.055), (0.001, d * 0.94, 0.05), "#d9d5c8", "matte", r=0, rot=(0, 2 * s, 0))
            tube("Carrier handle", [(s * w * 0.46, -0.075, h - 0.01), (s * w * 0.42, -0.070, h + 0.085), (s * w * 0.42, 0.070, h + 0.085), (s * w * 0.46, 0.075, h - 0.01)], 0.0055, "#17171a", F_(), n=6)
        box("Carrier floor", (0, 0, 0.004), (w - 0.012, d - 0.012, 0.005), "#101012", "matte", r=0)
        for i, (y, z, r, c) in enumerate(((-0.07, 0.19, 0.050, "#cfc8b6"), (0.01, 0.205, 0.052, "#e2dccb"), (0.085, 0.185, 0.047, "#b9b09c"))):
            ball("Carrier filling", (0.004 * (i - 1), y, z), r, c, "matte", squash=(1.0, 1.05, 0.8))


def shoe(c, rz, upper, sole, inside="#1a1a1c", stripes=None, laces=None, s=1.0, tilt=0, L=0.285):
    """Low sneaker. Toe points to +y before rotation."""
    with place(c, rz=rz, rx=0, ry=tilt, scale=s, density=1.2):
        def half(t):
            """Half width of the sole at t (0 heel, 1 toe)."""
            return 0.034 + 0.013 * math.sin(max(0, t - 0.25) / 0.75 * math.pi) - 0.004 * math.sin(t * math.pi * 2)

        def outline(z, k, n=12):
            pts = []
            for i in range(n):
                a = 2 * math.pi * i / n
                t = 0.5 + 0.5 * math.sin(a)
                q = max(0.0, 1 - abs(2 * t - 1) ** 5) ** 0.5
                x = math.copysign(1, math.cos(a)) * half(t) * k * max(q, abs(math.cos(a)) ** 0.6) if abs(math.cos(a)) > 1e-6 else 0
                pts.append((x + 0.006 * math.sin(t * 3), (t - 0.5) * L * (0.97 + 0.03 * k), z))
            return pts

        def skin(rings, col, m, nm):
            bm = bmesh.new()
            vs = [[bm.verts.new(p) for p in r] for r in rings]
            for a, b in zip(vs, vs[1:]):
                for i in range(len(a)):
                    j = (i + 1) % len(a)
                    bm.faces.new((a[i], a[j], b[j], b[i]))
            bm.faces.new(vs[0][::-1])
            bm.faces.new(vs[-1])
            finish(bm, nm, m, col, smooth=True, sharp=50)
        lift = lambda p: 0.010 * max(0, p[1] / L * 2 - 0.4) ** 2 * 4  # noqa: E731  (toe spring)
        up = lambda r: [(p[0], p[1], p[2] + lift(p)) for p in r]  # noqa: E731
        skin([up(outline(0.0, 0.98)), up(outline(0.022, 1.03)), up(outline(0.028, 0.98))], sole, "satin", "Shoe sole")

        def upper_ring(v):
            out = []
            for x, y, _ in outline(0, 1.0 - 0.40 * v ** 1.6):
                t = y / L + 0.5
                top = 0.098 - 0.052 * min(1, max(0, (t - 0.42) / 0.40)) ** 0.8
                back = 0.05 * L * v * (1 if t < 0.2 else 0)
                out.append((x, (y + 0.0) * (1 - 0.05 * v) + back * 0.3, 0.0282 + (top - 0.0282) * v + lift((x, y))))
            return out
        skin([upper_ring(v) for v in (0, 0.35, 0.7, 0.92, 1.0)], upper, "satin", "Shoe upper")
        # Opening: a dark oval laid into the top, then the tongue and laces
        lathe("Shoe opening", [(0, 0.0030), (0.0235, 0.0030)], (0.004, -0.055, 0.0965), inside, "matte", 12)
        lathe("Shoe collar", [(0.0215, 0.0), (0.0285, -0.004), (0.0275, 0.006), (0.0215, 0.007)], (0.004, -0.055, 0.0965), upper, "matte", 12, closed=True)
        if laces:
            for i in range(4):
                t = i / 3
                box("Shoe lace", (0.004, -0.018 + 0.021 * i, 0.0975 - 0.0125 * i + 0.002), (0.038, 0.0065, 0.004), laces, "matte", r=0, rot=(-30, 0, 6 * (-1) ** i))
        if stripes:
            for sx in (-1, 1):
                for i in range(3):
                    box("Shoe stripe", (sx * 0.0405 + 0.004, 0.008 + 0.021 * i - 0.010, 0.056 - 0.004 * i), (0.003, 0.0085, 0.050 - 0.006 * i), stripes, "satin", r=0, rot=(-24, sx * -14, sx * -5))


def slipper(c, rz, body, strap, closed):
    """Clog (closed toe) or pool slide (open band)."""
    with place(c, rz=rz, density=1.5):
        L = 0.27

        def sole(z, k):
            out = []
            for i in range(22):
                a = 2 * math.pi * i / 22
                t = 0.5 + 0.5 * math.copysign(abs(math.sin(a)) ** 0.72, math.sin(a))      # blunt ends
                w = 0.036 + 0.014 * math.sin(max(0, t - 0.2) / 0.8 * math.pi)
                out.append((math.copysign(abs(math.cos(a)) ** 0.62, math.cos(a)) * w * k, (t - 0.5) * L * (0.96 + 0.04 * k), z + 0.006 * abs(2 * t - 1) ** 3))
            return out
        bm = bmesh.new()
        vs = [[bm.verts.new(p) for p in sole(z, k)] for z, k in ((0, 0.93), (0.006, 1.0), (0.024, 1.02), (0.029, 0.97), (0.025, 0.86))]
        for a, b in zip(vs, vs[1:]):
            for i in range(22):
                bm.faces.new((a[i], a[(i + 1) % 22], b[(i + 1) % 22], b[i]))
        bm.faces.new(vs[0][::-1]); bm.faces.new(vs[-1])
        finish(bm, "Slipper sole", "satin", body, smooth=True, sharp=60)
        y0, y1 = (0.000, 0.131) if closed else (0.005, 0.092)

        def band(u, v):
            t = y0 + (y1 - y0) * v
            q = t / L + 0.5
            w = 0.036 + 0.014 * math.sin(max(0, q - 0.2) / 0.8 * math.pi)
            shrink = (1 - max(0, (v - 0.50) / 0.50) ** 3.2) ** 0.5 if closed else 1
            a = math.pi * (1 - u)
            h = (0.056 - 0.012 * v) if closed else (0.050 - 0.008 * v)
            return (math.cos(a) * w * 1.04 * max(shrink, 0.12), t, 0.014 + math.sin(a) ** 0.8 * h * max(shrink, 0.2))
        grid("Slipper band", band, 10, 5, strap, "satin", thickness=0.005)
        if closed:
            for i, (x, y) in enumerate(((-0.022, 0.035), (0.0, 0.028), (0.022, 0.035), (-0.012, 0.060), (0.012, 0.060))):
                v = (y - y0) / (y1 - y0)
                p = band(0.5 + x / 0.095, v)
                ball("Clog hole", (p[0], p[1], p[2] + 0.0035), 0.0052, "#7a1a20", "matte", squash=(1, 1, 0.5), sub=1, density=0.3)


def floor_things():
    backpack()
    shopping_bag()
    # Red clogs and grey slides, kicked off along the short wall
    slipper((-0.90, 1.695, 0), 96, "#c9222c", "#d42a34", True)
    slipper((-0.865, 1.585, 0), 82, "#c9222c", "#d42a34", True)
    slipper((-0.455, 1.690, 0), 100, "#6f7479", "#a9b4bb", False)
    slipper((-0.430, 1.575, 0), 88, "#6f7479", "#a9b4bb", False)
    # Doormat
    with place((0.095, 2.86, 0), rz=1, density=1.2):
        box_uv(box("Doormat", (0, 0, 0.0065), (0.64, 0.40, 0.012), "#3a3632", F_(), r=0.004), 5)
        for s in (-1, 1):
            box("Doormat line", (0, s * 0.165, 0.0129), (0.57, 0.008, 0.0008), "#7a6a55", "matte", r=0)


# --- coat niche ---------------------------------------------------------------------------
def coat(y, top, length, w, color, depth=0.085, x=-0.485, seed=0, sleeves=True, quilt=False, material=None, turn=0):
    """Jacket on a hook, seen from the front: +x faces the room."""
    rng = random.Random(seed)
    ph = [rng.uniform(0, 6.28) for _ in range(4)]
    m = material or F_()

    def fn(u, v):
        a = u * 2 * math.pi
        # Shoulders slope out over the first tenth, then the cloth hangs almost straight
        s = min(1, v / 0.13)
        half = w / 2 * (0.24 + 0.76 * math.sin(s * math.pi / 2) ** 0.8) * (1 + 0.10 * v)
        dep = depth * (0.45 + 0.55 * s) * (1 + 0.12 * math.sin(v * 7 + ph[0]))
        fold = 0 if quilt else 0.012 * v * math.sin(a * 6 + ph[1] + 2 * v) + 0.007 * math.sin(a * 3 + v * 9 + ph[2]) * s
        puff = 0.010 * abs(math.sin(v * length / 0.095 * math.pi)) ** 0.6 if quilt else 0
        cy, cx = math.cos(a), math.sin(a)
        z = -length * v - 0.03 * abs(cy) * s + 0.010 * math.sin(a * 2 + ph[3]) * v
        return (cx * (dep + fold + puff), cy * (half + 0.4 * fold + puff), z)
    with place((x, y, top), rz=turn, density=0.9):
        ob = grid("Coat", fn, 24, 11, color, m)
        if m is F_():
            box_uv(ob, 3)
        bm = bmesh.new()                                    # closed underneath, open coats look hollow
        ringv = [bm.verts.new(Vector(fn(i / 24, 1.0)) + Vector((0, 0, 0.012))) for i in range(24)]
        bm.faces.new(ringv)
        finish(bm, "Coat lining", "matte", "#101012")
        # Collar and a front edge
        tube("Coat collar", [(0.036 * math.sin(a) - 0.004, 0.050 * math.cos(a), -0.012 + 0.014 * math.cos(a) ** 2 - 0.022 * max(0, math.sin(a))) for a in [i * math.pi / 5 for i in range(10)]], 0.019, color, m if quilt else "matte", n=6, closed=True)
        tube("Coat edge", [Vector(fn(0.25, v)) + Vector((0.0025, 0.004, 0)) for v in [0.06 + 0.92 * i / 8 for i in range(9)]], 0.0035, "#0f0f11" if not quilt else "#7d6547", "satin", n=4)
        if sleeves:
            for s in (-1, 1):
                p0 = Vector((0.0, s * (w / 2 - 0.035), -0.085))
                P = bezier(p0, p0 + Vector((0.03, s * 0.055, -0.14)), p0 + Vector((0.045, s * 0.035, -0.34)), p0 + Vector((0.060, s * (0.020 + 0.01 * rng.random()), -min(0.56, length * 0.72))), 10)
                r = [0.040 + (0.016 if i in (1, 2, 3) else 0.012) - 0.0016 * i + (0.004 * (i % 2) if quilt else 0.002 * (i % 2)) for i in range(11)]
                tube("Coat sleeve", P[::2], r[::2], color, m, n=8)


def niche():
    x0 = -0.628
    with place(tag="cut"):
        # Wire shelf for hats and bags
        for i in range(7):
            tube("Hat rack wire", [(x0 + 0.02 + 0.040 * i, 1.935, 1.975), (x0 + 0.02 + 0.040 * i, 3.115, 1.975)], 0.0035, "#cfcdc6", "satin", n=6)
        for y in (1.96, 2.52, 3.09):
            tube("Hat rack arm", [(x0 + 0.004, y, 1.968), (x0 + 0.265, y, 1.968)], 0.005, "#cfcdc6", "satin", n=6)
            tube("Hat rack arm", [(x0 + 0.004, y, 1.86), (x0 + 0.20, y, 1.964)], 0.004, "#cfcdc6", "satin", n=6)
        # Dark rail with hooks
        box2("Coat rail", (x0, 1.935, 1.745), (x0 + 0.020, 3.115, 1.800), "#1d1c1e", "satin", r=0.002)
        for i in range(8):
            y = 2.02 + 0.146 * i
            tube("Coat hook", [(x0 + 0.020, y, 1.765), (x0 + 0.060, y, 1.750), (x0 + 0.074, y, 1.775)], 0.0045, "#2a2a2d", "metal", n=6)
        # Things thrown on top: cloth bags with their straps hanging down
        for nm, y, x, s, c, rz in (("Cream tote", 2.12, -0.490, (0.23, 0.34, 0.16), "#cfc3ad", 8), ("Grey bag", 2.45, -0.495, (0.22, 0.30, 0.13), "#9d978c", -10),
                                   ("Dark cap", 2.73, -0.485, (0.20, 0.23, 0.12), "#26262a", 0), ("Dark bag", 2.97, -0.490, (0.22, 0.24, 0.14), "#3a3836", 14)):
            box_uv(cushion(nm, (x, y, 1.982 + s[2] * 0.43), s, c, rot=(0, 0, rz), puff=0.55, material=F_(), n=8, wrinkle=0.010), 3)
        for y, dy, L_ in ((2.10, 0.06, 0.24), (2.20, -0.05, 0.17), (2.52, 0.03, 0.12)):
            def strap(u, v, y=y, dy=dy, L_=L_):
                p = bezier((-0.42, y, 2.05), (-0.36, y, 2.06), (-0.335, y + dy * 0.4, 1.98), (-0.345, y + dy, 1.975 - L_), 10)[int(round(v * 10))]
                return (p.x, p.y + (u - 0.5) * 0.030, p.z)
            grid("Bag strap", strap, 1, 10, "#ddd3bf", F_(), thickness=0.002)
        # The coats, from the short wall to the front door
        coat(2.050, 1.745, 0.74, 0.27, "#3a3c42", 0.075, seed=1, sleeves=False)
        coat(2.265, 1.755, 0.90, 0.38, "#474a55", 0.090, seed=2, turn=-4)
        coat(2.515, 1.745, 0.62, 0.22, "#b3913a", 0.060, x=-0.510, seed=3, sleeves=False)
        coat(2.700, 1.750, 0.72, 0.36, "#414349", 0.085, seed=4, turn=5)
        coat(2.960, 1.745, 0.98, 0.29, "#36383d", 0.080, seed=6, sleeves=False)
        coat(2.545, 1.295, 0.58, 0.25, "#93806a", 0.070, x=-0.435, seed=7, sleeves=False, quilt=True, material=mat("matte"))
        coat(2.830, 1.275, 0.60, 0.24, "#857460", 0.070, x=-0.425, seed=8, sleeves=False, quilt=True, material=mat("matte"))
        # Lighter shirt hem peeking out under the first coats
        box_uv(cushion("Shirt hem", (-0.535, 2.07, 0.94), (0.10, 0.24, 0.22), "#c9c8c6", puff=0.6, material=F_(), n=8, wrinkle=0.006), 3)


def post(name, a, b, t, color):
    """Square bar without the bevels that lib.bar spends on every edge."""
    return box2(name, [min(p, q) - t / 2 for p, q in zip(a, b)], [max(p, q) + t / 2 for p, q in zip(a, b)], color, "satin", r=0)


def shoe_rack():
    """Black slatted rack against the short wall, and the overflow around it."""
    x0, x1, y0, y1 = -0.605, -0.330, 1.945, 2.430
    for x in (x0 + 0.012, x1 - 0.012):
        for y in (y0 + 0.012, y1 - 0.012):
            post("Rack post", (x, y, 0.0125), (x, y, 0.76), 0.024, "#17171a")
    for z in (0.20, 0.47, 0.73):
        for i in range(5):
            box("Rack slat", (x0 + 0.035 + 0.0512 * i, (y0 + y1) / 2, z), (0.040, y1 - y0 - 0.05, 0.012), "#1c1c1f", "satin", r=0)
        for y in (y0 + 0.012, y1 - 0.012):
            post("Rack rail", (x0 + 0.03, y, z - 0.012), (x1 - 0.03, y, z - 0.012), 0.018, "#17171a")
        box("Rack lip", (x1 - 0.004, (y0 + y1) / 2, z + 0.012), (0.008, y1 - y0 - 0.052, 0.040), "#17171a", "satin", r=0.002)
    # Toes to the back wall, heels to the room
    S = shoe
    S((-0.480, 2.020, 0.7365), 90, "#8a6a47", "#cdbb9c", laces="#d9cbb0", s=0.92)
    S((-0.475, 2.120, 0.7365), 88, "#8a6a47", "#cdbb9c", laces="#d9cbb0", s=0.92)
    S((-0.480, 2.250, 0.7365), 92, "#4a302a", "#c7b7a6", s=0.92)
    S((-0.475, 2.350, 0.7365), 89, "#4a302a", "#c7b7a6", s=0.92)
    S((-0.480, 2.030, 0.4765), 91, "#c9a98f", "#e6dccd", laces="#efe6da", s=0.92)
    S((-0.475, 2.130, 0.4765), 88, "#c9a98f", "#e6dccd", laces="#efe6da", s=0.92)
    S((-0.480, 2.260, 0.4765), 90, "#2a2b30", "#3a3b40", s=0.92)
    S((-0.478, 2.355, 0.4765), 93, "#2a2b30", "#3a3b40", s=0.92)
    S((-0.480, 2.040, 0.2065), 90, "#1d1e22", "#e2e0da", stripes="#e8e6e0", s=0.92)
    S((-0.478, 2.140, 0.2065), 87, "#1d1e22", "#e2e0da", stripes="#e8e6e0", s=0.92)
    S((-0.480, 2.290, 0.2065), 90, "#25262b", "#2c2d31", s=0.92)
    # On the floor, more or less in pairs
    S((-0.175, 1.985, 0), 128, "#19191c", "#26262a", stripes="#eceae4", laces="#2a2a2e")
    S((-0.225, 2.115, 0), 104, "#19191c", "#26262a", stripes="#eceae4", laces="#2a2a2e")
    S((-0.225, 2.255, 0), 95, "#a7b392", "#e6e5db", laces="#d7d9c9")
    S((0.060, 2.090, 0), 172, "#e4e2dc", "#efeee9", laces="#f4f3ef")
    S((0.090, 2.265, 0), 148, "#e4e2dc", "#efeee9", laces="#f4f3ef")
    S((0.235, 2.180, 0), 195, "#e9e7e1", "#efeee9", stripes="#26262a", laces="#f4f3ef")
    S((-0.200, 2.420, 0), 82, "#202126", "#d9d7d0", stripes="#d9d7d0")
    # Dark heap in the corner: a sports bag and one more pair
    box_uv(cushion("Sports bag", (-0.470, 2.700, 0.115), (0.28, 0.44, 0.22), "#17181b", rot=(0, 0, 6), puff=0.45, material=F_(), n=12, wrinkle=0.008, density=1.2), 3)
    tube("Sports bag strap", bezier((-0.42, 2.55, 0.18), (-0.25, 2.58, 0.24), (-0.27, 2.80, 0.24), (-0.42, 2.84, 0.18), 10), 0.009, "#2a2b30", "matte", n=6)
    S((-0.480, 2.985, 0), 96, "#5b6a45", "#26272a", laces="#26272a")
    S((-0.470, 3.075, 0), 86, "#5b6a45", "#26272a", laces="#26272a")


def build(tex):
    global TEX
    TEX = tex
    A.update(json.load(open(tex + "atlas.json")))
    use_collection("room")
    radiator_shelf(); poster(); floor_things(); niche(); shoe_rack()
