"""Finds the panels of a page from the gutters between them.

A page is cut along straight gutters, slanted ones too, until no part has one that crosses it.
Speech bubbles often lie across a gutter, so what is under them doesn't count.
"""

from __future__ import annotations

from dataclasses import dataclass

# pyrefly: ignore [missing-import]
import cv2
# pyrefly: ignore [missing-import]
import numpy as np

TALLEST = 1600  # larger pages are looked at in this height
# Degrees that a gutter may be off level or upright: a crooked scan, or a slanted panel.
SLANTS = np.r_[0.25:2:0.25, 2:22.5:0.5]
WHITE, INK = 215, 120
# A gutter must be seen on this share of its length; the rest may be under bubbles.
SEEN = 0.35
# Between two frames: share of their length that is drawn, on the better and the worse one, and
# how much may lie in the gutter.
FRAMES, STRAY = (0.8, 0.5), 0.1
CLEAR_FRAMES, MORE_STRAY = 0.8, 0.3  # someone's head may reach into the panel above
WIDEST = 0.06  # share of the page's height
# A wide and really empty gutter may have less of a frame, as next to art without one.
FAINT_FRAMES, EMPTY, WIDE = (0.6, 0.3), 0.06, 6
SMALLEST = 0.012  # share of the page
NARROWEST = 0.08  # share of its shorter side
# Something must be drawn on this share of a panel, unless there is text in it.
DRAWN = 0.01
DEEPEST = 0.15  # share of a part that a margin with grain in it may take

Polygon = np.ndarray  # n x 2


@dataclass
class _Page:
    ink: np.ndarray
    filled: np.ndarray  # anything but white; grain and single lines don't count
    seen: np.ndarray  # not under text
    text: np.ndarray  # one point for each

    @property
    def turned(self) -> _Page:
        return _Page(self.ink.T, self.filled.T, self.seen.T, self.text[:, ::-1])

    @property
    def size(self) -> int:
        return self.ink.size

    @property
    def shorter(self) -> int:
        return min(self.ink.shape)


def find_panels(page: np.ndarray, regions: list) -> list[list[tuple[int, int]]]:
    """
    The corners of each panel, in reading order. `page` is grey, and `regions` are the outlines
    of the text on it. A page without gutters is one panel.
    """
    height, width = page.shape
    scale = min(1, TALLEST / height)
    w, h = round(width * scale), round(height * scale)
    small = cv2.resize(page, (w, h), interpolation=cv2.INTER_AREA)
    outlines = [np.asarray(r, np.float32).reshape(-1, 2) * scale for r in regions if len(r) >= 3]
    hidden = np.zeros_like(small)
    for outline in outlines:
        cv2.fillPoly(hidden, [np.round(outline).astype(np.int32)], 1)
    seen = 1 - cv2.dilate(hidden, np.ones((5, 5), np.uint8))
    looked_at = _Page(
        ink=(small < INK) * seen,
        filled=(cv2.medianBlur(small, 3) < WHITE) * seen,
        seen=seen,
        text=np.array([(o.min(0) + o.max(0)) / 2 for o in outlines]).reshape(-1, 2),
    )
    whole = np.array([[0, 0], [w, 0], [w, h], [0, h]], np.float32)
    panels = [panel for side in _pages(looked_at, whole) for panel in _cut(looked_at, side)]
    return [[(round(float(x) / scale), round(float(y) / scale)) for x, y in p] for p in panels]


def _pages(page: _Page, whole: Polygon) -> list[Polygon]:
    """The two pages of a spread, the right one first, unless a picture runs across both."""
    h, w = page.ink.shape
    if w < 1.15 * h:
        return [whole]
    filled = page.filled.sum(0) / np.maximum(page.seen.sum(0), 1)
    middle = w / 2
    for start, end in _runs(filled <= EMPTY):
        if end - start >= WIDE and start - 0.02 * w <= middle <= end + 0.02 * w:
            at = min(max(middle, start), end)
            turned = whole[:, ::-1]
            return [_side(turned, 0, at, above)[:, ::-1] for above in (False, True)]
    return [whole]


def _cut(page: _Page, part: Polygon) -> list[Polygon]:
    """The parts between gutters, in reading order: top to bottom, and right to left."""
    part = _trimmed(page, part)
    level = _best_gutter(page, part)
    upright = _best_gutter(page.turned, part[:, ::-1])
    if not level and not upright:
        return [part]
    if not upright or level and level[0] >= upright[0]:
        pieces = level[1:]
    else:
        pieces = [piece[:, ::-1] for piece in upright[:0:-1]]
    return [panel for piece in pieces for panel in _cut(page, piece)]


def _best_gutter(page: _Page, part: Polygon) -> tuple[float, Polygon, Polygon] | None:
    """
    How good the clearest gutter from left to right is, and what is above and below it. Slanted
    ones are only looked for if there is no level one.
    """
    left, top = np.maximum(np.floor(part.min(0)).astype(int), 0)
    right, bottom = np.ceil(part.max(0)).astype(int)
    here = np.s_[top:bottom, left:right]
    inside = _mask(part - (left, top), (bottom - top, right - left))
    masks = cv2.merge([inside] + [inside * m[here] for m in (page.seen, page.filled, page.ink)])
    slopes = np.tan(np.radians(SLANTS))
    for tried in ([0.0], [s for slope in slopes for s in (slope, -slope)]):
        found = [gutter for slope in tried for gutter in _gutters(masks, slope, page)]
        for score, slope, start, end in sorted(found, reverse=True):
            down = top - slope * left
            above = _side(part, slope, start + down, True)
            below = _side(part, slope, end + down, False)
            if _is_panel(page, above) and _is_panel(page, below):
                return score, above, below
    return None


