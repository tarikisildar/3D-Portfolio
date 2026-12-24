"""Paints the floor: pale boards, quieter than the flat's.

  blender -b -P models-src/munich/textures.py
"""
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
os.environ["TEX_OUT"] = os.path.join(HERE, "textures")
sys.path.insert(0, os.path.join(HERE, "../apartment"))
sys.dont_write_bytecode = True
import textures as flat  # noqa: E402


def floor(n=1024, strips=10):
    """Two metres of board, 20 cm wide. The colour is the old model's
    [0.896, 0.760, 0.624], a shade darker so that daylight has somewhere to go."""
    rng = flat.rng
    tone = np.array([0.858, 0.778, 0.688])
    g = flat.grain(n, n)
    soft = flat.fbm(n, n, 3, 20, 4)
    img = np.zeros((n, n, 3))
    edges = np.linspace(0, n, strips + 1).astype(int)
    for s in range(strips):
        a, b = edges[s], edges[s + 1]
        cuts = np.sort((np.array([0, 0.5]) + rng.uniform(-0.12, 0.12, 2) + 0.37 * s) % 1.0)
        which = np.searchsorted(cuts, np.arange(n) / n) % 2
        block = np.zeros((n, b - a, 3))
        for q in range(2):
            r, c = rng.integers(0, n, 2)
            gg, hh = (np.roll(x, (r, c), (0, 1))[:, a:b] for x in (g, soft))
            m = rng.uniform(0.93, 1.04) * (0.90 + 0.15 * gg + 0.16 * (hh - 0.5))
            warm = 1 + rng.uniform(-0.018, 0.018) * np.array([1, 0, -1.4])
            block[which == q] = (tone * warm * m[..., None])[which == q]
        joint = np.abs(np.diff(which, prepend=which[-1])) > 0
        block[joint] *= 0.74
        block[:, 0] *= 0.74
        block[:, 1] *= 0.93
        img[:, a:b] = block
    flat.save("floor", img)


if __name__ == "__main__":
    floor()
