"""Desk, shelves, dining, window corner, sofa, TV."""
import json
import math
import random

from lib import *  # noqa: F403

BLACK = "#1b1b1e"
STEEL = "#1f1f22"
OAK = "#c9a673"
WALNUT = "#7c5638"
BRASS = "#a8824a"
R = random.Random(3)
A = {}


def pic(name):
    """Atlas rectangle as UVs (v up)."""
    x, y, w, h = A["rects"][name]
    s = A["size"]
    return ((x / s, 1 - (y + h) / s), ((x + w) / s, 1 - y / s))


def picture(obj_name, key, c, w, h, normal, **kw):
    return quad(obj_name, c, w, h, tex_material("atlas", TEX + "atlas.png", 0.55), normal=normal, uv=pic(key), **kw)


def wood(ob, scale=1.0, rotate=False):
    return box_uv(ob, scale, rotate, (R.random(), R.random()))


def W_():
    return tex_material("wood", TEX + "wood.png", 0.5)


def F_():
    return tex_material("fabric", TEX + "fabric.png", 0.95)


def book(c, s, color, rz=0.0, name="Book"):
    """Closed book lying flat: cover, page block showing on three sides."""
    x, y, z = s
    with place(c, rz=rz):
        box(name + " pages", (0.004, 0, z / 2), (x - 0.006, y - 0.012, z - 0.006), "#ece5d3", "matte", r=0)
        box(name + " cover", (0, 0, z - 0.0015), (x, y, 0.003), color, "satin", r=0.001)
        box(name + " cover", (0, 0, 0.0015), (x, y, 0.003), color, "satin", r=0.001)
        box(name + " spine", (-x / 2 + 0.0015, 0, z / 2), (0.003, y, z), color, "satin", r=0.001)


def book_row(c, length, h, d, palette, axis="x", lean_last=True):
    """Upright books filling a stretch of shelf."""
    x, y, z = c
    u = 0.0
    while u < length - 0.02:
        t = R.uniform(0.014, 0.038)
        hh, dd = h * R.uniform(0.78, 1.0), d * R.uniform(0.8, 1.0)
        col = R.choice(palette)
        lean = 0
        if lean_last and u + t > length - 0.06:
            lean = 9
        box("Book", (x + u + t / 2, y, z + hh / 2), (t, dd, hh), col, "satin", r=0.0025, rot=(0, lean, 0))
        if t > 0.022:
            box("Book band", (x + u + t / 2, y - dd / 2 - 0.0002, z + hh * 0.72), (t * 0.7, 0.001, hh * 0.12), "#efe7d2",
                "satin", r=0, rot=(0, lean, 0))
        u += t + 0.0015


def standing_desk():
    with place((-1.53, 2.76, 0)):
        wood(box("Desk top", (0, 0, 0.735), (1.5, 0.72, 0.028), "#a88655", W_(), r=0.004, density=3), 0.9, True)
        picture("Desk grain", "desk", (0, 0, 0.7494), 1.494, 0.714, "+z", density=3)
        box("Desk edge", (0, -0.361, 0.735), (1.5, 0.003, 0.026), "#2b2019", "satin", r=0)
        for sx in (-0.52, 0.52):
            box("Desk foot", (sx, 0, 0.022), (0.07, 0.62, 0.035), BLACK, "satin", r=0.01)
            box("Desk column", (sx, 0.02, 0.36), (0.075, 0.05, 0.68), BLACK, "satin", r=0.006)
            box("Desk arm", (sx, 0, 0.708), (0.06, 0.56, 0.026), BLACK, "satin", r=0.004)
        box("Desk beam", (0, 0.02, 0.70), (1.0, 0.05, 0.035), BLACK, "satin", r=0.004)
        # Monitors on arms: one wide, one upright.
        for x, rz, w, h, tag in ((-0.02, 0, 0.62, 0.36, "wide"), (0.53, -14, 0.33, 0.56, "tall")):
            with place((x, 0.20, 1.13), rz=rz):
                box("Monitor", (0, 0.012, 0), (w, 0.024, h), "#141416", "satin", r=0.006, density=2)
                box("Monitor back", (0, 0.036, 0), (w * 0.5, 0.03, h * 0.5), "#202023", "satin", r=0.012)
                if tag == "wide":
                    ob = quad("screen_procrastinate", (0, -0.0008, 0.004), w - 0.016, h - 0.022,
                              "gloss", normal="-y", color="#0b0c0f", tag="keep")
                else:
                    ob = quad("screen_editor", (0, -0.0008, 0), w - 0.014, h - 0.016,
                              tex_material("atlas", TEX + "atlas.png", 0.55), normal="-y", uv=pic("editor"), tag="screen")
            tube("Monitor arm", [(x, 0.26, 1.10), (x * 0.7 + 0.05, 0.32, 1.02), (0.20, 0.31, 0.95), (0.20, 0.31, 0.75)],
                 0.016, BLACK)
        tube("Monitor cable", bezier((0.60, 0.25, 1.38), (0.62, 0.33, 1.52), (0.70, 0.36, 1.36), (0.68, 0.36, 0.80)), 0.004, BLACK, n=5)
        # Laptop
        with place((0.02, -0.13, 0.75), rz=4):
            box("Laptop base", (0, 0, 0.008), (0.33, 0.23, 0.014), "#8b8d93", "satin", r=0.005, density=3)
            box("Laptop keys", (0, 0.03, 0.0155), (0.28, 0.105, 0.0015), "#232327", "matte", r=0, density=2)
            for i in range(5):
                for j in range(13):
                    box("Key", (-0.129 + j * 0.0215, 0.072 - i * 0.021, 0.0168), (0.0175, 0.017, 0.0016), "#313137", "matte", r=0, density=1.2)
            box("Trackpad", (0, -0.066, 0.0153), (0.12, 0.075, 0.001), "#7e8086", "satin", r=0)
            with place((0, 0.115, 0.014), rx=-14):
                box("Laptop lid", (0, 0.004, 0.107), (0.33, 0.006, 0.215), "#8b8d93", "satin", r=0.004)
                quad("screen_laptop", (0, 0.0003, 0.107), 0.318, 0.20, tex_material("atlas", TEX + "atlas.png", 0.55),
                     normal="-y", uv=pic("laptop"), tag="screen")
        # Things that live on the desk
        lathe("Mouse", [(0, 0), (0.028, 0.002), (0.031, 0.012), (0.024, 0.026), (0, 0.032)], (0.33, -0.17, 0.75), "#26262a", "satin", n=16, density=2)
        box("Mouse mat", (0.33, -0.15, 0.7505), (0.24, 0.2, 0.002), "#2a2b30", "matte", r=0)
        lathe("Desk mug", [(0, 0), (0.036, 0), (0.04, 0.01), (0.04, 0.09), (0.036, 0.09), (0.035, 0.015), (0, 0.012)],
              (0.42, 0.04, 0.75), "#d8d5cc", "gloss", n=20, density=2.5)
        lathe("Earbud case", [(0, 0), (0.024, 0.003), (0.03, 0.012), (0.024, 0.021), (0, 0.024)], (-0.16, -0.29, 0.75), "#f2f0ea", "gloss", n=24, density=3)
        with place((0.575, -0.19, 0.75), rz=-7):
            box("Textbook", (0, 0, 0.007), (0.21, 0.285, 0.013), "#4a5fc4", "satin", r=0.002)
            picture("Textbook cover", "textbook", (0, 0, 0.0142), 0.208, 0.282, "+z")
            box("Phone", (0.02, 0.01, 0.0195), (0.074, 0.155, 0.009), "#15161a", "gloss", r=0.004, rot=(0, 0, 18))
        cyl("Yellow tube", (-0.62, 0.05, 0.795), 0.019, 0.09, "#e9d77a", "satin", density=2.5)
        cyl("Speaker puck", (-0.22, 0.08, 0.772), 0.036, 0.044, "#3a3b40", "matte", density=2.5)
        lathe("Tumbler", [(0, 0), (0.028, 0), (0.033, 0.075), (0.03, 0.075), (0.026, 0.006), (0, 0.006)], (-0.36, 0.02, 0.75), "#26292c", "gloss", n=24, density=2.5)
        boombox((-0.48, 0.235, 0.75), rz=5)
        # The four tapes the boombox plays, laid out in front of it.
        for key, x, y, rz in (("joel", -0.645, -0.185, -9), ("supertramp", -0.533, -0.200, -3),
                              ("chapman", -0.421, -0.195, -8), ("sting", -0.303, -0.222, -6)):
            tape_case(key, (x, y, 0.7496), rz)
        lathe("Flask", [(0, 0), (0.036, 0), (0.038, 0.004), (0.038, 0.215), (0.030, 0.232), (0, 0.232)], (0.70, 0.06, 0.75), "#1d1e22", "satin", n=20)
        lathe("Flask lid", [(0, 0.232), (0.031, 0.232), (0.031, 0.285), (0.026, 0.292), (0, 0.292)], (0.70, 0.06, 0.75), "#a9adb2", "metal", n=20)
        tube("Desk cable", bezier((-0.20, 0.06, 0.754), (-0.10, -0.06, 0.754), (-0.24, -0.10, 0.754), (-0.14, 0.02, 0.754)) + bezier((-0.14, 0.02, 0.754), (-0.08, 0.10, 0.754), (-0.02, 0.05, 0.754), (0.00, 0.02, 0.756)), 0.0028, "#141416", "satin", n=5)
        box("USB hub", (-0.255, 0.03, 0.756), (0.10, 0.028, 0.011), "#8b8d93", "satin", r=0.003, rot=(0, 0, 24))
        # Under the desk: the tower and its nest of cables.
        box("PC", (0.10, 0.12, 0.25), (0.42, 0.21, 0.44), "#17181a", "satin", r=0.008)
        for i in range(4):
            box("PC stripe", (-0.05 + i * 0.05, 0.012, 0.25), (0.018, 0.004, 0.34), "#c9ccd0", "satin", r=0, rot=(0, 14, 0))
        for i in range(3):
            tube("Cable", bezier((-0.3 + 0.2 * i, 0.3, 0.70), (-0.5 + 0.3 * i, 0.1, 0.2), (-0.2 + 0.1 * i, -0.1, 0.0), (0.3 - 0.1 * i, 0.2, 0.02)),
                 0.005, "#141416", "satin", n=5)