def _gutters(masks: np.ndarray, slope: float, page: _Page):
    """Each gutter with this slope: its score, slope, and where its edges cross x = 0."""
    h, w = masks.shape[:2]
    pad = int(abs(slope) * w) + 1 if slope else 0
    base = pad if slope > 0 else 0
    if slope:
        move = np.float32([[1, 0, 0], [-slope, 1, base]])
        masks = cv2.warpAffine(masks, move, (w, h + pad), flags=cv2.INTER_NEAREST)
    across, seen, filled, ink = cv2.reduce(masks, 1, cv2.REDUCE_SUM, dtype=cv2.CV_32S)[:, 0].T
    fair = (across > 0.5 * across.max()) & (seen >= SEEN * across)
    filled, ink = filled / np.maximum(seen, 1), ink / np.maximum(seen, 1)

    def gutter(start, end, frames):
        score = sum(frames) + min(end - start, 20) / 40 + across[start] / w - abs(slope) / 2
        return float(score), slope, float(start - base), float(end - base)

    framed = _runs(ink >= FRAMES[1])
    for (_, start), (end, _) in zip(framed, framed[1:]):
        frames = ink[max(0, start - 4) : start].max(), ink[end : end + 4].max()
        stray = MORE_STRAY if min(frames) >= CLEAR_FRAMES else STRAY
        if (
            2 <= end - start <= WIDEST * max(page.ink.shape)
            and max(frames) >= FRAMES[0]
            and fair[start:end].all()
            # The frames' blurred edges are not part of it.
            and np.median(filled[start:end] if end - start == 2 else filled[start + 1 : end - 1])
            <= stray
        ):
            yield gutter(start, end, frames)
    for start, end in _runs(fair & (filled <= EMPTY)):
        frames = ink[max(0, start - 4) : start].max(initial=0), ink[end : end + 4].max(initial=0)
        if end - start >= WIDE and max(frames) >= FAINT_FRAMES[0] and min(frames) >= FAINT_FRAMES[1]:
            yield gutter(start, end, frames)


def _runs(wanted: np.ndarray) -> list[tuple[int, int]]:
    """Where it is true: the start and end of each stretch."""
    edges = np.flatnonzero(np.diff(np.r_[0, wanted.astype(np.int8), 0]))
    return list(zip(edges[::2].tolist(), edges[1::2].tolist()))


def _mask(part: Polygon, shape: tuple[int, int]) -> np.ndarray:
    mask = np.zeros(shape, np.uint8)
    cv2.fillPoly(mask, [np.round(part).astype(np.int32)], 1)
    return mask


def _is_panel(page: _Page, part: Polygon) -> bool:
    if len(part) < 3:
        return False
    part = _trimmed(page, part)
    if cv2.contourArea(part) < SMALLEST * page.size:
        return False
    if min(cv2.minAreaRect(part)[1]) < NARROWEST * page.shorter:
        return False
    if any(cv2.pointPolygonTest(part, tuple(map(float, point)), False) > 0 for point in page.text):
        return True
    inside = _mask(part, page.ink.shape)
    # Its own frame is not something in it.
    inside = cv2.erode(inside, np.ones((13, 13), np.uint8), borderValue=1)
    return (page.filled * inside).sum() >= DRAWN * inside.sum()


def _side(part: Polygon, slope: float, at: float, above: bool) -> Polygon:
    """What is above or below the line y = slope * x + at."""
    distance = part[:, 1] - slope * part[:, 0] - at
    if above:
        distance = -distance
    kept = []
    for i, point in enumerate(part):
        j = (i + 1) % len(part)
        if distance[i] >= 0:
            kept.append(point)
        if (distance[i] >= 0) != (distance[j] >= 0):
            share = distance[i] / (distance[i] - distance[j])
            kept.append(point + share * (part[j] - point))
    return np.array(kept, np.float32).reshape(-1, 2)


def _trimmed(page: _Page, part: Polygon) -> Polygon:
    """The part without the margin around it: up to its frame, or else to where drawing starts."""
    for _ in range(2):
        inside = _mask(part, page.ink.shape)
        room = np.maximum(inside.sum(1), 1)
        filled, ink = (page.filled * inside).sum(1), (page.ink * inside).sum(1)
        rows = np.flatnonzero(inside.any(1))
        start, end = rows[0], rows[-1] + 1
        first = _drawn_from(filled[start:end], ink[start:end], room[start:end])
        last = _drawn_from(*(a[start:end][::-1] for a in (filled, ink, room)))
        if end - start - first - last >= 8:
            smaller = _side(_side(part, 0, start + first, False), 0, end - last, True)
            part = smaller if len(smaller) >= 3 else part
        part, page = part[:, ::-1], page.turned
    return part


def _drawn_from(filled: np.ndarray, ink: np.ndarray, room: np.ndarray) -> int:
    """How many lines at the start are margin."""
    busy = np.flatnonzero(filled > 2)
    if not len(busy):
        return 0
    # A margin with grain in it only counts as one if there is a frame after it.
    frame = np.flatnonzero(ink >= FRAMES[1] * room)
    outside = (filled / room)[: max(1, frame[0] - 1)] if len(frame) else []
    if 0 < len(outside) <= DEEPEST * len(room) and np.mean(outside) <= STRAY:
        return int(frame[0])
    return int(busy[0])
