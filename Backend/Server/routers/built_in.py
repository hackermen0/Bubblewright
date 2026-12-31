"""The built-in translator: which models there are, downloading them, and choosing one."""

from pathlib import Path

# pyrefly: ignore [missing-import]
from fastapi import APIRouter, HTTPException

from models import BuiltInModelPayload
from services import computer, translator_download
from translation import llama_files, settings

router = APIRouter(prefix="/api/settings/translation/built-in")


@router.get("")
def get_models():
    """`own` is what the user's own model still needs: only the program that runs it."""
    if not llama_files.program_file():
        return {"works_here": False, "models": [], "own": None, "memory": None, "folder": ""}
    file = settings.load().built_in_file
    return {
        "works_here": True,
        "models": [translator_download.describe(model) for model in llama_files.MODELS],
        "own": translator_download.status(llama_files.OWN)
        | {"sees_images": bool(file and llama_files.eyes_beside(Path(file)))},
        "memory": computer.memory(),
        "folder": str(llama_files.folder()),
    }


@router.put("")
def choose_model(payload: BuiltInModelPayload):
    try:
        settings.save_built_in(payload.model, payload.file, payload.send_image)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    return settings.describe()


@router.post("/{model_id}/download")
def start_download(model_id: str):
    return _do(translator_download.start, model_id)


@router.delete("/{model_id}/download")
def stop_download(model_id: str):
    return _do(lambda _: translator_download.stop(), model_id)


@router.delete("/{model_id}")
def delete_model(model_id: str):
    return _do(translator_download.delete, model_id)


def _do(action, model_id: str):
    try:
        action(model_id)
    except (ValueError, OSError) as e:
        raise HTTPException(status_code=400, detail=str(e))
    return get_models()