def tape_case(key, c, rz):
    """Cassette in its clear case, lying flat with its card up."""
    with place(c, rz=rz, scale=1.15, density=3, tag="object_tape_" + key):
        box("Tape case", (0, 0, 0.0080), (0.070, 0.109, 0.0160), "#b9bcbd", "gloss", r=0.0015)
        box("Tape hinge", (-0.0318, 0, 0.0162), (0.0050, 0.108, 0.0010), "#d4d7d8", "gloss", r=0)
        picture("Tape card", "tape_" + key, (0.0022, 0, 0.0163), 0.0630, 0.1040, "+z")


def boombox(c, rz=0):
    with place(c, rz=rz, density=3, tag="boombox"):
        box("Boombox body", (0, 0, 0.082), (0.40, 0.105, 0.156), "#b52527", "satin", r=0.012, seg=2)
        picture("Boombox front", "boombox", (0, -0.0532, 0.082), 0.388, 0.148, "-y")
        box("Boombox lip", (0, 0, 0.164), (0.36, 0.08, 0.012), "#222225", "satin", r=0.004)
        for x in (-0.06, -0.035, -0.01, 0.015):
            box("Boombox key", (x + 0.06, -0.02, 0.173), (0.018, 0.022, 0.01), "#cfcac0", "satin", r=0.002)
        tube("Boombox handle", [(-0.17, 0.01, 0.15), (-0.17, 0.01, 0.196), (-0.155, 0.01, 0.208), (0.155, 0.01, 0.208), (0.17, 0.01, 0.196), (0.17, 0.01, 0.15)], 0.007, "#1e1e21")
        tube("Boombox antenna", [(0.13, 0.045, 0.165), (0.29, 0.05, 0.34)], 0.0025, "#c9c9c9", "metal", n=6)


def office_chair():
    with place((-1.20, 1.74, 0), rz=142):
        for i in range(5):
            a = 2 * math.pi * i / 5 + 0.3
            tube("Chair spoke", [(0, 0, 0.13), (0.16 * math.cos(a), 0.16 * math.sin(a), 0.105), (0.31 * math.cos(a), 0.31 * math.sin(a), 0.07)],
                 [0.028, 0.02, 0.014], "#b9babd", "metal")
            cyl("Castor", (0.31 * math.cos(a), 0.31 * math.sin(a), 0.03), 0.03, 0.045, BLACK, "satin",
                rot=(90, 0, math.degrees(a)), n=14)
        cyl("Gas lift", (0, 0, 0.27), 0.024, 0.30, "#2a2a2d", "satin")
        softbox("Chair seat", (0, 0.01, 0.485), (0.50, 0.49, 0.075), "#3b3e45", r=0.035, sag=0.012, material=F_())
        # Mesh back, curved towards the sitter
        def back(u, v):
            x = (u - 0.5) * 0.46 * (1 - 0.16 * v * v)
            return (x, -0.255 + 0.05 * (abs(u - 0.5) * 2) ** 2 - 0.07 * v + 0.05 * math.sin(v * math.pi), 0.58 + v * 0.50)
        ob = grid("Chair back", back, 12, 10, "#363940", F_(), thickness=0.012)
        box_uv(ob, 4)
        rim = [back(0, i / 8) for i in range(9)] + [back(i / 8, 1) for i in range(1, 9)] + [back(1, 1 - i / 8) for i in range(1, 9)]
        tube("Chair rim", [(p[0], p[1] - 0.004, p[2]) for p in rim], 0.012, BLACK)
        tube("Chair spine", [(0, -0.10, 0.44), (0, -0.33, 0.50), (0, -0.33, 0.80), (0, -0.345, 1.12)], 0.018, BLACK)
        softbox("Headrest", (0, -0.30, 1.20), (0.30, 0.055, 0.14), "#3b3e45", r=0.025, sag=0.0, rot=(8, 0, 0), material=F_(), cuts=2)
        for s in (-1, 1):
            tube("Arm post", [(s * 0.24, -0.02, 0.46), (s * 0.30, -0.02, 0.50), (s * 0.30, -0.02, 0.67)], 0.016, BLACK)
            softbox("Arm pad", (s * 0.30, 0.03, 0.69), (0.085, 0.25, 0.032), "#3a3d43", r=0.014, material="matte", cuts=1)


def sage_lamp():
    """The green-grey reading lamp by the desk."""
    c = "#73877c"
    with place((-2.47, 2.20, 0), rz=-20, density=2):
        lathe("Sage foot", [(0, 0), (0.125, 0), (0.13, 0.012), (0.118, 0.03), (0.03, 0.045), (0.016, 0.06), (0, 0.06)], color=c, material="gloss", n=32)
        tube("Sage pole", [(0, 0, 0.05), (0, 0, 1.28)], 0.0105, c, "gloss", n=12)
        tube("Sage neck", bezier((0, 0, 1.27), (0, 0, 1.42), (0.06, 0, 1.47), (0.11, 0, 1.42)), 0.010, "#b8a27a", "metal", n=10)
        with place((0.13, 0, 1.40), ry=38):
            lathe("Sage shade", [(0.022, 0.03), (0.034, 0.02), (0.05, -0.02), (0.085, -0.075), (0.108, -0.15), (0.112, -0.165),
                                 (0.108, -0.165), (0.103, -0.148), (0.08, -0.078), (0.045, -0.024), (0.02, 0.0)], color=c, material="gloss", n=32)
            ball("bulb sage", (0, 0, -0.085), 0.033, "#fff0d6", tag="bulb_sage")


def low_shelf():
    x0, x1, y0, y1 = -3.62, -2.40, 2.76, 3.11
    top = 0.66
    for z, d in ((top, 0.024), (0.36, 0.018), (0.08, 0.018)):
        wood(box2("Low shelf board", (x0, y0, z - d), (x1, y1, z), OAK if z == top else "#8d6b49", W_(), r=0.002, density=2), 0.8, True)
    for x in (x0 + 0.012, x1 - 0.012):
        for y in (y0 + 0.012, y1 - 0.012):
            bar("Low shelf leg", (x, y, 0), (x, y, top), 0.024, STEEL)
        for z in (0.355, 0.075, top - 0.012):
            bar("Low shelf rail", (x, y0 + 0.012, z), (x, y1 - 0.012, z), 0.02, STEEL)
    for y in (y0 + 0.012, y1 - 0.012):
        bar("Low shelf rail", (x0, y, top - 0.012), (x1, y, top - 0.012), 0.022, STEEL)
    # Leaning collage
    with place((-3.26, 2.99, top), rx=-9, density=2):
        box("Collage frame", (0, 0.012, 0.36), (0.51, 0.018, 0.715), "#17171a", "satin", r=0.003)
        picture("Collage", "collage", (0, 0.0022, 0.36), 0.475, 0.68, "-y")
        for s in (-1, 1):
            box("Collage lip", (s * 0.2455, 0, 0.36), (0.019, 0.012, 0.715), "#17171a", "satin", r=0.002)
            box("Collage lip", (0, 0, 0.36 + s * 0.348), (0.51, 0.012, 0.019), "#17171a", "satin", r=0.002)
    # Mug, photo, camera, captain's hat, tapes
    lathe("Blue tin", [(0, 0), (0.042, 0), (0.044, 0.09), (0.04, 0.09), (0.038, 0.01), (0, 0.01)], (-3.55, 2.86, top), "#4a6f93", "gloss")
    with place((-3.02, 2.84, top), rz=14, rx=-10):
        box("Photo frame", (0, 0.008, 0.062), (0.185, 0.013, 0.125), BLACK, "satin", r=0.002)
        picture("Photo", "mountain", (0, 0.0008, 0.062), 0.163, 0.105, "-y")
    with place((-3.22, 2.82, top), rz=-14):
        box("Camera", (0, 0, 0.033), (0.115, 0.035, 0.062), "#c9c7c2", "satin", r=0.006)
        box("Camera skin", (0, 0, 0.030), (0.117, 0.037, 0.034), "#5a3a28", "matte", r=0.004)
        cyl("Lens", (0.008, -0.036, 0.032), 0.025, 0.04, "#1a1a1c", "satin", rot=(90, 0, 0))
        cyl("Lens glass", (0.008, -0.057, 0.032), 0.018, 0.003, "#2b3a4a", "gloss", rot=(90, 0, 0), bev=0)
    with place((-2.80, 2.90, top + 0.012), rz=-14, rx=7, density=2):
        lathe("Captain hat band", [(0, 0), (0.090, 0), (0.092, 0.004), (0.092, 0.046), (0, 0.046)], color="#15161a", material="matte", n=28)
        for z0 in (0.014, 0.031):
            tube("Hat gold", [(0.0955 * math.cos(math.radians(d)), 0.0955 * math.sin(math.radians(d)), z0 + 0.004 * math.sin(math.radians(d * 9))) for d in range(195, 346, 6)], 0.0045, "#e8d33a", "satin", n=6)
        def crown(u, v):
            a_ = u * 2 * math.pi
            r_ = [0.090, 0.108, 0.120, 0.116, 0.080, 0.0][min(5, round(v * 5))]
            z_ = [0.046, 0.066, 0.086, 0.104, 0.112, 0.108][min(5, round(v * 5))]
            front = 0.5 - 0.5 * math.sin(a_)
            return (r_ * math.cos(a_), r_ * math.sin(a_), z_ + 0.034 * front * min(1, v * 2) + 0.004 * math.sin(a_ * 5 + v * 6) * v)
        grid("Captain hat crown", crown, 28, 5, "#f3f1ea", "matte")
        grid("Hat peak", lambda u, v: ((0.090 + 0.052 * v * math.sin(math.pi * u) ** 0.5) * math.cos(math.pi * (1.14 + 0.72 * u)), (0.090 + 0.052 * v * math.sin(math.pi * u) ** 0.5) * math.sin(math.pi * (1.14 + 0.72 * u)), 0.012 - 0.012 * v), 14, 3, "#101114", "gloss", thickness=0.003)
    u = -2.655
    for i in range(12):
        box("Tape", (u, 3.0, top + 0.036), (0.0165, 0.11, 0.07), R.choice(["#d9d8d2", "#c6c8c8", "#8d9094", "#e8e6df"]), "gloss", r=0.0015)
        box("Tape spine", (u, 2.9447, top + 0.036), (0.011, 0.0006, 0.058), R.choice(["#f3f0e6", "#efece4", "#c9554a", "#5d7f95", "#2a2a2e"]), "satin", r=0)
        u += 0.0185
    # Middle shelf: decks and books. Bottom: boxes and headphones.
    dj_controller((-3.18, 2.92, 0.36))
    book_row((-2.80, 2.95, 0.36), 0.36, 0.235, 0.17, ["#d6b13f", "#c14a3b", "#27324a", "#e9e4d6", "#50745f", "#d98a9b", "#1f1f23"])
    box("Storage box", (-3.34, 2.93, 0.18), (0.42, 0.29, 0.20), "#1e1f22", "matte", r=0.008)
    box("Box note", (-3.34, 2.7845, 0.19), (0.16, 0.002, 0.07), "#efece4", "matte", r=0)
    box("Second box", (-2.92, 2.93, 0.15), (0.30, 0.28, 0.14), "#26272b", "matte", r=0.008)
    book((-2.60, 2.93, 0.08), (0.24, 0.19, 0.03), "#e5e0d3", 4)
    book((-2.60, 2.93, 0.11), (0.22, 0.17, 0.026), "#c96f7f", -5)
    book((-2.61, 2.93, 0.136), (0.21, 0.16, 0.022), "#3f5f86", 8)


