"""Walls, floors, windows, doors, radiators, curtains.

Measurements come from ../rooms/nuremberg-layout.json (the real floor plan),
recentred so the flat's middle is the origin. The divider with the radiator is
not on that plan; it was added from the walkthrough video.
"""
import math
import random

from lib import *  # noqa: F403

H = 2.6          # ceiling
W, E_, S, N = -5.36, 4.20, -3.14, 3.14   # inner faces of the outer walls
WALL = "#eeebe4"
TRIM = "#f3f0e8"
FRAME = "#efe9da"
SKIRT = "#4b392e"
STEEL = "#8f9296"
BLACK = "#1c1c1f"

# (x0, y0, x1, y1) of every wall pier, for the cap where the walls are cut.
# The cut is always between sill and head, so windows stay open in it.
FOOTPRINTS = []


def wall(name, axis, at, a, b, t, holes=(), outer=0):
    """Wall along `axis`, inner face at `at` when outer != 0 (thickness goes out)."""
    lo, hi = (at - t / 2, at + t / 2) if not outer else sorted((at, at + outer * t))

    def panel(u0, u1, z0, z1, tag):
        if u1 - u0 < 1e-3 or z1 - z0 < 1e-3:
            return
        if axis == "x":
            p, q = (u0, lo, z0), (u1, hi, z1)
        else:
            p, q = (lo, u0, z0), (hi, u1, z1)
        box2(f"{name} {tag}", p, q, WALL, "wall", r=0, tag="cut", density=0.9)
        if z0 == 0 and tag == "pier":
            FOOTPRINTS.append((p[0], p[1], q[0], q[1]))

    cur = a
    for h0, h1, sill, head in sorted(holes):
        panel(cur, h0, 0, H, "pier")
        panel(h0, h1, 0, sill, "sill")
        panel(h0, h1, head, H, "lintel")
        cur = h1
    panel(cur, b, 0, H, "pier")


def skirting(a, b, side):
    """Dark skirting board along the floor from a to b, on the given side."""
    x0, y0 = a
    x1, y1 = b
    t = 0.014
    if side in ("+y", "-y"):
        s = t if side == "+y" else -t
        box2("Skirting", (x0, min(y0, y0 + s), 0), (x1, max(y0, y0 + s), 0.058), SKIRT, "satin", r=0.003)
    else:
        s = t if side == "+x" else -t
        box2("Skirting", (min(x0, x0 + s), y0, 0), (max(x0, x0 + s), y1, 0.058), SKIRT, "satin", r=0.003)


def floor_piece(name, x0, y0, x1, y1, material, density=1.5):
    bm = bmesh.new()
    n = 1
    v = [bm.verts.new(p) for p in ((x0, y0, 0), (x1, y0, 0), (x1, y1, 0), (x0, y1, 0))]
    bm.faces.new(v)
    ob = finish(bm, name, material, density=density)
    return box_uv(ob, 1 / 1.56)


def window(name, y0, y1, z0, z1, leaves=1, handle=True, x=W, side=-1):
    """Casement set back in the reveal. side is the outward direction in x."""
    f, d = 0.062, 0.07
    xo = x + side * 0.12
    def fr(a, b, tag, r=0.008):
        box2(f"{name} {tag}", (xo - d / 2, a[0], a[1]), (xo + d / 2, b[0], b[1]), FRAME, "satin", r=r, tag="cut")
    fr((y0, z0), (y0 + f, z1), "jamb"); fr((y1 - f, z0), (y1, z1), "jamb")
    fr((y0 + f, z1 - f), (y1 - f, z1), "head"); fr((y0 + f, z0), (y1 - f, z0 + f), "foot")
    w = (y1 - y0 - 2 * f) / leaves
    for i in range(leaves):
        a, b = y0 + f + i * w, y0 + f + (i + 1) * w
        s, xi = 0.055, xo - side * 0.022
        for p, q in (((a, z0 + f), (a + s, z1 - f)), ((b - s, z0 + f), (b, z1 - f)),
                     ((a + s, z0 + f), (b - s, z0 + f + s)), ((a + s, z1 - f - s), (b - s, z1 - f))):
            box2(f"{name} sash", (xi - 0.032, p[0], p[1]), (xi + 0.032, q[0], q[1]), TRIM, "satin", r=0.007, tag="cut")
        use_collection("glass")
        quad(f"glass {name} {i}", (xi, (a + b) / 2, (z0 + z1) / 2), b - a - 2 * s, z1 - z0 - 2 * f - 2 * s,
             "gloss", normal="+x" if side < 0 else "-x", color="#20262c")
        use_collection("room")
        if handle and i == leaves - 1:
            hy = a + s / 2 if leaves > 1 else b - s / 2
            zc = (z0 + z1) / 2 if z0 > 0.3 else 1.05
            box(f"{name} handle", (xi - side * 0.045, hy, zc - 0.045), (0.016, 0.018, 0.12), "#e9e7e2", "gloss", r=0.006, tag="cut")


