"""Make the layouts that Backend/characters needs to run Magi v2 without PyTorch.

    python huggingface/build_characters.py FOLDER

FOLDER holds everything from https://huggingface.co/ragavsachdeva/magiv2 at the version named in
Backend/characters/weights.py. Needs torch, transformers, einops, shapely, networkx and onnx.

Writes page.onnx, looks.onnx and weights.json to Backend/characters. None of them has any of the
original weights in it: weights.json only says where in the original file each one is.
"""

import argparse
import hashlib
import importlib
import json
import pickle
import sys
import types
import zipfile
from pathlib import Path

import numpy as np
import onnx
import torch
from onnx import TensorProto, helper, numpy_helper

HERE = Path(__file__).resolve().parent
TARGET = HERE.parent / "Backend" / "characters"
sys.path.insert(0, str(HERE.parent / "Backend"))

from characters.weights import MAKE  # noqa: E402

WEIGHTS_FILE = "characters.bin"
SMALL = 256  # numbers; larger constants must be weights, smaller ones can follow from a formula
NEAR = 100_000  # bytes; parts closer together than this are fetched as one


def load(folder: Path):
    sys.modules.setdefault("pulp", types.ModuleType("pulp"))  # imported there, not used here
    sys.path.insert(0, str(folder.resolve().parent))
    package = folder.resolve().name
    configuration = importlib.import_module(f"{package}.configuration_magiv2").Magiv2Config
    network = importlib.import_module(f"{package}.modelling_magiv2").Magiv2Model
    settings = json.loads((folder / "config.json").read_text(encoding="utf-8"))
    settings["disable_ocr"] = True
    settings["detection_model_config"]["use_pretrained_backbone"] = False
    model = network(configuration(**settings)).eval()
    # weights_only: the file is a pickle, and must not be able to run code
    path = folder / "pytorch_model.bin"
    weights = torch.load(path, map_location="cpu", weights_only=True, mmap=True)
    weights = {name: w for name, w in weights.items() if not name.startswith("ocr_model")}
    missing = model.load_state_dict(weights, strict=False).missing_keys
    assert not missing, missing
    return model.requires_grad_(False), {name: w.numpy() for name, w in weights.items()}


class Page(torch.nn.Module):
    """A page: what each of the 300 things found is, where, and tokens to match them with."""

    def __init__(self, model):
        super().__init__()
        self.model = model

    def forward(self, page):
        mask = torch.ones(page.shape[0], page.shape[2], page.shape[3], dtype=torch.long)
        found = self.model.detection_transformer(
            pixel_values=page, pixel_mask=mask, return_dict=True
        )
        kinds, boxes = self.model._get_predicted_bboxes_and_classes(found)
        tokens = found.last_hidden_state[0]
        dialogue = self.model.is_this_text_a_dialogue(tokens[:-5])[:, 0]
        return kinds[0], boxes[0], dialogue, tokens


class Looks(torch.nn.Module):
    """Pictures of people: a description of what each looks like."""

    def __init__(self, model):
        super().__init__()
        self.model = model.crop_embedding_model

    def forward(self, people):
        parts = self.model.embeddings
        places = parts.position_embeddings
        summary = (parts.cls_token + places[:, :1]).expand(people.shape[0], -1, -1)
        tokens = torch.cat([summary, parts.patch_embeddings(people) + places[:, 1:]], 1)
        encoded = self.model.encoder(tokens, return_dict=True).last_hidden_state
        return self.model.layernorm(encoded)[:, 0]


def export(model, folder: Path) -> list[Path]:
    page, looks = folder / "page.onnx", folder / "looks.onnx"
    torch.onnx.export(
        Page(model), torch.rand(1, 3, 1184, 800), str(page), opset_version=17,
        input_names=["page"], output_names=["kinds", "boxes", "dialogue", "tokens"],
        dynamic_axes={"page": {2: "h", 3: "w"}},
    )
    torch.onnx.export(
        Looks(model), torch.rand(2, 3, 224, 224), str(looks), opset_version=17,
        input_names=["people"], output_names=["looks"],
        dynamic_axes={"people": {0: "n"}, "looks": {0: "n"}},
    )
    return [page, looks]


class Recipes:
    """Finds how a weight in the exported layout is made from the original ones."""

    def __init__(self, weights: dict[str, np.ndarray]):
        self.weights = weights
        self.known: dict[int, list[tuple[str, str, np.ndarray]]] = {}
        for name in weights:
            self._add("same", name)
            if weights[name].ndim == 2:
                self._add("turned", name)
        for name in weights:
            if name.endswith(".running_var"):
                self._add("scale", name.removesuffix(".running_var"))
                self._add("shift", name.removesuffix(".running_var"))
            if name.endswith(".position_embeddings"):
                self._add("places", name.removesuffix(".position_embeddings"))
                self._add("summary", name.removesuffix(".position_embeddings"))

    def make(self, how: str, name: str) -> np.ndarray:
        return MAKE[how](self.weights.__getitem__, name)

    def _add(self, how: str, name: str) -> None:
        values = self.make(how, name).reshape(-1)
        self.known.setdefault(values.size, []).append((how, name, values))

    def find(self, values: np.ndarray) -> tuple[str, str] | None:
        flat = values.reshape(-1)
        near = 1e-5 * np.abs(flat).max()
        for how, name, known in self.known.get(flat.size, []):
            # Not exact, as PyTorch works some of these out in another way.
            if np.allclose(known[:8], flat[:8], 0, near) and np.allclose(known, flat, 0, near):
                return how, name
        assert flat.size <= SMALL, f"Where these {values.shape} numbers come from is unknown"
        return None