def dj_controller(c):
    with place(c, density=2.5):
        box("DJ deck", (0, 0, 0.022), (0.56, 0.27, 0.042), "#1c1c20", "satin", r=0.006)
        for s in (-1, 1):
            cyl("Jog wheel", (s * 0.175, 0.01, 0.05), 0.075, 0.016, "#3b3c42", "satin", n=32)
            cyl("Jog top", (s * 0.175, 0.01, 0.0595), 0.058, 0.004, "#1f2024", "gloss", n=32, bev=0)
            for i in range(4):
                box("Pad", (s * 0.175 - 0.054 + i * 0.036, -0.105, 0.045), (0.026, 0.02, 0.005),
                    ["#e4462a", "#3f8fc9", "#d9b13a", "#57a673"][i], "satin", r=0.002)
        for i in range(3):
            for j in range(4):
                cyl("Knob", (-0.045 + i * 0.045, 0.10 - j * 0.036, 0.052), 0.009, 0.018, "#c4c4c8", "satin", n=10, bev=0.001)
        box("Crossfader", (0.01, -0.105, 0.05), (0.012, 0.022, 0.016), "#e8e6e0", "satin", r=0.002)


def dining():
    with place((-3.62, 1.36, 0), rz=-3):
        def top(z, k):
            pts, hw, hd, r = [], 0.70 * k, 0.41 * k, 0.07
            for q, (sx, sy) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))):
                for i in range(7):
                    an = math.pi / 2 * (q + i / 6)
                    pts.append((sx * (hw - r) + r * math.cos(an), sy * (hd - r) + r * math.sin(an), z))
            return pts
        bm = bmesh.new()
        rings = [[bm.verts.new(p) for p in top(z, k)] for z, k in ((0.715, 0.975), (0.722, 0.995), (0.738, 1.0), (0.744, 0.992))]
        for a, b in zip(rings, rings[1:]):
            for i in range(len(a)):
                j = (i + 1) % len(a)
                bm.faces.new((a[i], a[j], b[j], b[i]))
        bm.faces.new(rings[-1]); bm.faces.new(rings[0][::-1])
        wood(finish(bm, "Dining top", W_(), "#1b1a1c", smooth=True, density=3, sharp=50), 1.0, True)
        for sx in (-1, 1):
            for sy in (-1, 1):
                def leg(u, v):
                    a = 2 * math.pi * u + math.pi / 4
                    half = 0.032 - 0.014 * v
                    k = 1 / max(abs(math.cos(a)), abs(math.sin(a)))
                    return (sx * (0.545 + 0.085 * v) + half * k * math.cos(a) * 1.25, sy * (0.285 + 0.075 * v) + half * k * math.sin(a) * 0.7, 0.715 * (1 - v))
                grid("Dining leg", leg, 8, 2, "#242326", "satin")
        box("Dining apron", (0, 0, 0.69), (1.0, 0.52, 0.045), "#1a191b", "satin", r=0.004)
        # On the table
        with place((-0.05, -0.20, 0.744), rz=6, density=3):
            wood(box("Clipboard", (0, 0, 0.003), (0.235, 0.33, 0.005), "#a07447", W_(), r=0.002), 1.5)
            picture("cv sheet", "cv", (0, -0.008, 0.0066), 0.208, 0.294, "+z")
            box("Clip", (0, 0.148, 0.011), (0.10, 0.03, 0.012), "#c9c9cc", "metal", r=0.004)
        tube("Pen", [(0.145, -0.26, 0.749), (0.175, -0.13, 0.749)], 0.0045, "#2b4fa3", "gloss", n=8)
        with place((0.42, -0.20, 0.744), rz=-17, density=2):
            box("Magazine", (0, 0, 0.003), (0.215, 0.285, 0.006), "#e9e6de", "satin", r=0)
            picture("Magazine cover", "magazine", (0, 0, 0.0065), 0.213, 0.283, "+z")
        with place((0.40, 0.16, 0.744), rz=9, density=2):
            book((0, 0, 0), (0.215, 0.285, 0.016), "#f1eee4", 0)
            picture("Comic", "comic", (0, 0, 0.0168), 0.213, 0.283, "+z")
            book((0.015, 0.03, 0.016), (0.14, 0.205, 0.03), "#5f8a5a", 7)
            book((0.02, 0.028, 0.046), (0.135, 0.20, 0.026), "#7d8a45", 2)
            with place((0.02, 0.028, 0.0725), rz=2):
                picture("Novel", "novel", (0, 0, 0.0004), 0.133, 0.198, "+z")
            for i in range(3):
                book((-0.19, 0.02, i * 0.027), (0.135, 0.2, 0.026), ["#e8e4da", "#8796a5", "#d8d2c4"][i], -4 + 5 * i)
        water_bottle((-0.34, 0.22, 0.744))
        lathe("Blue tin", [(0, 0), (0.05, 0.002), (0.056, 0.012), (0.056, 0.055), (0.058, 0.06), (0.052, 0.078), (0.012, 0.084), (0.010, 0.096), (0, 0.098)],
              (-0.21, 0.07, 0.744), "#24365f", "gloss", n=28)
        for i in range(12):
            a = 2 * math.pi * i / 12
            ball("Tin dot", (-0.21 + 0.0565 * math.cos(a), 0.07 + 0.0565 * math.sin(a), 0.744 + 0.034), 0.006, "#e9e8e0", "gloss", sub=1, density=0.3)
        lathe("Glass dish", [(0, 0), (0.05, 0), (0.066, 0.02), (0.063, 0.021), (0.046, 0.006), (0, 0.006)], (0.10, 0.25, 0.744), "#b9c0c2", "gloss", n=20)
        for i in range(9):
            a = i * 2.4
            r = 0.014 * math.sqrt(i)
            ball("Sweet", (0.10 + r * math.cos(a), 0.25 + r * math.sin(a), 0.758), 0.0105, R.choice(["#efe8da", "#c9a24d", "#b5493a", "#e7ded0"]), "gloss", sub=1, density=0.3)
        lathe("Espresso cup", [(0, 0), (0.021, 0), (0.03, 0.02), (0.034, 0.05), (0.031, 0.05), (0.026, 0.02), (0, 0.012)], (0.16, 0.02, 0.744), "#f1efe8", "gloss", n=20)
        cyl("Coffee", (0.16, 0.02, 0.782), 0.0295, 0.002, "#3a2113", "gloss", bev=0)
        box("Note", (-0.12, -0.03, 0.7452), (0.07, 0.05, 0.001), "#f5efc8", "matte", r=0, rot=(0, 0, 28))
    for x, y, rz in ((-3.98, 1.92, 176), (-3.27, 1.93, 184), (-3.93, 0.80, 8), (-3.18, 0.72, -14)):
        dining_chair((x, y, 0), rz)


def dining_chair(c, rz):
    """Black shell chair on splayed legs. Faces +Y before rotation."""
    with place(c, rz=rz):
        def shell(u, v):
            # v: 0 front lip, ~0.5 crease, 1 top of the back
            x = (u - 0.5) * 2
            if v < 0.5:
                t = v / 0.5
                y, z = 0.21 - 0.38 * t, 0.452 + 0.012 * (1 - t) ** 3 - 0.018 * math.sin(t * math.pi)
                w = 0.225 + 0.012 * math.sin(t * math.pi)
                cup = 0.03 * abs(x) ** 3 * (0.3 + t)
                return (x * w, y, z + cup)
            t = 1 - (1 - (v - 0.5) / 0.5) ** 1.7   # more rows where it curves
            # The back rises as one rounded capsule.
            k = min(1.0, max(0.0, (t - 0.45) / 0.55))
            w = (0.205 + 0.018 * math.sin(math.pi * t)) * max(0.16, (1 - k ** 2.6) ** 0.5)
            y = -0.17 - 0.05 * math.sin(min(t * 1.6, 1) * math.pi / 2) - 0.055 * t
            z = 0.452 + 0.46 * t ** 0.95
            return (x * w, y + 0.06 * abs(x * w / 0.223) ** 2.2, z)
        ob = grid("Chair shell", shell, 10, 22, "#4b4a50", F_(), thickness=0.022)
        box_uv(ob, 3)
        for sx in (-1, 1):
            tube("Chair leg", [(sx * 0.11, 0.10, 0.44), (sx * 0.20, 0.20, 0.0)], [0.012, 0.009], "#19191b", n=8)
            tube("Chair leg", [(sx * 0.11, -0.10, 0.44), (sx * 0.20, -0.22, 0.0)], [0.012, 0.009], "#19191b", n=8)
        for sy in (-0.10, 0.10):
            tube("Chair brace", [(-0.11, sy, 0.43), (0.11, sy, 0.43)], 0.009, "#19191b", n=8)


