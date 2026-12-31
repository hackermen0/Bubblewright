"""Downloads the models of the built-in translator in the background, one at a time."""

from __future__ import annotations

import errno
import http.client
import shutil
import tarfile
import threading
import urllib.error
import urllib.request
import zipfile
from pathlib import Path

import download_models
from services import model_downloads
from translation import llama_files, llama_server, local, settings
from translation.llama_files import OWN, BuiltInModel, File

CHUNK = 1 << 20
TRIES = 5  # without getting any further
PAUSE_SECONDS = 3

_lock = threading.Lock()
_worker: threading.Thread | None = None
_loading = ""  # the id of the model that is on its way
_is_checking = False
_problem = ("", "")  # the id of a model, and why it failed
_wants_to_stop = threading.Event()


class _Stopped(Exception):
    pass


def _is_running() -> bool:
    return _worker is not None and _worker.is_alive()


def _wanted(model_id: str) -> dict[Path, File]:
    """All files a model needs, with the program. The user's own model only needs that."""
    program = llama_files.program_file()
    if not program:
        raise ValueError("The built-in translator does not work on this kind of computer yet.")
    model = llama_files.find(model_id)
    if not model and model_id != OWN:
        raise ValueError("There is no such model.")
    archive = llama_files.folder() / program.url.rsplit("/", 1)[1]
    return {archive: program} | (llama_files.files_of(model) if model else {})


def _part(path: Path) -> Path:
    """The file as it arrives. It stays when a download stops, so that the next one goes on."""
    return path.with_name(path.name + ".part")


def _done(path: Path, file: File) -> int:
    if llama_files.has(path, file) or file == llama_files.program_file() and llama_files.program():
        return file.size
    part = _part(path)
    return min(part.stat().st_size, file.size) if part.exists() else 0


def status(model_id: str) -> dict:
    """`state` is ready, downloading, checking, failed or missing; sizes are in bytes."""
    wanted = _wanted(model_id)
    done, total = sum(_done(*entry) for entry in wanted.items()), sum(f.size for f in wanted.values())
    if _is_running() and _loading == model_id:
        state = "checking" if _is_checking else "downloading"
    elif done == total and llama_files.program():
        state = "ready"
    else:
        state = "failed" if _problem[0] == model_id else "missing"
    return {
        "state": state,
        "problem": _problem[1] if state == "failed" else "",
        "done": done,
        "total": total,
    }


def start(model_id: str) -> None:
    """Does nothing if it is there already or on its way."""
    global _worker, _loading, _problem
    _wanted(model_id)
    with _lock:
        if _is_running():
            if _loading == model_id:
                return
            raise ValueError("Another model is being downloaded. Wait for it, or stop it first.")
        if status(model_id)["state"] == "ready":
            return
        _problem, _loading = ("", ""), model_id
        _wants_to_stop.clear()
        _worker = threading.Thread(target=_download, args=(model_id,), daemon=True)
        _worker.start()


def stop() -> None:
    _wants_to_stop.set()
    if _is_running():
        _worker.join(timeout=5)


def delete(model_id: str) -> None:
    model = llama_files.find(model_id)
    if not model:
        raise ValueError("There is no such model.")
    if local.is_busy():
        raise ValueError("A translation is running. Stop it first.")
    if _is_running() and _loading == model_id:
        raise ValueError("This model is being downloaded. Stop that first.")
    llama_server.stop()
    for path in llama_files.files_of(model):
        path.unlink(missing_ok=True)
        _part(path).unlink(missing_ok=True)


def _download(model_id: str) -> None:
    global _problem
    try:
        wanted = _wanted(model_id)
        _check_space(wanted)
        for path, file in wanted.items():
            if _done(path, file) < file.size or not path.exists():
                _get(path, file)
        settings.choose_first_built_in(model_id)
    except _Stopped:
        pass
    except Exception as error:
        print(f"Translator download failed: {error!r}")
        _problem = (model_id, model_downloads.explain(error))


def _check_space(wanted: dict[Path, File]) -> None:
    llama_files.folder().mkdir(parents=True, exist_ok=True)
    needed = sum(file.size - _done(path, file) for path, file in wanted.items())
    if shutil.disk_usage(llama_files.folder()).free < needed + model_downloads.SPARE_BYTES:
        raise OSError(errno.ENOSPC, "Not enough free space")


def _get(path: Path, file: File) -> None:
    global _is_checking
    is_program = file == llama_files.program_file()
    if is_program and llama_files.program():
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    part = _part(path)
    tries = 0
    while (before := _done(path, file)) < file.size:
        try:
            _fetch(file, part)
        except (http.client.HTTPException, OSError) as error:
            is_final = isinstance(error, urllib.error.HTTPError) or error.__class__ is PermissionError
            if is_final or getattr(error, "errno", None) == errno.ENOSPC:
                raise
            tries = 0 if _done(path, file) > before else tries + 1
            if tries >= TRIES:
                raise
            if _wants_to_stop.wait(PAUSE_SECONDS):
                raise _Stopped from None
    _is_checking = True
    try:
        if download_models.sha256_of(part) != file.sha256:
            part.unlink()  # damaged, so the next try starts over
            raise ValueError(f"Checksum mismatch for {file.url}")
        _unpack(part) if is_program else part.replace(path)
    finally:
        _is_checking = False


def _fetch(file: File, part: Path) -> None:
    """Goes on where an earlier try stopped."""
    done = part.stat().st_size if part.exists() else 0
    request = urllib.request.Request(file.url, headers={"Range": f"bytes={done}-"} if done else {})
    with urllib.request.urlopen(request, timeout=60) as response:
        goes_on = done and response.status == 206
        with open(part, "ab" if goes_on else "wb") as target:
            while chunk := response.read(CHUNK):
                if _wants_to_stop.is_set():
                    raise _Stopped
                target.write(chunk)
            size = target.tell()
    if size > file.size:
        part.unlink()
        raise ValueError(f"{file.url} is larger than expected")
    if size < file.size:
        raise ConnectionError("The connection was lost")


def _unpack(archive: Path) -> None:
    """In a folder of its own first, so that a half-unpacked program is never used."""
    draft = llama_files.program_folder().with_suffix(".new")
    shutil.rmtree(draft, ignore_errors=True)
    if zipfile.is_zipfile(archive):
        with zipfile.ZipFile(archive) as packed:
            packed.extractall(draft)
    else:
        with tarfile.open(archive) as packed:
            packed.extractall(draft, filter="data")
    shutil.rmtree(llama_files.program_folder(), ignore_errors=True)
    draft.replace(llama_files.program_folder())
    archive.unlink()


def describe(model: BuiltInModel) -> dict:
    return {
        "id": model.id,
        "name": model.name,
        "about": model.about,
        "memory": model.memory,
        "is_tested": model.is_tested,
        **status(model.id),
    }
