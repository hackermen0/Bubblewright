"""Programs that run language models: finds them, lists their models and knows how each is asked.

Ollama and LM Studio are asked in their own way, because only that lets the app choose how much
text fits and switch off thinking. Everything else, llama.cpp too, is asked the way OpenAI is.
"""

from __future__ import annotations

import base64
import re
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from urllib.parse import urlsplit

import httpx

USUAL_PLACES = ("http://127.0.0.1:11434", "http://127.0.0.1:1234")
NAMES = {"ollama": "Ollama", "lmstudio": "LM Studio", "other": "The local server"}


@dataclass
class Server:
    kind: str  # one of NAMES
    address: str
    key: str = field(default="", repr=False)  # only the built-in translator has one

    @property
    def name(self) -> str:
        return NAMES[self.kind]


@dataclass
class Model:
    id: str
    name: str
    sees_images: bool | None = None  # None if the program doesn't say
    in_the_cloud: bool = False
    context: int | None = None  # the most tokens it can take
    loaded_context: int | None = None  # what it was started with
    thinks: bool = False
    must_think: bool = False


class NothingThere(Exception):
    """No program that runs language models answers at this address."""


def clean_address(typed: str) -> str:
    """The address without a path, so that one copied with /v1 works too."""
    typed = typed.strip()
    try:
        parts = urlsplit(typed if "://" in typed else f"http://{typed}")
        good = parts.scheme in ("http", "https") and parts.hostname and "@" not in parts.netloc
        parts.port  # raises ValueError if it is not a number
    except ValueError:
        good = False
    if not good:
        raise ValueError("That is not a valid address. An example is 192.168.1.20:11434.")
    return f"{parts.scheme}://{parts.netloc}"


def short_name(model: str) -> str:
    """llama.cpp names a model after its file, with the user's folders and so their name in it."""
    is_file = model.lower().endswith(".gguf")
    return re.split(r"[\\/]", model)[-1][: -len(".gguf")] if is_file else model


def on_this_computer(address: str) -> bool:
    return urlsplit(address).hostname in ("127.0.0.1", "localhost", "::1")


def connection(address: str, key: str = "") -> dict:
    """How to connect, for httpx."""
    return {
        "base_url": address,
        "headers": {"Authorization": f"Bearer {key}"} if key else {},
        # The proxy of the system can't reach this computer or its neighbours.
        "trust_env": False,
        # Loading the certificates takes a while, and only https needs them.
        "verify": address.startswith("https:"),
    }


def _connect(address: str) -> httpx.Client:
    return httpx.Client(**connection(address), timeout=httpx.Timeout(10, connect=3))


def _read(response: httpx.Response) -> dict:
    """The answer, or nothing if this program doesn't know the question."""
    try:
        answer = response.json() if response.is_success else {}
    except ValueError:
        return {}
    return answer if isinstance(answer, dict) else {}


def find(address: str) -> Server:
    """What runs at this address. Raises NothingThere."""
    try:
        with _connect(address) as http:
            if "version" in _read(http.get("/api/version")):
                return Server("ollama", address)
            if isinstance(_read(http.get("/api/v1/models")).get("models"), list):
                return Server("lmstudio", address)
            if isinstance(_read(http.get("/v1/models")).get("data"), list):
                return Server("other", address)
    except (httpx.HTTPError, httpx.InvalidURL):
        pass
    raise NothingThere(address)


def find_usual() -> list[Server]:
    """The programs that run on this computer, at the addresses they normally use."""

    def look(address: str) -> Server | None:
        try:
            return find(address)
        except NothingThere:
            return None

    with ThreadPoolExecutor() as pool:
        return [server for server in pool.map(look, USUAL_PLACES) if server]


def models_of(server: Server, only: str | None = None) -> list[Model]:
    """The models that can write text, or just the one with this id."""
    with _connect(server.address) as http:
        return {"ollama": _ollama, "lmstudio": _lm_studio, "other": _other}[server.kind](http, only)


