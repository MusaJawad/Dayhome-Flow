"""Turns a trained model into the format the website runs, and checks both give the same answers.

    python export.py data/best-large.pt ../../dayhomeflow-client/public/models/cell-reader-2.onnx
"""
import sys
import warnings

import numpy as np
import onnxruntime as ort
import torch

from alphabet import HEIGHT
from model import load_model


def export(checkpoint, out):
    model, _ = load_model(checkpoint)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        torch.onnx.export(
            model, torch.zeros(2, 1, HEIGHT, 160), str(out), input_names=["cells"], output_names=["logs"], opset_version=17,
            dynamic_axes={"cells": {0: "batch", 3: "width"}, "logs": {0: "batch", 1: "steps"}}, dynamo=False,
        )
    session = ort.InferenceSession(str(out), providers=["CPUExecutionProvider"])
    worst = 0.0
    for batch, width in ((1, 48), (5, 160), (16, 320)):
        cells = np.random.default_rng(0).random((batch, 1, HEIGHT, width), dtype=np.float32)
        with torch.no_grad():
            expected = model(torch.from_numpy(cells)).numpy()
        worst = max(worst, float(np.abs(session.run(None, {"cells": cells})[0] - expected).max()))
    assert worst < 1e-3, f"The exported model gives different answers ({worst:.1e})"


if __name__ == "__main__":
    export(*sys.argv[1:3])
    print(f"Saved {sys.argv[2]}")
