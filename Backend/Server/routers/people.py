"""Finding characters on the pages, and who says what. An optional part, with its own download."""

# pyrefly: ignore [missing-import]
from fastapi import APIRouter, Response

from models import LookRequest, WhoRequest
from services import character_download, people_store, series_store
from services import workspace_store as store

router = APIRouter(prefix="/api")


@router.get("/character-finder")
def get_status():
    return character_download.status()


@router.post("/character-finder/download")
def start_download():
    """Only after the user has agreed to the licence."""
    character_download.start()
    return character_download.status()


@router.get("/workspace/{workspace_id}/page/{page_id}/people")
def get_speakers(workspace_id: str, page_id: str):
    """Who says the bubbles of a page, as far as it was worked out."""
    _, page = store.load_page(workspace_id, page_id)
    known = series_store.knowledge(series_store.of_chapter(workspace_id)["series_id"])
    return {
        "looked": people_store.was_looked_at(workspace_id, page),
        "speakers": people_store.found_speakers(workspace_id, page, known),
    }


@router.post("/workspace/{workspace_id}/page/{page_id}/people")
def look_at_page(workspace_id: str, page_id: str, payload: LookRequest):
    people_store.look(workspace_id, page_id)
    if payload.recognise:
        people_store.recognise(series_store.of_chapter(workspace_id)["series_id"], workspace_id)
    return get_speakers(workspace_id, page_id)


@router.get("/workspace/{workspace_id}/page/{page_id}/people/{index}")
def get_picture(workspace_id: str, page_id: str, index: int):
    # The number of someone on a page always means the same person.
    headers = {"Cache-Control": "private, max-age=86400"}
    data = people_store.picture(workspace_id, page_id, index)
    return Response(data, media_type="image/jpeg", headers=headers)


@router.get("/series/{series_id}/people")
def pages_to_look_at(series_id: str):
    """For each chapter, the pages where nobody was looked for yet."""
    chapters = []
    for chapter in series_store.chapters_of(series_id):
        pages = store.load_state(chapter["workspace_id"])["pages"]
        found = people_store.load(chapter["workspace_id"])
        new = [people_store.number(p["page_id"]) for p in pages if p["page_id"] not in found]
        chapters.append({"workspace_id": chapter["workspace_id"], "pages": len(pages), "new": new})
    return {"chapters": chapters}


@router.post("/series/{series_id}/people/recognise")
def recognise(series_id: str):
    """Look for the known characters everywhere, and list who is left."""
    people_store.recognise(series_id)
    return {"unknown": people_store.unknown(series_id)}


@router.post("/series/{series_id}/people/who")
def say_who(series_id: str, payload: WhoRequest):
    people = [(p.workspace_id, p.page_id, p.index) for p in payload.people]
    people_store.say_who(series_id, people, payload.who)
    return {"status": "success"}


@router.get("/series/{series_id}/people/{who}")
def pictures_of(series_id: str, who: str):
    return {
        "people": people_store.pictures_of(series_id, who),
        "face": people_store.face_of(series_id, who),
    }
