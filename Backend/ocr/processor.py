from __future__ import annotations

from typing import Any

import cv2
import numpy as np
from PIL import Image, ImageDraw

from download_models import MODELS_DIR

from .joined import pictures_of_parts
from .reader import JapaneseReader

READER_FILES = ("japanese_reader.onnx", "japanese_reader_letters.json")
PADDING = 5
# Pieces of a bubble's outline look like these, but have their middle closer to its edge than
# lettering does. The distance is a share of the page's height.
LIKE_AN_OUTLINE = set("ー一…、!()（）[]【】「」")
EDGE = 0.003


class MangaOCRProcessor:
    def __init__(self, files: list[str] | None = None):
        """`files` are the model and its letters."""
        self.read = JapaneseReader(*(files or [MODELS_DIR / name for name in READER_FILES]))

    def extract_page_texts(self, image_path: str, bubbles: list[dict[str, Any]]):
        """
        Run OCR for every detected bubble on a page.

        Args:
            image_path: path to the original manga page.
            bubbles: list of bubble payloads with bubble_id and bbox data.

        Returns:
            List of serializable OCR result dictionaries.
        """

        original_image = Image.open(image_path).convert("RGB")
        results = []

        for bubble in bubbles:
            bubble_id = bubble.get("bubble_id") if bubble.get("bubble_id") is not None else bubble.get("id")
            text = self._read_joined(original_image, bubble)
            if not text:
                text = self._read_single(original_image, bubble)

            result = {"bubble_id": bubble_id, "bbox": bubble.get("bbox"), "original_text": text}
            if "area_px" in bubble:
                result["area_px"] = bubble["area_px"]
            if "mask_path" in bubble:
                result["mask_path"] = bubble["mask_path"]

            results.append(result)

        return results

    def _read_joined(self, page: Image.Image, bubble: dict[str, Any]) -> str:
        """The text of joined bubbles, one line for each. Empty if it is a single bubble."""
        points = bubble.get("points") or []
        if bubble.get("is_sfx") or len(points) < 3:
            return ""
        texts = [self.read(picture) for picture in pictures_of_parts(page, points)]
        return "\n".join(text for text in texts if text)

    def _read_single(self, page: Image.Image, bubble: dict[str, Any]) -> str:
        """The text of one bubble or sound effect."""
        points = [(p["x"], p["y"]) for p in bubble.get("points") or []]
        if len(points) < 3:
            box = bubble.get("bbox")
            if not box:
                raise ValueError("Bubble payload does not contain 'points' or 'bbox' keys.")
            return self.read(page.crop((box["x1"], box["y1"], box["x2"], box["y2"])))

        picture, left, top = _cut_out(page, points)
        if bubble.get("is_sfx"):
            return self.read(picture)
        shape = np.array(points, np.float32) - np.float32([left, top])
        edge = EDGE * page.height

        def is_lettering(letter: str, x: float, y: float) -> bool:
            return (
                letter not in LIKE_AN_OUTLINE
                or cv2.pointPolygonTest(shape, (float(x), float(y)), True) > edge
            )

        return self.read(picture, is_lettering)


def _cut_out(page: Image.Image, points: list[tuple]) -> tuple[Image.Image, int, int]:
    """The shape on white, and where the picture's corner is on the page."""
    across, down = zip(*points)
    left, top = (max(0, int(min(side)) - PADDING) for side in (across, down))
    right = min(page.width, int(max(across)) + PADDING)
    bottom = min(page.height, int(max(down)) + PADDING)
    mask = Image.new("L", page.size, 0)
    ImageDraw.Draw(mask).polygon(points, fill=255)
    picture = Image.composite(page, Image.new("RGB", page.size, "white"), mask)
    return picture.crop((left, top, right, bottom)), left, top
