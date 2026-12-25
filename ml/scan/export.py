"""Turns a trained model into the format the website runs, and checks both give the same answers.

    python export.py data/best-large.pt ../../dayhomeflow-client/public/models/cell-reader-2.onnx
"""
import sys
import warnings

import numpy as np
import onnx
import onnxruntime as ort
import torch

from alphabet import HEIGHT
from model import load_model


def halve(path):
    """Stores the weights at half precision, so the download is half the size. They're widened again when the model opens."""
    model = onnx.load(path)
    graph = model.graph
    for weight in [w for w in graph.initializer if w.data_type == onnx.TensorProto.FLOAT and np.prod(w.dims) >= 1000]:
        small = onnx.numpy_helper.from_array(onnx.numpy_helper.to_array(weight).astype(np.float16), f"{weight.name}_half")
        graph.initializer.remove(weight)
        graph.initializer.append(small)
        graph.node.insert(0, onnx.helper.make_node("Cast", [small.name], [weight.name], to=onnx.TensorProto.FLOAT))
    onnx.save(model, path)


def export(checkpoint, out):
    model, _ = load_model(checkpoint)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        torch.onnx.export(
            model, torch.zeros(2, 1, HEIGHT, 160), str(out), input_names=["cells"], output_names=["logs"], opset_version=17,
            dynamic_axes={"cells": {0: "batch", 3: "width"}, "logs": {0: "batch", 1: "steps"}}, dynamo=False,
        )
    exact = widest_gap(model, out, lambda logs: logs)
    assert exact < 1e-3, f"The exported model gives different answers ({exact:.1e})"
    halve(str(out))
    # Rounding only shows in letters the model already rules out, so this compares how likely each letter is.
    rounded = widest_gap(model, out, np.exp)
    assert rounded < 0.01, f"Halving the file changed the answers ({rounded:.1e})"


def widest_gap(model, path, view):
    session = ort.InferenceSession(str(path), providers=["CPUExecutionProvider"])
    worst = 0.0
    for batch, width in ((1, 48), (5, 160), (16, 320)):
        cells = np.random.default_rng(0).random((batch, 1, HEIGHT, width), dtype=np.float32)
        with torch.no_grad():
            expected = model(torch.from_numpy(cells)).numpy()
        worst = max(worst, float(np.abs(view(session.run(None, {"cells": cells})[0]) - view(expected)).max()))
    return worst


if __name__ == "__main__":
    export(*sys.argv[1:3])
    print(f"Saved {sys.argv[2]}")
