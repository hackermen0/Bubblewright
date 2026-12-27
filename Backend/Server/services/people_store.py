"""The people that were found on the pages of a chapter, and which character each of them is.

They are kept in people.json in the folder of the chapter. A person has a box, what they look
like, and `who`: the id of a character, NOBODY with a number for someone the user doesn't want to
know about, or None while nobody has said.
"""

import base64
import io
import json
import os
import uuid

import numpy as np
# pyrefly: ignore [missing-import]
from fastapi import HTTPException
from PIL import Image

import dependencies
from characters import speakers
from characters.grouping import Seen, group
from services import series_store
from services import workspace_store as store

FILENAME = "people.json"
NOBODY = "nobody"
PICTURE_SIZE = 220  # pixels
# Smaller groups are mostly bystanders, hands and feet.
FEWEST_PICTURES, FEWEST_PAGES = 3, 2
MOST_GROUPS = 20

Place = tuple[str, str, int]  # chapter, page and number on it


def load(workspace_id: str) -> dict[str, dict]:
    """What was found on each page that was looked at, by page_id."""
    path = store.session_dir(workspace_id) / FILENAME
    with store._lock:
        if not path.exists():
            return {}
        return json.loads(path.read_text(encoding="utf-8"))


def _save(workspace_id: str, pages: dict[str, dict]) -> None:
    path = store.session_dir(workspace_id) / FILENAME
    draft = path.with_suffix(".tmp")
    with store._lock:
        draft.write_text(json.dumps(pages, separators=(",", ":")), encoding="utf-8")
        os.replace(draft, path)


def look(workspace_id: str, page_id: str) -> None:
    """Find the people on a page, unless that was done before: the original never changes."""
    _, page = store.load_page(workspace_id, page_id)
    if page["page_id"] in load(workspace_id):
        return
    finder = dependencies.get_character_finder()
    if finder is None:
        raise HTTPException(status_code=409, detail="The character finder is not downloaded yet.")
    with Image.open(store.original_image_path(workspace_id, page)) as image:
        found = finder(np.asarray(image.convert("L")))
    result = {
        "people": [
            {"box": _rounded(box), "group": same, "looks": _packed(looks), "who": None}
            for box, same, looks in zip(found.people, found.groups, found.looks)
        ],
        "texts": [
            {"box": _rounded(box), "tail": round(float(tail), 2), "said_by": _rounded(said_by, 2)}
            for box, tail, said_by in zip(found.texts, found.tails, found.speakers)
        ],
    }
    with store._lock:
        _save(workspace_id, load(workspace_id) | {page["page_id"]: result})


def _rounded(values: np.ndarray, places: int = 1) -> list[float]:
    return [round(float(value), places) for value in values]


def _packed(looks: np.ndarray) -> str:
    return base64.b64encode(looks.astype("<f2").tobytes()).decode("ascii")


def _unpacked(looks: str) -> np.ndarray:
    return np.frombuffer(base64.b64decode(looks), "<f2").astype(np.float32)


def names_of(known: dict) -> dict[str, str]:
    """The character for every id, also those of characters that were merged into another."""
    return {id_: c["id"] for c in known["characters"] for id_ in (c["id"], *c["also"])}


def _who(person: dict, ids: dict[str, str]) -> str | None:
    who = person["who"]
    # A character that was deleted is unknown again.
    return who if who and who.startswith(NOBODY) else ids.get(who)


def _everyone(series_id: str) -> tuple[list[Place], list[Seen], list[dict]]:
    """All people in a series: where they are, what they look like, and how they are stored."""
    ids = names_of(series_store.knowledge(series_id))
    places, seen, stored = [], [], []
    for chapter in series_store.chapters_of(series_id):
        workspace_id = chapter["workspace_id"]
        found = load(workspace_id)
        for page in store.load_state(workspace_id)["pages"]:
            for i, person in enumerate(found.get(page["page_id"], {}).get("people", [])):
                places.append((workspace_id, number(page["page_id"]), i))
                looks = _unpacked(person["looks"])
                key = f"{workspace_id} {page['page_id']}"
                seen.append(Seen(key, person["group"], looks, _who(person, ids)))
                stored.append(person)
    return places, seen, stored


def number(page_id: str) -> str:
    """How the editor names a page."""
    return str(int(page_id.replace("page_", "")))


def recognise(series_id: str, workspace_id: str | None = None) -> None:
    """Find the known characters among those still unknown, in one chapter or all of them."""
    with store._lock:
        places, seen, _ = _everyone(series_id)
        new: dict[str, list[Place]] = {}
        for chapter in dict.fromkeys(place[0] for place in places):
            if workspace_id not in (None, chapter):
                continue
            wanted = [i for i, s in enumerate(seen) if s.who or places[i][0] == chapter]
            for members in group([seen[i] for i in wanted]):
                members = [wanted[i] for i in members]
                who = next((seen[i].who for i in members if seen[i].who), None)
                if who:
                    new.setdefault(who, []).extend(places[i] for i in members if not seen[i].who)
        for who, their_places in new.items():
            _set(their_places, who)


