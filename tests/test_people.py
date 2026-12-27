"""Finding characters on the pages and who says what, with a stand-in for the model."""

import json
from types import SimpleNamespace

import cv2
import numpy as np
import pytest

from characters import speakers, weights
from characters.finder import CharacterFinder
from characters.grouping import Seen, group
from services import character_download, people_store

LOOKS = {name: np.eye(768, dtype=np.float32)[i] for i, name in enumerate(("Ritsu", "Sana", "Cat"))}


def like(name, seed=0):
    """Someone who looks nearly like that."""
    looks = LOOKS[name] + np.random.default_rng(seed).normal(0, 0.01, 768)
    return (looks / np.linalg.norm(looks)).astype(np.float32)


def test_groups_the_same_person_across_pages():
    people = [Seen(f"p{page}", n, like(who, page)) for page in range(3)
              for n, who in enumerate(("Ritsu", "Sana"))]
    assert sorted(map(sorted, group(people))) == [[0, 2, 4], [1, 3, 5]]
    assert group([]) == []
    assert group(people[:1]) == [[0]]


def test_never_joins_two_people_of_one_page_or_two_characters():
    twins = [Seen("p1", 0, like("Ritsu", 1)), Seen("p1", 1, like("Ritsu", 2))]
    assert len(group(twins)) == 2
    known = [Seen("p1", 0, like("Ritsu", 1), "a"), Seen("p2", 0, like("Ritsu", 2), "b")]
    assert len(group(known)) == 2
    # Nor through someone in between
    assert len(group([*known, Seen("p3", 0, like("Ritsu", 3))])) == 2
    # The page's own groups count, even for someone who looks different from behind
    assert group([Seen("p1", 0, like("Ritsu")), Seen("p1", 0, like("Sana"))]) == [[0, 1]]


def test_finder_reads_what_the_networks_say():
    """Two people, one of them found twice, and a text with a tail, on a page 300 by 200."""
    kinds = np.full((5, 4), -9.0, np.float32)
    for i, (kind, sure) in enumerate([(0, 3), (0, 2), (1, 3), (1, 1), (3, 2)]):
        kinds[i, kind] = sure
    boxes = np.array(
        [[0.5, 0.5, 0.2, 0.5], [0.1, 0.5, 0.2, 0.5], [0.8, 0.2, 0.1, 0.2], [0.8, 0.2, 0.1, 0.19],
         [0.7, 0.3, 0.02, 0.02]], np.float32,
    )
    asked = []

    class Pages:
        def run(self, names, inputs):
            asked.append(inputs["page"].shape)
            return kinds, boxes, np.zeros((10, 2), np.float32)

    class Looks:
        def run(self, names, inputs):
            asked.append(inputs["people"].shape)
            return [np.stack([LOOKS["Ritsu"], LOOKS["Sana"]]) * 7]

    def link(size, answer):
        layers = [np.zeros((4, size)), np.zeros((4, 4)), np.zeros((1, 4))]
        return {f"w{i}": w for i, w in enumerate(layers)} | {
            "b0": np.zeros(4), "b1": np.zeros(4), "b2": np.full(1, answer),
        }

    links = {
        f"{name}_{part}": values
        for name, size, answer in (("same", 2 * 770 + 2, -9), ("speaker", 6, 9), ("tail", 4, 9))
        for part, values in link(size, answer).items()
    }
    found = CharacterFinder(Pages(), Looks(), links)(np.full((200, 300), 255, np.uint8))
    assert asked == [(1, 3, 800, 1200), (2, 3, 224, 224)]
    assert np.allclose(found.people, [[120, 50, 180, 150], [0, 50, 60, 150]], atol=1e-3)
    assert np.allclose(np.linalg.norm(found.looks, axis=1), 1)
    assert found.groups == [0, 1]
    assert len(found.texts) == 1 and found.speakers.shape == (1, 2)
    assert found.speakers.min() > 0.99 and found.tails[0] > 0.99


def box(x1, y1, x2, y2):
    return [{"x": x1, "y": y1}, {"x": x2, "y": y1}, {"x": x2, "y": y2}, {"x": x1, "y": y2}]


