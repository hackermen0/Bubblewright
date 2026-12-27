"""Finds the people on a page, which of them are the same, and who says what.

Runs the networks of Magi v2 (https://huggingface.co/ragavsachdeva/magiv2) with ONNX Runtime.
Only this folder knows about that model, so that another one can take its place.
"""

from __future__ import annotations

import shutil
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from PIL import Image

from .weights import HERE, read_plan

PERSON, TEXT, _PANEL, TAIL = range(4)
# How sure the model must be, as recommended for it.
SURE = {PERSON: 0.3, TEXT: 0.3, TAIL: 0.34}
SAME_PERSON = 0.65
SHORT_SIDE, LONG_SIDE = 800, 1333
PERSON_SIDE = 224
SMALLEST_CROP = 10
MEAN = np.array([0.485, 0.456, 0.406], np.float32)
STD = np.array([0.229, 0.224, 0.225], np.float32)


@dataclass
class FoundOnPage:
    """Boxes are x1, y1, x2, y2 in pixels of the page."""

    people: np.ndarray
    looks: np.ndarray
    """What each person looks like, as a direction: the closer two are, the more alike."""
    groups: list[int]
    """People with the same number are the same person."""
    texts: np.ndarray
    speakers: np.ndarray
    """How likely each text (row) is said by each person (column), from 0 to 1."""
    tails: np.ndarray
    """How likely the bubble of each text has a tail, which points at the speaker."""


def open_finder(weights_file: Path) -> CharacterFinder:
    from onnx_session import open_model

    networks = []
    for name in ("page.onnx", "looks.onnx"):
        # ONNX Runtime looks for the weights beside the layout.
        layout = weights_file.with_name(f"characters_{name}")
        shutil.copyfile(HERE / name, layout)
        networks.append(open_model(layout))
    links = {
        name: np.fromfile(weights_file, "<f4", int(np.prod(shape)), offset=place).reshape(shape)
        for name, (place, shape) in read_plan()["links"].items()
    }
    return CharacterFinder(*networks, links)


class CharacterFinder:
    def __init__(self, page_model, looks_model, links: dict[str, np.ndarray]):
        self.page_model, self.looks_model, self.links = page_model, looks_model, links

    def __call__(self, page: np.ndarray) -> FoundOnPage:
        """`page` is grey, one byte per pixel."""
        height, width = page.shape
        kinds, boxes, tokens = self.page_model.run(
            ["kinds", "boxes", "tokens"], {"page": _prepare(page, *_fit(width, height))}
        )
        things, person_link, speaker_link = tokens[:-5], tokens[-5], tokens[-4]
        middle, size = boxes[:, :2], boxes[:, 2:]
        boxes = np.concatenate([middle - size / 2, middle + size / 2], 1)
        boxes = boxes * [width, height, width, height]
        kind, sure = kinds.argmax(1), _chance(kinds.max(1))

        def found(which: int) -> np.ndarray:
            order = np.argsort(-sure)
            return order[(kind[order] == which) & (sure[order] > SURE[which])]

        people = np.sort(found(PERSON))
        texts, tails = _without_doubles(found(TEXT), boxes), _without_doubles(found(TAIL), boxes)
        looks = self.looks_of(page, boxes[people])
        described = np.concatenate([things[people], looks], 1)
        same = self._link("same", described, described, person_link)
        same = _chance((same + same.T) / 2)
        text_tails = _chance(self._link("tail", things[texts], things[tails]))
        return FoundOnPage(
            people=boxes[people],
            looks=looks / np.maximum(np.linalg.norm(looks, axis=1, keepdims=True), 1e-9),
            groups=_groups(same > SAME_PERSON),
            texts=boxes[texts],
            speakers=_chance(self._link("speaker", things[texts], things[people], speaker_link)),
            tails=text_tails.max(1, initial=0),
        )

    def looks_of(self, page: np.ndarray, boxes: np.ndarray) -> np.ndarray:
        if not len(boxes):
            return np.zeros((0, 768), np.float32)
        crops = [_prepare(_crop(page, box), PERSON_SIDE, PERSON_SIDE)[0] for box in boxes]
        return self.looks_model.run(None, {"people": np.stack(crops)})[0]

    def _link(
        self, name: str, a: np.ndarray, b: np.ndarray, question: np.ndarray | None = None
    ) -> np.ndarray:
        """How well each of `a` goes with each of `b`: a small network over every pair."""
        if not len(a) or not len(b):
            return np.zeros((len(a), len(b)), np.float32)
        pairs = [np.repeat(a, len(b), 0), np.tile(b, (len(a), 1))]
        if question is not None:
            pairs.append(np.tile(question, (len(a) * len(b), 1)))
        x = np.concatenate(pairs, 1)
        for i in range(3):
            x = x @ self.links[f"{name}_w{i}"].T + self.links[f"{name}_b{i}"]
            if i < 2:
                x = np.maximum(x, 0)
        return x.reshape(len(a), len(b))


