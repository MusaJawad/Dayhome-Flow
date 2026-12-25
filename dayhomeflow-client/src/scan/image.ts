/** A grayscale image. 0 is black and 255 is white. */
export type Gray = { data: Uint8Array; width: number; height: number };
export type Point = { x: number; y: number };

export const makeGray = (width: number, height: number, fill = 0): Gray => ({
  data: new Uint8Array(width * height).fill(fill),
  width,
  height
});

export function toGray(image: ImageData): Gray {
  const out = makeGray(image.width, image.height);
  const { data } = image;
  for (let i = 0, p = 0; i < out.data.length; i++, p += 4) {
    out.data[i] = (data[p] * 77 + data[p + 1] * 150 + data[p + 2] * 29) >> 8;
  }
  return out;
}

function isMask({ data }: Gray): boolean {
  for (let i = 0; i < data.length; i++) if (data[i] > 1) return false;
  return true;
}

/**
 * `slide` for images of only 0 and 1, which is most of them. It remembers how far back the wanted value was last
 * seen, once in each direction, and always goes row by row, so it takes a fraction of the time.
 */
function slideMask({ data, width, height }: Gray, radius: number, vertical: boolean, max: boolean): Gray {
  const wanted = max ? 1 : 0;
  const out = makeGray(width, height, 1 - wanted);
  const sinceAbove = new Int32Array(width);
  for (const step of [1, -1]) {
    sinceAbove.fill(radius + 1);
    for (let j = 0; j < height; j++) {
      const row = (step === 1 ? j : height - 1 - j) * width;
      let since = radius + 1;
      for (let i = 0; i < width; i++) {
        const x = step === 1 ? i : width - 1 - i;
        if (vertical) since = sinceAbove[x];
        since = data[row + x] === wanted ? 0 : since + 1;
        if (vertical) sinceAbove[x] = since;
        if (since <= radius) out.data[row + x] = wanted;
      }
    }
  }
  return out;
}

/** Slides a window along every row or column and keeps the largest (or smallest) value. */
function slide(src: Gray, radius: number, vertical: boolean, max: boolean): Gray {
  if (isMask(src)) return slideMask(src, radius, vertical, max);
  const out = makeGray(src.width, src.height);
  const lines = vertical ? src.width : src.height;
  const length = vertical ? src.height : src.width;
  const step = vertical ? src.width : 1;
  const queue = new Int32Array(length);

  for (let line = 0; line < lines; line++) {
    const base = vertical ? line : line * src.width;
    let head = 0;
    let tail = 0;
    for (let i = 0; i < length + radius; i++) {
      if (i < length) {
        const value = src.data[base + i * step];
        while (tail > head) {
          const last = src.data[base + queue[tail - 1] * step];
          if (max ? last <= value : last >= value) tail--;
          else break;
        }
        queue[tail++] = i;
      }
      const center = i - radius;
      if (center >= 0) {
        while (queue[head] < center - radius) head++;
        out.data[base + center * step] = src.data[base + queue[head] * step];
      }
    }
  }
  return out;
}

export const dilate = (src: Gray, radius: number, vertical: boolean) => slide(src, radius, vertical, true);
export const erode = (src: Gray, radius: number, vertical: boolean) => slide(src, radius, vertical, false);

/** Keeps only runs at least `length` long in one direction: what is left is ruled lines. */
export const keepRuns = (mask: Gray, length: number, vertical: boolean) =>
  dilate(erode(mask, length >> 1, vertical), length >> 1, vertical);

function shrink(src: Gray, factor: number): Gray {
  const out = makeGray(Math.ceil(src.width / factor), Math.ceil(src.height / factor));
  for (let y = 0; y < out.height; y++) {
    for (let x = 0; x < out.width; x++) {
      let sum = 0;
      let count = 0;
      for (let j = y * factor; j < Math.min(src.height, (y + 1) * factor); j++) {
        for (let i = x * factor; i < Math.min(src.width, (x + 1) * factor); i++) {
          sum += src.data[j * src.width + i];
          count++;
        }
      }
      out.data[y * out.width + x] = sum / count;
    }
  }
  return out;
}

/** Evens out the lighting: divides each pixel by the brightness of the paper around it. */
export function flatten(src: Gray): Gray {
  const factor = 8;
  const small = shrink(src, factor);
  const radius = Math.max(3, Math.round(Math.max(small.width, small.height) / 45));
  let paper = dilate(dilate(small, radius, false), radius, true);
  paper = erode(erode(paper, radius, false), radius, true);

  const out = makeGray(src.width, src.height);
  for (let y = 0; y < src.height; y++) {
    const fy = Math.min(small.height - 1, Math.max(0, (y + 0.5) / factor - 0.5));
    const y0 = Math.floor(fy);
    const y1 = Math.min(small.height - 1, y0 + 1);
    for (let x = 0; x < src.width; x++) {
      const fx = Math.min(small.width - 1, Math.max(0, (x + 0.5) / factor - 0.5));
      const x0 = Math.floor(fx);
      const x1 = Math.min(small.width - 1, x0 + 1);
      const top = paper.data[y0 * small.width + x0] * (1 - fx + x0) + paper.data[y0 * small.width + x1] * (fx - x0);
      const low = paper.data[y1 * small.width + x0] * (1 - fx + x0) + paper.data[y1 * small.width + x1] * (fx - x0);
      const light = Math.max(40, top * (1 - fy + y0) + low * (fy - y0));
      out.data[y * src.width + x] = Math.min(255, (src.data[y * src.width + x] * 250) / light);
    }
  }
  return out;
}

