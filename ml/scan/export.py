"""Exports a trained CellReader so the website can run it, and checks both give the same answers.

    python export.py cell-reader.pt ../../dayhomeflow-client/public/models/cell-reader-1.onnx
"""
import sys

import numpy as np
import onnxruntime as ort
import torch

from alphabet import HEIGHT
from model import CellReader


def main(checkpoint, out):
    model = CellReader()
    model.load_state_dict(torch.load(checkpoint, map_location="cpu"))
    model.eval()
    torch.onnx.export(
        model, torch.zeros(2, 1, HEIGHT, 160), out, input_names=["cells"], output_names=["logs"], opset_version=17,
        dynamic_axes={"cells": {0: "batch", 3: "width"}, "logs": {0: "batch", 1: "steps"}}, dynamo=False,
    )
    session = ort.InferenceSession(out, providers=["CPUExecutionProvider"])
    worst = 0.0
    for batch, width in ((1, 48), (5, 160), (16, 320)):
        cells = np.random.default_rng(0).random((batch, 1, HEIGHT, width), dtype=np.float32)
        with torch.no_grad():
            expected = model(torch.from_numpy(cells)).numpy()
        worst = max(worst, float(np.abs(session.run(None, {"cells": cells})[0] - expected).max()))
    print(f"Saved {out}. Largest difference from PyTorch: {worst:.1e}")
    assert worst < 1e-3


if __name__ == "__main__":
    main(*sys.argv[1:3])
