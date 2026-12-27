"""Finding the panels of a page, and saving them with the layers."""

import cv2
import numpy as np
import pytest
from services.panel_finder import find_panels

URL = "/api/workspace/chapter_test"


def page(*frames, size=(800, 1137)):
    """White paper with a black frame and some drawing for each of these corners."""
    image = np.full((size[1], size[0]), 255, np.uint8)
    for corners in frames:
        points = np.array(corners, np.int32)
        cv2.polylines(image, [points], True, 0, 3)
        centre = points.mean(0).astype(int)
        for step in range(5):
            cv2.circle(image, tuple(map(int, centre)), 15 + 9 * step, 90, 3)
    return image


def rect(x, y, w, h):
    return [(x, y), (x + w, y), (x + w, y + h), (x, y + h)]


def box(panel):
    points = np.array(panel)
    return [*points.min(0), *(points.max(0) - points.min(0))]


FOUR = [rect(410, 40, 350, 400), rect(40, 40, 350, 400), rect(40, 460, 720, 300), rect(40, 780, 720, 320)]


def test_panels_come_in_reading_order():
    found = find_panels(page(*FOUR), [])
    assert len(found) == 4
    for panel, frame in zip(found, FOUR):
        assert box(panel) == pytest.approx(box(frame), abs=6)


def test_a_bubble_over_a_gutter_does_not_join_the_panels():
    image = page(*FOUR)
    bubble = np.array([[300, 380], [520, 380], [520, 540], [300, 540]], np.int32)
    cv2.fillPoly(image, [bubble], 255)
    cv2.polylines(image, [bubble], True, 0, 3)
    assert len(find_panels(image, [bubble.tolist()])) == 4


def test_slanted_panels_keep_their_slant():
    above = [(40, 40), (760, 40), (760, 440), (40, 560)]
    below = [(40, 580), (760, 460), (760, 1100), (40, 1100)]
    found = find_panels(page(above, below), [])
    assert len(found) == 2
    left, right = (max(y for x, y in found[0] if (x < 400) == is_left) for is_left in (True, False))
    assert left - right == pytest.approx(120, abs=15)


@pytest.mark.parametrize("image", [page(size=(800, 1137)), page(rect(40, 40, 720, 1050))])
def test_a_page_without_gutters_is_one_panel(image):
    assert len(find_panels(image, [])) == 1


def test_the_right_page_of_a_spread_comes_first():
    spread = np.hstack([page(rect(40, 40, 720, 1050)), page(*FOUR)])
    found = find_panels(spread, [])
    assert len(found) == 5
    assert [box(p)[0] >= 800 for p in found] == [True] * 4 + [False]


def test_looking_for_panels_saves_nothing(client, read_state):
    before = read_state()
    panels = client.get(f"{URL}/page/1/panels").json()["panels"]
    assert panels and all(set(point) == {"x", "y"} for panel in panels for point in panel)
    assert read_state() == before


LAYERS = {
    "panels": [{"id": 2, "points": [{"x": x, "y": y} for x, y in rect(0, 0, 100, 100)]}],
    "layers": {
        "hidden": ["bubble-1"],
        "locked": ["panel-2", "original"],
        "names": {"panel-2": "Opening"},
        "panelOf": {"1": 2},
        "order": [1],
    },
}


def test_layers_are_saved_with_the_chapter(client, read_state):
    assert client.put(f"{URL}/page/1/layers", json=LAYERS).status_code == 200
    # Saving something else leaves them alone.
    client.put(f"{URL}/page/1/strokes", json={"strokes": []})
    page = client.get(URL).json()["workspace"]["pages"][0]
    assert {key: page[key] for key in LAYERS} == LAYERS


@pytest.mark.parametrize("change", [{"hidden": ["<b>"]}, {"names": {"x y": ""}}, {"order": ["a"]}])
def test_odd_layers_are_refused(client, read_state, change):
    before = read_state()
    broken = {**LAYERS, "layers": {**LAYERS["layers"], **change}}
    assert client.put(f"{URL}/page/1/layers", json=broken).status_code == 422
    assert read_state() == before
