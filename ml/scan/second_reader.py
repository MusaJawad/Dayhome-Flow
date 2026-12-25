"""Makes the second reader the website uses on the agency's form, from the open model PP-OCRv6 small.

    pip install rapidocr
    python second_reader.py PATH/rapidocr/models/PP-OCRv6_rec_small.onnx ../../dayhomeflow-client/public/models/line-reader-1.onnx

PP-OCRv6 is by Baidu and the PaddleOCR authors, under the Apache License 2.0. Nothing here is trained. It knows 18,708
characters, so this keeps only those a time or a mark can have, and has it answer in our own alphabet, like CellReader.
"""
import sys

import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper

from alphabet import CHARS
from export import halve

# Other ways it writes the same character.
ALSO = {":": ":\uff1a", "-": "-\u2013\u2014", ".": ".\u00b7\u2022,"}
LEAST = 1e-7  # Keeps the logarithm from running off to infinity.


def shrink(source, out):
    model = onnx.load(source)
    graph = model.graph
    known = ["", *next(p.value for p in model.metadata_props if p.key == "character").split("\n"), " "]
    looks = [set(), *[set(ALSO.get(c, c + c.upper())) for c in CHARS]]
    kept = [i for i, c in enumerate(known) if i == 0 or any(c in look for look in looks)]
    weights = {w.name: w for w in graph.initializer}
    assert graph.node[-1].op_type == "Softmax" and len(known) == weights["linear_8.w_0"].dims[1]

    def add(name, values):
        graph.initializer.append(numpy_helper.from_array(np.asarray(values), name))
        return name

    for name in ("linear_8.w_0", "linear_8.b_0"):
        smaller = numpy_helper.from_array(numpy_helper.to_array(weights[name])[..., kept], name)
        graph.initializer.remove(weights[name])
        graph.initializer.append(smaller)

    # "A" and "a" are one letter to us, so their chances are added up.
    to_ours = np.zeros((len(kept), len(CHARS) + 1), np.float32)
    for row, i in enumerate(kept):
        to_ours[row, 0 if i == 0 else next(n for n, look in enumerate(looks) if known[i] in look)] = 1
    chances = graph.output[0].name
    graph.node.extend([
        helper.make_node("MatMul", [chances, add("to_ours", to_ours)], ["ours"]),
        helper.make_node("Clip", ["ours", add("least", np.float32(LEAST))], ["safe"]),
        helper.make_node("Log", ["safe"], ["logs"]),
    ])
    # It was made for color. Every photo is gray by now.
    colored = graph.input[0].name
    graph.node.insert(0, helper.make_node("Concat", ["lines"] * 3, [colored], axis=1))
    del graph.input[:], graph.output[:], model.metadata_props[:]
    graph.input.append(helper.make_tensor_value_info("lines", TensorProto.FLOAT, ["batch", 1, 48, "width"]))
    graph.output.append(helper.make_tensor_value_info("logs", TensorProto.FLOAT, ["batch", "steps", len(CHARS) + 1]))
    del graph.value_info[:]
    onnx.checker.check_model(model)
    onnx.save(model, out)
    halve(str(out))


if __name__ == "__main__":
    shrink(*sys.argv[1:3])
    print(f"Saved {sys.argv[2]}")
