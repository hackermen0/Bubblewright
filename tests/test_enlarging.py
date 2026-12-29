"""Pages at twice their size, for exports."""

from types import SimpleNamespace

import cv2
import numpy as np
import pytest

from services import page_enlarger

URL = "/api/workspace/chapter_test/page/1/enlarge"


class Doubler:
    """Like the model it leaves out 8 px on each side, but it only repeats every pixel."""

    def __init__(self):
        self.runs = 0

    def get_inputs(self):
        return [SimpleNamespace(name="x")]

    def run(self, _, inputs):
        self.runs += 1
        picture = inputs["x"]
        assert picture.shape[2] % 16 == picture.shape[3] % 16 == 0
        return [picture[:, :, 8:-8, 8:-8].repeat(2, axis=2).repeat(2, axis=3)]


def larger(page, model):
    output = np.empty((2 * page.shape[0], 2 * page.shape[1], 3), np.uint8)
    for _ in page_enlarger.enlarge(page, output, model):
        pass
    return output


def doubled(page):
    return page.repeat(2, axis=0).repeat(2, axis=1)


@pytest.mark.parametrize("size", [(1137, 800), (217, 216), (433, 31), (5, 3)])
def test_every_pixel_ends_up_in_its_place(size):
    page = np.random.default_rng(0).integers(0, 256, (*size, 3), np.uint8)
    assert (larger(page, Doubler()) == doubled(page)).all()


def test_blank_and_repeated_pieces_need_no_model():
    model = Doubler()
    page = np.full((400, 400, 3), (10, 200, 90), np.uint8)
    assert (larger(page, model) == (10, 200, 90)).all() and model.runs == 0
    page[50, 50] = 0  # in one of the four pieces
    assert (larger(page, model) == doubled(page)).all() and model.runs == 1
    larger(page, model)
    assert model.runs == 1


def test_grey_art_stays_grey():
    class Tinting(Doubler):
        def run(self, *inputs):
            answer = super().run(*inputs)[0]
            answer[:, 0] += 0.1
            return [answer]

    page = np.zeros((40, 40, 3), np.uint8)
    page[10:20] = 128
    assert np.ptp(larger(page, Tinting()), axis=2).max() == 0
    page[10:20] = (128, 128, 90)
    assert np.ptp(larger(page, Tinting()), axis=2).max() > 0


def send(client, picture):
    png = cv2.imencode(".png", picture)[1].tobytes()
    return client.post(URL, files={"picture": ("page.png", png)})


def test_the_larger_page_is_kept_until_the_page_is_deleted(client, workspace, stub_model):
    model = stub_model("get_enlarger_session", Doubler())
    page = np.random.default_rng(0).integers(0, 256, (40, 30, 3), np.uint8)
    for _ in range(2):
        response = send(client, page)
        assert response.headers["content-type"] == "image/png"
        answer = cv2.imdecode(np.frombuffer(response.content, np.uint8), cv2.IMREAD_COLOR)
        assert (answer == doubled(page)).all()
    assert model.runs == 1

    # Only the newest few states of a page are kept
    for value in range(5):
        page[0, 0] = value
        assert send(client, page).status_code == 200
    folder = workspace.parent / "enlarged"
    assert len(list(folder.iterdir())) == 3

    client.delete("/api/workspace/chapter_test/page/1")
    assert not list(folder.iterdir())


def test_what_is_not_a_picture_is_refused(client, workspace):
    assert client.post(URL, files={"picture": ("page.png", b"nothing")}).status_code == 422
