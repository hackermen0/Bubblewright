"""Reading and writing the chapter_data.json file that backs each workspace."""

import hashlib
import json
import os
import threading
import uuid
from contextlib import contextmanager
from pathlib import Path

# pyrefly: ignore [missing-import]
import cv2
# pyrefly: ignore [missing-import]
import numpy as np
# pyrefly: ignore [missing-import]
from fastapi import HTTPException

import config

STATE_FILENAME = "chapter_data.json"
ENLARGED_KEPT = 3

# Held from loading to saving, because translations are saved from another thread.
_lock = threading.RLock()


def session_dir(workspace_id: str) -> Path:
    return config.WORKSPACES_DIR / workspace_id


def load_state(workspace_id: str) -> dict:
    path = session_dir(workspace_id) / STATE_FILENAME
    if not path.exists():
        raise HTTPException(status_code=404, detail="Workspace not found.")
    with _lock, open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def save_state(workspace_id: str, state: dict) -> None:
    path = session_dir(workspace_id) / STATE_FILENAME
    draft = path.with_suffix(".tmp")
    with _lock:
        draft.write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")
        os.replace(draft, path)  # so a crash never leaves half a chapter


def find_page(state: dict, page_id: str) -> dict:
    """Pages are stored as "page_01"; the frontend addresses them as "1"."""
    for page in state["pages"]:
        if str(int(page["page_id"].replace("page_", ""))) == page_id:
            return page
    raise HTTPException(status_code=404, detail="Page not found.")


def load_page(workspace_id: str, page_id: str) -> tuple[dict, dict]:
    """Return (chapter state, page). The page is a live reference into the state."""
    state = load_state(workspace_id)
    return state, find_page(state, page_id)


@contextmanager
def edit_page(workspace_id: str, page_id: str):
    """
    Change one page: loads it, and saves it when the block ends. Slow work belongs before
    the block, so that whatever was saved in the meantime is kept.
    """
    with _lock:
        state, page = load_page(workspace_id, page_id)
        yield page
        save_state(workspace_id, state)


def original_image_path(workspace_id: str, page: dict) -> Path:
    return session_dir(workspace_id) / "original" / Path(page["original_url"]).name


def inpainted_image_path(workspace_id: str, page: dict) -> Path:
    """Where the cleaned version of a page is written."""
    stem = Path(page["original_url"]).stem
    return session_dir(workspace_id) / "inpainted" / f"{stem}_inpainted.png"


def new_patch_path(workspace_id: str, page: dict) -> Path:
    """Where the result of a magic brush is written. Each has its own, as it can be undone."""
    stem = Path(page["original_url"]).stem
    return session_dir(workspace_id) / "patches" / f"{stem}_{uuid.uuid4().hex[:12]}.png"


def enlarged_path(workspace_id: str, page: dict, picture: np.ndarray) -> Path:
    """Where this picture of a page is kept at twice its size. It changes with the picture."""
    stem = Path(page["original_url"]).stem
    content = hashlib.sha256(picture.tobytes()).hexdigest()[:12]
    return session_dir(workspace_id) / "enlarged" / f"{stem}_{content}.png"


def save_enlarged(path: Path, picture: np.ndarray) -> None:
    """Keeps the newest few of a page: as cleaned, as redrawn, and the original."""
    path.parent.mkdir(parents=True, exist_ok=True)
    draft = path.with_suffix(".tmp")
    draft.write_bytes(cv2.imencode(".png", picture)[1].tobytes())
    os.replace(draft, path)  # so a crash never leaves half a page
    stem = path.stem.rpartition("_")[0]
    others = sorted(path.parent.glob(f"{stem}_*.png"), key=lambda p: p.stat().st_mtime)
    for old in others[:-ENLARGED_KEPT]:
        old.unlink()


def delete_extras(workspace_id: str, page: dict) -> None:
    """Removes what the magic brushes and larger exports left behind for a page."""
    stem = Path(page["original_url"]).stem
    for folder in ("patches", "enlarged"):
        for path in (session_dir(workspace_id) / folder).glob(f"{stem}_*.png"):
            path.unlink()
