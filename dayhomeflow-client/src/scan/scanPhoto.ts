import type { KnownChild } from "./decode";
import type { Model, ScanProgress, ScanReply, ScanRequest, WarmRequest } from "./reader.worker";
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

/** Sizes of the files in public/models, for showing how much has downloaded. Update them with the models. */
const MODEL_BYTES: Record<string, number> = { "cell-reader-4": 10_504_762, "line-reader-1": 6_122_480 };

const START_ERROR = "The reader couldn't start in this browser. Try updating it.";
const model = (name: string): Model => ({ url: new URL(`/models/${name}.onnx`, window.location.origin).href, bytes: MODEL_BYTES[name] });

type Options = { wantsTrace?: boolean; onProgress?: (progress: ScanProgress) => void };

function ask(worker: Worker, photo: Blob, children: KnownChild[], { wantsTrace, onProgress }: Options) {
  return new Promise<{ reading: SheetReading; trace?: SheetTrace }>((resolve, reject) => {
    worker.onmessage = ({ data }: MessageEvent<ScanReply>) => {
      if ("progress" in data) onProgress?.(data.progress);
      else if ("reading" in data) resolve(data);
      else reject(new Error(data.error));
    };
    worker.onerror = () => reject(new Error(START_ERROR));
    const request: ScanRequest = { photo, children, wantsTrace, model: model(MODEL_VERSION), lineModel: model(LINE_MODEL) };
    worker.postMessage(request);
  });
}

export type TracedReading = { reading: SheetReading; trace: SheetTrace; durationMs: number };
export type Reader = ReturnType<typeof openReader>;

/**
 * Reads sheets in the background on this device. Photos are never uploaded.
 * Stays open between photos, and reads one at a time, in order.
 */
export function openReader() {
  const worker = new Worker(new URL("./reader.worker.ts", import.meta.url), { type: "module" });
  let last: Promise<unknown> = Promise.resolve();

  const queue = <T>(job: () => Promise<T>) => {
    const next = last.then(job);
    last = next.catch(() => {});
    return next;
  };

  return {
    /** Starts the download early, so there's less to wait for once a photo is chosen. */
    warm() {
      const request: WarmRequest = { warm: model(MODEL_VERSION) };
      worker.postMessage(request);
    },
    read: (photo: Blob, children: KnownChild[], onProgress?: Options["onProgress"]): Promise<SheetReading> =>
      queue(async () => (await ask(worker, photo, children, { onProgress })).reading),
    /** Also keeps the work behind the reading, for showing how it was done. */
    readWithTrace: (photo: Blob, children: KnownChild[], onProgress?: Options["onProgress"]): Promise<TracedReading> =>
      queue(async () => {
        const began = performance.now();
        const { reading, trace } = await ask(worker, photo, children, { wantsTrace: true, onProgress });
        if (!trace) throw new Error(START_ERROR);
        return { reading, trace, durationMs: performance.now() - began };
      }),
    /** Stops at once, even in the middle of a photo. */
    close: () => worker.terminate()
  };
}
