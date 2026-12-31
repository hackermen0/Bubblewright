"""Translation settings, for Gemini and for local models. Keys can be saved and deleted here, but never read back."""

import httpx

# pyrefly: ignore [missing-import]
from fastapi import APIRouter, HTTPException

import dependencies
from models import (
    ApiKeyPayload,
    LocalModelPayload,
    ServerAddress,
    TranslationPreferencesPayload,
    TranslatorsPayload,
    TranslatorToTest,
)
from translation import local_servers, settings, usage

router = APIRouter(prefix="/api/settings/translation")


@router.get("")
def get_settings():
    return settings.describe()


@router.get("/usage")
def get_usage():
    return {"month": usage.this_month(), "recent": usage.recent()}


@router.put("")
def save_preferences(payload: TranslationPreferencesPayload):
    try:
        settings.save_preferences(payload.model, payload.send_image, payload.half_price)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    return settings.describe()


@router.put("/translators")
def save_translators(payload: TranslatorsPayload):
    """Which translators are set up, and which of them is in use."""
    try:
        settings.save_translators(payload.translators, payload.translator)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    return settings.describe()


@router.put("/local")
def save_local(payload: LocalModelPayload):
    try:
        settings.save_local(payload.address, payload.model, payload.send_image)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    return settings.describe()


@router.post("/local/servers")
def look_for_servers(payload: ServerAddress):
    """
    The programs that run models, with their models: at this address, or on this computer
    without one. Not a GET, which any website could use to make this computer call an address.
    """
    try:
        if payload.address.strip():
            address = local_servers.clean_address(payload.address)
            found = [local_servers.find(address)]
        else:
            found = local_servers.find_usual()
        return {"servers": [_describe(server) for server in found]}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except (local_servers.NothingThere, httpx.HTTPError):
        raise HTTPException(
            status_code=400,
            detail="No program that runs language models answers there. Check that it is running "
            "and, on another computer, that it allows connections from the network.",
        )


def _describe(server: local_servers.Server) -> dict:
    return {
        "name": server.name,
        "address": server.address,
        "on_this_computer": local_servers.on_this_computer(server.address),
        "models": [
            {
                "id": model.id,
                "name": model.name,
                "sees_images": model.sees_images,
                "in_the_cloud": model.in_the_cloud,
            }
            for model in local_servers.models_of(server)
        ],
    }


@router.put("/key")
def save_key(payload: ApiKeyPayload):
    if not payload.api_key.strip():
        raise HTTPException(status_code=400, detail="Paste an API key first.")
    try:
        settings.save_key(payload.api_key)
    except (ValueError, OSError) as e:
        raise HTTPException(status_code=400, detail=str(e))
    return settings.describe()


@router.delete("/key")
def delete_key():
    settings.save_key("")
    return settings.describe()


@router.delete("/env-key")
def delete_env_key():
    try:
        settings.delete_env_key()
    except (ValueError, OSError) as e:
        raise HTTPException(status_code=400, detail=str(e))
    return settings.describe()


@router.post("/test")
def test_translator(payload: TranslatorToTest | None = None):
    """Ask a model for one word, to see whether it works. Without a choice, the one in use."""
    which = payload.translator if payload else None
    try:
        return {"ok": True, "message": dependencies.get_manga_translator(which).check()}
    except Exception as e:
        return {"ok": False, "message": str(e)}
