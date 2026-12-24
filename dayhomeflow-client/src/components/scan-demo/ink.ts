import type { Point } from "../../scan/image";
import { apply, onto } from "./lens";
import { EMPTY_BOX } from "./sample";

/** One stroke of the pen. Points run from 0 to 1 across the pad and down it. */
export type Stroke = Point[];

export const INK = "#182868";
/** People fill the pad to its edges. On the sheet their writing should sit inside the box. */
const FILL = 0.72;
const PEN = 4.6;

/** Draws strokes as one smooth line each, wherever `place` puts them. */
export function draw(pen: CanvasRenderingContext2D, strokes: Stroke[], width: number, place: (point: Point) => Point) {
  pen.strokeStyle = pen.fillStyle = INK;
  pen.lineWidth = width;
  pen.lineCap = pen.lineJoin = "round";
  for (const stroke of strokes) {
    const points = stroke.map(place);
    const [first] = points;
    pen.beginPath();
    if (points.every(({ x, y }) => Math.hypot(x - first.x, y - first.y) < width * 0.5)) {
      pen.arc(first.x, first.y, width * 0.7, 0, Math.PI * 2); // A dot.
      pen.fill();
      continue;
    }
    pen.moveTo(first.x, first.y);
    for (let i = 1; i < points.length - 1; i++) {
      const [a, b] = [points[i], points[i + 1]];
      pen.quadraticCurveTo(a.x, a.y, (a.x + b.x) / 2, (a.y + b.y) / 2);
    }
    const end = points[points.length - 1];
    pen.lineTo(end.x, end.y);
    pen.stroke();
  }
}

const box = onto(EMPTY_BOX);
const inBox = ({ x, y }: Point) => apply(box, { x: 0.5 + (x - 0.5) * FILL, y: 0.5 + (y - 0.5) * FILL });

/** Puts the visitor's writing on the sheet, in the empty box. */
export function writeOnSheet(pen: CanvasRenderingContext2D, sheet: CanvasImageSource, strokes: Stroke[]) {
  pen.drawImage(sheet, 0, 0);
  pen.save();
  pen.globalAlpha = 0.93;
  draw(pen, strokes, PEN, inBox);
  pen.restore();
}

// Digits for "Write one for me", each in a box one wide and one tall.
const curve = (cx: number, cy: number, rx: number, ry: number, from: number, to: number): Stroke =>
  Array.from({ length: 15 }, (_, i) => {
    const angle = ((from + ((to - from) * i) / 14) * Math.PI) / 180;
    return { x: cx + rx * Math.cos(angle), y: cy + ry * Math.sin(angle) };
  });
const line = (...points: [number, number][]): Stroke =>
  points.slice(1).flatMap(([x, y], i) => Array.from({ length: 7 }, (_, k) => ({ x: points[i][0] + ((x - points[i][0]) * k) / 6, y: points[i][1] + ((y - points[i][1]) * k) / 6 })));

const digits: Record<string, Stroke[]> = {
  "0": [curve(0.5, 0.5, 0.4, 0.5, -80, 285)],
  "3": [[...curve(0.4, 0.26, 0.38, 0.25, -150, 80), ...curve(0.4, 0.74, 0.46, 0.27, -85, 150)]],
  "4": [line([0.32, 0.02], [0.05, 0.62], [0.95, 0.58]), line([0.7, 0.24], [0.62, 1])],
  "5": [[...line([0.2, 0.05], [0.14, 0.45]), ...curve(0.42, 0.68, 0.42, 0.31, -130, 145)], line([0.2, 0.05], [0.85, 0.02])],
  ":": [line([0.5, 0.36], [0.52, 0.37]), line([0.48, 0.74], [0.5, 0.75])]
};
const samples = ["4:30", "3:45", "5:30"];

/** A time written for people who'd rather watch. */
export function sampleStrokes(turn: number): Stroke[] {
  let left = 0.17;
  return [...samples[turn % samples.length]].flatMap((sign, i) => {
    const width = sign === ":" ? 0.09 : 0.15;
    const [from, top] = [left, 0.2 + ((i * 7 + turn) % 3) * 0.025];
    left += width + 0.035;
    return digits[sign].map((stroke) => stroke.map(({ x, y }) => ({ x: from + (x - (y - 0.5) * 0.16) * width, y: top + y * 0.56 })));
  });
}
