import type { KnownChild } from "./decode";
import type { ScanReply, ScanRequest } from "./reader.worker";
import type { SheetReading } from "./sheet";

/** `python run.py use` in ml/scan sets the variable on your own computer, to try a model you just trained. */
export const MODEL_VERSION: string = import.meta.env.VITE_SCAN_MODEL || "cell-reader-1";

/** Reads a sheet in the background on this device. The photo is never uploaded. */
export function scanPhoto(photo: Blob, children: KnownChild[]): Promise<SheetReading> {
  const worker = new Worker(new URL("./reader.worker.ts", import.meta.url), { type: "module" });

  return new Promise<SheetReading>((resolve, reject) => {
    worker.onmessage = ({ data }: MessageEvent<ScanReply>) =>
      "reading" in data ? resolve(data.reading) : reject(new Error(data.error));
    worker.onerror = () => reject(new Error("The reader couldn't start in this browser. Try updating it."));
    const request: ScanRequest = {
      photo,
      children,
      modelUrl: new URL(`/models/${MODEL_VERSION}.onnx`, window.location.origin).href
    };
    worker.postMessage(request);
  }).finally(() => worker.terminate());
}