def test_only_bubbles_with_a_tail_get_a_speaker():
    def find(tail, said_by, who, text=(10, 10, 50, 50)):
        texts = [{"box": text, "tail": tail, "said_by": said_by}]
        return speakers.find([(7, box(0, 0, 60, 60))], texts, who)

    assert find(0.9, [0.2, 0.8], ["ritsu", "sana"]) == {7: "sana"}
    assert find(0.1, [0.2, 0.8], ["ritsu", "sana"]) == {}
    assert find(0.9, [0.2, 0.3], ["ritsu", "sana"]) == {}
    assert find(0.9, [0.6, 0.8], ["ritsu", None]) == {}  # likely someone nobody has named
    assert find(0.9, [0.2, 0.8], ["ritsu", "sana"], (50, 50, 200, 200)) == {}
    assert find(0.9, [], []) == {}


# On a page 300 wide and 200 high: Ritsu on the left says the bubble, Sana is on the right.
FOUND = SimpleNamespace(
    people=np.array([[0, 60, 40, 180], [200, 20, 290, 190]], np.float32),
    groups=[0, 1],
    looks=np.stack([like("Ritsu"), like("Sana")]),
    texts=np.array([[70, 70, 130, 130]], np.float32),
    tails=np.array([0.9]),
    speakers=np.array([[0.9, 0.1]]),
)
BUBBLE = {"id": 1, "points": box(50, 50, 150, 150), "ja_text": "おはよう", "en_text": ""}


@pytest.fixture
def chapter(client, workspace, stub_model):
    """Three pages in one chapter, a finder that sees the same two people on each, and helpers."""
    state = json.loads(workspace.read_text(encoding="utf-8"))
    first = state["pages"][0] | {"detected": True, "bubbles": [BUBBLE]}
    state["pages"] = [first | {"page_id": f"page_0{n}"} for n in (1, 2, 3)]
    workspace.write_text(json.dumps(state), encoding="utf-8")
    series = client.get("/api/series").json()["series"][0]["series_id"]
    looked = []
    stub_model("get_character_finder", lambda page: looked.append(page.shape) or FOUND)

    def know(*names, **more):
        people = [{"id": n.lower(), "en": n, **more.get(n, {})} for n in names]
        assert client.put(f"/api/series/{series}/knowledge", json={"characters": people}).is_success

    def look(page, recognise=True):
        url = f"/api/workspace/{workspace.parent.name}/page/{page}/people"
        return client.post(url, json={"recognise": recognise}).json()

    def unknown():
        return client.post(f"/api/series/{series}/people/recognise").json()["unknown"]

    def say(people, who):
        return client.post(f"/api/series/{series}/people/who", json={"people": people, "who": who})

    return SimpleNamespace(
        id=workspace.parent.name, series=series, looked=looked,
        know=know, look=look, unknown=unknown, say=say,
        pictures=lambda who: client.get(f"/api/series/{series}/people/{who}").json(),
    )


def test_naming_people_gives_every_later_page_its_speakers(client, chapter):
    url = f"/api/series/{chapter.series}/people"
    assert client.get(url).json()["chapters"] == [
        {"workspace_id": chapter.id, "pages": 3, "new": ["1", "2", "3"]}
    ]
    for page in "12":
        assert chapter.look(page, recognise=False) == {"looked": True, "speakers": {}}
    chapter.look("1")
    assert chapter.looked == [(200, 300)] * 2  # a page is only looked at once
    assert client.get(url).json()["chapters"][0]["new"] == ["3"]

    assert chapter.unknown() == []  # twice is not often enough
    chapter.look("3", recognise=False)
    ritsu, sana = chapter.unknown()
    assert (len(ritsu["people"]), ritsu["pages"]) == (3, 3)
    assert ritsu["face"] == {"workspace_id": chapter.id, "page_id": ritsu["face"]["page_id"],
                             "x": 0, "y": 60, "size": 40}

    chapter.know("Ritsu")
    assert chapter.say(ritsu["people"][:1], "ritsu").is_success
    left = chapter.unknown()  # the others are recognised by that one
    assert [g["people"][0]["index"] for g in left] == [1]
    assert len(chapter.pictures("ritsu")["people"]) == 3
    assert client.get(f"/api/workspace/{chapter.id}/page/2/people").json()["speakers"] == {"1": "ritsu"}

    chapter.say(sana["people"], "nobody")
    assert chapter.unknown() == []
    assert chapter.pictures("ritsu")["face"]["size"] == 40
    assert chapter.pictures("sana") == {"people": [], "face": None}


