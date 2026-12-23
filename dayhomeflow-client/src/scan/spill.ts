import { components, makeGray, threshold } from "./image";
import type { Table } from "./table";
import type { Gray } from "./image";

const INK = 185;
const BRIDGE = 7;

/**
 * Writing often runs over a ruled line. Each stroke belongs to the box holding most of it, so this
 * returns a function that cuts out boxes with their own overrun included and their neighbours' left out.
 */
export function ownStrokes({ image, columns }: Table, [top, bottom]: [number, number]) {
  const { width } = image;
  const height = bottom - top;
  const band = makeGray(width, height);
  band.data.set(image.data.subarray(top * width, bottom * width));
  const mask = threshold(band, INK);

  // Join strokes across the gap left by the erased line, so each is counted as one.
  const inner = columns.slice(1, -1);
  for (const x of inner) {
    for (let y = 1; y < height - 1; y++) {
      const find = (step: number) => {
        for (let d = 0; d <= BRIDGE; d++) {
          for (const dy of [0, -1, 1]) if (mask.data[(y + dy) * width + x + d * step]) return d;
        }
        return -1;
      };
      const [before, after] = [find(-1), find(1)];
      if (before >= 0 && after >= 0) mask.data.fill(1, y * width + x - before, y * width + x + after + 1);
    }
  }

  const { labels, blobs } = components(mask);
  const columnAt = (x: number) => {
    let c = 0;
    while (c < columns.length - 2 && x >= columns[c + 1]) c++;
    return c;
  };
  const owner = blobs.map((blob) => {
    const [a, b] = [columnAt(blob.x), columnAt(blob.x + blob.width - 1)];
    return a === b ? a : -1;
  });
  const shares = new Map<number, number[]>();
  labels.forEach((id, i) => {
    if (!id || owner[id] !== -1) return;
    if (!shares.has(id)) shares.set(id, new Array(columns.length - 1).fill(0));
    shares.get(id)![columnAt(i % width)]++;
  });
  for (const [id, share] of shares) owner[id] = share.indexOf(Math.max(...share));

  /** The boxes from column `from` up to column `to`. */
  return (from: number, to: number): Gray => {
    const isMine = (id: number) => owner[id] >= from && owner[id] < to;
    let [x0, x1] = [columns[from], columns[to]];
    for (const id of shares.keys()) {
      if (!isMine(id)) continue;
      x0 = Math.max(0, Math.min(x0, blobs[id].x - 2));
      x1 = Math.min(width, Math.max(x1, blobs[id].x + blobs[id].width + 2));
    }
    const cell = makeGray(x1 - x0, height, 250);
    for (let y = 0; y < height; y++) {
      for (let x = x0; x < x1; x++) {
        const id = labels[y * width + x];
        const isInside = x >= columns[from] && x < columns[to];
        if (id ? isMine(id) : isInside) cell.data[y * cell.width + x - x0] = band.data[y * width + x];
      }
    }
    return cell;
  };
}
