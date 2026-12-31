"""Starts llama.cpp when the built-in translator needs it, and ends it when it has nothing to do."""

from __future__ import annotations

import os
import secrets
import socket
import subprocess
import sys
import threading
import time
from dataclasses import dataclass
from pathlib import Path

import httpx

from . import llama_files, local_servers
from .patience import Patience

START_SECONDS = 600  # a large model on a slow drive
REST_SECONDS = 300  # then the memory is free again
STOP_SECONDS = 10


class DidNotStart(Exception):
    """llama.cpp ended by itself. The message is the end of what it wrote."""


@dataclass
class _Running:
    guard: subprocess.Popen
    server: local_servers.Server
    model: Path
    eyes: Path | None
    context: int


_lock = threading.RLock()
_running: _Running | None = None
_bedtime: threading.Timer | None = None
_without_graphics = False  # the graphics chip failed, so the processor does the work


def start(
    model: Path, eyes: Path | None, context: int, patience: Patience
) -> local_servers.Server:
    """The server with this model, which may be running already. Only for one caller at a time."""
    global _bedtime, _without_graphics
    with _lock:
        if _bedtime:
            _bedtime.cancel()
        _bedtime, now = None, _running
    if now and (now.model, now.eyes) == (model, eyes) and now.context >= context:
        if _is_up(now.server):  # it may have crashed
            return now.server
    stop()
    try:
        return _launch(model, eyes, context, patience)
    except DidNotStart:
        if _without_graphics:
            raise
    # The driver of the graphics chip may be the reason
    _without_graphics = True
    try:
        return _launch(model, eyes, context, patience)
    except DidNotStart:
        _without_graphics = False  # it wasn't
        raise


def _is_up(server: local_servers.Server) -> bool:
    try:
        with httpx.Client(**local_servers.connection(server.address), timeout=5) as http:
            return http.get("/health").status_code == 200
    except httpx.TransportError:
        return False


def rest() -> None:
    """The work is done. Without more of it, the model leaves the memory after a while."""
    global _bedtime
    with _lock:
        if _bedtime:
            _bedtime.cancel()
        _bedtime = threading.Timer(REST_SECONDS, _go_to_bed)
        _bedtime.daemon = True
        _bedtime.start()


def _go_to_bed() -> None:
    with _lock:
        if _bedtime is threading.current_thread():  # otherwise new work has just come
            stop()


def stop() -> None:
    global _running
    with _lock:
        now, _running = _running, None
        if now:
            _end(now.guard)


def _end(guard: subprocess.Popen) -> None:
    guard.stdin.close()
    try:
        guard.wait(STOP_SECONDS)
    except subprocess.TimeoutExpired:
        guard.kill()


def _launch(
    model: Path, eyes: Path | None, context: int, patience: Patience
) -> local_servers.Server:
    global _running
    with socket.socket() as free:
        free.bind(("127.0.0.1", 0))
        port = free.getsockname()[1]
    # Without the key, any website open in the browser could use the model.
    server = local_servers.Server("other", f"http://127.0.0.1:{port}", secrets.token_urlsafe(32))
    log = llama_files.folder() / "llama.log"
    log.parent.mkdir(parents=True, exist_ok=True)
    guard = subprocess.Popen(
        [sys.executable, str(Path(__file__).with_name("llama_guard.py")), str(log),
         str(llama_files.program()), *_arguments(model, eyes, context, port)],
        stdin=subprocess.PIPE,
        env=os.environ | {"LLAMA_API_KEY": server.key},  # others can read a command, but not this
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )
    try:
        _wait_until_ready(guard, server, log, patience)
    except BaseException:
        _end(guard)
        raise
    with _lock:
        _running = _Running(guard, server, model, eyes, context)
    return server


def _arguments(model: Path, eyes: Path | None, context: int, port: int) -> list[str]:
    numbers = {
        "--port": port,
        "-c": context,
        "-np": 1,  # one page at a time
        # Smaller ones shrink the page without a word, and spoil the start of the answer.
        "-b": 2048,
        "-ub": 2048,
        # Keeping old requests would take 6 GB more.
        "--cache-ram": 0,
        "--ctx-checkpoints": 0,
        "--reasoning-budget": 0,
    }
    if eyes and eyes.parent.parent == llama_files.folder():  # for Gemma, to read small lettering
        numbers |= {"--image-min-tokens": 1120, "--image-max-tokens": 1120}
    given = [str(part) for pair in numbers.items() for part in pair]
    return [
        "-m", str(model), *(["--mmproj", str(eyes)] if eyes else []), "--host", "127.0.0.1",
        "--offline", "--no-ui", *given, *(["--device", "none"] if _without_graphics else []),
    ]


def _wait_until_ready(
    guard: subprocess.Popen, server: local_servers.Server, log: Path, patience: Patience
) -> None:
    end = time.monotonic() + START_SECONDS
    while not _is_up(server):
        patience.look_up()
        if guard.poll() is not None:
            raise DidNotStart(_last_words(log))
        if time.monotonic() > end:
            raise TimeoutError("The model took too long to load")
        time.sleep(0.2)


def _last_words(log: Path) -> str:
    try:
        lines = log.read_text(encoding="utf-8", errors="replace").splitlines()
    except OSError:
        return ""
    return "\n".join(line.strip() for line in lines[-15:] if line.strip())