def water_bottle(c):
    lathe("Bottle", [(0, 0), (0.03, 0.0), (0.034, 0.008), (0.034, 0.05), (0.031, 0.058), (0.034, 0.066), (0.034, 0.11), (0.030, 0.125), (0.013, 0.165), (0.012, 0.18)],
          c, "#b7c7cc", "gloss", n=18)
    cyl("Bottle cap", (c[0], c[1], c[2] + 0.187), 0.014, 0.016, "#3b62b5", "satin", n=16)


def tall_shelf():
    """Black steel étagère in the corner, with its lopsided inner frame."""
    x0, x1, y0, y1, H = -5.27, -4.50, 2.74, 3.10, 1.82
    t = 0.02
    for x in (x0, x1):
        for y in (y0, y1):
            bar("Etagere post", (x, y, 0), (x, y, H), t, STEEL)
    def shelf(z, a, b):
        wood(box2("Etagere board", (a, y0, z - 0.012), (b, y1, z), WALNUT, W_(), r=0.001, density=2.5), 1.0, True)
        for y in (y0, y1):
            bar("Etagere rail", (a, y, z - 0.012), (b, y, z - 0.012), t, STEEL)
        for x in (a, b):
            bar("Etagere rail", (x, y0, z - 0.012), (x, y1, z - 0.012), t, STEEL)
    mid = -4.72
    for z, a, b in ((H, x0, x1), (1.46, x0, mid), (1.08, x0, mid), (0.70, x0, x1), (0.36, x0, x1), (0.07, x0, x1)):
        shelf(z, a, b)
    for y in (y0, y1):
        bar("Etagere post", (mid, y, 1.08), (mid, y, 1.46), t, STEEL)
        bar("Etagere post", (-4.98, y, 1.46), (-4.98, y, H), t, STEEL)
    # Top: the little lit terrarium with two heroes on the roof, and a pumpkin
    with place((-5.08, 2.90, 1.46), rz=6, density=3):
        box("Tank base", (0, 0, 0.012), (0.27, 0.11, 0.022), "#1b1c1f", "satin", r=0.004)
        box("Tank roof", (0, 0, 0.106), (0.27, 0.11, 0.02), "#6fa044", "satin", r=0.006)
        box("tank glow", (0, 0, 0.06), (0.255, 0.095, 0.072), "#e8f2d6", "satin", r=0, tag="glow_tank")
        for x in (-0.13, 0.13):
            box("Tank pillar", (x, 0, 0.06), (0.014, 0.108, 0.09), "#dfe3dc", "satin", r=0.002)
        for x, a_, b_ in ((0.02, "#2e4da0", "#c23a31"), (0.07, "#2e6fc0", "#d9b13a")):
            box("Hero legs", (x, 0, 0.125), (0.013, 0.009, 0.02), b_, "satin", r=0.002)
            box("Hero body", (x, 0, 0.143), (0.016, 0.01, 0.018), a_, "satin", r=0.002)
            ball("Hero head", (x, 0, 0.159), 0.0075, "#e6b48f", sub=1)
            box("Hero cape", (x, 0.008, 0.138), (0.018, 0.002, 0.03), "#c23a31", "satin", r=0, rot=(-12, 0, 0))
        cyl("Mini trunk", (-0.07, 0, 0.127), 0.003, 0.024, "#6b4a2e", n=6)
        ball("Mini tree", (-0.07, 0, 0.147), 0.017, "#5f9a45", squash=(1, 1, 0.8), sub=1)
    with place((-4.83, 2.86, 1.46), density=3):
        def pk(u, v):
            a, b = u * 2 * math.pi, v * math.pi
            r = 0.038 * (1 + 0.07 * abs(math.cos(a * 4)))
            return (r * math.cos(a) * math.sin(b), r * math.sin(a) * math.sin(b), 0.032 - 0.032 * math.cos(b))
        grid("glow_pumpkin", pk, 32, 10, "#e47a22", "satin", tag="glow_pumpkin")
        cyl("Pumpkin stalk", (0, 0, 0.068), 0.005, 0.014, "#5d6b34", n=8)
        for x in (-0.014, 0.014):
            box("Pumpkin eye", (x, -0.0365, 0.041), (0.010, 0.004, 0.009), "#2a1305", "matte", r=0, rot=(0, 45, 0))
        box("Pumpkin grin", (0, -0.0385, 0.024), (0.032, 0.004, 0.007), "#2a1305", "matte", r=0)
    # Second: the big cup and a cassette player
    with place((-5.10, 2.91, 1.08), density=2.5):
        lathe("Big cup", [(0, 0), (0.036, 0), (0.038, 0.006), (0.038, 0.095), (0.048, 0.115), (0.050, 0.245), (0.046, 0.25), (0, 0.252)], color="#1d1e22", material="satin", n=24)
        lathe("Big cup ring", [(0.0505, 0.205), (0.0512, 0.208), (0.0505, 0.211), (0.049, 0.208)], color="#567aa0", material="gloss", n=24, closed=True)
        tube("Big cup handle", [(0.046, 0, 0.225), (0.082, 0, 0.222), (0.092, 0, 0.20), (0.090, 0, 0.125), (0.078, 0, 0.108), (0.044, 0, 0.112)], 0.009, "#1d1e22")
        with place((0.24, -0.02, 0), rz=-20):
            box("Walkman", (0, 0, 0.058), (0.086, 0.03, 0.115), "#212226", "satin", r=0.004)
            box("Walkman window", (0, -0.0155, 0.068), (0.062, 0.002, 0.045), "#0e0e10", "gloss", r=0.001)
            box("Walkman line", (0, -0.0156, 0.024), (0.05, 0.001, 0.004), "#c9c6bd", "satin", r=0)
    # Third: wooden figure, tiny print, the bear. The monkey hangs off the side.
    with place((-4.70, 2.90, 0.70), density=2.5):
        mannequin()
    with place((-4.60, 3.04, 0.70), rx=-8):
        for s_ in (-1, 1):
            box("Small frame", (s_ * 0.082, 0.01, 0.12), (0.016, 0.022, 0.25), "#d4b483", "satin", r=0.002)
            box("Small frame", (0, 0.01, 0.12 + s_ * 0.117), (0.16, 0.022, 0.016), "#d4b483", "satin", r=0.002)
        for x, z, rz, key in ((-0.030, 0.165, 8, "windmills"), (0.034, 0.115, -14, "mountain"), (-0.026, 0.062, 5, "windmills")):
            with place((x, 0.004, z), ry=rz):
                box("Frame print", (0, 0.001, 0), (0.066, 0.001, 0.050), "#f4f1e8", "satin", r=0)
                picture("Small print", key, (0, 0, 0), 0.058, 0.040, "-y")
                box("Frame peg", (0, -0.002, 0.027), (0.006, 0.006, 0.018), "#b98d55", "satin", r=0.001)
    for x, y, rz, col, eye in ((-4.875, 2.80, 25, "#1a1a1d", "#e9d24a"), (-4.60, 2.795, -20, "#f1efe8", "#2a2a2e")):
        with place((x, y, 0.70), rz=rz, density=2):
            ball("Cat body", (0, 0, 0.014), 0.012, col, "satin", squash=(0.8, 1.2, 1.1), sub=1)
            ball("Cat head", (0, -0.008, 0.031), 0.009, col, "satin", sub=1)
            for k in (-1, 1):
                box("Cat ear", (k * 0.005, -0.007, 0.040), (0.005, 0.003, 0.006), col, "satin", r=0, rot=(0, 45, 0))
                ball("Cat eye", (k * 0.0035, -0.016, 0.032), 0.0016, eye, "gloss", sub=1, density=0.3)
            tube("Cat tail", [(0, 0.012, 0.006), (0.006, 0.022, 0.014), (0.002, 0.024, 0.030)], 0.0022, col, "satin", n=5)
    plush((-5.08, 2.90, 0.70), "#7a5232", "#eee3d0", 0.95, 12)
    monkey()
    # Lower: books, a boxed book, baskets
    book_row((-5.24, 2.95, 0.36), 0.30, 0.22, 0.16, ["#c14a3b", "#e9e4d6", "#27324a", "#d6b13f", "#50745f", "#8a4d63"])
    with place((-4.66, 2.865, 0.36), rz=14, density=2.5):
        box("Travel case", (0, 0.03, 0.085), (0.20, 0.075, 0.165), "#f1efe9", "satin", r=0.006)
        picture("Travel case window", "reise", (0, -0.0082, 0.082), 0.165, 0.11, "-y")
        tube("Travel case handle", [(-0.035, 0.03, 0.166), (-0.030, 0.03, 0.186), (0.030, 0.03, 0.186), (0.035, 0.03, 0.166)], 0.004, "#e6e3da", "satin", n=8)
        for x in (-0.055, 0.055):
            box("Travel case catch", (x, -0.009, 0.156), (0.016, 0.004, 0.014), "#a9adb2", "metal", r=0.001)
    box("Basket", (-5.05, 2.92, 0.15), (0.34, 0.28, 0.15), "#b18f5f", F_(), r=0.02)
    box("Basket", (-4.68, 2.92, 0.13), (0.28, 0.26, 0.11), "#8c2f26", "matte", r=0.01)