export function threshold(src: Gray, darkerThan: number): Gray {
  const out = makeGray(src.width, src.height);
  for (let i = 0; i < src.data.length; i++) out.data[i] = src.data[i] < darkerThan ? 1 : 0;
  return out;
}

export type Blob = { x: number; y: number; width: number; height: number; area: number; cx: number; cy: number };

/** Finds connected patches of ink. Returns a label per pixel and one entry per patch (0 is paper). */
export function components(mask: Gray): { labels: Int32Array; blobs: Blob[] } {
  const { width, height, data } = mask;
  const labels = new Int32Array(data.length);
  const blobs: Blob[] = [{ x: 0, y: 0, width: 0, height: 0, area: 0, cx: 0, cy: 0 }];
  const stack: number[] = [];

  for (let start = 0; start < data.length; start++) {
    if (!data[start] || labels[start]) continue;
    const id = blobs.length;
    let [x0, y0, x1, y1, area, sx, sy] = [width, height, 0, 0, 0, 0, 0];
    labels[start] = id;
    stack.push(start);
    while (stack.length) {
      const p = stack.pop()!;
      const x = p % width;
      const y = (p - x) / width;
      area++;
      sx += x;
      sy += y;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      for (let j = Math.max(0, y - 1); j <= Math.min(height - 1, y + 1); j++) {
        for (let i = Math.max(0, x - 1); i <= Math.min(width - 1, x + 1); i++) {
          const q = j * width + i;
          if (data[q] && !labels[q]) {
            labels[q] = id;
            stack.push(q);
          }
        }
      }
    }
    blobs.push({ x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1, area, cx: sx / area, cy: sy / area });
  }
  return { labels, blobs };
}

/** Solves for the perspective transform that maps a rectangle onto four points in the photo. */
export function perspective(width: number, height: number, quad: Point[]): number[] {
  const from = [[0, 0], [width, 0], [width, height], [0, height]];
  const rows: number[][] = [];
  from.forEach(([x, y], i) => {
    const { x: u, y: v } = quad[i];
    rows.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  });
  for (let c = 0; c < 8; c++) {
    let pivot = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(rows[r][c]) > Math.abs(rows[pivot][c])) pivot = r;
    [rows[c], rows[pivot]] = [rows[pivot], rows[c]];
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const f = rows[r][c] / rows[c][c];
      for (let k = c; k < 9; k++) rows[r][k] -= f * rows[c][k];
    }
  }
  return [...rows.map((row, i) => row[8] / row[i]), 1];
}

/** Pulls a four-sided area of the photo out as a flat, straight rectangle. */
export function warp(src: Gray, quad: Point[], width: number, height: number): Gray {
  const m = perspective(width, height, quad);
  const out = makeGray(width, height, 255);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const w = m[6] * x + m[7] * y + 1;
      const u = (m[0] * x + m[1] * y + m[2]) / w;
      const v = (m[3] * x + m[4] * y + m[5]) / w;
      const x0 = Math.floor(u);
      const y0 = Math.floor(v);
      if (x0 < 0 || y0 < 0 || x0 + 1 >= src.width || y0 + 1 >= src.height) continue;
      const p = y0 * src.width + x0;
      const fx = u - x0;
      const fy = v - y0;
      out.data[y * width + x] =
        (src.data[p] * (1 - fx) + src.data[p + 1] * fx) * (1 - fy) +
        (src.data[p + src.width] * (1 - fx) + src.data[p + src.width + 1] * fx) * fy + 0.5;
    }
  }
  return out;
}

export function crop(src: Gray, x: number, y: number, width: number, height: number): Gray {
  const out = makeGray(width, height, 255);
  for (let j = 0; j < height; j++) {
    const sy = y + j;
    if (sy < 0 || sy >= src.height) continue;
    for (let i = 0; i < width; i++) {
      const sx = x + i;
      if (sx >= 0 && sx < src.width) out.data[j * width + i] = src.data[sy * src.width + sx];
    }
  }
  return out;
}

/** Averages when shrinking and blends when growing, like OpenCV's INTER_AREA and INTER_LINEAR. */
export function resize(src: Gray, width: number, height: number): Gray {
  const pass = (input: Float32Array, w: number, h: number, size: number, across: boolean) => {
    const length = across ? w : h;
    const ratio = length / size;
    const out = new Float32Array(across ? size * h : w * size);
    for (let i = 0; i < size; i++) {
      const parts: [number, number][] = [];
      if (ratio > 1) {
        const end = Math.min(length, (i + 1) * ratio);
        for (let k = Math.floor(i * ratio); k < end - 1e-6; k++) {
          parts.push([k, (Math.min(k + 1, end) - Math.max(k, i * ratio)) / ratio]);
        }
      } else {
        const f = Math.min(length - 1, Math.max(0, (i + 0.5) * ratio - 0.5));
        const k = Math.floor(f);
        parts.push([k, 1 - f + k], [Math.min(length - 1, k + 1), f - k]);
      }
      for (let other = 0; other < (across ? h : w); other++) {
        let sum = 0;
        for (const [k, weight] of parts) sum += weight * input[across ? other * w + k : k * w + other];
        out[across ? other * size + i : i * w + other] = sum;
      }
    }
    return out;
  };
  const wide = pass(Float32Array.from(src.data), src.width, src.height, width, true);
  const both = pass(wide, width, src.height, height, false);
  return { data: Uint8Array.from(both, (v) => Math.round(v)), width, height };
}
