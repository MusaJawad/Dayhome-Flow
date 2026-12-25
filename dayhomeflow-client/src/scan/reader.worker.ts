import * as ort from "onnxruntime-web/wasm";
import wasmUrl from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";
import { CELL_HEIGHT, CELL_WIDTH, usedWidth } from "./cells";
import type { KnownChild, Reading } from "./decode";
import { toGray } from "./image";
import type { Point } from "./image";
import { LINE_HEIGHT } from "./lines";
import type { Line } from "./lines";
import { readSheet } from "./sheet";
import type { Place, Readers, SheetReading, SheetTrace, Watch } from "./sheet";
import { SheetError } from "./table";

export type Model = { url: string; bytes?: number };
export type ScanRequest = { photo: Blob; children: KnownChild[]; model: Model; lineModel: Model; wantsTrace?: boolean };
/** Gets the model ready while someone is still taking the photo. Nothing is sent back. */
export type WarmRequest = { warm: Model };
export type ScanReply = { reading: SheetReading; trace?: SheetTrace } | { error: string } | { progress: ScanProgress };

/** What the reader is doing right now. Every number is counted, never estimated. */
export type ScanProgress = {
  step: "ready" | "find" | "read" | "check";
  /** How much of the model this step needs has arrived, from 0 to 1. Missing when it's already here. */
  download?: number;
  done: number;
  total: number;
  /** Where the table was found, once it has been. Everything is a fraction of the photo or of the table. */
  table?: { corners: Point[]; places: Place[]; read: number[]; isForm: boolean };
};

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

async function runModel(session: ort.InferenceSession, cells: Float32Array[], onBatch: (boxes: number[]) => void): Promise<Reading[]> {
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
    group.forEach(({ i }, n) => (out[i] = pick(result.logs, n)));
    onBatch(group.map(({ i }) => i));
  }
  return out;
}

/** Lines of the same width go together, since extra empty space changes the answers a little. */
async function runLineModel(session: ort.InferenceSession, lines: Line[], onBatch: (count: number) => void): Promise<Reading[]> {
  const out: Reading[] = new Array(lines.length);
  const byWidth = groupByWidth(lines);
  for (const [width, all] of byWidth) {
    for (let start = 0; start < all.length; start += BATCH) {
      const group = all.slice(start, start + BATCH);
      const input = new Float32Array(group.length * LINE_HEIGHT * width);
      group.forEach((i, n) => input.set(lines[i].ink, n * LINE_HEIGHT * width));
      const result = await session.run({ lines: new ort.Tensor("float32", input, [group.length, 1, LINE_HEIGHT, width]) });
      group.forEach((i, n) => (out[i] = pick(result.logs, n)));
      onBatch(group.length);
    }
  }
  return out;
}

function groupByWidth(lines: Line[]) {
  const groups = new Map<number, number[]>();
  lines.forEach(({ width }, i) => groups.set(width, [...(groups.get(width) ?? []), i]));
  return groups;
}

/** One box's answer out of a batch. */
function pick(logs: ort.Tensor, n: number): Reading {
  const [, steps, size] = logs.dims;
  return { logs: (logs.data as Float32Array).slice(n * steps * size, (n + 1) * steps * size), steps };
}

type Opened = { session: Promise<ort.InferenceSession>; arrived: number; isReady: boolean };
const opened = new Map<string, Opened>();
let onDownload = () => {};

/** Downloads a file and says how much of it has arrived. */
async function download({ url, bytes }: Model, onPart: (part: number) => void): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  if (!response.body) return new Uint8Array(await response.arrayBuffer());
  const parts: Uint8Array[] = [];
  let size = 0;
  const body = response.body.getReader();
  for (let part = await body.read(); !part.done; part = await body.read()) {
    parts.push(part.value);
    size += part.value.length;
    if (bytes) onPart(Math.min(1, size / bytes));
  }
  const file = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    file.set(part, at);
    at += part.length;
  }
  return file;
}

/** Keeps a model open, so a second photo doesn't wait for it again. */
function openModel(model: Model): Opened {
  const known = opened.get(model.url);
  if (known) return known;
  const entry: Opened = {
    arrived: 0,
    isReady: false,
    session: download(model, (part) => {
      // A few updates a second are plenty.
      const isNews = part === 1 || part - entry.arrived >= 0.05;
      if (!isNews) return;
      entry.arrived = part;
      onDownload();
    }).then((file) => ort.InferenceSession.create(file, { executionProviders: ["wasm"] }))
  };
  opened.set(model.url, entry);
  entry.session.then(() => (entry.isReady = true), () => opened.delete(model.url));
  return entry;
}

/** Waits for a model, passing on how its download is going. */
async function waitFor(model: Model, onPart: (part: number) => void) {
  const entry = openModel(model);
  if (!entry.isReady && model.bytes) {
    onDownload = () => onPart(entry.arrived);
    onDownload();
  }
  try {
    return await entry.session;
  } finally {
    onDownload = () => {};
  }
}

const send = (reply: ScanReply) => self.postMessage(reply);

self.onmessage = async ({ data }: MessageEvent<ScanRequest | WarmRequest>) => {
  if ("warm" in data) {
    openModel(data.warm);
    return;
  }

  let now: ScanProgress = { step: "ready", done: 0, total: 0 };
  const report = (change: Partial<ScanProgress>) => {
    now = { ...now, ...change };
    send({ progress: now });
  };

  let reply: ScanReply;
  try {
    const [image, session] = await Promise.all([
      open(data.photo),
      waitFor(data.model, (part) => report({ download: part }))
    ]);
    report({ step: "find", download: undefined });

    let trace: SheetTrace | undefined;
    const keep = data.wantsTrace ? (work: SheetTrace) => void (trace = work) : undefined;
    const read: Readers = {
      cells: (cells) =>
        runModel(session, cells, (boxes) =>
          report({ done: now.done + boxes.length, table: now.table && { ...now.table, read: [...now.table.read, ...boxes] } })
        ),
      // Only downloaded once a sheet needs it.
      lines: async (lines) => {
        const second = await waitFor(data.lineModel, (part) => report({ download: part }));
        report({ download: undefined });
        return runLineModel(second, lines, (count) => report({ done: now.done + count }));
      }
    };
    const watch: Watch = {
      onTable: ({ corners, ruled }) =>
        report({
          table: {
            corners: corners.map(({ x, y }) => ({ x: x / image.width, y: y / image.height })),
            places: [],
            read: [],
            isForm: ruled !== undefined
          }
        }),
      onBoxes: (places) => report({ step: "read", done: 0, total: places.length, table: now.table && { ...now.table, places } }),
      onSecondLook: (boxes) => report({ step: "check", done: 0, total: boxes.length })
    };
    reply = { reading: await readSheet(toGray(image), data.children, read, keep, watch), trace };
  } catch (error) {
    if (!(error instanceof SheetError)) console.error(error);
    reply = {
      error: error instanceof SheetError ? error.message : "The reader couldn't start. Check your connection and try again."
    };
  }
  send(reply);
};
