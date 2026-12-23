"""Light groups for the flat. Each group is baked on its own, so the site can
fade daylight and switch every lamp separately.

Bulbs are found by the `tag` that the modelling scripts put on them, so moving
a lamp moves its light.
"""
import math

import bpy
from mathutils import Vector

WARM = (1.0, 0.66, 0.36)
SOFT = (1.0, 0.74, 0.47)
CEIL = (1.0, 0.80, 0.58)

# group: (bulb tag, colour, watts, radius)
LAMPS = {
    "arc": ("bulb_arc", WARM, 26, 0.035),
    "sage": ("bulb_sage", WARM, 20, 0.03),
    "paper": ("shade_paper", SOFT, 15, 0.05),
    "lantern": ("shade_lantern", WARM, 5, 0.03),
    "spots": ("bulb_spots", CEIL, 60, 0.05),
    "kitchen": ("bulb_kitchen", CEIL, 42, 0.12),
    "hall": ("bulb_hall", CEIL, 26, 0.06),
}
NATURAL = ("day", "dusk", "night")
GROUPS = (*NATURAL, *LAMPS)
SHADE_OF = {"arc": "shade_arc", "paper": "shade_paper", "lantern": "shade_lantern"}


def tagged(tag):
    return [o for o in bpy.data.objects if o.type == "MESH" and o.get("tag") == tag]


def centre(obs):
    pts = [o.matrix_world @ Vector(c) for o in obs for c in o.bound_box]
    return Vector([(min(p[i] for p in pts) + max(p[i] for p in pts)) / 2 for i in range(3)])


def shade_material():
    """Thin paper or cloth: lets most of the bulb through, softly."""
    m = bpy.data.materials.get("bake_shade")
    if m:
        return m
    m = bpy.data.materials.new("bake_shade")
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    mix = nt.nodes.new("ShaderNodeMixShader")
    mix.inputs[0].default_value = 0.62
    a, b = nt.nodes.new("ShaderNodeBsdfDiffuse"), nt.nodes.new("ShaderNodeBsdfTranslucent")
    a.inputs[0].default_value = (0.86, 0.78, 0.62, 1)
    b.inputs[0].default_value = (0.95, 0.82, 0.62, 1)
    nt.links.new(a.outputs[0], mix.inputs[1])
    nt.links.new(b.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs[0])
    return m


def setup():
    """Create every light, grouped in collections named light_<group>."""
    for tag in SHADE_OF.values():
        for o in tagged(tag):
            o["export_material"] = o.data.materials[0].name
            o.data.materials[0] = shade_material()
    for o in bpy.data.objects:
        if str(o.get("tag", "")).startswith("bulb_"):
            o.hide_render = True
    g = bpy.data.collections.get("glass")
    if g:
        g.hide_render = True
    for name, (tag, col, watts, rad) in LAMPS.items():
        c = bpy.data.collections.new("light_" + name)
        bpy.context.scene.collection.children.link(c)
        obs = tagged(tag)
        if not obs:
            print("LIGHT missing bulb", tag)
            continue
        if name == "paper":
            p = centre(obs)
            places = [p + Vector((0, 0, dz)) for dz in (-0.35, 0, 0.35)]
        elif name in ("hall", "spots"):
            places = [centre([o]) for o in obs]
        else:
            places = [centre(obs)]
        for i, p in enumerate(places):
            ld = bpy.data.lights.new(f"{name}{i}", "POINT")
            ld.energy, ld.color, ld.shadow_soft_size = watts / len(places), col, rad
            lo = bpy.data.objects.new(f"{name}{i}", ld)
            lo.location = p
            c.objects.link(lo)
    for name, col, e, ang, d in (("day", (1.0, 0.90, 0.76), 5.0, 2.0, (0.80, 0.30, -0.62)),
                                 ("dusk", (1.0, 0.50, 0.22), 3.2, 3.0, (0.95, 0.22, -0.20))):
        c = bpy.data.collections.new("light_" + name)
        bpy.context.scene.collection.children.link(c)
        ld = bpy.data.lights.new(name, "SUN")
        ld.energy, ld.color, ld.angle = e, col, math.radians(ang)
        lo = bpy.data.objects.new(name, ld)
        lo.rotation_euler = Vector(d).to_track_quat("-Z", "Y").to_euler()
        c.objects.link(lo)


SKY = {"day": ((0.62, 0.78, 1.0), 3.0), "dusk": ((0.62, 0.48, 0.72), 0.75), "night": ((0.16, 0.25, 0.52), 0.35)}


def enable(groups):
    """Turn on exactly these groups."""
    for name in GROUPS:
        c = bpy.data.collections.get("light_" + name)
        if c:
            c.hide_render = name not in groups
    w = bpy.context.scene.world or bpy.data.worlds.new("World")
    bpy.context.scene.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes["Background"]
    on = [SKY[g] for g in groups if g in SKY]
    bg.inputs[0].default_value = (*(on[0][0] if on else (0, 0, 0)), 1)
    bg.inputs[1].default_value = on[0][1] if on else 0