def test_one_page_is_recognised_right_away(chapter):
    chapter.know("Ritsu")
    chapter.look("1")
    chapter.say([{"workspace_id": chapter.id, "page_id": "1", "index": 0}], "ritsu")
    assert chapter.look("2") == {"looked": True, "speakers": {"1": "ritsu"}}


def test_merging_keeps_the_pictures_and_deleting_makes_them_unknown(chapter):
    chapter.know("Ritsu", "Rits")
    for page in "123":
        chapter.look(page, recognise=False)
    chapter.say(chapter.unknown()[0]["people"], "rits")

    chapter.know("Ritsu", Ritsu={"also": ["rits"]})
    assert len(chapter.pictures("ritsu")["people"]) == 3
    assert chapter.look("1")["speakers"] == {"1": "ritsu"}

    chapter.know("Sana")
    assert len(chapter.unknown()) == 2
    assert chapter.look("1")["speakers"] == {}


def test_a_picture_can_be_moved_to_someone_else(chapter):
    chapter.know("Ritsu", "Sana")
    for page in "123":
        chapter.look(page, recognise=False)
    pictures = chapter.unknown()[0]["people"]
    chapter.say(pictures, "ritsu")
    chapter.say(pictures[:1], "sana")
    chapter.unknown()  # what the user said is not changed by looking again
    assert pictures[0] in chapter.pictures("sana")["people"]
    assert len(chapter.pictures("ritsu")["people"]) == 2


def test_wrong_requests_change_nothing(client, chapter):
    chapter.look("1", recognise=False)
    here = {"workspace_id": chapter.id, "page_id": "1", "index": 0}
    assert chapter.say([here | {"index": 5}], "ritsu").status_code == 404
    assert chapter.say([here | {"workspace_id": "../elsewhere"}], "ritsu").status_code == 404
    assert chapter.say([here | {"page_id": "2"}], "ritsu").status_code == 404
    assert chapter.say([here], "no spaces").status_code == 422
    assert all(p["who"] is None for p in people_store.load(chapter.id)["page_01"]["people"])


def test_pictures_are_cut_from_the_page(client, chapter):
    chapter.look("1", recognise=False)
    url = f"/api/workspace/{chapter.id}/page/1/people"
    image = client.get(f"{url}/1").content
    assert cv2.imdecode(np.frombuffer(image, np.uint8), cv2.IMREAD_COLOR).shape == (170, 90, 3)
    assert client.get(f"{url}/2").status_code == 404
    assert client.get(f"/api/workspace/{chapter.id}/page/2/people/0").status_code == 404


def test_gemini_is_told_who_speaks(client, chapter, read_state):
    preview = f"/api/workspace/{chapter.id}/page/1/translate/preview"
    chapter.know("Ritsu", "Sana")

    def sent():
        request = client.get(preview).json()["request"]
        return request["instructions"], request["text"]

    before = sent()
    assert before[1] == "1|bubble|おはよう" and '"by"' not in before[0]
    chapter.look("1")
    chapter.say([{"workspace_id": chapter.id, "page_id": "1", "index": 0}], "ritsu")
    instructions, text = sent()
    assert text == "1|bubble by Ritsu|おはよう"
    assert '"by"' in instructions and "who says each line" not in instructions

    def choose(speaker):
        bubble = {**BUBBLE, "speaker": speaker}
        client.put(f"/api/workspace/{chapter.id}/page/1/bubbles", json={"bubbles": [bubble]})
        assert read_state()["pages"][0]["bubbles"][0]["speaker"] == speaker
        return sent()

    assert choose("sana")[1] == "1|bubble by Sana|おはよう"
    assert choose("") == before
    assert choose("deleted")[1] == "1|bubble by Ritsu|おはよう"


def test_works_without_the_download(client, chapter, stub_model):
    stub_model("get_character_finder", None)
    url = f"/api/workspace/{chapter.id}/page/1/people"
    assert client.get(url).json() == {"looked": False, "speakers": {}}
    assert client.post(url, json={}).status_code == 409


