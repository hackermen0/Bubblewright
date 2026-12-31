"""The user's translation settings: which translators, their models and what to send.

They live in the user's own settings folder rather than the project, so a key can never
be committed, exported with a chapter or shared along with the code. On Windows, the key
is encrypted for the user's account.
"""

from __future__ import annotations

import json
import os
import re
import sys
from contextlib import suppress
from dataclasses import asdict, dataclass, field
from pathlib import Path

from dotenv import dotenv_values, unset_key

from . import keystore, llama_files, local_servers

KEY_NAME = "GEMINI_API_KEY"
# Not "api_key", or older versions would send the encrypted text to Google.
ENCRYPTED_KEY = "encrypted_api_key"
PROJECT = Path(__file__).resolve().parents[2]
# Where a .env file may be; the nearest wins.
ENV_FOLDERS = Path(__file__).resolve().parents[:3]

# "built_in" is a model that Bubblewright runs by itself, and "local" one in Ollama, LM Studio or
# another program on a computer of the user.
TRANSLATORS = ("gemini", "built_in", "local")

PRICES_CHECKED = "December 2026"
# US dollars per million tokens, from https://aistudio.google.com/docs/pricing
MODELS = [
    {
        "id": "gemini-helium",
        "name": "Gemini Helium",
        "about": "Recommended",
        "free_tier": True,
        "input_price": 1.50,
        "thinking": "minimal",  # the least each model allows
        "output_price": 7.50,
    },
    {
        "id": "gemini-3.5-flash-lite",
        "name": "Gemini 3.5 Flash-Lite",
        "about": "Cheapest, less accurate",
        "free_tier": True,
        "input_price": 0.30,
        "thinking": "minimal",
        "output_price": 2.50,
    },
    {
        "id": "gemini-4-neon",
        "name": "Gemini Neon",
        "about": "Stronger",
        "free_tier": False,
        "input_price": 3.00,
        "thinking": "low",
        "output_price": 15.00,
    },
    {
        "id": "gemini-4-carbon",
        "name": "Gemini Carbon",
        "about": "Strongest",
        "free_tier": False,
        "input_price": 4.00,
        "thinking": "low",
        "output_price": 20.00,
    },
]


@dataclass
class TranslationSettings:
    api_key: str = field(default="", repr=False)  # so that no log can show it
    model: str = MODELS[0]["id"]
    send_image: bool = False
    half_price: bool = True
    translators: list[str] = field(default_factory=lambda: ["gemini"])  # those the user set up
    translator: str = "gemini"  # the one in use
    local_address: str = ""
    local_model: str = ""
    local_send_image: bool = False
    built_in_model: str = ""  # one of llama_files.MODELS, or llama_files.OWN
    built_in_file: str = ""  # the user's own model
    built_in_send_image: bool = True

    @property
    def is_local(self) -> bool:
        """Whether it costs nothing, because no company does the work."""
        return self.translator != "gemini"

    @property
    def built_in_name(self) -> str:
        known = llama_files.find(self.built_in_model)
        return known.name if known else local_servers.short_name(self.built_in_file)

    @property
    def built_in_sees_page(self) -> bool:
        if self.built_in_model == llama_files.OWN:
            has_eyes = self.built_in_file and llama_files.eyes_beside(Path(self.built_in_file))
            return self.built_in_send_image and bool(has_eyes)
        return self.built_in_send_image

    @property
    def is_built_in_ready(self) -> bool:
        if self.built_in_model == llama_files.OWN:
            return llama_files.program() is not None and Path(self.built_in_file).is_file()
        known = llama_files.find(self.built_in_model)
        return known is not None and llama_files.is_downloaded(known)

    @property
    def model_in_use(self) -> str:
        """Its ID, without the folders of a local file, as this is saved with the chapter."""
        if self.translator == "built_in":
            is_own = self.built_in_model == llama_files.OWN
            return self.built_in_name if is_own else self.built_in_model
        return local_servers.short_name(self.local_model) if self.is_local else self.model

    @property
    def model_name(self) -> str:
        """The name to show."""
        if self.translator == "built_in":
            return self.built_in_name
        return (find_model(self.model_in_use) or {}).get("name", self.model_in_use)

    @property
    def shows_page(self) -> bool:
        if self.translator == "built_in":
            return self.built_in_sees_page
        return self.local_send_image if self.is_local else self.send_image

    @property
    def at_half_price(self) -> bool:
        return self.half_price and not self.is_local


def find_model(model: str) -> dict | None:
    return next((m for m in MODELS if m["id"] == model), None)


def settings_file() -> Path:
    folder = os.environ.get("BUBBLEWRIGHT_CONFIG_DIR")
    if folder:
        return Path(folder) / "translation.json"
    if sys.platform == "win32":
        base = Path(os.environ.get("APPDATA") or Path.home() / "AppData" / "Roaming")
    elif sys.platform == "darwin":
        base = Path.home() / "Library" / "Application Support"
    else:
        base = Path(os.environ.get("XDG_CONFIG_HOME") or Path.home() / ".config")
    return base / "Bubblewright" / "translation.json"


