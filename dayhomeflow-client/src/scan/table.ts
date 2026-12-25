import { components, dilate, erode, flatten, keepRuns, makeGray, threshold, warp } from "./image";
import type { Gray, Point } from "./image";

export type Table = {
  image: Gray;
  /** The same with its lines still there, kept for forms whose writing sits on them. */
  ruled?: Gray;
  columns: number[];
  rows: number[];
  /** Where the corners of `image` sit in the photo, clockwise from the top left. */
  corners: Point[];
};

/** Thrown with a sentence we can show. */
export class SheetError extends Error {}

/** How dark a ruled line must be. Paler cutoffs are only tried when darker ones find nothing. */
const INK_LEVELS = [175, 205, 225];

/** The tilt that makes ruled lines stack up most sharply, in degrees. */
function findTilt(mask: Gray): number {
  const step = 3;
  const points: Point[] = [];
  for (let y = 0; y < mask.height; y += step) {
    for (let x = 0; x < mask.width; x += step) if (mask.data[y * mask.width + x]) points.push({ x, y });
  }
  const sharpness = (degrees: number) => {
    const slope = Math.tan((degrees * Math.PI) / 180);
    const bins = new Float64Array(Math.ceil(mask.height / 2) + mask.width + 2);
    for (const { x, y } of points) bins[Math.max(0, Math.round((y - slope * x) / 2 + mask.width / 2))]++;
    return bins.reduce((sum, n) => sum + n * n, 0);
  };
  const best = (from: number, to: number, by: number) => {
    let [angle, top] = [0, -1];
    for (let a = from; a <= to; a += by) {
      const s = sharpness(a);
      if (s > top) [angle, top] = [a, s];
    }
    return angle;
  };
  const rough = best(-15, 15, 1);
  return best(rough - 1, rough + 1, 0.2);
}

/** Where a point in the straightened photo came from in the original. */
function beforeTurn({ width, height }: Gray, degrees: number, { x, y }: Point): Point {
  const a = (degrees * Math.PI) / 180;
  const [c, s, cx, cy] = [Math.cos(a), Math.sin(a), width / 2, height / 2];
  return { x: cx + (x - cx) * c - (y - cy) * s, y: cy + (x - cx) * s + (y - cy) * c };
}

function turn(src: Gray, degrees: number): Gray {
  const at = (x: number, y: number) => beforeTurn(src, degrees, { x, y });
  return warp(src, [at(0, 0), at(src.width, 0), at(src.width, src.height), at(0, src.height)], src.width, src.height);
}

/** Ruled lines only. Thickening first lets slightly slanted lines survive. */
function ruledLines(mask: Gray, length: number, vertical: boolean) {
  return keepRuns(dilate(mask, 1, !vertical), length, vertical);
}

/** Fits a straight edge through points, ignoring those that don't belong to it. */
function fitEdge(points: [number, number][]): { slope: number; offset: number } {
  let best = { slope: 0, offset: 0, votes: -1 };
  const n = points.length;
  if (n < 10) throw new SheetError("The table's edges aren't clear. Fit the whole sheet in the photo.");
  for (let i = 0; i < 160; i++) {
    const a = points[Math.floor(((i * 0.618) % 1) * n)];
    const b = points[Math.floor(((i * 0.414 + 0.37) % 1) * n)];
    if (Math.abs(b[0] - a[0]) < 20) continue;
    const slope = (b[1] - a[1]) / (b[0] - a[0]);
    const offset = a[1] - slope * a[0];
    let votes = 0;
    for (const [t, v] of points) if (Math.abs(v - slope * t - offset) < 2.5) votes++;
    if (votes > best.votes) best = { slope, offset, votes };
  }
  return best;
}

/** Centers of the ruled lines that cross at least half of the table. */
function linePositions(lines: Gray, vertical: boolean): number[] {
  const count = vertical ? lines.width : lines.height;
  const length = vertical ? lines.height : lines.width;
  const share = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    let hits = 0;
    for (let k = 0; k < length; k++) {
      // A line may wander a few pixels when the paper is curled.
      for (let d = -3; d <= 3; d++) {
        const j = i + d;
        if (j >= 0 && j < count && lines.data[vertical ? k * lines.width + j : j * lines.width + k]) {
          hits++;
          break;
        }
      }
    }
    share[i] = hits / length;
  }
  const found: number[] = [];
  for (let i = 0; i < count; i++) {
    if (share[i] < 0.5) continue;
    const from = i;
    while (i + 1 < count && share[i + 1] >= 0.5) i++;
    found.push(Math.round((from + i) / 2));
  }
  return found;
}

/** Leaves out anything thicker than a pen stroke, such as the desk around the paper. */
function thinInk(page: Gray, ink: number): Gray {
  const mask = threshold(page, ink);
  const radius = Math.max(5, Math.round(Math.max(page.width, page.height) / 260));
  const core = erode(erode(mask, radius, false), radius, true);
  const solid = dilate(dilate(core, radius + 3, false), radius + 3, true);
  for (let i = 0; i < mask.data.length; i++) if (solid.data[i]) mask.data[i] = 0;
  return mask;
}

