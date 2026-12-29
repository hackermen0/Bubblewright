"""Makes a page twice as large with waifu2x, which redraws lines sharply instead of blurring them."""

import math
from collections.abc import Iterator
from functools import lru_cache

# pyrefly: ignore [missing-import]
import cv2
# pyrefly: ignore [missing-import]
import numpy as np

SCALE = 2
PIECE = 216  # px of the page that are done at once, at most
AROUND = 20  # px seen around a piece. With less, dotted lines show where pieces meet
CUT = 8  # px on each side that the model leaves out of its answer
STEP = 16  # the model wants sizes that are a multiple of this


def enlarge(page: np.ndarray, output: np.ndarray, session) -> Iterator[None]:
    """Fills `output` with the larger BGR page. Stops after every piece, so it can be given up."""
    height, width = page.shape[:2]
    rows, columns = _pieces(height), _pieces(width)
    around = cv2.copyMakeBorder(
        page, AROUND, AROUND + STEP + rows.step, AROUND, AROUND + STEP + columns.step,
        cv2.BORDER_REPLICATE,
    )
    for y in rows:
        for x in columns:
            seen = around[y : y + _seen(rows.step), x : x + _seen(columns.step)]
            piece = _enlarged(session, seen.tobytes(), seen.shape)
            target = output[SCALE * y :, SCALE * x :][: SCALE * rows.step, : SCALE * columns.step]
            target[:] = piece[: target.shape[0], : target.shape[1]]
            yield


def _pieces(length: int) -> range:
    """Where pieces of equal size start."""
    count = math.ceil(length / PIECE)
    return range(0, length, math.ceil(length / count))


def _seen(piece: int) -> int:
    return math.ceil((piece + 2 * AROUND) / STEP) * STEP


@lru_cache(maxsize=64)  # the cleaned page and the redrawn one are mostly the same
def _enlarged(session, pixels: bytes, shape: tuple) -> np.ndarray:
    seen = np.frombuffer(pixels, np.uint8).reshape(shape)
    if (seen == seen[0, 0]).all():
        inner = [SCALE * (side - 2 * AROUND) for side in shape[:2]]
        return np.full((*inner, 3), seen[0, 0], np.uint8)
    rgb = seen[..., ::-1].astype(np.float32).transpose(2, 0, 1)[None] / 255
    answer = session.run(None, {session.get_inputs()[0].name: rgb})[0][0]
    if (seen == seen[..., :1]).all():  # no colours in grey art
        answer = np.broadcast_to(answer.mean(axis=0), answer.shape)
    extra = SCALE * (AROUND - CUT)
    bgr = answer.transpose(1, 2, 0)[extra:-extra, extra:-extra, ::-1]
    return np.clip(bgr * 255 + 0.5, 0, 255).astype(np.uint8)
