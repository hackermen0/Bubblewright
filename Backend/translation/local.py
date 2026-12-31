"""Translates with a model on the user's own computer, or on another one in the house.

It gets the same request as Gemini. Smaller models make more mistakes in the form of their
answer, so that is tidied up, and what is missing is asked for once more.
"""

from __future__ import annotations

import asyncio
import re
import threading
import time
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator

import httpx

from . import local_servers as servers
from .patience import Patience, Stopped
from .translate import TranslationError, estimate_tokens, page_picture, read_answer, write_request

# Loading a large model and reading a long chapter can both take minutes on a slow computer.
PATIENCE_SECONDS = 1800
# Changing this makes Ollama load the model again, so nearly every request uses the same.
USUAL_CONTEXT = 8192
PICTURE_TOKENS = 1600
MAX_PICTURE_PIXELS = 1_600_000  # some models read every pixel, which takes them minutes
ROOM_TO_THINK = 4000
JAPANESE = re.compile(r"[\u3040-\u30ff\u3400-\u9fff]")
REFUSAL = re.compile(
    r"\bI(?:['’]m| am)? (?:can(?:no|['’])t|won['’]t|unable to|not able to) "
    r"(?:translate|assist with|fulfill|comply|generate|provide (?:a|the|this) translation)",
    re.IGNORECASE,
)
_in_use = threading.Lock()


class ServerError(Exception):
    """The program answered that something is wrong."""


@contextmanager
def _turn(patience: Patience) -> Iterator[None]:
    """One request at a time: two would only make each other slower. The user can stop waiting."""
    while not _in_use.acquire(timeout=0.2):
        patience.look_up()
    try:
        yield
    finally:
        _in_use.release()


def tidy(english: str, names: set[str]) -> str:
    """Without what small models add to a line: who says it, or a | at the end."""
    english = english.strip().strip("|").strip()
    speaker = re.match(r"(by )?([^|:]{1,60}?)\s*([|:])\s*(.+)", english)
    if speaker and (speaker[2] in names or speaker[1] and speaker[3] == "|"):
        return speaker[4].strip()
    return english


def names_in(entries: list[dict], background: list[str]) -> set[str]:
    """The names that were sent, whole and without the last part."""
    names = {e["said_by"] for e in entries if e.get("said_by")}
    for line in background:
        if person := re.match(r"- ([^,:(]+?)(?: \(|,|:|$)", line):
            names |= {person[1], person[1].split()[0]}
    return names


def small_picture(data: bytes) -> bytes:
    """The picture as a JPEG, which all of these programs can read, and no larger than needed."""
    import cv2
    import numpy as np

    image = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
    height, width = image.shape[:2]
    scale = (MAX_PICTURE_PIXELS / (width * height)) ** 0.5
    if scale < 1:
        size = (round(width * scale), round(height * scale))
        image = cv2.resize(image, size, interpolation=cv2.INTER_AREA)
    return cv2.imencode(".jpg", image, [cv2.IMWRITE_JPEG_QUALITY, 92])[1].tobytes()


def _picture_of_a_word(word: str) -> bytes:
    import cv2
    import numpy as np

    image = np.full((200, 600, 3), 255, np.uint8)
    cv2.putText(image, word, (60, 130), cv2.FONT_HERSHEY_SIMPLEX, 3.5, (0, 0, 0), 9)
    return cv2.imencode(".jpg", image)[1].tobytes()


def room_for(text: str, max_output: int) -> int:
    """How many tokens a model has to be able to take for this, and the answer to it."""
    # With some to spare, because every model counts differently.
    needed = 1.4 * estimate_tokens(text) + max_output
    room = USUAL_CONTEXT
    while room < needed:
        room *= 2
    return room


def is_busy() -> bool:
    return _in_use.locked()


