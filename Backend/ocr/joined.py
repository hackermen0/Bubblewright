"""Take joined speech bubbles apart, so that each can be read on its own.

The reader squeezes every picture into a small square. Two or three bubbles in one
picture become too small to read, and whole lines go missing.
"""

from __future__ import annotations

import cv2
import numpy as np
from PIL import Image

# Bubbles are joined where the shape gets narrower than this share of the smaller one.
NECK = 0.9
# A part has at least this share of the area, so that a tail is not taken for a bubble.
LEAST_SHARE = 0.1
# Larger shapes are made this small to find the necks, which is much faster.
SIDE = 200
# How far lettering differs from the bubble's own colour, out of 255.
CONTRAST = 128
# Shares of the page's height: what is left out along the edge of a part, where the bubble's
# outline is, and the empty space around the lettering.
EDGE = 0.0045
MARGIN = 0.007


def pictures_of_parts(page: Image.Image, points: list[dict]) -> list[Image.Image]:
    """The lettering of each joined bubble, in reading order. Empty if it is only one bubble."""
    corners = np.array([[p["x"], p["y"]] for p in points])
    left, top = np.maximum(np.floor(corners.min(axis=0)).astype(int), 0)
    right, bottom = np.minimum(np.ceil(corners.max(axis=0)).astype(int) + 1, page.size)
    if right <= left or bottom <= top:
        return []
    shape = np.zeros((bottom - top, right - left), np.uint8)
    cv2.fillPoly(shape, [np.round(corners - [left, top]).astype(np.int32)], 1)

    parts = parts_of(shape)
    if len(parts) < 2:
        return []
    area = np.asarray(page.crop((left, top, right, bottom)).convert("L"))
    pictures = [
        _lettering(area, part, EDGE * page.height, round(MARGIN * page.height))
        for part in sorted(parts, key=_reading_order)
    ]
    pictures = [picture for picture in pictures if picture is not None]
    return pictures if len(pictures) > 1 else []


def parts_of(shape: np.ndarray) -> list[np.ndarray]:
    """Cuts a shape of 0 and 1 at its necks. One bubble comes back as it is."""
    height, width = shape.shape
    scale = min(1, SIDE / max(height, width))
    size = max(1, round(width * scale)), max(1, round(height * scale))
    small = cv2.resize(shape, size, interpolation=cv2.INTER_NEAREST)
    parts = _cut(small, LEAST_SHARE * np.count_nonzero(small))
    if len(parts) < 2:
        return [shape]
    return [
        cv2.resize(part, (width, height), interpolation=cv2.INTER_NEAREST) & shape
        for part in parts
    ]


def _cut(shape: np.ndarray, least: float) -> list[np.ndarray]:
    depth = _distance(np.pad(shape, 1))[1:-1, 1:-1]
    deepest = float(depth.max())
    # Shrink the shape step by step until it falls apart at a neck.
    for level in np.arange(1, deepest * NECK, max(deepest / 60, 0.5)):
        count, labels = cv2.connectedComponents((depth > level).astype(np.uint8))
        cores = [labels == i for i in range(1, count)]
        cores = [core for core in cores if depth[core].max() * NECK >= level]
        if len(cores) < 2:
            continue
        cores = [
            core for core, part in zip(cores, _share_out(shape, cores)) if part.sum() >= least
        ]
        if len(cores) > 1:
            return [piece for part in _share_out(shape, cores) for piece in _cut(part, least)]
    return [shape]


def _share_out(shape: np.ndarray, cores: list[np.ndarray]) -> list[np.ndarray]:
    """Gives every place in the shape to the core nearest to it."""
    nearest = np.argmin([_distance((~core).astype(np.uint8)) for core in cores], axis=0)
    return [((nearest == i) & (shape > 0)).astype(np.uint8) for i in range(len(cores))]


def _distance(shape: np.ndarray) -> np.ndarray:
    return cv2.distanceTransform(shape, cv2.DIST_L2, 5)


def _reading_order(part: np.ndarray) -> float:
    """From the top right to the bottom left."""
    down, across = np.nonzero(part)
    return down.mean() - across.mean()


def _lettering(
    area: np.ndarray, part: np.ndarray, edge: float, margin: int
) -> Image.Image | None:
    """Only the lettering in this part, or None if there is none."""
    inside = _distance(np.pad(part, 1))[1:-1, 1:-1] > edge
    if not inside.any():
        return None
    colour = int(np.median(area[inside]))
    letters = inside & (np.abs(area.astype(int) - colour) > CONTRAST)
    if not letters.any():
        return None
    down, across = np.nonzero(letters)
    place = np.s_[down.min() : down.max() + 1, across.min() : across.max() + 1]
    picture = np.where(inside, area, colour).astype(np.uint8)[place]
    return Image.fromarray(np.pad(picture, margin, constant_values=colour))
