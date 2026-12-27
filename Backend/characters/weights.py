"""Gets the numbers behind Magi v2's networks from its author's page.

Its licence doesn't say that others may pass it on, so Bubblewright only comes with the layout of
the networks (page.onnx and looks.onnx) and a list of where each number is in the original file
(weights.json). All three are made by huggingface/build_characters.py. This fetches only those
parts of the file, without its text reader, and stores them in half precision.
"""

from __future__ import annotations

import hashlib
import json
import urllib.request
from pathlib import Path

import numpy as np

URL = (
    "https://huggingface.co/ragavsachdeva/magiv2/resolve/"
    "fbc890fec52977142e8ee00bfe26e9458b65517c/pytorch_model.bin"
)
HERE = Path(__file__).parent
CHUNK = 1 << 20
EPSILON = 1e-5  # of the frozen batch normalisation in the original


def read_plan() -> dict:
    return json.loads((HERE / "weights.json").read_text(encoding="utf-8"))


def fetch(plan: dict, partial: Path, url: str = URL) -> None:
    """Download the parts one after another into a file. Goes on where an earlier try stopped."""
    done = partial.stat().st_size if partial.exists() else 0
    before = 0
    with open(partial, "ab") as file:
        for start, end in plan["parts"]:
            skip, before = max(0, done - before), before + end - start
            if start + skip >= end:
                continue
            wanted = {"Range": f"bytes={start + skip}-{end - 1}"}
            request = urllib.request.Request(url, headers=wanted)
            with urllib.request.urlopen(request, timeout=60) as response:
                if response.status != 206:
                    raise ValueError("The website sent the whole file instead of a part")
                while chunk := response.read(CHUNK):
                    file.write(chunk)
            if file.tell() != before:
                raise ConnectionError("The connection was lost")


def assemble(plan: dict, partial: Path, target: Path) -> None:
    """Turn the downloaded parts into the file that the networks read their numbers from."""
    source = np.memmap(partial, np.uint8, "r")

    def tensor(name: str) -> np.ndarray:
        place, shape = plan["source"][name]
        size = 4 * int(np.prod(shape))
        return np.frombuffer(source[place : place + size].tobytes(), "<f4").reshape(shape)

    digest = hashlib.sha256()
    draft = target.with_suffix(".tmp")
    try:
        with open(draft, "wb") as file:
            for how, name, kind in plan["target"]:
                data = MAKE[how](tensor, name).astype(kind).tobytes()
                digest.update(data)
                file.write(data)
        if digest.hexdigest() != plan["sha256"]:
            raise ValueError("Checksum mismatch for the character model")
        draft.replace(target)
    finally:
        draft.unlink(missing_ok=True)
        del source


def _scale(tensor, name):
    return tensor(f"{name}.weight") / np.sqrt(tensor(f"{name}.running_var") + np.float32(EPSILON))


# How a weight of the converted networks follows from the original ones.
MAKE = {
    "same": lambda tensor, name: tensor(name),
    "turned": lambda tensor, name: tensor(name).T,
    "scale": _scale,
    "shift": lambda tensor, name: (
        tensor(f"{name}.bias") - tensor(f"{name}.running_mean") * _scale(tensor, name)
    ),
    "places": lambda tensor, name: tensor(f"{name}.position_embeddings")[:, 1:],
    "summary": lambda tensor, name: (
        tensor(f"{name}.cls_token") + tensor(f"{name}.position_embeddings")[:, :1]
    ),
}