def mannequin():
    c = "#dcbc8b"
    cyl("Figure base", (0, 0, 0.008), 0.04, 0.016, c)
    tube("Figure rod", [(0, 0.004, 0.01), (0, 0.004, 0.13)], 0.003, "#aaaaaa", "metal", n=6)
    for a, b, r in (((0.012, 0, 0.13), (0.03, -0.01, 0.075)), ((0.03, -0.01, 0.075), (0.022, 0.004, 0.02)),
                    ((-0.012, 0, 0.13), (-0.03, 0.0, 0.08)), ((-0.03, 0.0, 0.08), (-0.052, 0.02, 0.035)),
                    ((0.026, 0, 0.205), (0.066, 0, 0.225)), ((0.066, 0, 0.225), (0.085, -0.01, 0.275)),
                    ((-0.026, 0, 0.205), (-0.062, 0, 0.18)), ((-0.062, 0, 0.18), (-0.092, -0.01, 0.215))) and [
                    (p, q, 0.0085) for p, q in (((0.012, 0, 0.13), (0.03, -0.01, 0.075)), ((0.03, -0.01, 0.075), (0.022, 0.004, 0.02)),
                    ((-0.012, 0, 0.13), (-0.03, 0.0, 0.08)), ((-0.03, 0.0, 0.08), (-0.052, 0.02, 0.035)),
                    ((0.026, 0, 0.205), (0.066, 0, 0.225)), ((0.066, 0, 0.225), (0.085, -0.01, 0.275)),
                    ((-0.026, 0, 0.205), (-0.062, 0, 0.18)), ((-0.062, 0, 0.18), (-0.092, -0.01, 0.215)))]:
        P, Q = Vector(a), Vector(b)
        tube("Figure limb", [P, P.lerp(Q, 0.5), Q], [r * 0.7, r, r * 0.65], c, n=8)
        ball("Figure joint", b, r * 0.8, c, sub=1)
    ball("Figure hips", (0, 0, 0.137), 0.02, c, squash=(1, 0.7, 0.8))
    ball("Figure chest", (0, 0, 0.187), 0.029, c, squash=(1, 0.68, 1.1))
    ball("Figure head", (0, 0, 0.247), 0.019, c, squash=(0.85, 0.9, 1.25))


def plush(c, fur, face, s, rz):
    with place(c, rz=rz, scale=s, density=1.5):
        ball("Bear body", (0, 0, 0.075), 0.07, fur, "matte", squash=(1, 0.85, 1.1))
        ball("Bear belly", (0, -0.022, 0.074), 0.053, "#eee3d0", "matte", squash=(0.92, 0.80, 1.1))
        ball("Bear head", (0, -0.01, 0.185), 0.058, fur, "matte")
        ball("Bear muzzle", (0, -0.058, 0.172), 0.026, face, "matte")
        ball("Bear nose", (0, -0.083, 0.179), 0.007, "#1c1410", "gloss", sub=1)
        for x in (-1, 1):
            ball("Bear ear", (x * 0.044, 0, 0.236), 0.021, fur, "matte")
            ball("Bear eye", (x * 0.02, -0.057, 0.197), 0.0055, "#120d0a", "gloss", sub=1)
            ball("Bear paw", (x * 0.066, -0.035, 0.10), 0.026, fur, "matte", squash=(0.8, 0.9, 1.6))
            ball("Bear foot", (x * 0.045, -0.075, 0.026), 0.03, fur, "matte", squash=(0.9, 1.4, 0.9))


def monkey():
    fur, face = "#6e4630", "#dcb893"
    bar("Etagere post", (-4.98, 2.74, 0.70), (-4.98, 2.74, 1.08), 0.02, STEEL)
    with place(density=1.8, tag="object_monkey"):
        ball("Monkey body", (-5.035, 2.655, 0.63), 0.075, fur, "matte", squash=(1.35, 0.85, 0.95))
        ball("Monkey head", (-5.150, 2.625, 0.545), 0.066, fur, "matte")
        ball("Monkey face", (-5.140, 2.578, 0.535), 0.042, face, "matte", squash=(1.05, 0.6, 0.95))
        for x, z in ((-5.172, 0.560), (-5.152, 0.578)):
            ball("Monkey eye white", (x, 2.563, z), 0.0125, "#f6f2e6", "gloss", sub=1)
            ball("Monkey eye", (x + 0.002, 2.5525, z), 0.0075, "#120d0a", "gloss", sub=1)
        ball("Monkey ear", (-5.135, 2.62, 0.612), 0.020, face, "matte", squash=(1, 0.5, 0.7))
        tube("Monkey arm", bezier((-5.09, 2.635, 0.60), (-5.07, 2.61, 0.50), (-5.06, 2.62, 0.40), (-5.03, 2.63, 0.25)), 0.022, fur, "matte", n=10)
        ball("Monkey hand", (-5.028, 2.63, 0.235), 0.025, face, "matte", squash=(0.8, 0.8, 1.3))
        for d in (-1, 1):
            tube("Monkey leg", bezier((-4.99, 2.655 + 0.02 * d, 0.60), (-4.88, 2.60, 0.58), (-4.88, 2.62, 0.70), (-4.965 + 0.012 * d, 2.70, 0.775 + 0.012 * d)), 0.025, fur, "matte", n=10)
            ball("Monkey foot", (-4.975 + 0.012 * d, 2.712, 0.80 + 0.012 * d), 0.024, face, "matte", squash=(0.8, 0.8, 1.4))