# --- the download ---


class Website:
    """Serves parts of a file, and can break off."""

    def __init__(self, data, breaks_after=None):
        self.data, self.breaks_after, self.asked = data, breaks_after, []

    def __call__(self, request, timeout):
        start, end = map(int, request.get_header("Range").removeprefix("bytes=").split("-"))
        self.asked.append((start, end))
        part = self.data[start : end + 1]
        if self.breaks_after is not None:
            part, self.breaks_after = part[: self.breaks_after], None
        chunks = iter([part[:100], part[100:], b""])
        answer = SimpleNamespace(status=206, read=lambda size: next(chunks))
        answer.__enter__ = lambda: answer
        return Answer(answer)


class Answer:
    def __init__(self, answer):
        self.answer = answer

    def __enter__(self):
        return self.answer

    def __exit__(self, *_):
        return False


@pytest.fixture
def original(monkeypatch, tmp_path):
    """A small original with a weight, and the plan to get it."""
    import hashlib

    import download_models

    values = np.arange(90, dtype="<f4")
    data = b"x" * 40 + values.tobytes() + b"y" * 9
    plan = {
        "size": 6 * 15 * 2, "parts": [[40, 40 + 160], [40 + 160, 40 + 360]],
        "source": {"a": [0, [6, 15]]}, "target": [["turned", "a", "<f2"]], "links": {},
        "sha256": hashlib.sha256(values.reshape(6, 15).T.astype("<f2").tobytes()).hexdigest(),
    }
    monkeypatch.setattr(weights, "read_plan", lambda: plan)
    monkeypatch.setattr(download_models, "MODELS_DIR", tmp_path / "models")
    monkeypatch.setattr(character_download, "_problem", "")
    monkeypatch.setattr(character_download, "_worker", None)
    return data, plan


def test_download_goes_on_where_it_stopped(client, original, monkeypatch):
    data, plan = original
    site = Website(data, breaks_after=130)
    monkeypatch.setattr(weights.urllib.request, "urlopen", site)
    assert client.get("/api/character-finder").json()["state"] == "missing"

    client.post("/api/character-finder/download")
    character_download._worker.join()
    status = client.get("/api/character-finder").json()
    assert (status["state"], status["done"], status["total"]) == ("failed", 130, 360)
    assert "connection" in status["problem"]

    client.post("/api/character-finder/download")
    character_download._worker.join()
    assert client.get("/api/character-finder").json()["state"] == "ready"
    assert site.asked == [(40, 199), (170, 199), (200, 399)]
    made = np.fromfile(character_download.target(), "<f2").reshape(15, 6)
    assert np.array_equal(made.T.ravel(), np.arange(90))
    assert [f.name for f in character_download.target().parent.iterdir()] == ["characters.bin"]


def test_a_damaged_download_starts_over(client, original, monkeypatch):
    data, plan = original
    monkeypatch.setattr(weights.urllib.request, "urlopen", Website(b"\0" * len(data)))
    client.post("/api/character-finder/download")
    character_download._worker.join()
    status = client.get("/api/character-finder").json()
    assert (status["state"], status["done"]) == ("failed", 0)
    assert "damaged" in status["problem"]


def test_the_plan_fits_together():
    """That every number of the networks is described, and comes from what is downloaded."""
    plan = weights.read_plan()
    downloaded = sum(end - start for start, end in plan["parts"])
    assert plan["parts"] == sorted(plan["parts"])
    for place, shape in plan["source"].values():
        assert 0 <= place and place + 4 * np.prod(shape) <= downloaded
    sizes = [{"<f2": 2, "<f4": 4}[kind] for *_, kind in plan["target"]]
    assert len(sizes) == len(plan["target"]) and all(how in weights.MAKE for how, *_ in plan["target"])
    for place, shape in plan["links"].values():
        assert place + 4 * np.prod(shape) <= plan["size"]
    for name in ("page.onnx", "looks.onnx"):
        layout = (weights.HERE / name).read_bytes()
        assert b"characters.bin" in layout and len(layout) < 2_000_000
        assert b"Users" not in layout