def unknown(series_id: str) -> list[dict]:
    """People who come back and are no known character yet, the most frequent first."""
    places, seen, stored = _everyone(series_id)
    left = [i for i, s in enumerate(seen) if not s.who]
    found = []
    for members in group([seen[i] for i in left]):
        members = [left[i] for i in members]
        pages = {places[i][:2] for i in members}
        if len(members) < FEWEST_PICTURES or len(pages) < FEWEST_PAGES:
            continue
        members = _most_typical_first(members, seen)
        found.append(
            {
                "people": [_as_reference(places[i]) for i in members],
                "pages": len(pages),
                "face": _face([(places[i], stored[i]) for i in members]),
            }
        )
    return sorted(found, key=lambda g: -len(g["people"]))[:MOST_GROUPS]


def _as_reference(place: Place) -> dict:
    return dict(zip(("workspace_id", "page_id", "index"), place))


def _most_typical_first(members: list[int], seen: list[Seen]) -> list[int]:
    middle = np.sum([seen[i].looks for i in members], 0)
    return sorted(members, key=lambda i: -float(seen[i].looks @ middle))


def _face(typical_first: list[tuple[Place, dict]]) -> dict:
    """A square around a face: the largest of the typical ones. Heads are at the top of a box."""

    def size(item):
        x1, y1, x2, y2 = item[1]["box"]
        return min(x2 - x1, y2 - y1)

    place, person = max(typical_first[: len(typical_first) // 3 + 1], key=size)
    x1, y1, x2, _ = person["box"]
    side = size((place, person))
    return {
        "workspace_id": place[0], "page_id": place[1],
        "x": (x1 + x2 - side) / 2, "y": y1, "size": side,
    }


def face_of(series_id: str, who: str) -> dict | None:
    """Where a face for a character can be cut from the pages, if they were found on any."""
    places, seen, stored = _everyone(series_id)
    members = _most_typical_first([i for i, s in enumerate(seen) if s.who == who], seen)
    return _face([(places[i], stored[i]) for i in members]) if members else None


def pictures_of(series_id: str, who: str) -> list[dict]:
    """Everywhere a character was found, in reading order."""
    places, seen, _ = _everyone(series_id)
    return [_as_reference(place) for place, s in zip(places, seen) if s.who == who]


def say_who(series_id: str, people: list[Place], who: str) -> None:
    """`who` is a character or NOBODY. Later pages are compared with these."""
    with store._lock:
        chapters = {c["workspace_id"] for c in series_store.chapters_of(series_id)}
        if not {place[0] for place in people} <= chapters:
            raise HTTPException(status_code=404, detail="That chapter is not in this series.")
        _set(people, f"{NOBODY}-{uuid.uuid4().hex[:8]}" if who == NOBODY else who)


def _set(people: list[Place], who: str) -> None:
    for workspace_id in {place[0] for place in people}:
        pages = load(workspace_id)
        by_number = {number(page_id): page for page_id, page in pages.items()}
        for chapter, page_number, i in people:
            if chapter != workspace_id:
                continue
            try:
                by_number[page_number]["people"][i]["who"] = who
            except (KeyError, IndexError):
                raise HTTPException(status_code=404, detail="That person is not there.") from None
        _save(workspace_id, pages)


def picture(workspace_id: str, page_id: str, index: int) -> bytes:
    """Someone cut out of a page, as a small JPEG."""
    _, page = store.load_page(workspace_id, page_id)
    people = load(workspace_id).get(page["page_id"], {}).get("people", [])
    if not 0 <= index < len(people):
        raise HTTPException(status_code=404, detail="That person is not there.")
    with Image.open(store.original_image_path(workspace_id, page)) as image:
        x1, y1, x2, y2 = people[index]["box"]
        left, top = max(0, min(int(x1), image.width - 8)), max(0, min(int(y1), image.height - 8))
        right, bottom = min(int(x2), image.width), min(int(y2), image.height)
        cut = image.convert("RGB").crop((left, top, max(left + 8, right), max(top + 8, bottom)))
    cut.thumbnail((PICTURE_SIZE, PICTURE_SIZE))
    file = io.BytesIO()
    cut.save(file, "JPEG", quality=85)
    return file.getvalue()


def was_looked_at(workspace_id: str, page: dict) -> bool:
    return page["page_id"] in load(workspace_id)


def found_speakers(workspace_id: str, page: dict, known: dict) -> dict[int, str]:
    """The characters who say the bubbles of a page, by bubble id. Only where that is likely."""
    found = load(workspace_id).get(page["page_id"])
    if not found:
        return {}
    ids = names_of(known)
    who = [_who(person, ids) for person in found["people"]]
    spoken = [b for b in page["bubbles"] if b["points"] and not b.get("is_sfx")]
    bubbles = [(b["id"], b["points"]) for b in spoken]
    said = speakers.find(bubbles, found["texts"], who)
    return {bubble: person for bubble, person in said.items() if not person.startswith(NOBODY)}


def all_speakers(workspace_id: str, page: dict, known: dict) -> dict[int, str]:
    """The same, with what the user chose for a bubble in place of what was found."""
    ids = names_of(known)
    said = found_speakers(workspace_id, page, known)
    for bubble in page["bubbles"]:
        chosen = bubble.get("speaker")
        if chosen == "":
            said.pop(bubble["id"], None)
        elif chosen in ids:
            said[bubble["id"]] = ids[chosen]
    return said


def present(workspace_id: str, page: dict, known: dict) -> set[str]:
    """The characters who can be seen on a page."""
    ids = names_of(known)
    people = load(workspace_id).get(page["page_id"], {}).get("people", [])
    return {ids[p["who"]] for p in people if p["who"] in ids}
