// Reads one photo with any model, using the same code as the website, and writes what it saw as JSON.
// ml/scan/run.py test uses this.
//
//   node scripts/read-photo.mjs photo.jpg model.onnx out.json "Ava Smith" "Noah Lee"
import fs from "node:fs";
import jpeg from "jpeg-js";
import * as ort from "onnxruntime-web";
import { createServer } from "vite";

const [photoPath, modelPath, outPath, ...names] = process.argv.slice(2);
const vite = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
const { toGray } = await vite.ssrLoadModule("/src/scan/image.ts");
const { readSheet } = await vite.ssrLoadModule("/src/scan/sheet.ts");
const { plainText } = await vite.ssrLoadModule("/src/scan/decode.ts");
const { usedWidth, CELL_HEIGHT, CELL_WIDTH } = await vite.ssrLoadModule("/src/scan/cells.ts");

ort.env.wasm.numThreads = 1;
const session = await ort.InferenceSession.create(fs.readFileSync(modelPath));
const photo = jpeg.decode(fs.readFileSync(photoPath), { useTArray: true, maxMemoryUsageInMB: 1024 });
const children = names.map((name) => {
  const [first, ...last] = name.trim().split(/\s+/);
  return { first, last: last.join(" ") };
});

const boxes = [];
async function read(cells) {
  const out = [];
  for (const cell of cells) {
    const width = Math.min(CELL_WIDTH, Math.ceil((usedWidth(cell) + 16) / 8) * 8);
    const input = new Float32Array(CELL_HEIGHT * width);
    for (let y = 0; y < CELL_HEIGHT; y++) input.set(cell.subarray(y * CELL_WIDTH, y * CELL_WIDTH + width), y * width);
    const { logs } = await session.run({ cells: new ort.Tensor("float32", input, [1, 1, CELL_HEIGHT, width]) });
    const reading = { logs: logs.data, steps: logs.dims[1] };
    out.push(reading);
    boxes.push({ text: plainText(reading), width, ink: Buffer.from(Uint8Array.from(input, (v) => 255 - Math.min(255, v * 255))).toString("base64") });
  }
  return out;
}

const result = { boxes, entries: [], error: "" };
try {
  result.entries = (await readSheet(toGray(photo), children, read)).entries;
} catch (error) {
  result.error = error.message;
}
fs.writeFileSync(outPath, JSON.stringify(result));
await vite.close();