def advent_bags():
    """The advent calendar that ended up on the floor: torn bags, clipped tags."""
    x, y, w, h = A["rects"]["advent"]
    s = A["size"]
    # x, y, turn, height, which number, lying down
    spots_ = [(-4.82, 2.30, 14, 0.20, 5, 0), (-4.52, 2.46, -22, 0.18, 2, 0), (-4.98, 2.52, 30, 0.17, 0, 0),
              (-4.40, 2.12, 58, 0.19, 1, 1), (-4.68, 1.98, -34, 0.19, 3, 1), (-4.30, 2.42, 8, 0.16, 4, 0)]
    for i, (px, py, rz, hh, k, flat) in enumerate(spots_):
        with place((px, py, 0.041 if flat else 0), rz=rz, rx=-88 if flat else 0, density=1.6):
            col = ["#b48a5a", "#a97f50", "#bd9565", "#b48a5a", "#ad8455", "#b08656"][i]
            def bag(u, v):
                a = 2 * math.pi * u + math.pi / 4
                q = 1 / max(abs(math.cos(a)), abs(math.sin(a)))
                slump = 1 + 0.10 * math.sin(v * 5 + i) * v
                ragged = 0.012 * math.sin(a * 7 + i * 2) * (v > 0.99)
                return (0.060 * q * math.cos(a) * slump * 0.98, 0.040 * q * math.sin(a) * (slump - 0.35 * v * (i % 2)), hh * v + ragged)
            grid("Advent bag", bag, 16, 5, col, "matte", thickness=0.0015)
            box("Advent bottom", (0, 0, 0.002), (0.112, 0.074, 0.003), col, "matte", r=0)
            cx, cy = x + (k % 3) * w / 3, y + (k // 3) * h / 2
            uv = ((cx / s, 1 - (cy + h / 2) / s), ((cx + w / 3) / s, 1 - cy / s))
            quad("Advent number", (0.006, -0.0475, hh * 0.60), 0.060, 0.060, tex_material("atlas", TEX + "atlas.png", 0.55), normal="-y", uv=uv)
            box("Advent clip", (0.006, -0.050, hh * 0.60 + 0.034), (0.008, 0.008, 0.026), "#c39a62", "satin", r=0.001)
    with place((-4.62, 2.24, 0), rz=-16, rx=-14, density=2):
        box("Christmas card", (0, 0.004, 0.105), (0.158, 0.005, 0.208), "#1c1a24", "satin", r=0.001)
        picture("Christmas picture", "xmas", (0, 0.0008, 0.105), 0.150, 0.200, "-y")
        box("Christmas card back", (0, 0.055, 0.10), (0.158, 0.004, 0.205), "#1c1a24", "satin", r=0.001, rot=(-26, 0, 0))
    box("Red box", (-4.92, 2.10, 0.075), (0.045, 0.13, 0.15), "#a8323a", "satin", r=0.003, rot=(0, 9, 34))


def medals():
    """Race medals: three on the window sill, a bunch on the curtain rod."""
    def disc(c, r, col, rot, name="Medal"):
        cyl(name, c, r, 0.005, col, "metal", n=28, rot=rot, bev=0.0015, density=4)
        lathe(name + " rim", [(r * 0.80, 0.0025), (r * 0.83, 0.0042), (r * 0.97, 0.0042), (r, 0.0025), (r, 0), (r * 0.8, 0)], c, col, "metal", 28, rot, closed=True, density=2)
    def ribbon(pts, w, cols, side):
        S_ = Vector(side)
        k = len(cols)
        for i, col in enumerate(cols):
            o0, o1 = (i / k - 0.5) * w, ((i + 1) / k - 0.5) * w
            P = [Vector(p) for p in pts]
            grid("Ribbon", lambda u, v: P[min(int(round(u * (len(P) - 1))), len(P) - 1)] + S_ * (o0 + (o1 - o0) * v),
                 len(P) - 1, 1, col, F_(), thickness=0.0012, density=2)
    z = 0.863
    lathe("White jug", [(0, 0), (0.03, 0), (0.036, 0.02), (0.03, 0.07), (0.036, 0.10), (0.033, 0.10), (0.027, 0.07), (0, 0.02)], (-5.285, 2.58, 0.690), "#f1eee6", "gloss", n=20)
    disc((-5.36, 2.62, z), 0.036, "#a9a59a", (0, 0, 0), "Medal silver")
    ribbon(bezier((-5.36, 2.585, z + 0.002), (-5.34, 2.50, z + 0.07), (-5.33, 2.42, z + 0.05), (-5.37, 2.33, z + 0.002)), 0.032, ["#1f4fa8", "#2a62c4", "#1f4fa8"], (1, 0, 0))
    disc((-5.325, 2.47, z), 0.031, "#c9a552", (0, 0, 0), "Medal gold")
    ribbon(bezier((-5.325, 2.44, z + 0.002), (-5.31, 2.34, z + 0.03), (-5.35, 2.25, z + 0.015), (-5.33, 2.12, z + 0.002)), 0.028, ["#d9b13a", "#c23a31", "#efece4", "#26345e"], (1, 0, 0))
    disc((-5.375, 2.30, z), 0.030, "#b5773f", (0, 0, 0), "Medal bronze")
    x, y = -5.255, 3.00
    hang = ((0.0, ["#1d2b57", "#27396f", "#1d2b57"], "#a58a4a", 0.036, 1.950), (0.020, ["#26345e", "#1d2b57"], "#b5773f", 0.034, 1.945),
            (0.040, ["#e07a35", "#d99a5c", "#4f9a92"], "#b9bcbf", 0.042, 1.905))
    for i, (dy, col, m, r_, zz) in enumerate(hang):
        ribbon([(x - 0.012, y + dy, 2.41), (x, y + dy, 2.422), (x + 0.012, y + dy, 2.41), (x + 0.013, y + dy, 2.2), (x + 0.012 + 0.004 * i, y + dy, zz + r_)], 0.026, col, (0, 1, 0))
        face = (0, 90, -30)
        disc((x + 0.034 - 0.009 * i, y + dy, zz), r_, m, face, "Medal rod")
        n_ = Vector((math.cos(math.radians(30)), -math.sin(math.radians(30)), 0))
        up, side = Vector((0, 0, 1)), Vector((math.sin(math.radians(30)), math.cos(math.radians(30)), 0))
        at = Vector((x + 0.034 - 0.009 * i, y + dy, zz)) + n_ * 0.004
        if i == 2:   # an orange curl along the lower rim
            tube("Medal curl", [at + side * (r_ * 0.55 * math.cos(q)) + up * (r_ * 0.55 * math.sin(q)) for q in [math.pi * (1.15 + 0.09 * j) for j in range(9)]], 0.0028, "#e07a35", "satin", n=5)
        else:        # a mountain ridge
            tube("Medal ridge", [at + side * (r_ * a) + up * (r_ * b) for a, b in ((-0.6, -0.15), (-0.25, 0.28), (-0.02, 0.02), (0.22, 0.38), (0.6, -0.15))], 0.0016, "#d9c48a" if i == 0 else "#d8996a", "metal", n=5)


def arc_lamp():
    """The grandmother lamp: brass pole, fringed cream shade."""
    with place((-5.13, 1.79, 0), density=2):
        lathe("Arc foot", [(0, 0), (0.15, 0), (0.155, 0.012), (0.13, 0.028), (0.05, 0.036), (0.026, 0.06), (0.018, 0.08), (0, 0.08)], color=BRASS, material="metal", n=32)
        lathe("Arc pole", [(0.014, 0.07), (0.014, 0.40), (0.022, 0.42), (0.024, 0.45), (0.016, 0.48), (0.018, 0.52), (0.018, 0.92), (0.026, 0.95), (0.026, 0.98), (0.012, 1.01), (0.010, 1.40), (0.0, 1.40)],
              color="#8a6238", material="satin", n=16)
        tube("Arc bow", bezier((0, 0, 1.38), (0, 0, 1.80), (0.27, -0.08, 1.86), (0.29, -0.085, 1.60)), 0.0075, BRASS, "metal", n=10)
        with place((0.29, -0.085, 1.40)):
            n = 48
            def sh(u, v):
                a = u * 2 * math.pi
                f = 1 + 0.012 * abs(math.cos(a * 4))
                r = (0.215 - 0.075 * v ** 0.8) * f
                return (r * math.cos(a), r * math.sin(a), -0.10 + 0.24 * v)
            grid("shade_arc", sh, n, 6, "#f3e6c8", "satin", tag="shade_arc", density=1)
            for zz, rr, hh in ((-0.10, 0.2185, 0.016), (0.137, 0.1455, 0.012)):
                lathe("Shade trim", [(rr - 0.002, zz), (rr + 0.003, zz), (rr + 0.003, zz + hh), (rr - 0.002, zz + hh)], color="#6d4326", material="matte", n=n, closed=True, density=0.7)
            for i in range(8):
                a = 2 * math.pi * i / 8
                tube("Shade rib", [sh(i / 8, v / 4) for v in range(5)], 0.0022, "#9a7044", n=4, density=0.3)
            bm = bmesh.new()
            for i in range(120):   # fringe
                a, b = 2 * math.pi * i / 120, 2 * math.pi * (i + 0.62) / 120
                r = 0.2175
                l_ = 0.034 + 0.004 * math.sin(i * 2.1)
                vs = [bm.verts.new((r * math.cos(t), r * math.sin(t), z_)) for t, z_ in ((a, -0.10), (b, -0.10), (b, -0.10 - l_), (a, -0.10 - l_))]
                bm.faces.new(vs)
            finish(bm, "fringe_arc", "matte", "#d3b483", tag="shade_arc", density=0.5)
        ball("bulb arc", (0.29, -0.085, 1.42), 0.03, "#fff0d6", tag="bulb_arc")


def plants():
    def pot(c, r, h, col, material="satin", soil=True):
        lathe("Pot", [(0, 0), (r * 0.72, 0), (r * 0.78, 0.01), (r, h), (r * 0.93, h), (r * 0.90, h * 0.86), (0, h * 0.86)], c, col, material, n=28)
        if soil:
            cyl("Soil", (c[0], c[1], c[2] + h * 0.87), r * 0.9, 0.006, "#2f2219", "matte", bev=0)
    G1, G2, G3, G4 = srgb("#3f7a3c"), srgb("#4c8c46"), srgb("#2f5f36"), srgb("#5f9a4a")
    # Bird of paradise, up on a rattan stand by the balcony door
    bx, by = -4.90, 1.20
    for rr, z in ((0.15, 0.02), (0.135, 0.20), (0.165, 0.38)):
        tube("Rattan ring", [(bx + rr * math.cos(a * math.pi / 12), by + rr * math.sin(a * math.pi / 12), z) for a in range(24)], 0.008, "#c49a62", closed=True, n=6, density=0.4)
    for i in range(10):
        a = 2 * math.pi * i / 10
        tube("Rattan leg", [(bx + r_ * math.cos(a), by + r_ * math.sin(a), z) for r_, z in ((0.155, 0), (0.135, 0.2), (0.17, 0.39))], 0.0065, "#c49a62", n=6, density=0.4)
    pot((bx, by, 0.24), 0.135, 0.20, "#e9e4d8")
    rng = random.Random(4)
    specs, stems = [], []
    for i in range(13):
        a = i * 2.4 + rng.uniform(-0.3, 0.3)
        out = 0.10 + 0.24 * rng.random()
        h = 0.55 + 0.62 * rng.random()
        ox, oy = math.cos(a) * out, math.sin(a) * out
        ox = max(ox, -0.26)
        base = Vector((bx + 0.03 * math.cos(a), by + 0.03 * math.sin(a), 0.42))
        tip = Vector((bx + ox, by + oy, 0.42 + h))
        stems.append(bezier(base, base + Vector((0, 0, h * 0.5)), tip - Vector((ox * 0.4, oy * 0.4, h * 0.2)), tip, 8))
        d = Vector((ox * 1.6, oy * 1.6, 0.42))
        specs.append(dict(base=tip, direction=d, length=0.34 + 0.12 * rng.random(), width=0.15 + 0.03 * rng.random(),
                          droop=0.9, color=rng.choice((G1, G2)), color2=rng.choice((G2, G4)), seg=7))
    for s in stems:
        tube("Plant stem", s, [0.008 - 0.004 * i / 8 for i in range(9)], "#5b8a48", "leaf", n=6, density=0.4)
    leaves("Strelitzia", specs, density=0.9)
    # Rubber plant in a dark pot
    rx, ry = -4.72, 1.66
    pot((rx, ry, 0), 0.12, 0.21, "#2a2b2e")
    tube("Rubber stem", bezier((rx, ry, 0.18), (rx + 0.02, ry, 0.4), (rx - 0.02, ry + 0.02, 0.65), (rx + 0.01, ry - 0.02, 0.88)), 0.009, "#5a4632", "matte", n=8)
    specs = []
    for i in range(17):
        a, z = i * 2.4, 0.30 + i * 0.036
        specs.append(dict(base=(rx, ry, z), direction=(math.cos(a), math.sin(a), 0.55), length=0.19 - i * 0.002, width=0.092,
                          droop=0.7, color=G3, color2=G1, seg=5, fold=0.12))
    leaves("Rubber plant", specs, density=0.9)
    # Yucca in the pale pot, under the lamp
    yx, yy = -4.80, 2.05
    pot((yx, yy, 0), 0.14, 0.24, "#dcd8cd")
    specs = []
    for (dx, dy, h) in ((-0.03, 0.02, 0.46), (0.045, -0.03, 0.33)):
        cyl("Yucca trunk", (yx + dx, yy + dy, 0.2 + h / 2), 0.021, h, "#8a6b4b", "matte", n=10)
        top = (yx + dx, yy + dy, 0.2 + h)
        for i in range(24):
            a, e = i * 2.4, 1.5 - i * 0.055
            specs.append(dict(base=top, direction=(math.cos(a), math.sin(a), e), length=0.24 + 0.06 * rng.random(), width=0.024,
                              droop=0.95, color=rng.choice((G1, G4)), color2=G2, seg=5, fold=0.3))
    leaves("Yucca", specs, density=0.6)
    # The small one at the front
    sx, sy = -4.50, 1.92
    pot((sx, sy, 0), 0.085, 0.14, "#232427")
    specs = [dict(base=(sx, sy, 0.14), direction=(math.cos(i * 2.4), math.sin(i * 2.4), 1.5 - i * 0.07), length=0.20, width=0.088,
                  droop=1.1, color=G2, color2=G4, seg=5, fold=0.18) for i in range(15)]
    leaves("Small plant", specs, density=0.8)


def window_corner():
    """Paper lamp, folding chairs, dumbbells: the seat by the balcony door."""
    with place((-5.10, -0.42, 0), density=2):
        tube("Paper lamp ring", [(0.10 * math.cos(a * math.pi / 12), 0.10 * math.sin(a * math.pi / 12), 0.008) for a in range(24)], 0.006, BLACK, closed=True, n=6)
        tube("Paper lamp rod", [(0, 0, 0.008), (0, 0, 1.24)], 0.005, BLACK, n=6)
        prof = []
        k = 64
        for i in range(k + 1):
            z = 0.10 + 1.12 * i / k
            prof.append((0.092 - (0.0015 if i % 2 else 0), z))
        lathe("shade_paper", prof, color="#f7f1e4", material="matte", n=28, tag="shade_paper", density=1)
        for a in (0, math.pi * 2 / 3, math.pi * 4 / 3):
            tube("Paper lamp foot", [(0, 0, 0.04), (0.10 * math.cos(a), 0.10 * math.sin(a), 0.008)], 0.004, BLACK, n=6)
    director_chair((-4.78, 0.10, 0), rz=-72)
    director_chair((-4.62, 0.86, 0), rz=-118)
    for (x, y, rz) in ((-4.60, -0.62, 25), (-4.42, -0.74, 60)):
        with place((x, y, 0.045), rz=rz):
            tube("Dumbbell bar", [(-0.11, 0, 0), (0.11, 0, 0)], 0.013, "#8d8f94", "metal")
            for s in (-1, 1):
                cyl("Dumbbell", (s * 0.085, 0, 0), 0.045, 0.065, "#25303a", "matte", n=6, rot=(0, 90, 0), bev=0.008)


def director_chair(c, rz):
    """Folding set chair, aluminium with black canvas. Faces +Y before rotation."""
    al = "#c3c6ca"
    with place(c, rz=rz, density=1.6):
        for s in (-1, 1):
            x = s * 0.26
            tube("Set chair frame", [(x, 0.24, 0.012), (x, 0.24, 0.55), (x, 0.21, 0.61), (x, 0.15, 0.625), (x, -0.13, 0.625), (x, -0.21, 0.61), (x, -0.235, 0.55), (x, -0.24, 0.012)], 0.0125, al, "metal", n=10)
            tube("Set chair back post", [(x, -0.20, 0.61), (x, -0.255, 0.86)], 0.0115, al, "metal", n=10)
            tube("Set chair brace", [(x, 0.22, 0.05), (x, -0.22, 0.42)], 0.009, al, "metal", n=8)
            softbox("Set chair arm", (x, 0.01, 0.642), (0.05, 0.27, 0.03), "#202124", r=0.012, material="matte", cuts=1)
        for y0, y1 in ((0.2, 0.2), (-0.2, -0.2)):
            tube("Set chair cross", [(-0.26, y0, 0.05), (0.26, y1, 0.42)], 0.009, al, "metal", n=8)
            tube("Set chair cross", [(0.26, y0, 0.05), (-0.26, y1, 0.42)], 0.009, al, "metal", n=8)
        ob = grid("Set chair seat", lambda u, v: ((u - 0.5) * 0.52, (v - 0.5) * 0.42, 0.43 - 0.045 * math.sin(u * math.pi) * (0.7 + 0.3 * math.sin(v * math.pi))), 12, 6, "#36383e", F_(), thickness=0.004)
        box_uv(ob, 4)
        back = lambda u, v: ((u - 0.5) * 0.53, -0.232 - 0.02 * v - 0.03 * math.sin(u * math.pi), 0.68 + 0.17 * v)  # noqa: E731
        ob = grid("Set chair back", back, 12, 3, "#33353b", F_(), thickness=0.004)
        box_uv(ob, 4)
        # Logo on both faces of the backrest, following its curve.
        (u0, v0), (u1, v1) = pic("adidas")
        for off, flip in ((0.006, False), (-0.008, True)):
            def fn(u, v, off=off):
                p = back(0.33 + 0.34 * u, 0.15 + 0.7 * v)
                return (p[0], p[1] + off, p[2])
            def uvf(u, v, flip=flip):
                u = u if flip else 1 - u
                return (u0 + (u1 - u0) * u, v0 + (v1 - v0) * v)
            bmname = "Set chair logo"
            ob = grid(bmname, fn, 8, 1, None, tex_material("atlas", TEX + "atlas.png", 0.55), uvfn=uvf)
            if not flip:
                ob.data.flip_normals()


def sofa():
    c, c2 = "#b0a797", "#b9b0a1"
    F = F_()
    def sb(name, *a, **k):
        ob = softbox(name, *a, material=F, **k)
        return box_uv(ob, 2.4)
    x1 = -1.33   # back of the sofa, against the wall
    # Bases
    sb("Sofa base", (x1 - 0.48, -1.72, 0.19), (0.94, 2.72, 0.28), c, r=0.05, density=1.6)
    sb("Chaise base", (x1 - 1.38, -2.62, 0.19), (1.02, 0.92, 0.28), c, r=0.05, density=1.6)
    # Seats
    for y, l in ((-0.92, 0.98), (-1.80, 0.76)):
        sb("Seat", (x1 - 0.55, y, 0.385), (0.80, l, 0.17), c2, r=0.06, sag=0.02, density=2)
    sb("Chaise seat", (x1 - 1.18, -2.60, 0.385), (1.42, 0.86, 0.17), c2, r=0.06, sag=0.02, density=2)
    # Arm at the north end, back along the wall, low back behind the corner
    sb("Sofa arm", (x1 - 0.48, -0.27, 0.33), (0.94, 0.20, 0.52), c, r=0.06, density=1.6)
    sb("Sofa back", (x1 - 0.09, -1.72, 0.44), (0.17, 2.72, 0.54), c, r=0.06, density=1.4)
    sb("Corner back", (x1 - 0.72, -3.03, 0.44), (1.30, 0.16, 0.54), c, r=0.06, density=1.4)
    # Loose back cushions, each a little different
    for y, l, t in ((-0.72, 0.72, 13), (-1.45, 0.72, 16), (-2.18, 0.70, 12)):
        ob = cushion("Back cushion", (x1 - 0.29, y, 0.62), (0.46, l, 0.24), c2, rot=(0, 90 - t, 0), puff=0.62, material=F, n=12, wrinkle=0.005, density=1.8)
        box_uv(ob, 2.4)
    for x, l in ((x1 - 0.62, 0.62),):
        ob = cushion("Back cushion", (x, -2.86, 0.61), (l, 0.44, 0.22), c2, rot=(76, 0, 0), puff=0.62, material=F, n=12, wrinkle=0.005, density=1.8)
        box_uv(ob, 2.4)
    for sx, sy in ((-0.12, -0.3), (-0.86, -0.3), (-1.80, -2.25), (-1.80, -3.0), (-0.12, -3.0)):
        cyl("Sofa foot", (x1 + sx, sy, 0.028), 0.02, 0.056, BLACK, n=12)
    # Throw pillows
    for nm, p, s, col, rot in (("Yellow pillow", (x1 - 0.42, -2.42, 0.63), (0.42, 0.42, 0.15), "#e0b51f", (62, 0, 62)),
                               ("Grey pillow", (x1 - 0.86, -2.74, 0.60), (0.36, 0.30, 0.13), "#958b7c", (66, 0, 14)),
                               ("Floral pillow", (x1 - 0.52, -0.46, 0.56), (0.46, 0.44, 0.14), None, (12, 8, 24))):
        if col:
            box_uv(cushion(nm, p, s, col, rot=rot, material=F, wrinkle=0.004, density=2), 3)
        else:
            ob = cushion(nm, p, s, "#ffffff", rot=rot, material=tex_material("atlas", TEX + "atlas.png", 0.55), wrinkle=0.006, n=18, density=2)
            (u0, v0), (u1, v1) = pic("floral")
            layer = ob.data.uv_layers.get("UVMap") or ob.data.uv_layers.new(name="UVMap")
            co = [v.co for v in ob.data.vertices]
            lo, hi = [min(c[i] for c in co) for i in (0, 1)], [max(c[i] for c in co) for i in (0, 1)]
            for loop in ob.data.loops:
                q = co[loop.vertex_index]
                layer.data[loop.index].uv = (u0 + (u1 - u0) * (q.x - lo[0]) / (hi[0] - lo[0]), v0 + (v1 - v0) * (q.y - lo[1]) / (hi[1] - lo[1]))
    # Navy throw folded on the end of the chaise
    for i in range(3):
        box_uv(softbox("Navy throw", (x1 - 1.60, -2.66, 0.492 + 0.036 * i), (0.36 - 0.012 * i, 0.52, 0.040), "#20294a", r=0.018, sag=0.0, rot=(0, 0, 6 - 3 * i), material=F), 3)
    for i in range(26):
        a = -2.90 + 0.0195 * i
        tube("Throw fringe", [(x1 - 1.775, a, 0.505), (x1 - 1.805, a + 0.004 * math.sin(i * 2.3), 0.488), (x1 - 1.823, a + 0.007 * math.sin(i * 1.7), 0.455)], 0.0036, "#1a2242", "matte", n=4, density=0.6)
    box("White carton", (-3.27, -2.93, 0.115), (0.20, 0.17, 0.23), "#e9e5dc", "matte", r=0.003, rot=(0, 0, -6))
    box("Remote", (x1 - 0.72, -1.20, 0.484), (0.045, 0.17, 0.016), "#17181b", "satin", r=0.004, rot=(0, 0, 35))
    tray_table((-2.62, -1.62, 0))
    rug()


def tray_table(c):
    with place(c, density=2):
        lathe("Tray", [(0, 0.525), (0.215, 0.525), (0.225, 0.53), (0.228, 0.562), (0.222, 0.562), (0.217, 0.536), (0, 0.533)], color="#1d1e21", material="satin", n=40)
        for i in range(4):
            a = math.pi / 4 + math.pi / 2 * i
            x, y = 0.19 * math.cos(a), 0.19 * math.sin(a)
            tube("Tray leg", [(x, y, 0), (x, y, 0.525)], 0.0065, "#1d1e21", n=8)
        for s in (0, 1):
            a = math.pi / 4 + math.pi / 2 * s
            tube("Tray brace", [(0.19 * math.cos(a), 0.19 * math.sin(a), 0.04), (-0.19 * math.cos(a), -0.19 * math.sin(a), 0.44)], 0.005, "#1d1e21", n=6)
        lathe("Water glass", [(0, 0.534), (0.028, 0.534), (0.034, 0.64), (0.032, 0.64), (0.026, 0.54), (0, 0.54)], (0.07, 0.05, 0), "#c9d3d4", "gloss", n=20)


def rug():
    """Teal by the sofa, running to lime at the desk end, like watercolour."""
    x0, x1, y0, y1 = -4.32, -2.30, -2.12, 0.62
    stops = [(0.0, "#2c5f6e"), (0.28, "#437a7c"), (0.52, "#7c9a62"), (0.75, "#a9b23c"), (1.0, "#b9bf33")]
    rng = random.Random(9)
    cells = {}

    def cloud(x, y):
        """Smooth value noise, -1..1."""
        i, j = math.floor(x), math.floor(y)
        f, g = x - i, y - j
        f, g = f * f * (3 - 2 * f), g * g * (3 - 2 * g)
        c = [cells.setdefault((i + p, j + q), rng.uniform(-1, 1)) for q in (0, 1) for p in (0, 1)]
        return (c[0] * (1 - f) + c[1] * f) * (1 - g) + (c[2] * (1 - f) + c[3] * f) * g

    def colfn(u, v):
        x, y = u * 2, v * 2.7
        n = 0.5 * cloud(x * 1.6, y * 1.6) + 0.5 * cloud(x * 5 + 40, y * 5) + 0.45 * cloud(x * 13 + 90, y * 13)
        t = min(1, max(0, v + 0.13 * n))
        for (t0, a), (t1, b) in zip(stops, stops[1:]):
            if t <= t1:
                k = (t - t0) / (t1 - t0)
                p, q = srgb(a), srgb(b)
                m = 1 + 0.26 * n
                return tuple(min(1, (p[i] + (q[i] - p[i]) * k) * m) for i in range(3)) + (1,)
        return srgb(stops[-1][1])
    F = F_()
    with place(((x0 + x1) / 2, (y0 + y1) / 2, 0), rz=-3):
        w, l = x1 - x0, y1 - y0
        ob = grid("Rug", lambda u, v: ((u - 0.5) * w, (v - 0.5) * l, 0.017 + 0.0018 * math.sin(u * 40) * math.sin(v * 47)), 60, 78, None, F, colfn=colfn, density=2.2, face=(0, 0, 1))
        box_uv(ob, 1.7)
        for a, b in (((-w / 2, -l / 2), (w / 2, -l / 2 + 0.012)), ((-w / 2, l / 2 - 0.012), (w / 2, l / 2)),
                     ((-w / 2, -l / 2), (-w / 2 + 0.012, l / 2)), ((w / 2 - 0.012, -l / 2), (w / 2, l / 2))):
            my = (a[1] + b[1]) / 2 / l + 0.5
            box2("Rug edge", (*a, 0), (*b, 0.016), "#36656c" if my < 0.3 else ("#a9b23c" if my > 0.8 else "#7c9a62"), "matte", r=0.003, density=0.8)


def tv_corner():
    with place((-4.86, -2.18, 0), rz=83, density=1.5):
        # Local: width along x, screen faces -y (towards the sofa)
        box("TV unit", (0, 0, 0.32), (1.20, 0.40, 0.36), "#77787a", "satin", r=0.008)
        box("TV unit top", (0, 0, 0.505), (1.22, 0.42, 0.018), "#3c3d40", "satin", r=0.004)
        for x in (-0.395, 0.395):
            box("TV unit door", (x, -0.203, 0.32), (0.385, 0.012, 0.33), "#8b8c8e", "satin", r=0.004)
        box("TV unit bay", (0, -0.196, 0.32), (0.38, 0.012, 0.33), "#1a1b1d", "matte", r=0)
        box("TV unit shelf", (0, -0.203, 0.32), (0.38, 0.01, 0.012), "#4a4b4e", "satin", r=0)
        box("Console", (0.02, -0.206, 0.355), (0.28, 0.012, 0.05), "#26272a", "gloss", r=0.004)
        for sx in (-0.52, 0.52):
            for sy in (-0.15, 0.15):
                tube("TV unit leg", [(sx, sy, 0.14), (sx * 1.04, sy * 1.1, 0)], [0.016, 0.01], BLACK, n=8)
        box("TV", (0, 0.02, 0.92), (1.12, 0.035, 0.65), "#141416", "satin", r=0.006)
        quad("TV panel", (0, 0.0018, 0.925), 1.095, 0.617, "gloss", normal="-y", color="#0b0c0f")
        # The meme that has always been on this TV, pillarboxed.
        picture("screen_tv", "meme", (0, 0.0008, 0.925), 0.925, 0.617, "-y", tag="screen")
        for sx in (-0.36, 0.36):
            tube("TV foot", [(sx, 0.02, 0.60), (sx, -0.10, 0.517)], 0.008, BLACK, n=6)
            tube("TV foot", [(sx, 0.02, 0.60), (sx, 0.13, 0.517)], 0.008, BLACK, n=6)
        lathe("Cup", [(0, 0), (0.028, 0), (0.035, 0.08), (0.032, 0.08), (0.026, 0.008), (0, 0.008)], (0.50, -0.1, 0.514), "#e4dfd4", "gloss", n=16)
    box("Subwoofer", (-4.58, -1.40, 0.10), (0.22, 0.26, 0.20), "#17181a", "matte", r=0.01, rot=(0, 0, -7))
    # Round mirror leaning on the wall, with the little lantern in front
    with place((-3.72, -2.985, 0.0), rx=9, density=2):
        lathe("Mirror frame", [(0.345, -0.012), (0.365, -0.012), (0.368, 0.0), (0.365, 0.012), (0.345, 0.012)], (0, 0.0, 0.37), "#eceae3", "satin", 56, (90, 0, 0), closed=True)
        cyl("mirror", (0, 0.004, 0.37), 0.35, 0.006, "#cfd4d6", "metal", n=56, rot=(90, 0, 0), bev=0, tag="mirror")
    with place((-3.62, -2.80, 0), density=2):
        cyl("Lantern foot", (0, 0, 0.01), 0.07, 0.02, "#d9c39b")
        lathe("shade_lantern", [(0.062, 0.02), (0.068, 0.05), (0.068, 0.20), (0.062, 0.235)], color="#fbf1dc", material="matte", n=28, tag="shade_lantern")
        for i in range(14):
            a = 2 * math.pi * i / 14
            tube("Lantern slat", [(0.074 * math.cos(a), 0.074 * math.sin(a), 0.015), (0.074 * math.cos(a), 0.074 * math.sin(a), 0.245)], 0.0028, "#d9c39b", n=5, density=0.4)
        for z in (0.015, 0.245):
            lathe("Lantern hoop", [(0.070, z - 0.004), (0.078, z - 0.004), (0.078, z + 0.004), (0.070, z + 0.004)], color="#d9c39b", n=28, closed=True, density=0.5)
        tube("Lantern cable", bezier((0.07, 0, 0.01), (0.3, 0.02, 0.0), (0.2, -0.2, 0.0), (0.5, -0.30, 0.005)), 0.0035, "#e9e4d8", n=5, density=0.3)


def white_desk():
    with place((-1.58, 0.36, 0), density=1.6):
        box("White desk top", (0, 0, 0.735), (0.50, 0.73, 0.045), "#f0eee9", "satin", r=0.005)
        box("White desk drawer", (0, 0, 0.665), (0.47, 0.70, 0.09), "#e8e6e0", "satin", r=0.004)
        for y in (-0.34, 0.34):
            for x in (-0.225, 0.225):
                bar("White desk leg", (x, y, 0), (x, y, 0.62), 0.028, "#eceae4")
            bar("White desk rail", (-0.225, y, 0.014), (0.225, y, 0.014), 0.028, "#eceae4")
        box_uv(cushion("Black bag", (0.05, -0.03, 0.17), (0.34, 0.50, 0.33), "#1d1d21", puff=0.5, material=F_(), n=12, wrinkle=0.012), 3)
        cyl("Cable port", (0.16, 0.26, 0.758), 0.03, 0.003, "#b9b6ae", bev=0)
        book((-0.05, -0.10, 0.758), (0.15, 0.21, 0.014), "#1b1c1f", 8, name="Notebook")
        tube("Pencil", [(-0.15, -0.02, 0.777), (0.02, 0.02, 0.777)], 0.0035, "#26272b", n=6)


def wall_things():
    # The chalkboard sits above the low shelf, where it always was.
    with place((-2.62, 3.128, 1.42), density=2, tag="cut"):
        box("Chalkboard", (0, 0, 0), (0.46, 0.018, 0.275), "#6d4f34", "satin", r=0.004)
        picture("Chalk", "tarikia", (0, -0.0098, 0), 0.43, 0.245, "-y")


def build(tex):
    global TEX
    TEX = tex
    A.update(json.load(open(tex + "atlas.json")))
    use_collection("room")
    standing_desk(); office_chair(); sage_lamp(); low_shelf(); dining(); tall_shelf(); advent_bags()
    with place(tag="object_medals"):
        medals()
    arc_lamp(); plants(); window_corner(); sofa(); tv_corner(); white_desk(); wall_things()
