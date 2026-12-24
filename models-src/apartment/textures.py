"""Paints the tiling textures: laminate floor, wood grain, fabric.

Run through Blender for its bundled numpy:
  blender -b -P textures.py
Wood and fabric are light greys: the colour comes from the mesh, so one image
serves every timber and every cloth in the flat.
"""
import os

import bpy
import numpy as np

OUT = os.environ.get("TEX_OUT") or os.path.join(os.path.dirname(os.path.abspath(__file__)), "textures")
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
    """Walnut-look laminate: staves from cream to smoky brown, with the dark
    cloudy figure that runs along the boards in the real flat."""
    n, strips = 1024, 16
    tones = np.array([[0.74, 0.64, 0.51], [0.66, 0.55, 0.425], [0.57, 0.455, 0.345],
                      [0.475, 0.37, 0.28], [0.79, 0.70, 0.575], [0.62, 0.51, 0.39]])
    # Measured against the white wall the real floor is a shade paler and less
    # orange than its photo.
    tones = np.clip(tones * [1.02, 1.07, 1.18], 0, 1)
    smoke = np.array([0.31, 0.245, 0.195])
    img = np.zeros((n, n, 3))
    g = grain(n, n)
    soft = fbm(n, n, 4, 24, 4)
    # Long thin clouds, bent a little so they do not look ruled.
    fig = 0.65 * fbm(n, n, 3, 34, 4) + 0.35 * fbm(n, n, 7, 12, 4)
    bend = ((fbm(n, n, 4, 3, 3) - 0.5) * 90).astype(int)
    fig = fig[np.arange(n)[:, None], (np.arange(n)[None] + bend) % n]
    edges = np.linspace(0, n, strips + 1).astype(int)
    last = -1
    for s in range(strips):
        a, b = edges[s], edges[s + 1]
        k = 2 + (s % 2)
        cuts = np.sort(((np.arange(k) + rng.uniform(-0.3, 0.3, k)) / k + rng.random()) % 1.0)
        which = np.searchsorted(cuts, np.arange(n) / n) % k
        cols, shift = [], []
        for _ in range(k):
            t = rng.choice([i for i in range(6) if i != last])
            last = t
            cols.append(tones[t] * rng.uniform(0.95, 1.05))
            shift.append((rng.integers(0, n), rng.integers(0, n)))
        block = np.zeros((n, b - a, 3))
        for q in range(k):
            r, c = shift[q]
            gg, hh, ff = (np.roll(x, (r, c), (0, 1))[:, a:b] for x in (g, soft, fig))
            m = 0.80 + 0.30 * gg + 0.20 * (hh - 0.5)
            base = cols[q] * m[..., None]
            # Only the darkest part of the clouds shows, with a soft edge.
            w = np.clip((0.47 - ff) / 0.17, 0, 1)[..., None] ** 1.4 * 0.66
            rows = which == q
            block[rows] = (base * (1 - w) + smoke * (0.8 + 0.4 * gg[..., None]) * w)[rows]
        joint = np.abs(np.diff(which, prepend=which[-1])) > 0
        block[joint] *= 0.66
        block[:, 0] *= 0.68 if s % 2 == 0 else 0.86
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


if __name__ == "__main__":
    floor(); wood(); fabric()
