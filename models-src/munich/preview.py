"""Builds the Munich room and renders previews, with ../apartment/build.py.

  blender -b -P models-src/munich/preview.py -- --views shot_home,shot_about
      [--light day|dusk|evening|all|a,b] [--out DIR] [--size 1440x594] [--samples 48]
      [--save FILE.blend]
"""
import argparse
import os
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "../apartment")]
sys.dont_write_bytecode = True
import build as flat  # noqa: E402
import cameras  # noqa: E402
import lamps  # noqa: E402
import lights  # noqa: E402
import room  # noqa: E402
import shots  # noqa: E402,F401

MOODS = {"day": ("day",), "dusk": ("dusk", "screens", "pc"), "evening": ("night", "screens", "pc", "ceiling"),
         "screens": ("night", "screens", "pc")}
VIEWS = {
    "top": ((0.01, 0, 13), (0, 0.01, 0), 40),
    "bed": ((-0.6, -0.4, 1.7), (2.0, 2.6, 0.3), 26),
    "north": ((0.4, -0.2, 1.6), (-1.8, 3.0, 0.7), 26),
    "south": ((0.4, 0.6, 1.5), (0.0, -3.0, 0.9), 22),
    "desk": ((-0.2, 0.3, 1.6), (-2.6, 0.3, 0.9), 26),
    "pc": ((-1.6, 2.4, 1.3), (-2.6, 1.2, 1.0), 30),
    "tray": ((-0.6, -1.2, 0.9), (-0.95, -1.85, 0.42), 35),
    "window": ((-1.2, -0.9, 1.5), (-3.1, -1.4, 1.35), 24),
    "shelf": ((0.75, -1.5, 1.1), (0.55, -3.0, 0.85), 30),
}

if __name__ == "__main__":
    a = argparse.ArgumentParser()
    a.add_argument("--views", default="shot_home")
    a.add_argument("--light", default="day")
    a.add_argument("--out", default="/tmp/munich")
    a.add_argument("--size", default="1440x594")
    a.add_argument("--samples", type=int, default=48)
    a.add_argument("--exposure", type=float, default=0.6)
    a.add_argument("--cpu", action="store_true", help="leave the GPU to somebody else")
    a.add_argument("--save", default="")
    o = a.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    room.build()
    cameras.build()
    if o.save:
        assert "models-src/rooms" not in os.path.abspath(o.save)
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(o.save))
    lamps.setup()
    lights.enable(MOODS.get(o.light) or tuple(o.light.split(",")))
    flat.glow()
    flat.VIEWS = VIEWS
    flat.cycles(o.samples, [int(x) for x in o.size.split("x")])
    if o.cpu:
        bpy.context.scene.cycles.device = "CPU"
    # The site culls what faces away; Blender has to be told.
    lid = [x for x in bpy.data.objects if x.name.startswith(("Side ", "Ceiling"))]
    for view in list(VIEWS) if o.views == "all" else o.views.split(","):
        for x in lid:
            x.visible_camera = view not in ("shot_home", "top")
        flat.render([view], o.out, o.exposure)
