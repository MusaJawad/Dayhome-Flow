import type { KnownChild } from "./decode";
import type { ScanReply, ScanRequest } from "./reader.worker";
import type { SheetReading, SheetTrace } from "./sheet";

/**
 * To go back, change this to "cell-reader-2", or to "cell-reader-1" for the first and smallest. The files are in public/models.
 * `python run.py use` in ml/scan sets the variable on your own computer, to try a model you just trained.
 */
export const MODEL_VERSION: string = import.meta.env.VITE_SCAN_MODEL || "cell-reader-4";

/** Checks the times on the agency's form. It's PP-OCRv6 small, an open model: see second_reader.py in ml/scan. */
const LINE_MODEL = "line-reader-1";

/** Describes the model on the homepage. */
export const MODEL_FACTS =
  MODEL_VERSION === "cell-reader-1"
    ? "512,338 parameters, trained from scratch, 2\u00a0MB"
    : "5.2\u00a0million parameters, trained from scratch, 10\u00a0MB";

const START_ERROR = "The reader couldn't start in this browser. Try updating it.";
const modelUrl = (name: string) => new URL(`/models/${name}.onnx`, window.location.origin).href;
const openWorker = () => new Worker(new URL("./reader.worker.ts", import.meta.url), { type: "module" });

function ask(worker: Worker, photo: Blob, children: KnownChild[], wantsTrace: boolean) {
  return new Promise<{ reading: SheetReading; trace?: SheetTrace }>((resolve, reject) => {
    worker.onmessage = ({ data }: MessageEvent<ScanReply>) => ("reading" in data ? resolve(data) : reject(new Error(data.error)));
    worker.onerror = () => reject(new Error(START_ERROR));
    const request: ScanRequest = {
      photo,
      children,
      wantsTrace,
      modelUrl: modelUrl(MODEL_VERSION),
      lineModelUrl: modelUrl(LINE_MODEL)
    };
    worker.postMessage(request);
  });
}

/** Reads a sheet in the background on this device. The photo is never uploaded. */
export async function scanPhoto(photo: Blob, children: KnownChild[]): Promise<SheetReading> {
  const worker = openWorker();
  try {
    return (await ask(worker, photo, children, false)).reading;
  } finally {
    worker.terminate();
  }
}

export type TracedReading = { reading: SheetReading; trace: SheetTrace; durationMs: number };

/** Stays open between photos and shows its work. Reads one photo at a time, in order. */
export function openReader() {
  const worker = openWorker();
  let last: Promise<unknown> = Promise.resolve();
  return {
    read(photo: Blob, children: KnownChild[]): Promise<TracedReading> {
      const next = last.then(async () => {
        const began = performance.now();
        const { reading, trace } = await ask(worker, photo, children, true);
        if (!trace) throw new Error(START_ERROR);
        return { reading, trace, durationMs: performance.now() - began };
      });
      last = next.catch(() => {});
      return next;
    },
    close: () => worker.terminate()
  };
}