class LocalTranslator:
    """Does the same as MangaTranslationEngine, without Google and without costs."""

    def __init__(self, address: str, model_name: str, send_image: bool = False):
        if not address or not model_name:
            raise TranslationError("Choose a local model in Settings > Translators first.")
        self.address = address
        self.model_id = model_name
        self.model_name = servers.short_name(model_name)
        self.send_image = send_image

    def check(self) -> str:
        """Try the model, with a picture if it should see the page. Returns what to tell the user."""
        with self._ready(Patience(), self.send_image) as ask:
            began = time.monotonic()
            if self.send_image:
                reply = ask("Answer in one word.", "Which word is in the picture?", 20,
                            picture=_picture_of_a_word("TIGER"))
                if "tiger" not in reply.lower():
                    raise TranslationError(
                        f"{self.model_name} answers, but it could not read a word in a picture. "
                        "Let it translate without the page image, or choose another model."
                    )
            elif not ask("Answer in one word.", "Reply: OK", 20).strip():
                raise TranslationError(f"{self.model_name} gave no answer. Try another model.")
            sees = " and can see images" if self.send_image else ""
            return f"{self.model_name} works{sees}. It took {time.monotonic() - began:.0f} seconds."

    def translate_page(
        self,
        entries: list[dict],
        glossary: list[dict[str, str]] | None = None,
        image_path: Path | None = None,
        context: list[dict] | None = None,
        background: list[str] | None = None,
        careful: bool = False,
        patience: Patience | None = None,
    ) -> tuple[dict[int, str], dict]:
        """
        Like MangaTranslationEngine.translate_page. `careful` means that the user didn't like the
        last answer, so that the model may word it differently.
        """
        with self._ready(patience or Patience(), bool(image_path)) as ask:
            view, picture = None, None
            if image_path:
                data, _, view, _ = page_picture(image_path, entries)
                picture = small_picture(data)
            background, context = background or [], context or []
            names = names_in(entries, background)
            texts: dict[int, str] = {}
            half_done: dict[int, str] = {}  # with some Japanese left in it
            refused: set[int] = set()
            for attempt in range(2):
                left = [e for e in entries if e["id"] not in texts]
                if not left:
                    break
                done = [e | {"en_text": texts[e["id"]]} for e in entries if texts.get(e["id"])]
                length = sum(len(e.get("ja_text") or "") for e in left)
                reply = ask(
                    *write_request(left, glossary or [], context + done, view, background),
                    300 + 60 * len(left) + 3 * length,
                    picture=picture,
                    temperature=0.6 if careful or attempt else 0,
                )
                for entry in left:
                    english = read_answer(reply, {entry["id"]}).get(entry["id"])
                    if english is None:
                        continue
                    english = tidy(english, names)
                    if REFUSAL.search(english):
                        refused.add(entry["id"])
                    elif JAPANESE.search(english):
                        if re.search("[A-Za-z]", english):
                            half_done[entry["id"]] = english
                    elif english or entry.get("is_sfx"):
                        texts[entry["id"]] = english
            texts = half_done | texts
            refused -= texts.keys()
            if not texts:
                raise TranslationError(
                    f"{self.model_name} refused to translate this. Try another model."
                    if refused or REFUSAL.search(reply)
                    else f"The answer of {self.model_name} could not be read. Try again, or try "
                    "another model."
                )
            return texts, ask.spent() | {"refused": len(refused)}

    def ask(
        self, instructions: str, text: str, max_output: int, patience: Patience | None = None
    ) -> tuple[str, dict]:
        """One question. Returns the reply and what it took."""
        with self._ready(patience or Patience(), False) as ask:
            return ask(instructions, text, max_output), ask.spent()

    @contextmanager
    def _ready(self, patience: Patience, with_image: bool) -> Iterator["_Conversation"]:
        """Find the model and wait for its turn. All failures come out as TranslationError."""
        try:
            with _turn(patience):
                server, model = self._find(patience)
                if with_image and model.sees_images is False:
                    raise TranslationError(_no_images(self.model_name))
                yield _Conversation(server, model, patience)
        except (Stopped, TranslationError):
            raise
        except Exception as e:
            print(f"Local translation failed: {type(e).__name__}: {e}")
            raise TranslationError(self._explain(e)) from None

    def _find(self, patience: Patience) -> tuple[servers.Server, servers.Model]:
        server = servers.find(self.address)
        model = next(iter(servers.models_of(server, self.model_id)), None)
        if not model:
            raise TranslationError(
                f"{server.name} no longer has {self.model_name}. Choose another model in "
                "Settings > Translators."
            )
        return server, model

    def _explain(self, error: Exception) -> str:
        return explain_failure(error, self.model_name, self.address)


