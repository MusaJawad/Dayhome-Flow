// Runs the models in Node the way reader.worker.ts runs them in the browser, one box at a time.
import fs from "node:fs";
import * as ort from "onnxruntime-web";

const LINE_MODEL = "public/models/line-reader-1.onnx";

/** `onCell` sees every box the first model read. */
export async function openReaders(vite, modelPath, onCell) {
  const { usedWidth, CELL_HEIGHT, CELL_WIDTH } = await vite.ssrLoadModule("/src/scan/cells.ts");
  const { LINE_HEIGHT } = await vite.ssrLoadModule("/src/scan/lines.ts");
  ort.env.wasm.numThreads = 1;
  const first = await ort.InferenceSession.create(fs.readFileSync(modelPath));
  const second = await ort.InferenceSession.create(fs.readFileSync(process.env.LINE_MODEL ?? LINE_MODEL));

  const run = async (session, name, input, height, width) => {
    const { logs } = await session.run({ [name]: new ort.Tensor("float32", input, [1, 1, height, width]) });
    return { logs: logs.data, steps: logs.dims[1] };
  };

  return {
    async cells(cells) {
      const out = [];
      for (const cell of cells) {
        const width = Math.min(CELL_WIDTH, Math.ceil((usedWidth(cell) + 16) / 8) * 8);
        const input = new Float32Array(CELL_HEIGHT * width);
        for (let y = 0; y < CELL_HEIGHT; y++) input.set(cell.subarray(y * CELL_WIDTH, y * CELL_WIDTH + width), y * width);
        out.push(await run(first, "cells", input, CELL_HEIGHT, width));
        onCell?.(out[out.length - 1], input, width);
      }
      return out;
    },
    async lines(lines) {
      const out = [];
      for (const { ink, width } of lines) out.push(await run(second, "lines", ink, LINE_HEIGHT, width));
      return out;
    }
  };
}
