"""Build the Hugging Face Space where people try the models in their browser.

    pip install onnx
    python huggingface/build_demo.py OUTPUT_FOLDER

Copies the page and puts the bubble and letter models beside it. Their weights
are stored as 16-bit numbers, which halves the download. They are turned back
into 32-bit numbers on loading.
"""

import shutil
import sys
from pathlib import Path

import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper

ROOT = Path(__file__).resolve().parents[1]
PAGE = Path(__file__).with_name("demo")
MODELS = {"bubbles": "speech_bubble_detector.onnx", "letters": "letter_segmentation.onnx"}
SMALL = 64  # numbers; anything smaller isn't worth converting


def halve(source: Path, target: Path) -> None:
    model = onnx.load(source)
    back = []
    for weights in model.graph.initializer:
        values = numpy_helper.to_array(weights)
        if values.dtype != np.float32 or values.size < SMALL:
            continue
        name, half = weights.name, f"{weights.name}_half"
        weights.CopyFrom(numpy_helper.from_array(values.astype(np.float16), half))
        back.append(helper.make_node("Cast", [half], [name], to=TensorProto.FLOAT))
    nodes = back + list(model.graph.node)
    del model.graph.node[:]
    model.graph.node.extend(nodes)
    onnx.save(model, target)
    print(f"{target.name}: {target.stat().st_size / 1e6:.1f} MB")


def main() -> None:
    output = Path(sys.argv[1])
    shutil.copytree(PAGE, output, dirs_exist_ok=True)
    (output / "models").mkdir(exist_ok=True)
    for name, source in MODELS.items():
        halve(ROOT / "Backend" / "models" / source, output / "models" / f"{name}.onnx")


if __name__ == "__main__":
    main()
