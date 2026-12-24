#!/usr/bin/env python3
"""Draws app/assets/images/launch-mark.png: the first frame of the launch animation (app/src/components/launch.tsx) for the
static iOS launch screen. Same numbers as there; change both together, then run `npx expo prebuild -p ios`. Needs numpy, pillow."""
from pathlib import Path
import numpy as np
from PIL import Image

BOX, CX, CY, R, HALF, SWEEP, OPEN, DOT = 214, 107, 52.5, 35.75, 4.875, 1.775, 0.92, 8.125 * 0.78
S = 6  # pixels per point; Expo makes the 1x, 2x and 3x files from it
y, x = np.mgrid[0 : BOX * S, 0 : BOX * S]
dx, dy = (x + 0.5) / S - CX, (y + 0.5) / S - CY
r, a = np.hypot(dx, dy), np.arctan2(dx, -dy)
inside = lambda d: np.clip(0.5 - d * S, 0, 1)

def arc(start, end):
    """Distance to a round-ended arc's centre line."""
    off = np.maximum(0, np.abs((a - (start + end) / 2 + np.pi) % (2 * np.pi) - np.pi) - (end - start) / 2)
    return np.sqrt((r - R) ** 2 + 2 * r * R * (1 - np.cos(off)))

q = SWEEP / 2 * (1 - OPEN)
ring = inside(np.abs(r - R) - HALF)
white = np.maximum(inside(np.minimum(arc(0, q), arc(SWEEP - q, SWEEP)) - HALF), inside(r - DOT))
alpha = np.maximum(ring, white)
rgb = np.array([0x75, 0x91, 0x83]) + (255 - np.array([0x75, 0x91, 0x83])) * white[..., None]
Image.fromarray(np.dstack([rgb, alpha * 255]).round().astype('uint8'), 'RGBA').save(Path(__file__).parent.parent / 'app/assets/images/launch-mark.png')
