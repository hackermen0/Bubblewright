"""The built-in translator: a model that Bubblewright downloaded, run by its own llama.cpp."""

from __future__ import annotations

import re
from contextlib import contextmanager
from pathlib import Path

import httpx

from . import llama_files, llama_server
from . import local_servers as servers
from .local import USUAL_CONTEXT, LocalTranslator, ServerError, room_for
from .patience import Patience
from .translate import TranslationError

OUT_OF_MEMORY = re.compile("out ?of ?(device|host)? ?memory|allocat|bad_alloc", re.IGNORECASE)


class BuiltInTranslator(LocalTranslator):
    def __init__(self, model_id: str, own_file: str, send_image: bool):
        chosen = llama_files.find(model_id)
        if chosen and llama_files.is_downloaded(chosen):
            self.model, self.eyes = llama_files.files_of(chosen)
        elif model_id == llama_files.OWN and llama_files.program():
            try:
                self.model = llama_files.check_own(own_file)
            except ValueError as e:
                raise TranslationError(f"Your model can't be used. {e}") from None
            self.eyes = llama_files.eyes_beside(self.model)
        else:
            raise TranslationError("Download a model in Settings > Translators first.")
        name = chosen.name if chosen else servers.short_name(str(self.model))
        super().__init__("this computer", name, send_image)
        self.context = USUAL_CONTEXT

    def ask(
        self, instructions: str, text: str, max_output: int, patience: Patience | None = None
    ) -> tuple[str, dict]:
        # A whole chapter can need more room than a page
        self.context = room_for(instructions + text, max_output)
        return super().ask(instructions, text, max_output, patience)

    @contextmanager
    def _ready(self, patience: Patience, with_image: bool):
        try:
            with super()._ready(patience, with_image) as ask:
                yield ask
        finally:
            llama_server.rest()

    def _find(self, patience: Patience) -> tuple[servers.Server, servers.Model]:
        eyes: Path | None = self.eyes if self.send_image else None
        server = llama_server.start(self.model, eyes, self.context, patience)
        return server, servers.Model(
            self.model_name, self.model_name, sees_images=eyes is not None, context=self.context
        )

    def _explain(self, error: Exception) -> str:
        said = str(error)
        reasons = [line for line in said.splitlines() if "error" in line.lower()]
        did_not_start = isinstance(error, llama_server.DidNotStart)
        # Without a reason, the system ended it, which it does when the memory is full
        is_full = OUT_OF_MEMORY.search(said) or not reasons
        if isinstance(error, httpx.TransportError) or did_not_start and is_full:
            return (
                f"{self.model_name} stopped. There may not be enough free memory: close other "
                "programs, or choose a smaller model in Settings > Translators."
            )
        if did_not_start:
            reason = reasons[0].split("error loading model: ")[-1].replace(str(self.model), "the file")
            return (
                f"{self.model_name} could not be started. The file may be damaged, or too new for "
                f"this version of Bubblewright. llama.cpp says: {reason[:300]}"
            )
        if isinstance(error, ServerError):
            return f"{self.model_name} reported a problem: {said[:300]}"
        return super()._explain(error)
