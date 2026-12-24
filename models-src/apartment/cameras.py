"""Camera shots and clickable markers for each section of the site."""
import math

import bpy
from mathutils import Vector

# section: (position, look-at, vertical field of view in degrees)
SHOTS = {
    # From the corner by the hallway door, up under the ceiling. An upright
    # screen is too narrow for that and looks along the room over the sofa.
    "home": ((-1.32, -1.05, 2.25), (-4.08, 0.95, 0.55), 60),
    "home_tall": ((-1.40, -2.70, 2.30), (-3.70, 1.60, 0.60), 58),
    "about": ((-2.55, 0.15, 1.52), (-4.75, 2.70, 0.98), 46),
    "projects": ((-2.20, -0.85, 1.22), (-4.70, -1.72, 0.74), 36),
    "cv": ((-3.42, 0.78, 1.42), (-3.70, 1.27, 0.74), 40),
    # Sitting by the balcony door, looking back into the room.
    "blog": ((-4.85, 0.0, 1.25), (-2.20, 1.90, 0.85), 54),
    # The same as look_desk, so that one can stay when the video is over.
    "procrastinate": ((-1.72, 1.40, 1.42), (-1.68, 2.90, 0.95), 46),
}
# Places to stand when looking around the flat; not tied to a page.
LOOKS = {
    "desk": ((-1.72, 1.40, 1.42), (-1.68, 2.90, 0.95), 46),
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
    # Leads to look_desk: on the boombox.
    "desk": (-2.12, 2.86, 1.06),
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
