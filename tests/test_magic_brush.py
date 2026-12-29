"""The brushes that tell lettering from artwork."""

import json

import cv2
import numpy as np
import pytest

from services.magic_brush import brushed_area, erase_all, erase_letters, restore_art
from services.page_eraser import Region, polygon_region
from test_inpainting import FakeLama, dotted_page, draw_letter, no_model

URL = "/api/workspace/chapter_test/page/1"


def test_a_brush_covers_its_way_and_a_single_dab():
    mask = brushed_area([(20, 50), (80, 50)], 10, (100, 100, 3))
    assert mask[50, 20:81].all() and mask[46, 50] and not mask[60].any()
    dab = brushed_area([(50, 50)], 20, (100, 100, 3))
    assert dab[50, 42:59].all() and not dab[50, 70]


def test_letters_go_and_the_dots_around_them_stay():
    page = dotted_page()
    letter = draw_letter(page)
    brushed = brushed_area([(110, 130), (170, 160)], 90, page.shape)
    output, changed = erase_letters(page, brushed, FakeLama)
    assert (np.abs(output[letter].astype(int) - 128) <= 1).all()
    assert changed[letter].all() and not changed[:90].any()
    assert (output[changed == 0] == page[changed == 0]).all()


def test_a_letter_that_is_partly_brushed_over_goes_as_a_whole():
    page = np.full((300, 300, 3), 230, np.uint8)
    letter = draw_letter(page)
    brushed = brushed_area([(120, 125), (180, 125)], 50, page.shape)
    output, _ = erase_letters(page, brushed, no_model, lambda *_: letter)
    assert (output == 230).all()
    # Just touching it is not enough
    corner = brushed_area([(182, 125)], 8, page.shape)
    output, _ = erase_letters(page, corner, no_model, lambda *_: letter)
    assert (output[letter] < 200).any(axis=1).mean() > 0.8


def test_a_long_letter_is_followed_to_its_end_but_the_next_one_stays():
    page = np.full((300, 300, 3), 230, np.uint8)
    ink = np.zeros((300, 300), bool)
    ink[140:155, 20:230] = ink[140:155, 236:290] = True
    page[ink] = 0

    def find(_, given):  # sees no further than 40 px, like the real one
        return ink & (cv2.dilate(given, np.ones((81, 81), np.uint8)) > 0)

    output, _ = erase_letters(page, brushed_area([(60, 147)], 90, page.shape), FakeLama, find)
    assert (output[140:155, 20:230] > 100).all()
    assert (output[140:155, 245:290] == 0).all()


def test_everything_under_the_brush_can_go():
    page = dotted_page()
    brushed = brushed_area([(100, 100)], 40, page.shape)
    output, changed = erase_all(page, brushed, FakeLama)
    assert (changed == brushed).all()
    assert (np.abs(output[brushed > 0].astype(int) - 128) <= 1).all()


@pytest.fixture
def damaged():
    """An original with a letter and an arm beside it, and a cleaned page that lost both."""
    original = np.full((300, 300, 3), 230, np.uint8)
    clean = original.copy()
    letter = draw_letter(original)
    arm = np.zeros((300, 300), bool)
    arm[90:220, 205:215] = True
    original[arm] = 40
    region = polygon_region([(100, 80), (225, 80), (225, 230), (100, 230)], (300, 300), True)
    return original, clean, letter, arm, region


def test_the_art_comes_back_without_the_letters(damaged):
    original, clean, letter, arm, region = damaged
    asked = []

    def find(_, given):
        asked.append(given)
        return letter

    brushed = brushed_area([(195, 85), (195, 225)], 50, original.shape)
    output, changed = restore_art(clean, original, brushed, [region], no_model, find)
    assert (output[arm] == 40).all() and (output[~arm] == 230).all()
    # What is brushed over is art, which the model has to be told
    assert not (asked[0] & brushed).any()
    assert not changed[:, :165].any()


def test_brushing_over_everything_still_leaves_the_letters_out(damaged):
    original, clean, letter, arm, region = damaged
    asked = []

    def find(_, given):
        asked.append(given)
        return letter

    brushed = np.full(clean.shape[:2], 255, np.uint8)
    output, _ = restore_art(clean, original, brushed, [region], no_model, find)
    assert (output[arm] == 40).all() and (output[letter] == 230).all()
    assert (asked[0] == region.mask).all()


def test_nothing_comes_back_where_there_was_only_lettering(damaged):
    original, clean, letter, _, region = damaged
    brushed = brushed_area([(120, 130), (175, 150)], 60, original.shape)
    output, changed = restore_art(clean, original, brushed, [region], no_model, lambda *_: letter)
    assert not changed.any() and (output == clean).all()


def test_art_comes_back_where_no_lettering_is_marked(damaged):
    original, clean, _, arm, _ = damaged
    brushed = brushed_area([(210, 95), (210, 215)], 30, original.shape)
    output, _ = restore_art(clean, original, brushed, [], no_model, lambda *_: pytest.fail())
    assert (output[100:210, 205:215] == 40).all()


def use(client, workspace, page=None, **stroke):
    shown = cv2.imread(str(workspace.parent / "original" / "page_01.png")) if page is None else page
    stroke = {"type": "magic-eraser", "points": [{"x": 95, "y": 103}], "brushSize": 60} | stroke
    return client.post(
        f"{URL}/magic",
        files={"picture": ("page.png", cv2.imencode(".png", shown)[1].tobytes())},
        data={"stroke": json.dumps(stroke)},
    )


def test_a_patch_is_saved_and_goes_away_with_its_page(client, workspace, read_state):
    patch = use(client, workspace).json()["patch"]
    assert patch["url"].startswith("/workspaces/chapter_test/patches/")
    file = workspace.parent / "patches" / patch["url"].split("/")[-1]
    pixels = cv2.imread(str(file), cv2.IMREAD_UNCHANGED)
    assert (pixels[pixels[..., 3] > 0][:, :3] == 255).all()  # paper instead of the letter
    assert 60 < patch["x"] < 95 and 60 < patch["y"] < 115

    stroke = {"points": [{"x": 95, "y": 103}], "brushSize": 60, "type": "magic-eraser", "patch": patch}
    assert client.put(f"{URL}/strokes", json={"strokes": [stroke]}).status_code == 200
    assert read_state()["pages"][0]["redrawingStrokes"][0]["patch"] == patch

    # What the magic eraser removed is lettering for the magic restore, though nothing is marked
    clean = np.full((200, 300, 3), 255, np.uint8)
    cv2.rectangle(clean, (50, 50), (150, 150), (0, 0, 0), 2)
    assert use(client, workspace, clean, type="magic-restore").json()["patch"] is None

    client.delete(URL)
    assert not list((workspace.parent / "patches").iterdir())


def test_a_brush_over_bare_paper_changes_nothing(client, workspace):
    response = use(client, workspace, points=[{"x": 250, "y": 100}])
    assert (response.status_code, response.json()["patch"]) == (200, None)
    assert not (workspace.parent / "patches").exists()


def test_pictures_of_other_pages_and_unreadable_strokes_are_refused(client, workspace):
    assert use(client, workspace, np.zeros((20, 20, 3), np.uint8)).status_code == 422
    assert use(client, workspace, points=[]).status_code == 422
    assert use(client, workspace, type="eraser").status_code == 422
