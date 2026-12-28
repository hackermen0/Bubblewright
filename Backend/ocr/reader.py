"""Read Japanese text with CharSpot, a model by muscgab.

It finds every letter in the picture, names it and works out the order, all at once.
The MangaOCR model used before wrote the text letter by letter instead, and made up
words where it could not read any.
"""

from __future__ import annotations

import json
import math
from collections.abc import Callable
from itertools import product
from pathlib import Path

import numpy as np
from PIL import Image

from onnx_session import open_model

CELL = 16  # the model sees pictures in squares of this many pixels
MOST_CELLS = 256
# Behind the letters, the model has one unused place and then these.
MARKS = ["", *("".join(marks) for n in (2, 3) for marks in product("!?", repeat=n))]


class JapaneseReader:
    def __init__(self, model: str | Path, letters: str | Path):
        self.model = open_model(model)
        self.letters = json.loads(Path(letters).read_text(encoding="utf-8"))["characters"] + MARKS

    def __call__(
        self,
        image: Image.Image,
        keep: Callable[[str, float, float], bool] = lambda letter, x, y: True,
    ) -> str:
        """The text in a picture. `keep` can leave out letters by where their middle is."""
        scale, _, _ = largest_grid(*image.size)
        pixels = fitted(image.convert("RGB")).transpose(2, 0, 1)[None].astype(np.float32)
        found, order, boxes = self.model.run(["ids", "order", "boxes"], {"img": pixels})
        text = ""
        for i in order:
            letter = self.letters[found[i]]
            left, top, right, bottom = boxes[i] / scale
            if keep(letter, (left + right) / 2, (top + bottom) / 2):
                text += letter
        return text


def fitted(image: Image.Image) -> np.ndarray:
    """The picture as large as the model takes it, filled up with the colour of its border."""
    scale, down, across = largest_grid(*image.size)
    width = min(max(round(image.width * scale), 1), across * CELL)
    height = min(max(round(image.height * scale), 1), down * CELL)
    pixels = np.asarray(image.resize((width, height), Image.Resampling.BICUBIC))
    border = np.concatenate([pixels[0], pixels[-1], pixels[:, 0], pixels[:, -1]])
    page = np.empty((down * CELL, across * CELL, 3), np.uint8)
    page[:] = np.median(border, axis=0)
    page[:height, :width] = pixels
    return page


def largest_grid(width: int, height: int) -> tuple[float, int, int]:
    """How far a picture can be enlarged, and how many squares it then has down and across."""

    def squares(scale: float) -> tuple[int, int]:
        return math.ceil(height * scale / CELL), math.ceil(width * scale / CELL)

    fits, too_large = 0.0, MOST_CELLS * CELL / max(width, height) + 1
    for _ in range(40):
        middle = (fits + too_large) / 2
        if math.prod(squares(middle)) <= MOST_CELLS:
            fits = middle
        else:
            too_large = middle
    return fits, *squares(fits)
