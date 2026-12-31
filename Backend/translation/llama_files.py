"""What the built-in translator downloads: llama.cpp, which runs a model, and the models to choose from.

Every link names an exact version, and every file is checked against its SHA-256. All models can see
page images: `eyes` is the part for that, which llama.cpp loads beside the model.
"""

from __future__ import annotations

import platform
import sys
from dataclasses import dataclass
from pathlib import Path

import download_models

BUILD = "b13869"
OWN = "own"  # a model file the user already has


@dataclass(frozen=True)
class File:
    url: str
    sha256: str
    size: int


@dataclass(frozen=True)
class BuiltInModel:
    id: str
    name: str
    about: str
    memory: int  # what it takes while it works, in bytes
    is_tested: bool
    model: File
    eyes: File


def _program(name: str, sha256: str, size: int) -> File:
    folder = "https://github.com/ggml-org/llama.cpp/releases/download"
    return File(f"{folder}/{BUILD}/llama-{BUILD}-bin-{name}", sha256, size)


# By system and processor. There is none for Macs with an Intel processor.
PROGRAMS = {
    ("win32", "x64"): _program(
        "win-vulkan-x64.zip",
        "c9f6c2bd7913e3ed8ed03d3e461498485e59670e5c0e0d1be880faa40bdf6a47", 31264661),
    ("win32", "arm64"): _program(
        "win-vulkan-arm64.zip",
        "54b7258961f376350515f2764cd662a030781777fd78d3e7e76d6242f831a13d", 20451365),
    ("linux", "x64"): _program(
        "ubuntu-vulkan-x64.tar.gz",
        "8c3a5a72fcb76a6a02aff0c903516c05fc2a22ed3fab798a7274d24b94342da7", 33133331),
    ("linux", "arm64"): _program(
        "ubuntu-vulkan-arm64.tar.gz",
        "8947b9beaedf303bde0cef7dad91c30ceedfd7961393e54a9469b4fdc5defb06", 28555906),
    ("darwin", "arm64"): _program(
        "macos-arm64.tar.gz",
        "cd166e936271340ac6cc9706e95cf7677b236742004a224cdb9f68c0b66fdd2a", 17997357),
}


def _hugging_face(place: str, sha256: str, size: int) -> File:
    repository, version, name = place.split("|")
    return File(f"https://huggingface.co/{repository}/resolve/{version}/{name}", sha256, size)


_E4B = "unsloth/gemma-4-E4B-it-GGUF|bfc15c382204943c3a8fff0c750b94ae2364d7a3|"
_12B = "google/gemma-4-12B-it-qat-q4_0-gguf|29d097773436b69ff9feafd636ab4cf873786537|"
_26B = "google/gemma-4-26B-A4B-it-qat-q4_0-gguf|d1c082be9cf3c8a514acf63b8761f4b41935842e|"
_31B = "google/gemma-4-31B-it-qat-q4_0-gguf|59dde24573e7e61570dba08b18a2e1fe246955ed|"
_FREE = (
    "huihui-ai/Huihui-gemma-4-12B-it-qat-q4_0-unquantized-abliterated-GGUF"
    "|2c26f29ecd20b540e66d1f62b5121fb8d251b50b|"
)
GB = 10**9

