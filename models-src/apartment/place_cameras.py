"""Put the cameras and markers of cameras.py into the finished model.

Moving a camera changes nothing about the rooms or their light, so it needs no
export and no baking: this rewrites the list of objects in the GLB and leaves
the shapes alone. Plain Python, from the root of the project:

    python3 models-src/apartment/place_cameras.py
"""
import ast
import json
import math
import struct
from pathlib import Path

HERE = Path(__file__).parent
MODEL = HERE.parents[1] / "public/models/rooms/apartment.glb"


def tables():
    """The three tables in cameras.py, which itself can only be run by Blender."""
    found = {}
    for node in ast.parse((HERE / "cameras.py").read_text()).body:
        if isinstance(node, ast.Assign) and node.targets[0].id.isupper():
            found[node.targets[0].id] = ast.literal_eval(node.value)
    return found


def to_site(p):
    return [p[0], p[2], -p[1]]


def facing(eye, target):
    """The turn of a level camera, as x, y, z, w: first round, then up or down."""
    dx, dy, dz = (t - e for t, e in zip(target, eye))
    yaw = math.atan2(-dx, -dz) / 2
    pitch = math.atan2(dy, math.hypot(dx, dz)) / 2
    sy, cy, sp, cp = math.sin(yaw), math.cos(yaw), math.sin(pitch), math.cos(pitch)
    return [cy * sp, sy * cp, -sy * sp, cy * cp]


def main():
    raw = MODEL.read_bytes()
    size = struct.unpack("<I", raw[12:16])[0]
    model = json.loads(raw[20 : 20 + size])
    nodes = {n.get("name"): n for n in model["nodes"]}

    def node(name):
        if name not in nodes:
            nodes[name] = {"name": name}
            model["nodes"].append(nodes[name])
            model["scenes"][0]["nodes"].append(len(model["nodes"]) - 1)
        return nodes[name]

    t = tables()
    shots = {**{"shot_" + k: v for k, v in t["SHOTS"].items()}, **{"look_" + k: v for k, v in t["LOOKS"].items()}}
    for name, (eye, target, fov) in shots.items():
        n = node(name)
        n["translation"] = to_site(eye)
        n["rotation"] = facing(to_site(eye), to_site(target))
        if "camera" not in n:
            n["camera"] = len(model["cameras"])
            model["cameras"].append({"name": name, "type": "perspective", "perspective": {"znear": 0.02, "zfar": 1000, "aspectRatio": 1}})
        model["cameras"][n["camera"]]["perspective"]["yfov"] = math.radians(fov)
    for name, at in t["HOTSPOTS"].items():
        node("hotspot_" + name)["translation"] = to_site(at)

    text = json.dumps(model, separators=(",", ":"), ensure_ascii=False).encode()
    text += b" " * (-len(text) % 4)
    rest = raw[20 + size :]
    MODEL.write_bytes(raw[:8] + struct.pack("<III", 20 + len(text) + len(rest), len(text), 0x4E4F534A) + text + rest)
    print(f"{len(shots)} cameras, {len(t['HOTSPOTS'])} markers")


if __name__ == "__main__":
    main()
