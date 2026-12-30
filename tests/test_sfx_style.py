"""Measuring drawn sound effects, and keeping the result with the page."""

import cv2
import numpy as np
import pytest

from services.page_eraser import polygon_region
from sfx_style.measure import measure

URL = "/api/workspace/chapter_test"
BARS = [((-30, -45), (30, -45)), ((-30, -10), (30, -10)), ((0, -45), (0, 25))]


def draw(fill, turn=0.0, outline=3, width=14):
    """Two letters, one below the other, on artwork-grey paper with a white rim."""
    page = np.full((400, 300, 3), 170, np.uint8)
    shape = np.zeros(page.shape[:2], np.uint8)
    cos, sin = np.cos(np.radians(turn)), np.sin(np.radians(turn))
    for middle in (130, 245):
        for ends in BARS:
            ends = [(int(150 + x * cos - y * sin), int(middle + x * sin + y * cos)) for x, y in ends]
            cv2.line(shape, *ends, 255, width)
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9))
    page[cv2.dilate(shape, kernel) > 0] = 255
    page[shape > 0] = 0
    if fill != "solid":
        inner = cv2.distanceTransform(shape, cv2.DIST_L2, 5) > outline
        page[inner] = 255
        if fill == "tone":
            page[inner] = 190
    corners = [(85, 60), (215, 60), (215, 300), (85, 300)]
    return page, polygon_region(corners, page.shape, True).mask


@pytest.mark.parametrize("fill", ["solid", "tone", "hollow"])
def test_fill_edge_and_line_are_recognised(fill):
    style = measure(*draw(fill))
    assert (style["kind"], style["fill"], style["confident"]) == ("sfx", fill, True)
    assert 3 <= style["edge"] <= 6
    assert abs(style["stroke"] - 14) <= 3
    if fill != "solid":
        assert abs(style["outline"] - 3) <= 1.5
        assert abs(style["tone"] - (255 if fill == "hollow" else 190)) <= 15
    first, last = style["spine"][0], style["spine"][-1]
    assert style["vertical"] and last["y"] - first["y"] > 150
    assert abs(first["x"] - 150) < 15 and abs(last["x"] - 150) < 15


def see_through(page, shape):
    """The letters of draw("hollow") with artwork behind the whole page, seen through them."""
    art = np.full_like(page, 255)
    for x in range(-400, 300, 36):
        cv2.line(art, (x, 0), (x + 400, 400), (150, 150, 150), 14)
    inner = cv2.distanceTransform(shape, cv2.DIST_L2, 5) > 3
    is_art = (page[..., 0] == 170) | inner
    return np.where(is_art[..., None], art, page)


def test_letters_the_art_shows_through_are_clear():
    page, region = draw("hollow", width=26)
    ink = (page[..., 0] == 0).astype(np.uint8)
    outline, _ = cv2.findContours(ink, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    shape = cv2.drawContours(np.zeros_like(ink), outline, -1, 255, cv2.FILLED)
    assert measure(page, region)["fill"] == "hollow"
    style = measure(see_through(page, shape), region)
    assert (style["fill"], style["tint"]) == ("clear", 0)


def on_art(letters, art, edge, shift=0, width=16):
    """Letters on art of one colour, with an edge all round or a shadow to one side."""
    page = np.full((400, 300, 3), art, np.uint8)
    shape = np.zeros(page.shape[:2], np.uint8)
    for middle in (130, 245):
        for (x0, y0), (x1, y1) in BARS:
            cv2.line(shape, (150 + x0, middle + y0), (150 + x1, middle + y1), 255, width)
    behind = cv2.dilate(shape, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7)))
    page[np.roll(behind, (shift, -shift), (0, 1)) > 0] = edge
    page[shape > 0] = letters
    corners = [(85, 60), (215, 60), (215, 300), (85, 300)]
    return page, polygon_region(corners, page.shape, True).mask


BLACK, WHITE, ORANGE, BLUE = (0, 0, 0), (255, 255, 255), (30, 130, 240), (90, 50, 20)


@pytest.mark.parametrize("art, edge, shift", [
    (ORANGE, BLACK, 5), (BLUE, BLACK, 5), ((200, 210, 150), BLACK, 5), (BLUE, ORANGE, 0), (BLACK, BLACK, 0),
])
def test_white_letters_are_white_whatever_is_behind_them(art, edge, shift):
    style = measure(*on_art(WHITE, art, edge, shift))
    assert (style["kind"], style["fill"], style["tone"]) == ("sfx", "hollow", 255)
    assert 1 <= style["outline"] <= 7
    assert 14 <= style["stroke"] <= 31


@pytest.mark.parametrize("art", [ORANGE, BLUE, (200, 210, 150)])
@pytest.mark.parametrize("shift", [0, 2])
def test_black_letters_with_a_white_rim_stay_black(art, shift):
    style = measure(*on_art(BLACK, art, WHITE, shift))
    assert (style["fill"], style["tone"]) == ("solid", 0)


def test_white_lines_of_text_are_captions_too():
    page = np.full((400, 300, 3), 20, np.uint8)
    for row in (120, 165, 210):
        cv2.putText(page, "SPEECH", (60, row), cv2.FONT_HERSHEY_SIMPLEX, 1.3, WHITE, 4)
    region = polygon_region([(45, 75), (255, 75), (255, 230), (45, 230)], page.shape, True)
    assert measure(page, region.mask)["kind"] == "caption"


