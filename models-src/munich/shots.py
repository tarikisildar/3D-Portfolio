"""Cameras and markers of the Munich room, for ../apartment/cameras.py.

The stage is a band: about 2.4 to 1 on the home page, 3.2 to 1 on section pages
and 4.2 to 1 on detail pages, and the bar covers the top 50 pixels of it. The
field of view given here is that band's height, so every shot is composed low
and wide.
"""
import cameras
from room import at


def p(x, y, z):
    return tuple(at(x, y, z))


cameras.SHOTS = {
    "home": ((3.85, 3.60, 3.00), (-0.62, -0.68, 0.55), 42),
    "about": ((0.66, 0.36, 1.54), (-0.52, -3.1, 1.53), 36),
    "projects": ((-1.66, 1.90, 1.70), (-2.80, 0.62, 1.31), 27),
    "cv": ((-1.62, -0.05, 1.30), (-2.10, -0.28, 0.72), 40),
    "blog": ((-0.05, -0.85, 1.05), (-1.10, -2.15, 0.48), 40),
    "procrastinate": ((-1.50, 0.62, 1.20), (-2.33, 0.84, 1.08), 46),
    "notFound": ((2.55, -2.55, 1.95), (-1.0, 1.0, 0.62), 46),
}
cameras.LOOKS = {}
cameras.HOTSPOTS = {
    "about": p(1.16, -0.80, 0.82),
    "projects": p(-0.385, 1.157, 0.735),
    "cv": p(-0.055, 0.443, 0.415),
    "blog": p(0.43, -0.31, 0.30),
    "procrastinate": p(-0.17, 1.00, 0.60),
}