def reveal_sill(y0, y1, z, x=W):
    box2("Stone sill", (x - 0.10, y0 - 0.05, z - 0.035), (x + 0.13, y1 + 0.05, z), "#cdb894", "satin", r=0.008, density=2)


def radiator(c, w, h, axis="y", d=0.10):
    """Panel radiator with vertical flutes; c is the bottom centre of its back."""
    rz = 0 if axis == "y" else 90
    with place(c, rz=rz, density=2):
        n = max(int(w / 0.036), 4)
        def fn(u, v):
            s = u * n * 2 * math.pi
            return (d + 0.010 * max(-0.4, math.cos(s)), (u - 0.5) * w, v * h)
        grid("Radiator front", fn, n * 6, 1, "#ece7d8", "satin", face=(1, 0, 0))
        box("Radiator body", (d / 2, 0, h / 2), (d - 0.012, w, h - 0.004), "#e4dfd0", "satin", r=0.01)
        for i in range(int(w / 0.05)):
            box("Radiator grille", (d / 2, -w / 2 + 0.03 + i * 0.05, h - 0.001), (d * 0.8, 0.022, 0.003), "#8f8a7e", "satin", r=0, density=0.4)
        cyl("Radiator valve", (d * 0.6, w / 2 + 0.05, h - 0.08), 0.021, 0.07, "#e9e6df", "satin", rot=(90, 0, 0))
        tube("Radiator pipe", [(d * 0.5, w / 2 + 0.03, 0.0), (d * 0.5, w / 2 + 0.03, 0.12)], 0.009, "#ddd8cb")


def curtain(name, y0, y1, z0, z1, x, folds, tied=None, amp=0.028, lean=0.0):
    """Sheer curtain on the window wall. tied=(z, squeeze, anchor 0..1)."""
    rng = random.Random(name)
    ph = [rng.uniform(0, 6.28) for _ in range(5)]
    def fn(u, v):
        z = z0 + (z1 - z0) * v
        k = 1.0
        yc = u
        if tied:
            tz, sq, an = tied
            k = 1 - (1 - sq) * math.exp(-((z - tz) / (0.55 if z > tz else 0.38)) ** 2)
            yc = an + (u - an) * k
        s = u * folds * 2 * math.pi
        a = amp * (0.55 + 0.45 * (1 - v)) * (0.6 + 0.4 * k)
        dx = a * math.sin(s + 0.5 * math.sin(v * 3 + ph[0])) + 0.35 * a * math.sin(s * 2.1 + ph[1] + v * 2)
        y = y0 + (y1 - y0) * yc + 0.012 * math.sin(s * 0.5 + v * 5 + ph[2]) * (1 - v)
        return (x + dx + lean * (1 - v), y, z)
    ob = grid(name, fn, folds * 8, 14, "#f0ebe0", tex_material("fabric", TEX + "fabric.png", 0.95),
              tag="cut", density=1.3, face=(1, 0, 0))
    box_uv(ob, 2.2)
    return ob


def rod(y0, y1, z, x):
    tube("Curtain rod", [(x, y0, z), (x, y1, z)], 0.011, BLACK, "satin", tag="cut")
    for y in (y0, y1):
        cyl("Rod finial", (x, y, z), 0.02, 0.035, BLACK, "satin", rot=(90, 0, 0), tag="cut", n=12)
    for y in (y0 + 0.12, y1 - 0.12):
        box2("Rod bracket", (W, y - 0.008, z - 0.01), (x, y + 0.008, z + 0.01), BLACK, "satin", r=0, tag="cut")