/**
 * Finds the ruled table in a photo and returns it flat, with its lines erased.
 * Looks at several cutoffs and keeps the fullest grid, because a faint line missed in one could make
 * the sheet look like a different form.
 */
export function findTable(
  photo: Gray,
  isUsable: (columns: number[]) => boolean,
  /** True for forms whose rows are so tight that writing always crosses the lines between them. */
  isTight: (columns: number[], rows: number[]) => boolean = () => false,
  /** True once every line of a known form is there, so there's no need to look for more. */
  isWhole: (columns: number[], rows: number[]) => boolean = () => false
): Table {
  const page = flatten(photo);
  let problem: unknown;
  let best: Table | null = null;
  for (const ink of INK_LEVELS) {
    try {
      const table = tableAt(page, ink, isTight);
      if (table.rows.length > 2 && isUsable(table.columns)) {
        if (isWhole(table.columns, table.rows)) return table;
        const isFuller =
          !best ||
          table.columns.length > best.columns.length ||
          (table.columns.length === best.columns.length && table.rows.length > best.rows.length);
        if (isFuller) best = table;
        continue;
      }
      problem = new SheetError(
        `The table seems to have ${table.columns.length - 1} columns, which isn't a layout DayhomeFlow knows. Check that all of it is in the photo, or use the printable sheet.`
      );
    } catch (error) {
      if (!(error instanceof SheetError)) throw error;
      problem ??= error;
    }
  }
  if (best) return best;
  throw problem;
}

/** Puts back lines too faint to see, where the gap is a whole number of ordinary boxes. */
function fillGaps(lines: number[], from: number): number[] {
  const gaps = lines.slice(from + 1).map((line, i) => line - lines[from + i]);
  const typical = [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length * 0.4)];
  const out = lines.slice(0, from + 1);
  gaps.forEach((gap, i) => {
    const boxes = Math.round(gap / typical);
    const isWhole = boxes > 1 && Math.abs(gap / typical - boxes) < 0.15 * boxes;
    for (let b = 1; isWhole && b < boxes; b++) out.push(Math.round(lines[from + i] + (gap * b) / boxes));
    out.push(lines[from + i + 1]);
  });
  return out;
}

/** Drops outer bands that no ruled line runs through, such as the gap between the table and the paper's edge. */
function trimOutline(edges: number[], across: number[], hasInk: (along: number, line: number) => boolean): [number, number] {
  const isBand = (from: number, to: number) => {
    const inner = across.slice(1, -1);
    const crossed = inner.filter((line) => {
      let hits = 0;
      for (let k = 1; k <= 9; k++) if (hasInk(Math.round(from + ((to - from) * k) / 10), line)) hits++;
      return hits >= 6;
    });
    return inner.length === 0 || crossed.length >= inner.length * 0.5;
  };
  let [first, last] = [0, edges.length - 1];
  while (last - first > 2 && !isBand(edges[first], edges[first + 1])) first++;
  while (last - first > 2 && !isBand(edges[last - 1], edges[last])) last--;
  return [first, last];
}

