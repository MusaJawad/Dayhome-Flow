import { components, crop, dilate, makeGray, resize, threshold } from "./image";
import type { Gray } from "./image";

export const CELL_HEIGHT = 40;
export const CELL_WIDTH = 320;
const PAD = 4;

/**
 * Turns one cut-out cell into model input: ink from 0 to 1 at a standard size.
 * ml/scan/prep.py does the same steps for training. If you change one, change both.
 */
export function prepareCell(cell: Gray): Float32Array | null {
  const { width: w, height: h } = cell;
  const mask = threshold(cell, 185); // 255 - 70
  const { labels, blobs } = components(mask);

  const keep = blobs.map((blob, id) => {
    if (id === 0 || blob.area < Math.max(4, h * w * 0.0004)) return false;
    const touches = blob.x === 0 || blob.y === 0 || blob.x + blob.width === w || blob.y + blob.height === h;
    const atEdge = blob.cx < w * 0.07 || blob.cx > w * 0.93 || blob.cy < h * 0.12 || blob.cy > h * 0.88;
    return !(touches && atEdge); // Leftover line, or writing from the next cell.
  });
  const kept = blobs.filter((_, id) => keep[id]);
  if (kept.length === 0) return null;

  const x0 = Math.min(...kept.map((b) => b.x));
  const y0 = Math.min(...kept.map((b) => b.y));
  const x1 = Math.max(...kept.map((b) => b.x + b.width));
  const y1 = Math.max(...kept.map((b) => b.y + b.height));
  if (y1 - y0 < h * 0.06 && x1 - x0 < w * 0.05) return null;

  let dropped = makeGray(w, h);
  for (let i = 0; i < labels.length; i++) if (labels[i] && !keep[labels[i]]) dropped.data[i] = 1;
  dropped = dilate(dilate(dropped, 1, false), 1, true);

  const ink = makeGray(w, h);
  for (let i = 0; i < ink.data.length; i++) ink.data[i] = dropped.data[i] ? 0 : 255 - cell.data[i];
  const text = crop(ink, x0, y0, x1 - x0, y1 - y0);

  const scale = Math.min((CELL_HEIGHT - 2 * PAD) / text.height, 2, (CELL_WIDTH - 2 * PAD) / text.width);
  const small = resize(text, Math.max(1, Math.round(text.width * scale)), Math.max(1, Math.round(text.height * scale)));
  const darkest = Math.max(120, small.data.reduce((a, b) => Math.max(a, b), 0));

  const out = new Float32Array(CELL_HEIGHT * CELL_WIDTH);
  const top = Math.floor((CELL_HEIGHT - small.height) / 2);
  for (let y = 0; y < small.height; y++) {
    for (let x = 0; x < small.width; x++) {
      out[(top + y) * CELL_WIDTH + PAD + x] = small.data[y * small.width + x] / darkest;
    }
  }
  return out;
}

/** How much of the standard width a cell uses, so the model can skip the empty part. */
export function usedWidth(cell: Float32Array): number {
  for (let x = CELL_WIDTH - 1; x >= 0; x--) {
    for (let y = 0; y < CELL_HEIGHT; y++) if (cell[y * CELL_WIDTH + x] > 0.15) return x + 1;
  }
  return 1;
}
