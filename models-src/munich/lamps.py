"""Light groups of the Munich room, on top of ../apartment/lights.py.

Daylight is the flat's, to the number: same sun, same sky, same direction. The
old model has no lamp in it, so what shines is what certainly did: the
monitors, the PC with its lit fans, and one plain light on the ceiling.
"""
import math

import bpy
from mathutils import Vector

import lights
import room

SCREEN = (0.72, 0.85, 1.0)
FAN = (1.0, 0.16, 0.07)
# A neutral white, the one of the ceiling lights in the flat, and not much of it:
# at night this room belongs to its screens.
BULB = lights.CEIL

# group: (tag of the glowing part, colour, watts, radius), as in lights.py
lights.LAMPS = {
    "ceiling": ("bulb_ceiling", BULB, 40, 0.11),
    "screens": ("screen", SCREEN, 64, 0),
    "pc": ("bulb_pc", FAN, 4.5, 0.03),
}
lights.SHADE_OF = {}
lights.GROUPS = (*lights.NATURAL, *lights.LAMPS)


def group(name):
    c = bpy.data.collections.new("light_" + name)
    bpy.context.scene.collection.children.link(c)
    return c


def lamp(c, name, kind, energy, colour, place, aim=None, **kw):
    ld = bpy.data.lights.new(name, kind)
    ld.energy, ld.color = energy, colour
    for k, v in kw.items():
        setattr(ld, k, v)
    # Not the bare name: a mesh node called `ceiling` would become `ceiling.001`.
    o = bpy.data.objects.new("light " + name, ld)
    o.location = place
    if aim is not None:
        o.rotation_euler = Vector(aim).to_track_quat("-Z", "Y").to_euler()
    c.objects.link(o)
    return o


def setup():
    for o in bpy.data.objects:
        if str(o.get("tag", "")).startswith("bulb_"):
            o.hide_render = True
    bpy.data.collections["glass"].hide_render = True

    _, colour, watts, radius = lights.LAMPS["ceiling"]
    p = lights.centre(lights.tagged("bulb_ceiling"))
    lamp(group("ceiling"), "ceiling", "POINT", watts, colour, (p.x, p.y, room.H - 0.17), shadow_soft_size=radius)

    # Each screen lights what is in front of it, by its size, and little to the
    # side, as monitors do: that makes the pool of light on desk, chair and floor.
    _, colour, watts, _ = lights.LAMPS["screens"]
    c = group("screens")
    screens = lights.tagged("screen")
    area = {o.name: sum(p.area for p in o.data.polygons) for o in screens}
    for o in screens:
        n = o.data.polygons[0].normal
        side = [o.data.vertices[i].co for i in o.data.polygons[0].vertices]
        lamp(c, o.name + " light", "AREA", watts * area[o.name] / sum(area.values()), colour, lights.centre([o]) + n * 0.004, n,
             spread=math.radians(142), shape="RECTANGLE", size=max((side[1] - side[0]).length, 0.05), size_y=max((side[2] - side[1]).length, 0.05))

    # Lit fans: one light behind each ring, inside the case, and one before it.
    _, colour, watts, radius = lights.LAMPS["pc"]
    c = group("pc")
    rings = lights.tagged("bulb_pc")
    for o in rings:
        p = lights.centre([o])
        lamp(c, o.name, "POINT", watts / len(rings) * 0.45, colour, p, shadow_soft_size=radius)
        lamp(c, o.name + " front", "POINT", watts / len(rings) * 0.55, colour, p + Vector((0, 0.055, 0)), shadow_soft_size=0.05)

    for name, col, e, ang, d in (("day", (1.0, 0.88, 0.70), 9.0, 2.0, (0.80, 0.30, -0.62)),
                                 ("dusk", (1.0, 0.50, 0.22), 3.2, 3.0, (0.95, 0.22, -0.20))):
        lamp(group(name), name, "SUN", e, col, (0, 0, 5), d, angle=math.radians(ang))
    group("night")
    # Tell the renderer where the sky comes in; changes noise, not light.
    for i, o in enumerate(x for x in bpy.data.objects if x.name.startswith("glass")):
        size = o.dimensions
        for g in lights.NATURAL:
            ld = lamp(bpy.data.collections["light_" + g], f"portal {g} {i}", "AREA", 1, (1, 1, 1),
                      lights.centre([o]) - Vector((0.09, 0, 0)), (1, 0, 0), shape="RECTANGLE", size=size.y + 0.12, size_y=size.z + 0.12)
            ld.data.cycles.is_portal = True
