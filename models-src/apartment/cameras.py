"""Camera shots and clickable markers for each section of the site."""
import math

import bpy
from mathutils import Vector

# section: (position, look-at, vertical field of view in degrees)
SHOTS = {
    "home": ((-6.6, -7.4, 7.9), (-0.75, -0.15, 0.2), 36),
    "about": ((-2.55, 0.15, 1.52), (-4.75, 2.70, 0.98), 46),
    "projects": ((-2.35, -1.25, 1.12), (-4.95, -2.05, 0.86), 42),
    "cv": ((-3.42, 0.78, 1.42), (-3.70, 1.27, 0.74), 40),
    "blog": ((-2.75, -0.55, 1.35), (-5.05, 0.75, 0.80), 46),
    "procrastinate": ((-1.70, 1.62, 1.33), (-1.53, 2.95, 1.02), 42),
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
    for name, (pos, look, fov) in SHOTS.items():
        cam = bpy.data.cameras.new("shot_" + name)
        cam.sensor_fit = "VERTICAL"
        cam.angle = math.radians(fov)
        cam.clip_start = 0.02
        o = bpy.data.objects.new("shot_" + name, cam)
        o.location = pos
        o.rotation_euler = (Vector(look) - Vector(pos)).to_track_quat("-Z", "Y").to_euler()
        c.objects.link(o)
    for name, at in HOTSPOTS.items():
        o = bpy.data.objects.new("hotspot_" + name, None)
        o.location = at
        c.objects.link(o)
