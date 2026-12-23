"""Paints the tiling textures: laminate floor, wood grain, fabric.

Run through Blender for its bundled numpy:
  blender -b -P textures.py
Wood and fabric are light greys: the colour comes from the mesh, so one image
serves every timber and every cloth in the flat.
"""
import os

import bpy
import numpy as np

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "textures")
rng = np.random.default_rng(11)


def noise(h, w, cy, cx):
    """Tiling value noise with cy by cx cells."""
    g = rng.random((cy, cx))
    y = np.linspace(0, cy, h, endpoint=False)
    x = np.linspace(0, cx, w, endpoint=False)
    y0, x0 = y.astype(int), x.astype(int)
    fy, fx = y - y0, x - x0
    fy, fx = (fy * fy * (3 - 2 * fy))[:, None], (fx * fx * (3 - 2 * fx))[None]
    y1, x1 = (y0 + 1) % cy, (x0 + 1) % cx
    a = g[np.ix_(y0, x0)] * (1 - fx) + g[np.ix_(y0, x1)] * fx
    b = g[np.ix_(y1, x0)] * (1 - fx) + g[np.ix_(y1, x1)] * fx
    return a * (1 - fy) + b * fy


def fbm(h, w, cy, cx, octaves=4):
    out, amp, tot = np.zeros((h, w)), 1.0, 0.0
    for o in range(octaves):
        out += noise(h, w, min(cy * 2 ** o, h), min(cx * 2 ** o, w)) * amp
        tot += amp
        amp *= 0.5
    return out / tot


def save(name, rgb):
    h, w = rgb.shape[:2]
    im = bpy.data.images.new(name, w, h)
    px = np.ones((h, w, 4), np.float32)
    px[..., :3] = np.clip(rgb, 0, 1)[::-1]
    im.pixels.foreach_set(px.ravel())
    im.filepath_raw = os.path.join(OUT, name + ".png")
    im.file_format = "PNG"
    im.save()
    print("TEX", name, w, h)


def grain(h, w, fine=1.0):
    """Streaks along the vertical axis."""
    warp = (fbm(h, w, 3, 4, 3) - 0.5) * 26
    cols = np.arange(w)[None] + warp
    line = rng.random(w)
    k = np.array([1, 3, 5, 3, 1.0]); k /= k.sum()
    line = np.convolve(np.concatenate([line[-2:], line, line[:2]]), k, "valid")
    i = np.floor(cols).astype(int) % w
    f = cols - np.floor(cols)
    streak = line[i] * (1 - f) + line[(i + 1) % w] * f
    rings = 0.5 + 0.5 * np.sin(cols * 0.16 + fbm(h, w, 2, 3, 2) * 9)
    pores = noise(h, w, 24, w // 2)
    return streak * 0.5 * fine + rings * 0.3 + pores * 0.2


def floor():
    """Three-strip laminate: short staves in honey, tan and walnut."""
    n, strips = 1024, 24
    tones = np.array([[0.78, 0.62, 0.43], [0.70, 0.53, 0.35], [0.60, 0.43, 0.28],
                      [0.49, 0.335, 0.215], [0.83, 0.69, 0.50], [0.66, 0.48, 0.31]])
    img = np.zeros((n, n, 3))
    g = grain(n, n)
    g2 = fbm(n, n, 4, 28, 4)
    edges = np.linspace(0, n, strips + 1).astype(int)
    last = -1
    for s in range(strips):
        a, b = edges[s], edges[s + 1]
        cuts = np.sort((np.arange(4) + rng.uniform(-0.28, 0.28, 4)) / 4 + rng.random())
        rows = (np.arange(n) / n)
        which = np.searchsorted(cuts % 1.0 if False else np.sort(cuts % 1.0), rows) % 4
        cols = []
        for _ in range(4):
            t = rng.choice([i for i in range(6) if i != last], p=None)
            last = t
            cols.append(tones[t] * rng.uniform(0.94, 1.06))
        roll = rng.integers(0, n)
        gg, hh = np.roll(g, roll, 0)[:, a:b], np.roll(g2, roll, 0)[:, a:b]
        base = np.array(cols)[which][:, None, :]
        m = 0.80 + 0.30 * gg + 0.16 * (hh - 0.5)
        block = base * m[..., None]
        joint = np.abs(np.diff(which, prepend=which[-1])) > 0
        block[joint] *= 0.62
        block[:, 0] *= 0.66 if s % 3 == 0 else 0.84
        img[:, a:b] = block
    save("floor", img)


def wood():
    n = 512
    g = grain(n, n, 1.1)
    k = fbm(n, n, 3, 10, 4)
    v = 0.70 + 0.30 * g + 0.22 * (k - 0.5)
    save("wood", np.repeat(np.clip(v, 0, 1)[..., None], 3, 2))


def fabric():
    n = 512
    yy, xx = np.mgrid[0:n, 0:n]
    weave = 0.5 + 0.25 * np.sin(xx * 2 * np.pi / 4) + 0.25 * np.sin(yy * 2 * np.pi / 4)
    v = 0.90 + 0.12 * (weave - 0.5) + 0.07 * (fbm(n, n, 8, 8, 5) - 0.5) + 0.09 * (rng.random((n, n)) - 0.5)
    save("fabric", np.repeat(np.clip(v, 0, 1)[..., None], 3, 2))


floor(); wood(); fabric()
