"""Bakes the Munich room with the tools of ../apartment/bake.py.

  blender -b -P models-src/munich/bake.py -- --out DIR [--size 1536] [--samples 256]
      [--groups day,ceiling] [--stats] [--no-bake]
  node scripts/pack-apartment.mjs DIR munich-baked munich
"""
import argparse
import os
import sys

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
# The apartment folder first: `bake` below has to be the flat's, not this file.
sys.path[:0] = [os.path.join(HERE, "../apartment"), HERE]
sys.dont_write_bytecode = True
import bake as kit  # noqa: E402
import cameras  # noqa: E402
import lamps  # noqa: E402
import lights  # noqa: E402
import room  # noqa: E402
import shots  # noqa: E402,F401


# Brightest light kept in a map. A small patch of sun is far brighter than the
# rest of the room, and white either way; scaled to it, a wall is left so few of
# the 255 steps that they show as bands.
LIMIT = {"day": 1.6, "dusk": 0.8}
whole_range = kit.encode


def encode(path, mask):
    limit = LIMIT.get(os.path.basename(path)[:-4])
    if limit:
        img = bpy.data.images.load(path)
        px = np.empty(img.size[0] * img.size[1] * img.channels, np.float32)
        img.pixels.foreach_get(px)
        mask = mask * (px.reshape(*mask.shape, -1)[..., :3].max(2) <= limit)
        bpy.data.images.remove(img)
    return whole_range(path, mask)


kit.encode = encode
kit.seldom_seen = lambda c: c.x > room.E_ + 0.1 or c.y > room.N + 0.1


def bucket(o):
    tag = str(o.get("tag", ""))
    if o.name.startswith("glass"):
        return "glass"
    if tag == "boombox":
        return "object_boombox"
    if tag == "screen":
        return o.name
    return tag or "static"


def drop_hidden(o):
    """Undersides on the floor, wall tops, and the outside of the walls. The two
    walls beside the open corner keep theirs: the home view looks past them."""
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(o.data)
    dead = []
    for f in bm.faces:
        c, n = f.calc_center_median(), f.normal
        wall = o.name.startswith("Wall")
        if n.z < -0.9 and c.z < 0.015:
            dead.append(f)
        elif wall and (n.z > 0.9 and c.z > room.H - 0.1 or c.x < room.W - room.T + 0.01 or c.y < room.S - room.T + 0.01):
            dead.append(f)
    if dead:
        bmesh.ops.delete(bm, geom=dead, context="FACES")
        bm.to_mesh(o.data)
    n = len(bm.faces)
    bm.free()
    return n


def main(a):
    os.makedirs(a.out, exist_ok=True)
    foot = room.build()
    cameras.build()
    lamps.setup()
    groups = {}
    for o in [o for o in bpy.data.objects if o.type == "MESH"]:
        if drop_hidden(o) == 0:
            bpy.data.objects.remove(o)
            continue
        groups.setdefault(bucket(o), []).append(o)
    print("BAKE nodes", {k: len(v) for k, v in groups.items()})
    baked = [o for k, v in groups.items() if not k.startswith(kit.UNBAKED) for o in v]
    kit.cull_buried(baked)
    baked = [o for o in baked if len(o.data.polygons)]
    kit.unwrap(baked, a.size)
    kit.coverage(baked, a.size)
    if a.stats:
        kit.stats(baked)
        return
    at = {}
    for name, (tag, *_) in lights.LAMPS.items():
        p = lights.centre(lights.tagged(tag))
        at[name] = [round(p.x, 3), round(p.z, 3), round(-p.y, 3)]
    nodes = {k: kit.join(v, k) for k, v in groups.items()}
    kit.bake_groups(nodes, at, a)
    kit.export(nodes, foot, os.path.join(a.out, "munich-baked.raw.glb"), private_rooms=())


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--size", type=int, default=1536)
    p.add_argument("--samples", type=int, default=256)
    p.add_argument("--groups", default="")
    p.add_argument("--out", required=True)
    p.add_argument("--stats", action="store_true")
    p.add_argument("--no-bake", action="store_true")
    args = p.parse_args(sys.argv[sys.argv.index("--") + 1:])
    args.groups = [g for g in args.groups.split(",") if g]
    main(args)
