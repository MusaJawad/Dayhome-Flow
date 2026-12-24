import * as ort from "onnxruntime-web/wasm";
import wasmUrl from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";
import { CELL_HEIGHT, CELL_WIDTH, usedWidth } from "./cells";
import type { KnownChild, Reading } from "./decode";
import { toGray } from "./image";
import { readSheet } from "./sheet";
import type { SheetReading, SheetTrace } from "./sheet";
import { SheetError } from "./table";

export type ScanRequest = { photo: Blob; children: KnownChild[]; modelUrl: string; wantsTrace?: boolean };
export type ScanReply = { reading: SheetReading; trace?: SheetTrace } | { error: string };

const LONGEST_EDGE = 2200;
const BATCH = 16;

ort.env.wasm.wasmPaths = { wasm: wasmUrl };
ort.env.wasm.numThreads = 1; // More threads need special page headers.

async function open(photo: Blob): Promise<ImageData> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(photo, { imageOrientation: "from-image" });
  } catch {
    throw new SheetError("This photo type can't be opened here. Use a JPEG or PNG.");
  }
  const scale = Math.min(1, LONGEST_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = new OffscreenCanvas(Math.round(bitmap.width * scale), Math.round(bitmap.height * scale));
  const pen = canvas.getContext("2d", { willReadFrequently: true });
  if (!pen) throw new SheetError("This browser can't read photos. Try another one.");
  pen.imageSmoothingQuality = "high";
  pen.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return pen.getImageData(0, 0, canvas.width, canvas.height);
}

async function runModel(session: ort.InferenceSession, cells: Float32Array[]): Promise<Reading[]> {
  const out: Reading[] = new Array(cells.length);
  // Cells of similar width go together, so little time is spent on empty space.
  const order = cells.map((cell, i) => ({ i, width: usedWidth(cell) })).sort((a, b) => a.width - b.width);

  for (let start = 0; start < order.length; start += BATCH) {
    const group = order.slice(start, start + BATCH);
    const width = Math.min(CELL_WIDTH, Math.ceil((group[group.length - 1].width + 16) / 8) * 8);
    const input = new Float32Array(group.length * CELL_HEIGHT * width);
    group.forEach(({ i }, n) => {
      for (let y = 0; y < CELL_HEIGHT; y++) {
        input.set(cells[i].subarray(y * CELL_WIDTH, y * CELL_WIDTH + width), (n * CELL_HEIGHT + y) * width);
      }
    });
    const result = await session.run({ cells: new ort.Tensor("float32", input, [group.length, 1, CELL_HEIGHT, width]) });
    const logs = result.logs.data as Float32Array;
    const [, steps, size] = result.logs.dims;
    group.forEach(({ i }, n) => {
      out[i] = { logs: logs.slice(n * steps * size, (n + 1) * steps * size), steps };
    });
  }
  return out;
}

let opened: { url: string; session: Promise<ort.InferenceSession> } | undefined;

/** Keeps the model open, so a second photo doesn't wait for it again. */
function openModel(url: string) {
  if (opened?.url !== url) opened = { url, session: ort.InferenceSession.create(url, { executionProviders: ["wasm"] }) };
  opened.session.catch(() => (opened = undefined));
  return opened.session;
}

self.onmessage = async ({ data }: MessageEvent<ScanRequest>) => {
  let reply: ScanReply;
  try {
    const [image, session] = await Promise.all([
      open(data.photo),
      openModel(data.modelUrl)
    ]);
    let trace: SheetTrace | undefined;
    const keep = data.wantsTrace ? (work: SheetTrace) => void (trace = work) : undefined;
    reply = { reading: await readSheet(toGray(image), data.children, (cells) => runModel(session, cells), keep), trace };
  } catch (error) {
    if (!(error instanceof SheetError)) console.error(error);
    reply = {
      error: error instanceof SheetError ? error.message : "The reader couldn't start. Check your connection and try again."
    };
  }
  self.postMessage(reply);
};
