import cv2
import numpy as np
from ocr.joined import parts_of, pictures_of_parts
from ocr.processor import MangaOCRProcessor
from PIL import Image


def shape_of(*circles, box=None):
    """A shape made of circles, given as x, y and radius."""
    shape = np.zeros((300, 300), np.uint8)
    for x, y, radius in circles:
        cv2.circle(shape, (x, y), radius, 1, -1)
    if box:
        left, top, right, bottom = box
        shape[top:bottom, left:right] = 1
    return shape


def outline_of(shape):
    (outline,), _ = cv2.findContours(shape, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    return [{"x": float(x), "y": float(y)} for x, y in outline[:, 0]]


def circles_in(parts, *circles):
    """For each part, which circles have their centre in it."""
    return [[c for c, (x, y) in enumerate(circles) if part[y, x]] for part in parts]


THREE = shape_of((220, 60, 50), (155, 130, 50), (90, 200, 50))
TWO = shape_of((200, 90, 60), (115, 165, 60))


def page_with(marks, shape, paper=255, ink=0):
    """A grey page with `shape` in `paper`, and a mark of its own width in each place."""
    page = np.where(shape > 0, paper, 128).astype(np.uint8)
    for x, y, width in marks:
        page[y - 10 : y + 10, x - width // 2 : x + width // 2] = ink
    return Image.fromarray(page).convert("RGB")


def test_joined_bubbles_are_cut_at_their_necks():
    assert sorted(circles_in(parts_of(TWO), (200, 90), (115, 165))) == [[0], [1]]
    three = circles_in(parts_of(THREE), (220, 60), (155, 130), (90, 200))
    assert sorted(three) == [[0], [1], [2]]
    assert sum(part.sum() for part in parts_of(THREE)) > 0.98 * THREE.sum()


def test_one_bubble_stays_whole():
    circle, tail = (150, 150, 80), (145, 220, 155, 270)
    for shape in (shape_of(circle), shape_of(circle, box=tail), shape_of(box=(20, 20, 280, 90))):
        assert len(parts_of(shape)) == 1
    page = page_with([(150, 150, 20)], shape_of(circle))
    assert pictures_of_parts(page, outline_of(shape_of(circle))) == []


def test_parts_are_read_from_the_right_and_cropped_to_their_lettering():
    marks = [(90, 200, 10), (155, 130, 20), (220, 60, 30)]
    for paper, ink in ((255, 0), (0, 255)):
        pictures = pictures_of_parts(page_with(marks, THREE, paper, ink), outline_of(THREE))
        assert [p.size for p in pictures] == [(34, 24), (24, 24), (14, 24)]
        assert all(p.getpixel((0, 0)) == paper for p in pictures)


def test_a_part_without_lettering_is_no_bubble_of_its_own():
    page = page_with([(200, 90, 20)], TWO)
    assert pictures_of_parts(page, outline_of(TWO)) == []


def test_a_shape_beside_the_page_is_left_alone():
    beside = [{"x": x, "y": y} for x, y in ((-50, 10), (-10, 10), (-10, 60))]
    assert pictures_of_parts(page_with([], TWO), beside) == []


def test_joined_bubbles_get_a_line_each(tmp_path):
    processor = MangaOCRProcessor.__new__(MangaOCRProcessor)
    processor.read = lambda picture, keep=None: str(picture.width)
    path = tmp_path / "page.png"
    page_with([(200, 90, 30), (115, 165, 20)], TWO).save(path)
    joined = {"id": 1, "points": outline_of(TWO)}
    effect = {**joined, "id": 2, "is_sfx": True}
    single = {"id": 3, "points": outline_of(shape_of((200, 90, 60)))}

    results = processor.extract_page_texts(str(path), [joined, effect, single])
    texts = [result["original_text"] for result in results]
    assert texts[0] == "34\n24"
    assert "\n" not in texts[1] + texts[2]


def test_pieces_of_the_outline_are_not_read_as_lettering(tmp_path):
    processor = MangaOCRProcessor.__new__(MangaOCRProcessor)
    # In the picture, which starts 5 pixels before the shape.
    found = [("ー", 5, 90), ("か", 5, 90), ("…", 90, 90), ("ー", 60, 90)]
    processor.read = lambda picture, keep=lambda *letter: True: "".join(
        letter for letter, x, y in found if keep(letter, x, y)
    )
    path = tmp_path / "page.png"
    page_with([], TWO).save(path)
    square = [{"x": x, "y": y} for x, y in ((50, 50), (250, 50), (250, 250), (50, 250))]

    bubble, effect = {"id": 1, "points": square}, {"id": 2, "points": square, "is_sfx": True}
    results = processor.extract_page_texts(str(path), [bubble, effect])
    assert [result["original_text"] for result in results] == ["か…ー", "ーか…ー"]
