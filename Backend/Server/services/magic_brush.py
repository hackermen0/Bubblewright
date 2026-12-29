"""Brushes that tell lettering from artwork: one erases the letters, one brings back the art."""

from typing import Callable

# pyrefly: ignore [missing-import]
import cv2
# pyrefly: ignore [missing-import]
import numpy as np

from inpainting.background import fill
from inpainting.text_mask import Finder, letter_mask
from services.page_eraser import Region

TOUCHED = 0.3  # share of a letter that has to be brushed over for all of it to go
STEP = 8  # px on such a page: how far to look on from what was found of a letter
MOST_STEPS = 3
NEAR = 24  # px, how far lettering may stick out of its region
LEAST_LEFT = 0.4  # share of a region not brushed over that says enough about its letters
LEAST_ART = 20  # px, less than this is only the edges of letters
EDGE = 3  # px, on a page 1600 px high: what soft edges and shadows add around letters
VISIBLE = 24  # difference between two pixels that can be seen, on the 0-255 scale


def brushed_area(points: list[tuple[float, float]], size: float, shape: tuple) -> np.ndarray:
    """What a round brush covered along its way, as a page-sized mask (0/255)."""
    mask = np.zeros(shape[:2], np.uint8)
    way = np.rint(points).astype(np.int32)
    cv2.polylines(mask, [way.reshape(-1, 1, 2)], False, 255, max(1, round(size)))
    for x, y in way.tolist():
        cv2.circle(mask, (x, y), max(1, round(size / 2)), 255, cv2.FILLED)
    return mask


def erase_letters(
    page: np.ndarray, brushed: np.ndarray, get_session: Callable, find: Finder | None = None
) -> tuple[np.ndarray, np.ndarray]:
    """The BGR page without the lettering that was brushed over, and a mask of what changed."""
    region = _whole_letters(page, brushed, find)
    nearby = find and (lambda image, area: find(image, _grown(area, STEP)))
    letters = _grown(letter_mask(page, region, find=nearby), EDGE)
    return _redrawn(page, letters, letters, get_session), letters


def erase_all(
    page: np.ndarray, brushed: np.ndarray, get_session: Callable
) -> tuple[np.ndarray, np.ndarray]:
    """The same for everything that was brushed over."""
    return _redrawn(page, brushed, brushed, get_session), brushed


def restore_art(
    page: np.ndarray,
    original: np.ndarray,
    brushed: np.ndarray,
    regions: list[Region],
    get_session: Callable,
    find: Finder | None = None,
) -> tuple[np.ndarray, np.ndarray]:
    """The page with its original art back where it was brushed over, but not the lettering.

    `regions` are those that hold lettering on the original. Nothing is changed if
    there was only lettering under the brush.
    """
    letters = np.zeros_like(brushed)
    near = cv2.dilate(brushed, np.ones((2 * NEAR + 1, 2 * NEAR + 1), np.uint8))
    for region in regions:
        if (region.mask & near).any():
            letters |= _letters_beside_art(original, region, brushed, find)
    difference = cv2.absdiff(page, original).max(axis=2)
    art = (brushed > 0) & (letters == 0) & (difference > 0)
    if (difference[art] > VISIBLE).sum() < LEAST_ART:
        return page, np.zeros_like(brushed)
    output = page.copy()
    output[art] = original[art]
    # What was behind the letters was made up to go with the art that was there before.
    # Where nothing was cleaned there is nothing to redraw either.
    cleaned = cv2.morphologyEx((difference > 0).astype(np.uint8) * 255, cv2.MORPH_CLOSE, np.ones((7, 7)))
    behind = letters & brushed & cleaned
    output = _redrawn(output, behind, letters, get_session)
    return output, behind | (art.astype(np.uint8) * 255)


def _redrawn(page, mask, covered, get_session) -> np.ndarray:
    output = page.copy()
    fill(page, output, mask, covered, get_session)
    return output


def _grown(mask: np.ndarray, by: int) -> np.ndarray:
    by = max(1, round(by * mask.shape[0] / 1600))
    return cv2.dilate(mask, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * by + 1, 2 * by + 1)))


def _whole_letters(page, brushed, find) -> np.ndarray:
    """The brushed area, with all of the letters that were only partly brushed over."""
    region = brushed
    if not find:
        return region
    # The model only looks near the area it is given, so long letters take a few steps.
    for _ in range(MOST_STEPS):
        nearby = _grown(region, STEP) if region is not brushed else brushed
        _, shapes, stats, _ = cv2.connectedComponentsWithStats(find(page, nearby).astype(np.uint8))
        within = np.bincount(shapes[region > 0], minlength=len(stats))
        touched = within >= TOUCHED * stats[:, cv2.CC_STAT_AREA]
        touched[0] = False
        letters = touched[shapes].astype(np.uint8) * 255
        if not (letters & ~region).any():
            break
        region = region | letters
    return region


def _letters_beside_art(original, region: Region, brushed, find) -> np.ndarray:
    """The letters in a region, given that what was brushed over is mostly art.

    The model takes most things in the area it is given for lettering, so it is given
    the rest of the region. Someone who brushes over nearly all of it can't mean that.
    """
    rest = region.mask & ~brushed
    if (rest > 0).sum() < LEAST_LEFT * (region.mask > 0).sum():
        rest = region.mask
    if not find:
        return letter_mask(original, rest, on_paper=not region.is_sfx)
    found = find(original, rest)
    if not found.any():
        return np.zeros_like(brushed)
    return letter_mask(original, region.mask, not region.is_sfx, lambda *_: found)