# All are under Apache-2.0. The memory of untested ones is worked out from their size.
MODELS = [
    BuiltInModel(
        "gemma-4-e4b", "Gemma 4 E4B", "Fast, with simpler English", 8 * GB, True,
        _hugging_face(
            _E4B + "gemma-4-E4B-it-Q4_K_M.gguf",
            "85a896a047553e842f25297ee5b031d64ff30147d9c4af17b1e4b394cd1fab87", 4977171584),
        _hugging_face(
            _E4B + "mmproj-F16.gguf",
            "ddf46c21d7078e95338cfc22306b19b276a29a5ad089023449dd54d4b6170a51", 990372672),
    ),
    BuiltInModel(
        "gemma-4-12b", "Gemma 4 12B", "Slower, with more natural English", 9 * GB, True,
        _hugging_face(
            _12B + "gemma-4-12b-it-qat-q4_0.gguf",
            "93567e57a8fe10b23569b9d9ec38cd005deedf71e29477c421a4b83f418a538b", 6975879296),
        _hugging_face(
            _12B + "mmproj-gemma-4-12b-it-qat-q4_0.gguf",
            "cb018338a7538a9814d994bfe54644c71eb7ed54e31eae2f721e45fd3c260da7", 175115616),
    ),
    BuiltInModel(
        "gemma-4-12b-uncensored", "Gemma 4 12B, uncensored",
        "Changed by others so that it doesn't refuse mature scenes", 10 * GB, False,
        _hugging_face(
            _FREE + "Huihui-gemma-4-12B-it-qat-q4_0-unquantized-abliterated-Q4_K.gguf",
            "8cfe39c96b966b2bc99d908315404914e9128fb35e134ca36f1a199507d6da6b", 7381382240),
        _hugging_face(
            _FREE + "mmproj-model-bf16.gguf",
            "bd94de2c9e403f851cc3841ffd45c478c3530072dfb006476534d18825e0bc84", 175115776),
    ),
    BuiltInModel(
        "gemma-4-26b", "Gemma 4 26B", "For computers with a lot of memory", 18 * GB, False,
        _hugging_face(
            _26B + "gemma-4-26B_q4_0-it.gguf",
            "3eca3b8f6d7baf218a7dd6bba5fb59a56ee25fe2d567b6f5f589b4f697eca51d", 14439363584),
        _hugging_face(
            _26B + "gemma-4-26B-it-mmproj.gguf",
            "a359953a076b877db30c31dbbb4c6d93b4a6e017ee5db5784247e4d4c0dd4f3b", 1194828160),
    ),
    BuiltInModel(
        "gemma-4-31b", "Gemma 4 31B", "The largest, for strong graphics cards", 22 * GB, False,
        _hugging_face(
            _31B + "gemma-4-31B_q4_0-it.gguf",
            "179cfb99212709597eae5929112cfca677e1bbf566178b479ae1da0c4772874b", 17651001568),
        _hugging_face(
            _31B + "gemma-4-31B-it-mmproj.gguf",
            "6bd60bdb958548b4093196d38744b0f2290c12503a3fddd7486bffa9c5eb07a4", 1200726368),
    ),
]


def find(model_id: str) -> BuiltInModel | None:
    return next((m for m in MODELS if m.id == model_id), None)


def folder() -> Path:
    return download_models.MODELS_DIR / "translator"


def program_file() -> File | None:
    """The download for this computer, or None if there is none."""
    arm = platform.machine().lower() in ("arm64", "aarch64")
    return PROGRAMS.get((sys.platform, "arm64" if arm else "x64"))


def program_folder() -> Path:
    return folder() / f"llama-{BUILD}"


def program() -> Path | None:
    """The program that runs a model, once it is unpacked."""
    name = "llama-server.exe" if sys.platform == "win32" else "llama-server"
    return next(program_folder().rglob(name), None)


def files_of(model: BuiltInModel) -> dict[Path, File]:
    place = folder() / model.id
    return {place / "model.gguf": model.model, place / "eyes.gguf": model.eyes}


def has(path: Path, file: File) -> bool:
    """Whether a finished download is there. Quick, as it only compares the size."""
    return path.exists() and path.stat().st_size == file.size


def is_downloaded(model: BuiltInModel) -> bool:
    return program() is not None and all(has(*entry) for entry in files_of(model).items())


def check_own(typed: str) -> Path:
    """The model file at a path the user typed. Raises ValueError if it can't be one."""
    # "Copy as path" in Windows puts quotes around it.
    path = Path(typed.strip().strip('"')).expanduser()
    try:
        with open(path, "rb") as file:
            is_model = path.is_absolute() and file.read(4) == b"GGUF"
    except (OSError, ValueError):
        raise ValueError("There is no such file, or it can't be opened. Copy its whole path.") from None
    if not is_model:
        raise ValueError("That is not a model for llama.cpp. Its name has to end in .gguf.")
    if "mmproj" in path.name.lower():
        raise ValueError("That is the image part of a model. Choose the model itself.")
    return path


def eyes_beside(model: Path) -> Path | None:
    """The image part of the user's own model. With several in the folder, nobody knows which."""
    found = [p for p in model.parent.glob("*.gguf") if "mmproj" in p.name.lower()]
    return found[0] if len(found) == 1 else None