function tableAt(photo: Gray, ink: number, isTight: (columns: number[], rows: number[]) => boolean): Table {
  let page = photo;
  const tilt = findTilt(thinInk(page, ink));
  const isTilted = Math.abs(tilt) > 0.3;
  if (isTilted) page = turn(page, tilt);

  const long = Math.max(page.width, page.height);
  const run = Math.round(long / 38);
  const mask = thinInk(page, ink);
  const across = ruledLines(mask, run, false);
  const down = ruledLines(mask, run, true);
  const grid = makeGray(page.width, page.height);
  for (let i = 0; i < grid.data.length; i++) grid.data[i] = across.data[i] | down.data[i];

  // The table is the connected set of lines that cross each other in the most places.
  const { labels, blobs } = components(grid);
  const corners = makeGray(page.width, page.height);
  for (let i = 0; i < grid.data.length; i++) corners.data[i] = across.data[i] & down.data[i];
  const crossings = new Map<number, number>();
  for (const { x, y, width } of components(corners).blobs.slice(1)) {
    for (let k = x; k < x + width; k++) {
      const id = labels[y * page.width + k];
      if (!id) continue;
      crossings.set(id, (crossings.get(id) ?? 0) + 1);
      break;
    }
  }
  const [table, most] = [...crossings].reduce((a, b) => (b[1] > a[1] ? b : a), [0, 0]);
  if (most < 9 || blobs[table].width * blobs[table].height < page.width * page.height * 0.08) {
    throw new SheetError("No table was found. Fit the whole sheet in the photo, in good light.");
  }

  const box = blobs[table];
  const has = (x: number, y: number) => labels[y * page.width + x] === table;
  const scan = (from: number, to: number, hit: (k: number) => boolean) => {
    for (let k = from; k !== to; k += Math.sign(to - from)) if (hit(k)) return k;
    return -1;
  };
  const [top, bottom, left, right]: [number, number][][] = [[], [], [], []];
  for (let x = box.x + 6; x < box.x + box.width - 6; x += 3) {
    top.push([x, scan(box.y, box.y + box.height, (y) => has(x, y))]);
    bottom.push([x, scan(box.y + box.height - 1, box.y, (y) => has(x, y))]);
  }
  for (let y = box.y + 6; y < box.y + box.height - 6; y += 3) {
    left.push([y, scan(box.x, box.x + box.width, (x) => has(x, y))]);
    right.push([y, scan(box.x + box.width - 1, box.x, (x) => has(x, y))]);
  }
  const [t, b, l, r] = [top, bottom, left, right].map((points) => fitEdge(points.filter(([, v]) => v >= 0)));
  const meet = (flat: typeof t, steep: typeof l): Point => {
    const y = (flat.slope * steep.offset + flat.offset) / (1 - flat.slope * steep.slope);
    return { x: steep.slope * y + steep.offset, y };
  };
  const quad = [meet(t, l), meet(t, r), meet(b, r), meet(b, l)];
  const gap = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y);
  const width = Math.round(Math.max(gap(quad[0], quad[1]), gap(quad[3], quad[2])));
  const height = Math.round(Math.max(gap(quad[0], quad[3]), gap(quad[1], quad[2])));

  if (!(width > 100 && height > 60 && width < page.width * 1.5 && height < page.height * 1.5)) {
    throw new SheetError("The table's edges aren't clear. Fit the whole sheet in the photo.");
  }

  const flat = warp(page, quad, width, height);
  const flatMask = threshold(flat, ink);
  const flatAcross = ruledLines(flatMask, run, false);
  const flatDown = ruledLines(flatMask, run, true);
  const withEdges = (lines: number[], end: number) => {
    const inner = lines.filter((p) => p > 12 && p < end - 12);
    return [0, ...inner, end];
  };
  let columns = withEdges(linePositions(flatDown, true), width);
  let rows = withEdges(linePositions(flatAcross, false), height);
  const near = (lines: Gray, x: number, y: number, vertical: boolean) => {
    for (let d = -5; d <= 5; d++) {
      const [px, py] = vertical ? [x + d, y] : [x, y + d];
      if (px >= 0 && py >= 0 && px < width && py < height && lines.data[py * width + px]) return true;
    }
    return false;
  };
  const [firstColumn, lastColumn] = trimOutline(columns, rows, (x, y) => near(flatAcross, x, y, false));
  const [firstRow, lastRow] = trimOutline(rows, columns, (y, x) => near(flatDown, x, y, true));
  columns = fillGaps(columns.slice(firstColumn, lastColumn + 1), 1); // The name column is wider.
  rows = rows.slice(firstRow, lastRow + 1);

  // Erase the lines, but only near where they belong, so tall strokes of handwriting survive.
  // Pale stretches that weren't recognized as a line are filled in from the parts on either side.
  const isDark = (i: number) => flat.data[i] < 185;
  const erase = (lines: Gray, positions: number[], vertical: boolean, keepsCrossings = false) => {
    const [count, length] = vertical ? [width, height] : [height, width];
    const at = (j: number, k: number) => (vertical ? k * width + j : j * width + k);
    for (const p of positions) {
      const seen: { k: number; from: number; to: number }[] = [];
      for (let k = 0; k < length; k++) {
        let [from, to] = [Infinity, -Infinity];
        for (let j = Math.max(0, p - 5); j <= Math.min(count - 1, p + 5); j++) {
          if (lines.data[at(j, k)]) [from, to] = [Math.min(from, j), Math.max(to, j)];
        }
        if (to >= from) seen.push({ k, from, to });
      }
      if (seen.length < length * 0.3) continue; // Too little of it shows to say where it runs.
      let next = 0;
      for (let k = 0; k < length; k++) {
        while (next < seen.length - 1 && seen[next].k < k) next++;
        const [a, b] = [seen[Math.max(0, next - 1)], seen[next]];
        const near = Math.abs(a.k - k) < Math.abs(b.k - k) ? a : b;
        let [from, to] = [Math.max(0, near.from - 1), Math.min(count - 1, near.to + 1)];
        if (keepsCrossings) {
          // A stroke carries on past the line, so leave the half of the line that it runs into.
          const middle = Math.round((from + to) / 2);
          const isAbove = from > 0 && isDark(at(from, k)) && isDark(at(from - 1, k));
          const isBelow = to < count - 1 && isDark(at(to, k)) && isDark(at(to + 1, k));
          if (isAbove) from = middle + 1;
          if (isBelow) to = isAbove ? middle : middle - 1;
        }
        for (let j = from; j <= to; j++) flat.data[at(j, k)] = 250;
      }
    }
  };
  const isTightForm = isTight(columns, rows);
  const ruled = isTightForm ? { ...flat, data: flat.data.slice() } : undefined;
  erase(flatDown, columns, true);
  erase(flatAcross, rows, false, isTightForm);

  const found = isTilted ? quad.map((point) => beforeTurn(photo, tilt, point)) : quad;
  return { image: flat, ruled, columns, rows, corners: found };
}
