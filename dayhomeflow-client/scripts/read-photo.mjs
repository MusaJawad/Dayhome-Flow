// Reads one photo with any model, using the same code as the website, and writes what it saw as JSON.
// ml/scan/run.py test uses this.
//
//   node scripts/read-photo.mjs photo.jpg model.onnx out.json "Ava Smith" "Noah Lee"
import fs from "node:fs";
import jpeg from "jpeg-js";
import { createServer } from "vite";
import { openReaders } from "./readers.mjs";

const [photoPath, modelPath, outPath, ...names] = process.argv.slice(2);
const vite = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
const { toGray } = await vite.ssrLoadModule("/src/scan/image.ts");
const { readSheet } = await vite.ssrLoadModule("/src/scan/sheet.ts");
const { plainText } = await vite.ssrLoadModule("/src/scan/decode.ts");
const photo = jpeg.decode(fs.readFileSync(photoPath), { useTArray: true, maxMemoryUsageInMB: 1024 });
const children = names.map((name) => {
  const [first, ...last] = name.trim().split(/\s+/);
  return { first, last: last.join(" ") };
});

const boxes = [];
const read = await openReaders(vite, modelPath, (reading, input, width) =>
  boxes.push({ text: plainText(reading), width, ink: Buffer.from(Uint8Array.from(input, (v) => 255 - Math.min(255, v * 255))).toString("base64") })
);

const result = { boxes, entries: [], error: "" };
try {
  result.entries = (await readSheet(toGray(photo), children, read)).entries;
} catch (error) {
  result.error = error.message;
}
fs.writeFileSync(outPath, JSON.stringify(result));
await vite.close();
