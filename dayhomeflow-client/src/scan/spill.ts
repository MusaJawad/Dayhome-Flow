import { components, makeGray, threshold } from "./image";
import type { Table } from "./table";
import type { Gray } from "./image";

const INK = 185;
const BRIDGE = 7;
const NOBODY = -2;

/**
 * Writing often runs over a ruled line. Each stroke belongs to the box holding most of it, so this
 * gives back a way to cut out boxes with their own overrun included and their neighbours' left out.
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
  // Whose writing is it closest to? The end of "8.5" can lie mostly in the next box and still belong to the 8.
  const gapTo = (id: number, column: number, before: boolean) => {
    const a = blobs[id];
    let gap = Infinity;
    blobs.forEach((b, other) => {
      if (other === 0 || owner[other] !== column || b.area < 6 || b.height > height * 0.7) return;
      if (b.y > a.y + a.height || b.y + b.height < a.y) return;
      gap = Math.min(gap, Math.max(0, before ? a.x - b.x - b.width : b.x - a.x - a.width));
    });
    return gap;
  };
  const contested = new Set<number>();
  for (const [id, share] of shares) {
    const most = share.indexOf(Math.max(...share));
    owner[id] = most;
    const parts = share.flatMap((n, c) => (n > 0 ? [c] : []));
    if (parts.length !== 2 || blobs[id].width > height || parts[0] === 0) continue;
    const [left, right] = [gapTo(id, parts[0], true), gapTo(id, parts[1], false)];
    const close = height * 0.25;
    if (left < close && right > left * 2) owner[id] = parts[0];
    else if (right < close && left > right * 2) owner[id] = parts[1];
    if (Math.min(share[parts[0]], share[parts[1]]) > blobs[id].area * 0.2) parts.forEach((c) => contested.add(c));
  }

  /** Whether a stroke was shared with the next box, so either could have been cut short. */
  const isContested = (column: number) => contested.has(column);

  /** The boxes from column `from` up to column `to`. */
  const cut = (from: number, to: number): Gray => {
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
  return { cut, isContested };
}

/**
 * The same idea for a form with a day on every line: writing runs over the line above or below it.
 * Cuts one column into its rows. Strokes from two rows that run into each other are split at the line.
 */
export function ownRows({ image, rows }: Table, [left, right]: [number, number]) {
  const width = right - left;
  const height = image.height;
  const strip = makeGray(width, height);
  for (let y = 0; y < height; y++) strip.data.set(image.data.subarray(y * image.width + left, y * image.width + right), y * width);
  const mask = threshold(strip, INK);

  const { labels, blobs } = components(mask);
  const rowAt = new Uint8Array(height);
  for (let y = 0, r = 0; y < height; y++) {
    while (r < rows.length - 2 && y >= rows[r + 1]) r++;
    rowAt[y] = r;
  }
  const shares = blobs.map(() => new Map<number, number>());
  labels.forEach((id, i) => {
    if (id) shares[id].set(rowAt[Math.floor(i / width)], (shares[id].get(rowAt[Math.floor(i / width)]) ?? 0) + 1);
  });
  const rowHeight = (rows[rows.length - 1] - rows[0]) / (rows.length - 1);
  /** The one row a stroke belongs to, or -1 when it's really several rows' writing. */
  const owner = shares.map((share, id) => {
    const ranked = [...share].sort((a, b) => b[1] - a[1]);
    if (ranked.length === 0) return -1;
    // One mark can straddle the line. Only one that's too tall for that, with a fair part in each row, is two marks touching.
    const isTall = blobs[id].height > rowHeight * 1.35;
    return isTall && ranked[1][1] > blobs[id].area * 0.2 ? -1 : ranked[0][0];
  });

  // Erasing the ruled line can cut the end off a stroke, such as the top of a 5. Give it back to its row,
  // unless it's just as close to something in the row it's in.
  const reach = Math.round(rowHeight * 0.15);
  const near = blobs.map(() => new Map<number, number>());
  const isEnd = blobs.map((blob, id) => id > 0 && owner[id] >= 0 && blob.height < rowHeight * 0.5);
  labels.forEach((id, i) => {
    if (!id || !isEnd[id]) return;
    // What closes the bottom of a 0 can be nearly as large as either side of it.
    const least = blobs[id].area / (blobs[id].height < rowHeight * 0.25 ? 1 : 0.4);
    const [x, y] = [i % width, Math.floor(i / width)];
    for (let ny = Math.max(0, y - reach); ny <= Math.min(height - 1, y + reach); ny++) {
      for (let nx = Math.max(0, x - reach); nx <= Math.min(width - 1, x + reach); nx++) {
        const other = labels[ny * width + nx];
        if (!other || other === id || blobs[other].area <= least) continue;
        const row = owner[other] < 0 ? rowAt[ny] : owner[other];
        near[id].set(row, Math.min(near[id].get(row) ?? Infinity, Math.hypot(nx - x, ny - y)));
      }
    }
  });
  near.forEach((gaps, id) => {
    if (!isEnd[id]) return;
    const [closest] = [...gaps].sort((a, b) => a[1] - b[1]);
    if (closest && (gaps.get(owner[id]) ?? Infinity) > closest[1] + 1) owner[id] = closest[0];
    // A flat scrap across the line with nothing near it is what's left of the line, not writing.
    else if (!closest && shares[id].size > 1 && blobs[id].height < rowHeight * 0.25) owner[id] = NOBODY;
  });

  return (row: number): Gray => {
    let [y0, y1] = [rows[row], rows[row + 1]];
    blobs.forEach((blob, id) => {
      if (id === 0 || owner[id] !== row) return;
      y0 = Math.max(0, Math.min(y0, blob.y - 2));
      y1 = Math.min(height, Math.max(y1, blob.y + blob.height + 2));
    });
    const cell = makeGray(width, y1 - y0, 250);
    for (let y = y0; y < y1; y++) {
      for (let x = 0; x < width; x++) {
        const id = labels[y * width + x];
        const isInside = y >= rows[row] && y < rows[row + 1];
        if (id && owner[id] !== -1 ? owner[id] === row : isInside) cell.data[(y - y0) * width + x] = strip.data[y * width + x];
      }
    }
    return cell;
  };
}
