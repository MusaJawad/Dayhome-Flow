import { perspective } from "../../scan/image";
import type { Point } from "../../scan/image";

// 3 by 3 perspective maths, stored row by row.
export type Lens = number[];

export const apply = (m: Lens, { x, y }: Point): Point => {
  const w = m[6] * x + m[7] * y + m[8];
  return { x: (m[0] * x + m[1] * y + m[2]) / w, y: (m[3] * x + m[4] * y + m[5]) / w };
};

const multiply = (a: Lens, b: Lens): Lens =>
  a.map((_, i) => {
    const [row, column] = [Math.floor(i / 3) * 3, i % 3];
    return a[row] * b[column] + a[row + 1] * b[column + 3] + a[row + 2] * b[column + 6];
  });

function invert([a, b, c, d, e, f, g, h, i]: Lens): Lens {
  const [p, q, r] = [e * i - f * h, f * g - d * i, d * h - e * g];
  const size = a * p + b * q + c * r;
  return [p, c * h - b * i, b * f - c * e, q, a * i - c * g, c * d - a * f, r, b * g - a * h, a * e - b * d].map((v) => v / size);
}

/** Maps a unit square onto four corners. */
export const onto = (corners: Point[]): Lens => perspective(1, 1, corners);

/** Moves four points in one picture to four points in another. */
export const between = (from: Point[], to: Point[]): Lens => multiply(onto(to), invert(onto(from)));

export const toCss = ([a, b, c, d, e, f, g, h, i]: Lens) => `matrix3d(${[a, d, 0, g, b, e, 0, h, 0, 0, 1, 0, c, f, 0, i].join()})`;
