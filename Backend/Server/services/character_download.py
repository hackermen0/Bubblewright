"""Downloads the character finder in the background, once the user has agreed to its licence."""

import errno
import shutil
import threading

import download_models
from characters import weights
from services import model_downloads

NAME = "characters.bin"

_lock = threading.Lock()
_worker: threading.Thread | None = None
_problem = ""


def target():
    return download_models.MODELS_DIR / NAME


def _partial():
    """The parts as they arrive. It stays when a download stops, so that the next one goes on."""
    return target().with_suffix(".part")


def is_present() -> bool:
    path = target()
    return path.exists() and path.stat().st_size == weights.read_plan()["size"]


def status() -> dict:
    """`state` is ready, downloading, failed or missing; sizes are in bytes."""
    plan = weights.read_plan()
    total = sum(end - start for start, end in plan["parts"])
    if is_present():
        return {"state": "ready", "problem": "", "done": total, "total": total}
    running = _worker is not None and _worker.is_alive()
    state = "downloading" if running else "failed" if _problem else "missing"
    done = _partial().stat().st_size if _partial().exists() else 0
    return {
        "state": state,
        "problem": _problem if state == "failed" else "",
        "done": min(done, total),
        "total": total,
    }


def start() -> None:
    """Does nothing if it is there already or on its way."""
    global _worker, _problem
    with _lock:
        if (_worker is not None and _worker.is_alive()) or is_present():
            return
        _problem = ""
        _worker = threading.Thread(target=_download, daemon=True)
        _worker.start()


def _download() -> None:
    global _problem
    plan, partial = weights.read_plan(), _partial()
    try:
        partial.parent.mkdir(parents=True, exist_ok=True)
        _check_space(plan)
        weights.fetch(plan, partial)
        try:
            weights.assemble(plan, partial, target())
        except ValueError:
            partial.unlink(missing_ok=True)  # damaged, so the next try starts over
            raise
        partial.unlink(missing_ok=True)
    except Exception as error:
        print(f"Character model download failed: {error!r}")
        _problem = model_downloads.explain(error)


def _check_space(plan: dict) -> None:
    done = _partial().stat().st_size if _partial().exists() else 0
    needed = sum(end - start for start, end in plan["parts"]) - done + plan["size"]
    free = shutil.disk_usage(download_models.MODELS_DIR).free
    if free < needed + model_downloads.SPARE_BYTES:
        raise OSError(errno.ENOSPC, "Not enough free space")