def _chance(x: np.ndarray) -> np.ndarray:
    return 1 / (1 + np.exp(-x))


def _fit(width: int, height: int) -> tuple[int, int]:
    """The size the model was trained on: short side 800, unless the long side gets too long."""
    short, long = min(width, height), max(width, height)
    target = SHORT_SIDE
    if long / short * target > LONG_SIDE:
        target = int(round(LONG_SIDE * short / long))
    if width < height:
        return target, int(target * height / width)
    return int(target * width / height), target


def _prepare(grey: np.ndarray, width: int, height: int) -> np.ndarray:
    colour = Image.fromarray(grey).convert("RGB").resize((width, height), Image.BILINEAR)
    return ((np.asarray(colour, np.float32) / 255 - MEAN) / STD).transpose(2, 0, 1)[None]


def _crop(page: np.ndarray, box: np.ndarray) -> np.ndarray:
    height, width = page.shape
    x1, x2 = np.clip(np.sort(box[[0, 2]].astype(int)), 0, width)
    y1, y2 = np.clip(np.sort(box[[1, 3]].astype(int)), 0, height)
    if x2 - x1 < SMALLEST_CROP:
        fits = width - x1 > SMALLEST_CROP
        x1, x2 = (x1, x1 + SMALLEST_CROP) if fits else (x2 - SMALLEST_CROP, x2)
    if y2 - y1 < SMALLEST_CROP:
        fits = height - y1 > SMALLEST_CROP
        y1, y2 = (y1, y1 + SMALLEST_CROP) if fits else (y2 - SMALLEST_CROP, y2)
    return page[max(0, y1) : y2, max(0, x1) : x2]


def _area(boxes: np.ndarray) -> np.ndarray:
    sides = np.maximum(boxes[..., 2:] - boxes[..., :2], 0)
    return sides[..., 0] * sides[..., 1]


def _shared(box: np.ndarray, others: np.ndarray) -> np.ndarray:
    """The area that a box shares with each of the others."""
    low, high = np.maximum(box[:2], others[:, :2]), np.minimum(box[2:], others[:, 2:])
    return _area(np.concatenate([low, high], 1))


def _without_doubles(best_first: np.ndarray, boxes: np.ndarray) -> np.ndarray:
    kept: list[int] = []
    for i in best_first:
        shared = _shared(boxes[i], boxes[kept])
        if not (shared > 0.5 * (_area(boxes[i]) + _area(boxes[kept]) - shared)).any():
            kept.append(i)
    return np.array(kept, int)


def _groups(same: np.ndarray) -> list[int]:
    group = list(range(len(same)))
    for i, j in zip(*np.nonzero(same)):
        if group[i] != group[j]:
            old, new = max(group[i], group[j]), min(group[i], group[j])
            group = [new if g == old else g for g in group]
    names = {g: n for n, g in enumerate(dict.fromkeys(group))}
    return [names[g] for g in group]