def _ollama(http: httpx.Client, only: str | None) -> list[Model]:
    listed = [m for m in _read(http.get("/api/tags")).get("models", []) if only in (None, m["name"])]

    def describe(entry: dict) -> Model | None:
        about = _read(http.post("/api/show", json={"model": entry["name"]}))
        skills = about.get("capabilities")
        if skills and "completion" not in skills:
            return None
        sizes = [v for k, v in (about.get("model_info") or {}).items() if k.endswith(".context_length")]
        return Model(
            id=entry["name"],
            name=entry["name"].removesuffix(":latest"),
            sees_images="vision" in skills if skills else None,
            in_the_cloud=bool(entry.get("remote_host")) or entry["name"].endswith("cloud"),
            context=sizes[0] if sizes else None,
            thinks="thinking" in (skills or []),
        )

    with ThreadPoolExecutor() as pool:
        return [model for model in pool.map(describe, listed) if model]


def _lm_studio(http: httpx.Client, only: str | None) -> list[Model]:
    models = []
    for entry in _read(http.get("/api/v1/models")).get("models", []):
        if entry.get("type") != "llm" or only not in (None, entry["key"]):
            continue
        skills = entry.get("capabilities") or {}
        thinking = (skills.get("reasoning") or {}).get("allowed_options") or []
        loaded = [i["config"]["context_length"] for i in entry.get("loaded_instances") or []]
        models.append(Model(
            id=entry["key"],
            name=entry.get("display_name") or entry["key"],
            sees_images=skills.get("vision"),
            context=entry.get("max_context_length"),
            loaded_context=max(loaded, default=None),
            thinks=bool(thinking),
            must_think=bool(thinking) and "off" not in thinking,
        ))
    return models


def _other(http: httpx.Client, only: str | None) -> list[Model]:
    ids = [m["id"] for m in _read(http.get("/v1/models")).get("data", []) if only in (None, m["id"])]
    about = _read(http.get("/props"))  # only llama.cpp has this
    sees_images = (about.get("modalities") or {}).get("vision")
    size = (about.get("default_generation_settings") or {}).get("n_ctx")
    return [Model(id=i, name=short_name(i), sees_images=sees_images, context=size) for i in ids]


def write_question(
    server: Server, model: Model, instructions: str, text: str, picture: bytes | None,
    max_output: int, temperature: float, context: int,
) -> tuple[str, dict]:
    """Where to send a question, and what to send. `picture` is a JPEG."""
    image = base64.b64encode(picture).decode() if picture else ""
    if server.kind == "ollama":
        message = {"role": "user", "content": text} | ({"images": [image]} if image else {})
        # With its own setting, Ollama silently cuts off what is longer than 4,096 tokens.
        options = {"temperature": temperature, "num_predict": max_output, "num_ctx": context}
        return "/api/chat", {
            "model": model.id,
            "messages": [{"role": "system", "content": instructions}, message],
            "stream": False,
            "options": options,
        } | ({"think": False} if model.thinks else {})

    link = f"data:image/jpeg;base64,{image}"
    if server.kind == "lmstudio":
        parts = [{"type": "image", "data_url": link}] if image else []
        question = {
            "model": model.id,
            "system_prompt": instructions,
            "input": [*parts, {"type": "text", "content": text}],
            "temperature": temperature,
            "max_output_tokens": max_output,
            "store": False,
        }
        if (model.loaded_context or 0) < context:
            question["context_length"] = context
        if model.thinks and not model.must_think:
            question["reasoning"] = "off"
        return "/api/v1/chat", question

    parts = [{"type": "image_url", "image_url": {"url": link}}, {"type": "text", "text": text}]
    return "/v1/chat/completions", {
        "model": model.id,
        "messages": [
            {"role": "system", "content": instructions},
            {"role": "user", "content": parts if image else text},
        ],
        "temperature": temperature,
        "max_tokens": max_output,
        "chat_template_kwargs": {"enable_thinking": False},
    }


def read_reply(server: Server, reply: dict) -> tuple[str, int]:
    """What the model wrote, and how many tokens went in and came out."""
    if server.kind == "ollama":
        tokens = reply.get("prompt_eval_count", 0) + reply.get("eval_count", 0)
        return reply["message"].get("content") or "", tokens
    if server.kind == "lmstudio":
        count = reply.get("stats") or {}
        text = "\n".join(p["content"] for p in reply["output"] if p.get("type") == "message")
        return text, count.get("input_tokens", 0) + count.get("total_output_tokens", 0)
    message = reply["choices"][0]["message"]
    return message.get("content") or "", (reply.get("usage") or {}).get("total_tokens", 0)
