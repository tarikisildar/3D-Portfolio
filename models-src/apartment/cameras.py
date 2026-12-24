"""Camera shots and clickable markers for each section of the site."""
import math

import bpy
from mathutils import Vector

# section: (position, look-at, vertical field of view in degrees)
SHOTS = {
    "home": ((-6.6, -7.4, 7.9), (-0.75, -0.15, 0.2), 36),
    "about": ((-2.55, 0.15, 1.52), (-4.75, 2.70, 0.98), 46),
    "projects": ((-2.20, -0.85, 1.22), (-4.70, -1.72, 0.74), 36),
    "cv": ((-3.42, 0.78, 1.42), (-3.70, 1.27, 0.74), 40),
    "blog": ((-2.75, -0.55, 1.35), (-5.05, 0.75, 0.80), 46),
    "procrastinate": ((-1.70, 1.62, 1.33), (-1.53, 2.95, 1.02), 42),
}
# Places to stand when looking around the flat; not tied to a page.
LOOKS = {
    "desk": ((-2.55, 0.95, 1.48), (-1.80, 3.0, 0.98), 52),
    "tapes": ((-2.00, 2.06, 1.40), (-1.99, 2.70, 0.80), 44),
    "shelf": ((-3.45, 1.75, 1.42), (-3.10, 3.10, 0.80), 50),
    "window": ((-3.35, 0.25, 1.50), (-5.36, 1.05, 1.22), 52),
    "sofa": ((-4.65, 0.55, 1.62), (-1.95, -2.35, 0.42), 50),
    "coffee": ((2.25, 2.62, 1.46), (2.35, 1.10, 1.16), 54),
    "kitchen": ((1.02, 1.78, 1.58), (4.2, 2.05, 1.02), 58),
    "hall": ((0.10, 2.80, 1.52), (0.42, 0.92, 1.08), 50),
}
HOTSPOTS = {
    "about": (-4.86, 2.88, 1.62),
    "projects": (-4.84, -2.15, 1.32),
    "cv": (-3.68, 1.17, 0.86),
    "blog": (-4.72, 0.45, 1.02),
    "procrastinate": (-1.55, 2.95, 1.36),
}


def build():
    c = bpy.data.collections.new("site")
    bpy.context.scene.collection.children.link(c)
    shots = {**{"shot_" + k: v for k, v in SHOTS.items()}, **{"look_" + k: v for k, v in LOOKS.items()}}
    for name, (pos, look, fov) in shots.items():
        cam = bpy.data.cameras.new(name)
        cam.sensor_fit = "VERTICAL"
        cam.angle = math.radians(fov)
        cam.clip_start = 0.02
        o = bpy.data.objects.new(name, cam)
        o.location = pos
        o.rotation_euler = (Vector(look) - Vector(pos)).to_track_quat("-Z", "Y").to_euler()
        c.objects.link(o)
    for name, at in HOTSPOTS.items():
        o = bpy.data.objects.new("hotspot_" + name, None)
        o.location = at
        c.objects.link(o)