def test_letters_made_of_dots_are_whole_letters_without_an_outline():
    page, region = draw("solid", width=26)
    ys, xs = np.mgrid[: page.shape[0], : page.shape[1]]
    page[(page[..., 0] == 0) & ~((xs % 5 < 3) & (ys % 5 < 3))] = 255
    style = measure(page, region)
    assert (style["fill"], style["outline"]) == ("tone", 0)
    assert abs(style["stroke"] - 26) <= 5 and abs(style["dotPitch"] - 5) <= 0.5


def test_black_letters_on_black_get_a_white_edge():
    page = np.full((400, 300, 3), 40, np.uint8)
    cv2.line(page, (150, 80), (150, 280), (0, 0, 0), 14)
    cv2.line(page, (100, 90), (200, 90), (0, 0, 0), 14)
    region = polygon_region([(85, 60), (215, 60), (215, 300), (85, 300)], page.shape, True).mask
    assert measure(page, region)["edge"] > 0


def test_lean_follows_the_letters_and_its_direction():
    leans = [measure(*draw("solid", turn))["tilt"] for turn in (-12, 0, 12)]
    assert leans[0] < -4 and leans[1] == 0 and leans[2] > 4


def test_a_small_last_letter_counts_but_a_speck_beside_the_word_does_not():
    page = np.full((400, 300, 3), 255, np.uint8)
    cv2.line(page, (100, 100), (200, 100), (0, 0, 0), 12)
    cv2.line(page, (150, 100), (130, 160), (0, 0, 0), 12)
    region = polygon_region([(60, 60), (240, 60), (240, 260), (60, 260)], page.shape, True).mask
    alone = measure(page, region)
    assert not alone["vertical"]

    speck, small = page.copy(), page.copy()
    cv2.line(speck, (80, 125), (80, 145), (0, 0, 0), 12)
    cv2.line(small, (165, 215), (155, 235), (0, 0, 0), 12)
    assert measure(speck, region)["spine"] == alone["spine"]
    word = measure(small, region)
    assert word["vertical"] and word["spine"][-1]["y"] > 215


def test_specks_beside_thick_letters_do_not_matter():
    page = np.full((400, 400, 3), 255, np.uint8)
    cv2.line(page, (120, 100), (280, 100), (0, 0, 0), 44)
    cv2.line(page, (200, 100), (200, 300), (0, 0, 0), 44)
    region = polygon_region([(60, 40), (340, 40), (340, 360), (60, 360)], page.shape, True).mask
    alone = measure(page, region)
    cv2.circle(page, (236, 180), 3, (0, 0, 0), -1)
    beside = measure(page, region)
    assert beside["confident"] and beside["roughness"] == alone["roughness"]


def test_lines_of_text_are_captions():
    page = np.full((400, 300, 3), 255, np.uint8)
    for column in (110, 150, 190):
        for row in range(8):
            cv2.putText(page, "E", (column, 80 + row * 30), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (0, 0, 0), 3)
    region = polygon_region([(95, 45), (220, 45), (220, 310), (95, 310)], page.shape, True)
    assert measure(page, region.mask)["kind"] == "caption"


def test_nothing_to_read_falls_back_to_the_region():
    page = np.full((400, 300, 3), 255, np.uint8)
    region = polygon_region([(100, 50), (140, 50), (140, 250), (100, 250)], page.shape, True)
    style = measure(page, region.mask)
    assert not style["confident"] and style["vertical"]
    assert style["spine"][0]["y"] == 50 and style["spine"][-1]["y"] > 240


def test_styles_are_read_without_saving_and_survive_a_save(client, workspace, read_state):
    page, _ = draw("hollow")
    cv2.imwrite(str(workspace.parent / "original" / "page_01.png"), page)
    corners = [{"x": x, "y": y} for x, y in [(85, 60), (215, 60), (215, 300), (85, 300)]]
    bubble = {"id": 3, "points": corners, "en_text": "GULP", "is_sfx": True}
    before = read_state()
    response = client.post(f"{URL}/page/1/sfx-style", json={"bubbles": [bubble]})
    assert response.status_code == 200 and read_state() == before

    (found,) = response.json()["styles"]
    assert found["id"] == 3 and found["style"]["fill"] == "hollow"
    assert 45 < found["style"]["spine"][0]["x"] < 85  # relative to the region

    letters = {"word": list("GULP"), "changes": [{"at": 2, "x": 4.5, "y": -3, "turn": 20, "scale": 1.2}]}
    bubble["typeset"] = {"tilt": -12, "sfx": {
        **found["style"], "arrange": "stacked", "turn": 15, "curve": -0.5,
        "fill": "clear", "tint": -0.4, "capitals": "first",
        "edges": "torn", "stretch": 1.5, "grow": -0.25, "letters": letters,
    }}
    client.put(f"{URL}/page/1/typesetting", json={"bubbles": [bubble]})
    saved = read_state()["pages"][0]["bubbles"][0]
    assert saved["en_text"] == "GULP"
    sfx = saved["typeset"]["sfx"]
    assert (sfx["arrange"], sfx["turn"], sfx["curve"]) == ("stacked", 15, -0.5)
    assert (sfx["fill"], sfx["tint"], sfx["capitals"]) == ("clear", -0.4, "first")
    assert (sfx["edges"], sfx["stretch"], sfx["grow"]) == ("torn", 1.5, -0.25)
    assert sfx["letters"] == letters
    assert saved["typeset"]["tilt"] == -12
    assert saved["typeset"]["sfx"]["spine"] == found["style"]["spine"]
