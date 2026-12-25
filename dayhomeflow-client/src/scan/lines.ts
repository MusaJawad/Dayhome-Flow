import { crop, resize } from "./image";
import type { Gray } from "./image";
import type { Table } from "./table";

export const LINE_HEIGHT = 48;
const MIN_WIDTH = 120;
const PAD = 8;

/** One box as the second reader sees it: straight from the photo, with the form's lines still there. */
export type Line = { ink: Float32Array; width: number };

/** Writing hangs below its row more than it rises above it. */
const ABOVE = 0.18;
const BELOW = 0.3;

/** Cuts a box out without cleaning it, so a 0 that sits on the line keeps its bottom. */
export function cutLine({ ruled, columns, rows }: Table, column: number, row: number): Line | null {
  if (!ruled) return null;
  const rowHeight = (rows[rows.length - 1] - rows[0]) / (rows.length - 1);
  const above = Math.floor(rowHeight * ABOVE);
  const top = Math.max(0, rows[row] - above);
  const bottom = Math.min(ruled.height, Math.floor(rows[row + 1] + rowHeight * BELOW));
  const [left, right] = [columns[column] + 3, columns[column + 1] - 3];
  const box = crop(ruled, left, top, right - left, bottom - top);

  // Keep only the part with writing in it, judged between the lines.
  let [first, last] = [Infinity, -1];
  for (let y = above + 5; y < Math.min(box.height, above + Math.floor(rowHeight) - 4); y++) {
    for (let x = 0; x < box.width; x++) {
      if (box.data[y * box.width + x] >= 170) continue;
      first = Math.min(first, x);
      last = Math.max(last, x);
    }
  }
  if (last < first) return null;
  const start = Math.max(0, first - 6);
  return toLine(crop(box, start, 0, Math.min(box.width, last + 9) - start, box.height));
}

function toLine(box: Gray): Line {
  const small = resize(box, Math.max(32, Math.round((box.width * LINE_HEIGHT) / box.height)), LINE_HEIGHT);
  const paper = Uint8Array.from(small.data).sort()[small.data.length >> 1];
  const width = Math.ceil(Math.max(MIN_WIDTH + PAD, small.width + 2 * PAD) / 8) * 8;
  const ink = new Float32Array(width * LINE_HEIGHT).fill(paper / 127.5 - 1);
  for (let y = 0; y < LINE_HEIGHT; y++) {
    for (let x = 0; x < small.width; x++) ink[y * width + x + PAD] = small.data[y * small.width + x] / 127.5 - 1;
  }
  return { ink, width };
}