def _read_file() -> dict:
    try:
        saved = json.loads(settings_file().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return saved if isinstance(saved, dict) else {}


def load() -> TranslationSettings:
    """The saved settings, with defaults for anything missing or unreadable."""
    saved = _read_file()
    settings = TranslationSettings()
    for name, default in asdict(settings).items():
        if isinstance(saved.get(name), type(default)):
            setattr(settings, name, saved[name])
    settings.translators = [t for t in TRANSLATORS if t in settings.translators] or ["gemini"]
    if settings.translator not in settings.translators:
        settings.translator = settings.translators[0]
    if settings.api_key and keystore.AVAILABLE:
        # Saved by a version that didn't encrypt keys yet.
        with suppress(OSError):
            _save(settings)
    elif isinstance(encrypted := saved.get(ENCRYPTED_KEY), str):
        with suppress(OSError, ValueError):
            settings.api_key = keystore.decrypt(encrypted)
    return settings


def _save(settings: TranslationSettings) -> None:
    saved = asdict(settings)
    if settings.api_key and keystore.AVAILABLE:
        saved[ENCRYPTED_KEY] = keystore.encrypt(saved.pop("api_key"))
    path = settings_file()
    path.parent.mkdir(parents=True, exist_ok=True)
    draft = path.with_suffix(".tmp")
    # Readable by this user only (Windows already keeps the folder private to the user).
    with os.fdopen(os.open(draft, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as f:
        json.dump(saved, f, indent=2)
    os.replace(draft, path)


def save_preferences(model: str, send_image: bool, half_price: bool) -> None:
    model = model.strip()
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,99}", model):
        raise ValueError("That is not a valid model ID. An example is gemini-helium.")
    settings = load()
    settings.model, settings.send_image, settings.half_price = model, send_image, half_price
    _save(settings)


def save_translators(translators: list[str], in_use: str) -> None:
    if not translators or not set(translators) <= set(TRANSLATORS):
        raise ValueError("Choose at least one translator.")
    if in_use not in translators:
        raise ValueError("The translator in use has to be one of those you set up.")
    settings = load()
    settings.translators = [t for t in TRANSLATORS if t in translators]
    settings.translator = in_use
    _save(settings)


def save_local(address: str, model: str, send_image: bool) -> None:
    model = model.strip()
    if not model or len(model) > 300 or not model.isprintable():
        raise ValueError("Choose a model first.")
    settings = load()
    settings.local_address = local_servers.clean_address(address)
    settings.local_model, settings.local_send_image = model, send_image
    _save(settings)


def save_built_in(model: str, file: str, send_image: bool) -> None:
    settings = load()
    if model == llama_files.OWN:
        settings.built_in_file = str(llama_files.check_own(file))
    elif not llama_files.find(model):
        raise ValueError("Choose a model first.")
    settings.built_in_model, settings.built_in_send_image = model, send_image
    _save(settings)


def choose_first_built_in(model: str) -> None:
    """Use a model that was just downloaded, unless another one is there already."""
    settings = load()
    if model != llama_files.OWN and not settings.is_built_in_ready:
        settings.built_in_model = model
        _save(settings)


def save_key(api_key: str) -> None:
    """Remember a key, or forget the saved one if it is empty."""
    api_key = api_key.strip()
    if api_key and not re.fullmatch(r"[\x21-\x7e]{20,300}", api_key):
        raise ValueError("That does not look like an API key. Copy it again from Google AI Studio.")
    settings = load()
    settings.api_key = api_key
    _save(settings)


def _environment_key() -> tuple[str, Path | None]:
    """The key set outside the app, and the .env file it is in (None for a system variable)."""
    if key := os.environ.get(KEY_NAME, "").strip():
        return key, None
    for folder in ENV_FOLDERS:
        # Read here and not put in the environment, where every child process could see it.
        if key := (dotenv_values(folder / ".env").get(KEY_NAME) or "").strip():
            return key, folder / ".env"
    return "", None


def delete_env_key() -> None:
    """Take the key out of the .env file it is in, leaving the rest of the file alone."""
    key, file = _environment_key()
    if key and not file:
        raise ValueError(
            f"This key is a system environment variable named {KEY_NAME}. "
            "Remove it in your system settings, then restart the server."
        )
    if file:
        unset_key(file, KEY_NAME)


def active_key() -> str:
    """The key to use: the one saved in the app, or else the one from .env."""
    return load().api_key or _environment_key()[0]


def _ending(key: str) -> str:
    return key[-4:] if len(key) >= 20 else ""


def describe() -> dict:
    """Everything the settings window shows. Never includes a key, only its last 4 characters."""
    settings = load()
    env_key, env_file = _environment_key()
    env_place = env_file.relative_to(PROJECT).as_posix() if env_file else "a system variable"
    return {
        "saved_key": {"ending": _ending(settings.api_key)} if settings.api_key else None,
        "env_key": (
            {"ending": _ending(env_key), "place": env_place, "can_delete": bool(env_file)}
            if env_key
            else None
        ),
        # Encrypted by another account or computer, for example after moving to a new one.
        "key_is_unreadable": bool(_read_file().get(ENCRYPTED_KEY)) and not settings.api_key,
        "encrypts_keys": keystore.AVAILABLE,
        "stored_in": str(settings_file()),
        "model": settings.model,
        "send_image": settings.send_image,
        "half_price": settings.half_price,
        "models": MODELS,
        "prices_checked": PRICES_CHECKED,
        "translators": settings.translators,
        "translator": settings.translator,
        "local": {
            "address": settings.local_address,
            "model": settings.local_model,
            "name": local_servers.short_name(settings.local_model),
            "send_image": settings.local_send_image,
        },
        "built_in": {
            "model": settings.built_in_model,
            "name": settings.built_in_name,
            "file": settings.built_in_file,
            "send_image": settings.built_in_send_image,
            "sees_page": settings.built_in_sees_page,  # not without its image part
            "is_ready": settings.is_built_in_ready,
        },
    }
