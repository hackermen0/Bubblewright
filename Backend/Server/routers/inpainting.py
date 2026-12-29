"""Erasing the original lettering from bubbles and artwork."""

import asyncio

# pyrefly: ignore [missing-import]
import cv2
# pyrefly: ignore [missing-import]
import numpy as np
# pyrefly: ignore [missing-import]
from fastapi import APIRouter, Form, HTTPException, UploadFile
# pyrefly: ignore [missing-import]
from fastapi.concurrency import run_in_threadpool
# pyrefly: ignore [missing-import]
from pydantic import ValidationError

import dependencies
from models import BubbleUpdateModel, InpaintPayload, MagicStroke
from services.detection_merge import only_new
from services import magic_brush, workspace_store as store
from services.page_eraser import Region, erase_page, polygon_region
from services.sfx_finder import find_page_sfx

router = APIRouter(prefix="/api/workspace")

OUTLINE = 2  # how far a bubble is shrunk, so that its outline is not taken for lettering

# One page at a time: each run uses every core, and must see the steps before it.
_running = asyncio.Lock()


@router.post("/{workspace_id}/page/{page_id}/inpaint")
async def run_page_inpaint(workspace_id: str, page_id: str, payload: InpaintPayload):
    _, page = store.load_page(workspace_id, page_id)
    if not page.get("detected", False):
        raise HTTPException(
            status_code=400, detail="Speech bubble detection must be run before inpainting."
        )
    return await _clean_page(workspace_id, page_id, payload, "bubbles")


@router.post("/{workspace_id}/page/{page_id}/inpaint-sfx")
async def run_page_sfx_inpaint(workspace_id: str, page_id: str, payload: InpaintPayload):
    return await _clean_page(workspace_id, page_id, payload, "sfx")


async def _clean_page(
    workspace_id: str, page_id: str, payload: InpaintPayload, step: str
) -> dict:
    """Run a step ("bubbles" or "sfx") along with those already done on the page.

    The page is always redrawn from its original, so the order of the steps
    and repeating them make no difference. Sound effects are looked for first if
    the page has none marked, or only ones drawn by hand; the new ones are returned as "found_sfx".
    """
    async with _running:
        _, page = store.load_page(workspace_id, page_id)
        image_path = store.original_image_path(workspace_id, page)
        if not image_path.exists():
            raise HTTPException(status_code=404, detail="Original image not found.")
        steps = {**_steps_done(page), step: True}
        with store.edit_page(workspace_id, page_id) as saved:
            saved["bubbles"] = [b.model_dump() for b in payload.bubbles]

        found: list[dict] = []
        try:
            marked = any(b.is_sfx for b in payload.bubbles)
            if step == "sfx" and not (marked and page.get("sfx_searched", True)):
                found = await run_in_threadpool(
                    _find_sfx, str(image_path), payload, page.get("deleted", [])
                )
                payload.bubbles += [BubbleUpdateModel(**b) for b in found]
            image = await run_in_threadpool(_erase, str(image_path), payload, steps)
        except dependencies.ModelMissing:
            raise
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"Inpainting failed: {str(e)}")

        path = store.inpainted_image_path(workspace_id, page)
        path.parent.mkdir(parents=True, exist_ok=True)
        if not cv2.imwrite(str(path), image):
            raise HTTPException(status_code=500, detail="Could not save the cleaned page.")
        with store.edit_page(workspace_id, page_id) as page:
            page["inpainted_url"] = f"/workspaces/{workspace_id}/inpainted/{path.name}"
            page["cleaned"] = steps
            if step == "sfx":
                page["sfx_searched"] = True
            page["bubbles"] += found
        return {"status": "success", "inpainted_url": page["inpainted_url"], "found_sfx": found}


