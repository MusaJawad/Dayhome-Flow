import type { KnownChild } from "../../scan/decode";
import type { Point } from "../../scan/image";

// The sheet on the homepage, drawn by ml/scan/make_demo.py. Every name is made up.
export const PHOTO = { url: "/demos/sheet.jpg", width: 1280, height: 1160 };

/** The box left empty for the visitor, clockwise from its top left corner in the photo. */
export const EMPTY_BOX: Point[] = [
  { x: 781.8, y: 598.5 },
  { x: 1101.5, y: 630.4 },
  { x: 1090.5, y: 751.7 },
  { x: 769.9, y: 717.9 }
];
export const EMPTY = { row: 2, column: 2 };

/** The educator's list, in the order the sheet has them. "Sofie" on the sheet is Sophie here. */
export const kids: KnownChild[] = [
  { first: "Ayaan", last: "Rahim" },
  { first: "Sophie", last: "Tran" },
  { first: "Mateo", last: "Silva" },
  { first: "Harper", last: "Young" },
  { first: "Noah", last: "Bird" }
];

/** November 9 to 11 for the same children, already on the invoice. */
export const earlier = [
  ["8.5", "8.75", "8.5"],
  ["9", "a", "9"],
  ["7.5", "x", "7.75"],
  ["8", "8", "8.5"],
  ["9.25", "9", "x"]
];

function slips(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

/** The child a name most likely means, allowing two slips. The app does this on the server, in NameMatcher.cs. */
export function closestKid(written: string): string {
  const name = written.split(" ")[0].toLowerCase();
  const near = kids.map(({ first }) => ({ first, off: slips(name, first.toLowerCase()) })).sort((a, b) => a.off - b.off);
  return near[0].off <= (name.length <= 4 ? 1 : 2) && near[1].off > near[0].off ? near[0].first : "";
}