def door_frame(axis, at, a, b, head=2.05, t=0.14):
    """Lining and architrave around an interior doorway."""
    f, p = 0.062, 0.016
    for s in (-1, 1):
        face = at + s * (t / 2 + p / 2)
        for u0, u1, z0, z1 in ((a - f, a, 0, head + f), (b, b + f, 0, head + f), (a, b, head, head + f)):
            if axis == "x":
                box2("Architrave", (u0, face - p / 2, z0), (u1, face + p / 2, z1), TRIM, "satin", r=0.005, tag="cut")
            else:
                box2("Architrave", (face - p / 2, u0, z0), (face + p / 2, u1, z1), TRIM, "satin", r=0.005, tag="cut")
    for u0, u1, z0, z1 in ((a - 0.001, a + 0.02, 0, head), (b - 0.02, b + 0.001, 0, head), (a + 0.02, b - 0.02, head - 0.02, head + 0.001)):
        if axis == "x":
            box2("Lining", (u0, at - t / 2, z0), (u1, at + t / 2, z1), TRIM, "satin", r=0, tag="cut")
        else:
            box2("Lining", (at - t / 2, u0, z0), (at + t / 2, u1, z1), TRIM, "satin", r=0, tag="cut")
    th = 0.045
    if axis == "x":
        box2("Threshold", (a, at - th / 2, 0), (b, at + th / 2, 0.006), "#b9b6ae", "metal", r=0.002)
    else:
        box2("Threshold", (at - th / 2, a, 0), (at + th / 2, b, 0.006), "#b9b6ae", "metal", r=0.002)


def door_leaf(hinge, w, rz, glazed=False, h=2.03):
    """Door hinged at a corner, opened by rz degrees from +X."""
    with place((*hinge, 0.008), rz=rz, tag="cut"):
        t = 0.04
        if not glazed:
            box("Door leaf", (w / 2, 0, h / 2), (w, t, h), "#f1eee7", "satin", r=0.005)
        else:
            m, lo, up = 0.16, 0.42, 0.16
            for c, s in (((m / 2, 0, h / 2), (m, t, h)), ((w - m / 2, 0, h / 2), (m, t, h)),
                         ((w / 2, 0, lo / 2), (w - 2 * m, t, lo)), ((w / 2, 0, h - up / 2), (w - 2 * m, t, up))):
                box("Door leaf", c, s, "#f1eee7", "satin", r=0.004)
            def fn(u, v):
                return (m + (w - 2 * m) * u, 0.006 * math.sin(u * 60), lo + (h - lo - up) * v)
            grid("Frosted pane", fn, 40, 1, "#dfe6e4", "gloss", thickness=0.012)
        for s in (-1, 1):
            tube("Door handle", [(w - 0.06, s * t / 2, 1.03), (w - 0.06, s * (t / 2 + 0.05), 1.03),
                                 (w - 0.17, s * (t / 2 + 0.05), 1.03)], 0.008, "#b7b5af", "metal")
            box("Handle plate", (w - 0.06, s * (t / 2 + 0.003), 1.0), (0.035, 0.006, 0.2), "#b7b5af", "metal", r=0.002)


def light_switch(c, normal):
    s = (0.012, 0.075, 0.075) if normal in "+x-x" else (0.075, 0.012, 0.075)
    k = (0.018, 0.05, 0.05) if normal in "+x-x" else (0.05, 0.018, 0.05)
    box("Switch", c, s, "#ece5d2", "satin", r=0.004, tag="cut")
    box("Switch rocker", c, k, "#f4efe0", "satin", r=0.003, tag="cut")


def spots(c, tag, n=3):
    """Ceiling light with swivelling cans."""
    x, y = c
    cyl("Spot plate", (x, y, H - 0.012), 0.075, 0.024, "#b9b7b1", "metal", tag="cut")
    for i in range(n):
        a = 2 * math.pi * i / n + 0.4
        dx, dy = math.cos(a), math.sin(a)
        tube("Spot stem", [(x, y, H - 0.03), (x + dx * 0.08, y + dy * 0.08, H - 0.07)], 0.007, "#b9b7b1", "metal", tag="cut")
        cyl("Spot can", (x + dx * 0.11, y + dy * 0.11, H - 0.105), 0.033, 0.085, "#c9c7c1", "satin",
            rot=(dy * 24, -dx * 24, 0), n=14, tag="cut")
        cyl(tag, (x + dx * 0.125, y + dy * 0.125, H - 0.151), 0.026, 0.006, "#fff3dc", "satin",
            rot=(dy * 24, -dx * 24, 0), n=14, bev=0, tag=tag)


