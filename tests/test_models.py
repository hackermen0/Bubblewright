"""The code around the ONNX models, with stand-ins for the models themselves."""

import json
import types

import numpy as np
import pytest
from PIL import Image

import yolo
from ocr import reader


def test_the_page_is_fitted_with_an_even_border():
    page = np.zeros((300, 200, 3), np.uint8)
    padded, scale, (left, top) = yolo.fit_page(page, 640)
    assert scale == pytest.approx(640 / 300)
    assert padded.shape == (640, 448, 3)  # 427 wide, filled up to a multiple of 32
    assert (left, top) == (10, 0)
    assert (padded[:, :10] == 114).all() and (padded[:, 10:437] == 0).all()
    assert (padded[:, 437:] == 114).all()


def test_only_the_surest_of_overlapping_boxes_is_kept():
    boxes = np.array([[0, 0, 10, 10], [0, 0, 10, 11], [5, 0, 15, 10], [50, 50, 60, 60]], float)
    assert yolo.drop_repeats(boxes, np.array([0.5, 0.9, 0.4, 0.7])) == [1, 3, 2]
    assert yolo.drop_repeats(np.zeros((0, 4)), np.zeros(0)) == []


def fake_yolo(monkeypatch, *output):
    session = types.SimpleNamespace(
        get_inputs=lambda: [types.SimpleNamespace(name="images")],
        run=lambda names, inputs: list(output),
    )
    monkeypatch.setattr(yolo, "open_model", lambda path: session)
    return yolo.Yolo("model.onnx")


def test_boxes_and_masks_come_back_in_page_pixels(monkeypatch):
    # A 64 x 64 page, seen at 128 x 128. The model draws its shapes at a quarter of that.
    rows = np.array([[64, 64, 32, 64, 0.9, 1.0], [20, 20, 8, 8, 0.1, 1.0]], np.float32)
    model = fake_yolo(monkeypatch, rows.T[None], np.ones((1, 1, 32, 32), np.float32))
    found = model.find(np.zeros((64, 64, 3), np.uint8), size=128, conf=0.2)
    assert found.boxes.tolist() == [[24, 16, 40, 48]]
    assert found.scores.tolist() == pytest.approx([0.9])
    ys, xs = np.nonzero(found.masks[0])
    assert found.masks[0].shape == (128, 128)
    assert abs(xs.min() - 48) <= 2 and abs(xs.max() - 79) <= 2
    assert abs(ys.min() - 32) <= 2 and abs(ys.max() - 95) <= 2


def test_masks_cover_the_page_without_the_grey_border(monkeypatch):
    # A 300 x 200 page becomes 427 wide, with 10 and 11 pixels of grey beside it.
    rows = np.array([[10 + 32, 320, 64, 64, 0.9, 1.0]], np.float32)
    model = fake_yolo(monkeypatch, rows.T[None], np.ones((1, 1, 160, 112), np.float32))
    found = model.find(np.zeros((300, 200, 3), np.uint8), size=640, conf=0.2)
    mask = found.masks[0]
    assert mask.shape == (640, 427)
    # The bubble touches the left edge of the page, in its box and in its mask.
    assert found.boxes[0][0] == 0 and mask[320, 0]
    assert abs(np.nonzero(mask[320])[0].max() - 63) <= 4


def test_masks_end_exactly_at_the_box():
    # Shapes of 4 pixels a cell, for a box that ends in the middle of one.
    box = np.array([[10, 6, 35, 27]], np.float32)
    mask = yolo.draw_masks(np.ones((1, 16, 16), np.float32), np.ones((1, 1)), box, (64, 64))[0]
    ys, xs = np.nonzero(mask)
    assert [xs.min(), ys.min(), xs.max() + 1, ys.max() + 1] == [10, 6, 35, 27]


def test_a_page_with_nothing_on_it(monkeypatch):
    model = fake_yolo(monkeypatch, np.zeros((1, 6, 5), np.float32), np.ones((1, 1, 32, 32), np.float32))
    found = model.find(np.zeros((64, 64, 3), np.uint8), size=128, conf=0.2)
    assert len(found.boxes) == len(found.scores) == len(found.masks) == 0


class FakeCharSpot:
    """Finds these letters, one below the other in the picture it gets."""

    def __init__(self, ids, order):
        self.ids, self.order = ids, order

    def run(self, names, inputs):
        assert names == ["ids", "order", "boxes"]
        *_, height, width = self.shape = inputs["img"].shape
        step = height / len(self.ids)
        boxes = [[0, step * i, width, step * (i + 1)] for i in range(len(self.ids))]
        return [np.array(self.ids), np.array(self.order), np.array(boxes, np.float32)]


def fake_reader(monkeypatch, tmp_path, ids, order):
    file = tmp_path / "letters.json"
    file.write_text(json.dumps({"characters": list("あいう")}), encoding="utf-8")
    model = FakeCharSpot(ids, order)
    monkeypatch.setattr(reader, "open_model", lambda path: model)
    return reader.JapaneseReader("model", file), model


def test_letters_are_put_in_the_order_the_model_gives(monkeypatch, tmp_path):
    read, _ = fake_reader(monkeypatch, tmp_path, ids=[2, 0, 5, 1], order=[1, 3, 0, 2])
    assert read(Image.new("RGB", (30, 60), "white")) == "あいう!?"
    read, _ = fake_reader(monkeypatch, tmp_path, ids=[0], order=[])
    assert read(Image.new("L", (30, 60))) == ""


def test_letters_can_be_left_out_by_their_place(monkeypatch, tmp_path):
    read, _ = fake_reader(monkeypatch, tmp_path, ids=[0, 1], order=[0, 1])
    places = []
    keep = lambda letter, x, y: places.append((letter, round(x), round(y))) or letter == "い"
    assert read(Image.new("RGB", (64, 64), "white"), keep) == "い"
    assert places == [("あ", 32, 16), ("い", 32, 48)]


@pytest.mark.parametrize("size", [(200, 200), (30, 900), (1500, 40), (1, 1), (3000, 2000)])
def test_pictures_are_made_as_large_as_the_model_takes_them(size):
    page = reader.fitted(Image.new("RGB", size, (10, 20, 30)))
    height, width, _ = page.shape
    assert height % 16 == width % 16 == 0
    assert 128 <= height * width / 16**2 <= 256
    assert (page == (10, 20, 30)).all()