def without_weights(path: Path, recipes: Recipes, target: list, size: int) -> int:
    """
    Move the weights out of a layout, into the list of what the weights file will hold. They are
    in half precision there, and turned back into full precision when the network is opened.
    """
    model = onnx.load(path)
    graph = model.graph
    kept, casts = [], []
    for tensor in graph.initializer:
        values = numpy_helper.to_array(tensor)
        is_number = tensor.data_type == TensorProto.FLOAT and values.size > 1
        recipe = recipes.find(values) if is_number else None
        if recipe is None:
            kept.append(tensor)
            continue
        kind = "<f2" if values.size > 1000 else "<f4"
        target.append([*recipe, kind])
        outside = onnx.TensorProto(name=tensor.name, dims=tensor.dims, data_type=tensor.data_type)
        if kind == "<f2":
            outside.name, outside.data_type = f"{tensor.name}_half", TensorProto.FLOAT16
            casts.append(helper.make_node("Cast", [outside.name], [tensor.name], to=TensorProto.FLOAT))
        length = values.size * int(kind[-1])
        outside.data_location = TensorProto.EXTERNAL
        for key, value in {"location": WEIGHTS_FILE, "offset": size, "length": length}.items():
            outside.external_data.add(key=key, value=str(value))
        size += length
        kept.append(outside)
    nodes = casts + list(graph.node)
    for node in nodes:
        node.doc_string = ""  # has paths of the computer it was made on
        for attribute in node.attribute:
            large = attribute.HasField("t") and attribute.t.data_type == TensorProto.FLOAT
            assert not large or np.prod(attribute.t.dims) <= SMALL, node.name
    del graph.initializer[:], graph.node[:], graph.value_info[:], model.metadata_props[:]
    graph.initializer.extend(kept)
    graph.node.extend(nodes)
    onnx.save(model, TARGET / path.name)
    return size


def places_in_file(path: Path) -> dict[str, tuple[int, list[int]]]:
    """Where each tensor starts in the original file, and its shape."""

    class Reader(pickle.Unpickler):
        def persistent_load(self, storage):
            return storage[2]

        def find_class(self, module, name):
            if name == "_rebuild_tensor_v2":
                return lambda storage, offset, shape, stride, *rest: (storage, offset, list(shape))
            if name == "OrderedDict":
                return dict
            assert name == "FloatStorage" or name == "LongStorage", name
            return name

    with zipfile.ZipFile(path) as archive, open(path, "rb") as file:
        listing = next(n for n in archive.namelist() if n.endswith("data.pkl"))
        starts = {}
        for item in archive.infolist():
            file.seek(item.header_offset + 26)
            name, extra = np.frombuffer(file.read(4), "<u2")
            starts[item.filename] = item.header_offset + 30 + int(name) + int(extra)
        with archive.open(listing) as contents:
            tensors = Reader(contents).load()
    folder = listing.removesuffix("data.pkl") + "data/"
    return {
        name: (starts[folder + storage] + 4 * offset, shape)
        for name, (storage, offset, shape) in tensors.items()
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("folder", type=Path)
    folder = parser.parse_args().folder
    model, weights = load(folder)
    recipes = Recipes(weights)

    target: list = []
    size = 0
    for path in export(model, folder):
        size = without_weights(path, recipes, target, size)
        path.unlink()

    # The small networks that match two things are run with NumPy.
    links = {}
    for link, head in {
        "same": "character_character_matching_head",
        "speaker": "text_character_matching_head",
        "tail": "text_tail_matching_head",
    }.items():
        layers = sorted(
            {n.rsplit(".", 1)[0] for n in weights if n.startswith(f"{head}.")},
            key=lambda n: int(n.rsplit(".", 1)[1]),
        )
        assert len(layers) == 3, layers
        for i, layer in enumerate(layers):
            for part in ("weight", "bias"):
                shape = list(weights[f"{layer}.{part}"].shape)
                links[f"{link}_{part[0]}{i}"] = [size, shape]
                target.append(["same", f"{layer}.{part}", "<f4"])
                size += 4 * int(np.prod(shape))

    used = set()
    for how, name, _ in target:
        MAKE[how](lambda n: used.add(n) or weights[n], name)
    places = places_in_file(folder / "pytorch_model.bin")
    spans = sorted((places[n][0], places[n][0] + 4 * int(np.prod(places[n][1])), n) for n in used)
    parts: list[list[int]] = []
    source = {}
    for start, end, name in spans:
        if parts and start - parts[-1][1] < NEAR:
            parts[-1][1] = max(end, parts[-1][1])
        else:
            parts.append([start, end])
        before = sum(b - a for a, b in parts[:-1])
        source[name] = [before + start - parts[-1][0], places[name][1]]

    digest = hashlib.sha256()
    for how, name, kind in target:
        digest.update(recipes.make(how, name).astype(kind).tobytes())
    plan = {
        "size": size, "sha256": digest.hexdigest(), "parts": parts, "links": links,
        "source": source, "target": target,
    }
    (TARGET / "weights.json").write_text(json.dumps(plan, separators=(",", ":")), encoding="utf-8")
    print(f"{sum(b - a for a, b in parts) / 1e6:.0f} MB in {len(parts)} parts, "
          f"{size / 1e6:.0f} MB once converted")


if __name__ == "__main__":
    main()