class _Conversation:
    """Asks one model, and keeps count of the tokens and seconds."""

    def __init__(self, server: servers.Server, model: servers.Model, patience: Patience):
        self.server, self.model, self.patience = server, model, patience
        self.began = time.monotonic()
        self.tokens = 0

    def spent(self) -> dict:
        seconds = round(time.monotonic() - self.began)
        return {"tokens": self.tokens, "dollars": 0, "half_price": False, "seconds": seconds}

    def __call__(
        self, instructions: str, text: str, max_output: int,
        picture: bytes | None = None, temperature: float = 0,
    ) -> str:
        if self.model.must_think:
            max_output += ROOM_TO_THINK
        context = room_for(instructions + text, max_output + (PICTURE_TOKENS if picture else 0))
        if self.model.context:
            context = min(context, self.model.context)
        path, question = servers.write_question(
            self.server, self.model, instructions, text, picture, max_output, temperature, context
        )
        reply, tokens = servers.read_reply(self.server, asyncio.run(self._send(path, question)))
        self.tokens += tokens
        return re.sub(r"(?s)^.*</think(?:ing)?>", "", reply)

    async def _send(self, path: str, question: dict) -> dict:
        left = self.began + PATIENCE_SECONDS - time.monotonic()
        async with httpx.AsyncClient(
            **servers.connection(self.server.address, self.server.key),
            timeout=httpx.Timeout(None, connect=5)
        ) as http:
            response = await self.patience.wait(lambda: http.post(path, json=question), left)
        try:
            reply = response.json()
        except ValueError:
            reply = {"error": response.text}
        if response.is_success and isinstance(reply, dict) and not reply.get("error"):
            return reply
        error = reply.get("error", reply) if isinstance(reply, dict) else reply
        message = error.get("message", error) if isinstance(error, dict) else error
        raise ServerError(f"{message or 'No reason given'} (status {response.status_code})")


def _no_images(model: str) -> str:
    return (
        f"{model} can't see images. Let it translate without the page image, or choose a model "
        "that sees images, in Settings > Translators."
    )


def explain_failure(error: Exception, model: str, address: str) -> str:
    """Say in plain words why a local model could not translate, and what to do about it."""
    details = str(error)
    low = details.lower()
    if isinstance(error, (servers.NothingThere, httpx.ConnectError, httpx.ConnectTimeout)):
        return f"Nothing answers at {address}. Start the program that runs your model, then try again."
    if isinstance(error, httpx.TransportError):
        return (
            f"The connection to {address} was lost. The program that runs your model may have "
            "closed or run out of memory."
        )
    if isinstance(error, TimeoutError):
        return f"{model} took too long to answer. A smaller model is faster."
    if "n_ubatch" in low or "batch size" in low:
        return (
            f"{model} needs a larger batch size for page images. In LM Studio, set Evaluation "
            "Batch Size to 2048 in the model's settings and load it again."
        )
    if "memory" in low or "failed to load" in low or "unable to load" in low:
        return (
            f"{model} could not be loaded. There may not be enough free memory: close other "
            "programs, or choose a smaller model."
        )
    if "context" in low and re.search("length|size|exceed|window", low):
        return (
            f"The text is too long for {model} as it is loaded now. Give it a context length of "
            f"at least {USUAL_CONTEXT}, or choose another model."
        )
    if re.search("image|vision|multimodal|mmproj", low):
        return _no_images(model)
    return f"The program that runs {model} reported a problem: {details[:300]}"