def build(tex):
    global TEX
    TEX = tex
    use_collection("room")
    laminate = tex_material("floor", tex + "floor.png", 0.34)

    # Floors
    floor_piece("Living floor", W, S, -1.30, N, laminate)
    floor_piece("Living floor east", -1.30, 0.82, -0.63, N, laminate)
    floor_piece("Hall floor", -0.63, S + 1.83, 0.82, N, laminate, 1.2)
    floor_piece("Hall nook", -1.30, S + 1.83, -0.63, -0.44, laminate, 0.6)
    floor_piece("Kitchen floor", 0.82, 1.01, E_, N, laminate, 1.4)

    # Outer walls. Their outside faces are dropped later so the overview can
    # look in from any side.
    wall("Wall N", "x", N, W, E_, 0.22, [(-0.34, 0.53, 0, 2.05)], outer=1)
    wall("Wall S", "x", S, W, -1.30, 0.22, outer=-1)
    wall("Wall W", "y", W, S - 0.22, N + 0.22, 0.22,
         [(-1.69, -0.53, 0.86, 2.2), (-0.24, 1.69, 0.0, 2.25), (1.88, 2.80, 0.86, 2.2)], outer=-1)
    wall("Wall E", "y", E_, 1.01, N + 0.22, 0.22, [(1.64, 2.51, 0.06, 2.12)], outer=1)

    # Inner walls
    wall("Wall sofa", "y", -1.23, S, -0.44, 0.14)
    wall("Wall desk side", "y", -0.70, 1.80, N, 0.14)
    wall("Wall kitchen", "y", 0.82, 0.92, N, 0.12, [(1.30, 2.12, 0, 2.05)])
    wall("Wall kitchen back", "x", 1.01 - 0.07, 0.82, E_, 0.14)
    wall("Wall radiator", "x", 0.92, -0.63, 0.82, 0.12, [(-0.60, 0.12, 0, 2.05)])
    # Corridor behind the glazed door: only ever seen through it.
    wall("Wall bedroom", "y", 0.82, -1.31, 0.92, 0.12, [(-0.44, 0.38, 0, 2.05)])
    # Starts at the back of the sofa wall: two faces in one plane bake black.
    wall("Wall bath", "x", -1.38, -1.16, 0.88, 0.14, [(-0.34, 0.43, 0, 2.05)])
    # Pipe box in the kitchen corner, beside the sink.
    box2("Wall pipe box", (0.88, 2.60, 0), (1.10, N, H), WALL, "wall", r=0, tag="cut", density=0.9)
    FOOTPRINTS.append((0.88, 2.60, 1.10, N))
    # Short return wall that hides the coat niche from the living room.
    box2("Wall niche", (-0.63, 1.80, 0), (-0.31, 1.92, H), WALL, "wall", r=0, tag="cut", density=0.9)
    FOOTPRINTS.append((-0.63, 1.80, -0.31, 1.92))
    # The boxed-in storage, solid.
    box2("Storage", (-1.30, -0.44, 0), (-0.63, 0.86, H), WALL, "wall", r=0, tag="cut", density=0.9)
    FOOTPRINTS.append((-1.30, -0.44, -0.63, 0.86))

    # Ceiling: one sheet facing down, so the overview sees straight through it.
    bm = bmesh.new()
    v = [bm.verts.new(p) for p in ((W, S, H), (W, N, H), (E_, N, H), (E_, S, H))]
    bm.faces.new(v)
    finish(bm, "Ceiling", "wall", "#f1efe9", tag="ceiling", density=0.6)

    for a, b, s in (((W, N), (-0.77, N), "-y"), ((W, S), (-1.30, S), "+y"), ((-1.30, S), (-1.30, 0.86), "-x"),
                    ((-0.77, 1.80), (-0.77, N), "-x"), ((W, S), (W, -0.24), "+x"), ((W, 1.69), (W, N), "+x"),
                    ((-1.30, 0.86), (-0.63, 0.86), "+y"), ((0.18, 0.98), (0.76, 0.98), "+y"),
                    ((0.76, 2.18), (0.76, N), "-x"), ((-0.63, 1.92), (-0.63, N), "+x"),
                    ((-0.77, 1.80), (-0.296, 1.80), "-y"), ((-0.31, 1.80), (-0.31, 1.92), "+x"), ((-0.63, 1.92), (-0.296, 1.92), "+y")):
        skirting(a, b, s)

    # Windows and the French balcony
    window("Dining window", 1.88, 2.80, 0.86, 2.2)
    window("TV window", -1.69, -0.53, 0.86, 2.2)
    window("French door", -0.24, 1.69, 0.03, 2.25, leaves=2)
    window("Kitchen door", 1.64, 2.51, 0.06, 2.12, x=E_, side=1)
    reveal_sill(1.88, 2.80, 0.86)
    reveal_sill(-1.69, -0.53, 0.86)
    box2("Kitchen step", (E_ - 0.03, 1.60, 0), (E_ + 0.085, 2.55, 0.068), "#bfae92", "satin", r=0.008)
    # Balcony railing outside the French door
    for i in range(17):
        y = -0.22 + i * 0.1185
        bar("Rail bar", (W - 0.27, y, 0.08), (W - 0.27, y, 0.98), 0.012, "#3d4742", tag="out")
    for z in (0.08, 0.98):
        bar("Rail", (W - 0.27, -0.24, z), (W - 0.27, 1.69, z), 0.028, "#3d4742", tag="out")

    radiator((W + 0.02, 2.24, 0.16), 0.86, 0.52)
    radiator((W + 0.02, -1.11, 0.16), 0.9, 0.52)
    radiator((0.47, 0.985, 0.13), 0.56, 0.76, axis="x", d=0.09)

    # Curtains
    z = 2.40
    rod(-0.52, 1.86, z, W + 0.10)
    rod(1.93, 3.06, z, W + 0.10)
    rod(-1.86, -0.56, z, W + 0.10)
    curtain("Curtain door south", -0.46, 0.06, 0.02, z, W + 0.10, 8)
    curtain("Curtain door north", 1.22, 1.84, 0.02, z, W + 0.10, 9, tied=(1.15, 0.42, 1.0))
    curtain("Curtain dining", 1.90, 2.34, 0.02, z, W + 0.13, 8, tied=(1.0, 0.35, 0.0), lean=0.13)
    curtain("Curtain tv", -1.84, -1.58, 0.75, z, W + 0.10, 4)

    # Doorways
    door_frame("y", 0.82, 1.30, 2.12, t=0.12)
    door_frame("x", 0.92, -0.60, 0.12, t=0.12)
    door_frame("y", 0.82, -0.44, 0.38, t=0.12)
    door_frame("x", -1.38, -0.34, 0.43)
    door_leaf((-0.585, 0.86), 0.70, -78, glazed=True)      # stands open into the corridor
    door_leaf((0.82, -0.44 + 0.02), 0.78, 90)              # bedroom, shut
    door_leaf((-0.32, -1.38), 0.74, 0)                     # bathroom, shut
    door_leaf((-0.32, N + 0.05), 0.84, 0)                  # way in
    # Entrance frame: closes the gap around the leaf, and backs the shut doors
    for u0, u1, z0, z1 in ((-0.402, -0.34, 0, 2.112), (0.53, 0.592, 0, 2.112), (-0.34, 0.53, 2.05, 2.112)):
        box2("Architrave", (u0, N - 0.016, z0), (u1, N - 0.0005, z1), TRIM, "satin", r=0.005, tag="cut")
    for u0, u1, z0, z1 in ((-0.341, -0.318, 0, 2.05), (0.518, 0.531, 0, 2.05), (-0.318, 0.518, 2.034, 2.051)):
        box2("Lining", (u0, N, z0), (u1, N + 0.12, z1), TRIM, "satin", r=0, tag="cut")
    box2("Threshold", (-0.318, N - 0.004, 0), (0.518, N + 0.10, 0.007), "#b9b6ae", "metal", r=0.002)
    box2("Door back", (-0.33, N + 0.121, 0), (0.525, N + 0.135, 2.05), BLACK, "matte", r=0, tag="cut")
    box2("Door back", (-0.34, -1.46, 0), (0.43, -1.445, 2.05), BLACK, "matte", r=0, tag="cut")
    box2("Bathroom sill", (-0.34, -1.45, -0.02), (0.43, -1.31, 0.004), SKIRT, "satin", r=0)
    light_switch((0.228, 0.988, 1.08), "+y")
    light_switch((-1.309, 0.62, 1.08), "-x")
    light_switch((0.752, 2.27, 1.08), "-x")

    spots((-2.35, 1.35), "bulb_spots"); spots((0.10, 1.75), "bulb_hall")
    cyl("Smoke alarm", (-3.3, -0.6, H - 0.016), 0.05, 0.032, "#f4f2ec", "satin", tag="cut")
    return FOOTPRINTS