@router.post("/{workspace_id}/page/{page_id}/magic")
async def run_magic_brush(
    workspace_id: str, page_id: str, picture: UploadFile, stroke: str = Form()
):
    """What a magic brush changes, as a picture to lay over the page.

    `picture` is the page as the user sees it, with the strokes that were made before.
    The patch is null if there was nothing under the brush to change.
    """
    try:
        brush = MagicStroke.model_validate_json(stroke)
    except ValidationError as e:
        raise HTTPException(status_code=422, detail="The brush stroke could not be read.") from e
    _, page = store.load_page(workspace_id, page_id)
    shown = cv2.imdecode(np.frombuffer(await picture.read(), np.uint8), cv2.IMREAD_COLOR)
    original = cv2.imread(str(store.original_image_path(workspace_id, page)))
    if original is None:
        raise HTTPException(status_code=404, detail="Original image not found.")
    if shown is None or shown.shape != original.shape:
        raise HTTPException(status_code=422, detail="The picture is not of this page.")

    async with _running:
        output, changed = await run_in_threadpool(_use_magic, shown, original, page, brush)
    if not changed.any():
        return {"status": "success", "patch": None}
    x, y, width, height = cv2.boundingRect(changed)
    patch = np.dstack([output, changed])[y : y + height, x : x + width]
    path = store.new_patch_path(workspace_id, page)
    path.parent.mkdir(parents=True, exist_ok=True)
    if not cv2.imwrite(str(path), patch):
        raise HTTPException(status_code=500, detail="Could not save what the brush changed.")
    url = f"/workspaces/{workspace_id}/patches/{path.name}"
    return {"status": "success", "patch": {"url": url, "x": x, "y": y}}


def _use_magic(shown, original, page: dict, brush: MagicStroke):
    brushed = _brushed(brush.model_dump(), original.shape)
    session, find = dependencies.get_lama_session, dependencies.get_letter_finder()
    if brush.type == "magic-restore":
        return magic_brush.restore_art(
            shown, original, brushed, _lettering_of(page, original.shape), session, find
        )
    if brush.letters_only:
        return magic_brush.erase_letters(shown, brushed, session, find)
    return magic_brush.erase_all(shown, brushed, session)


def _brushed(stroke: dict, shape: tuple) -> np.ndarray:
    points = [(p["x"], p["y"]) for p in stroke["points"]]
    return magic_brush.brushed_area(points, stroke["brushSize"], shape)


def _lettering_of(page: dict, shape: tuple) -> list[Region]:
    """Where the original has lettering: what is marked, and what the magic eraser found."""
    marked = [
        polygon_region(
            [(p["x"], p["y"]) for p in b["points"]], shape, b.get("is_sfx", False), OUTLINE
        )
        for b in page.get("bubbles", [])
    ]
    erased = [
        Region(_brushed(s, shape), is_sfx=True)
        for s in page.get("redrawingStrokes") or []
        if s["type"] == "magic-eraser"
    ]
    return [region for region in marked if region] + erased


def _steps_done(page: dict) -> dict:
    """Pages cleaned before steps were recorded count as having bubbles cleaned."""
    return page.get("cleaned") or {"bubbles": bool(page.get("inpainted_url")), "sfx": False}


def _find_sfx(image_path: str, payload: InpaintPayload, deleted: list) -> list[dict]:
    outlines = [[(p.x, p.y) for p in b.points] for b in payload.bubbles]
    first_id = max((b.id for b in payload.bubbles), default=0) + 1
    return [
        BubbleUpdateModel(id=first_id + i, points=points, is_sfx=True).model_dump()
        for i, points in enumerate(only_new(find_page_sfx(image_path, outlines), [], deleted))
    ]


def _erase(image_path: str, payload: InpaintPayload, steps: dict):
    image = cv2.imread(image_path)
    if image is None:
        raise ValueError("the original image could not be read")
    regions = [
        polygon_region([(p.x, p.y) for p in b.points], image.shape, b.is_sfx, payload.border_erosion)
        for b in payload.bubbles
    ]
    return erase_page(
        image,
        [r for r in regions if r is not None],
        dependencies.get_lama_session,
        dependencies.get_letter_finder(),
        **steps,
    )
