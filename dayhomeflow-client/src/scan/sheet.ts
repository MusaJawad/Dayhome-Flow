import { addDays, dateKey } from "../lib/dates";
import { filledDays, isAgencyForm, isWholeForm, planAgencyForm, planColumns, readAgencyForm, timeBoxes } from "./agencyForm";
import type { FormPlan } from "./agencyForm";
import { darken, prepareCell } from "./cells";
import { isSure, plainText, readDropOff, readHours, readMark, readName, readPickUp } from "./decode";
import type { Answer, KnownChild, Reading } from "./decode";
import type { Gray } from "./image";
import { cutLine } from "./lines";
import type { Line } from "./lines";
import { ownStrokes } from "./spill";
import { findTable, SheetError } from "./table";
import type { Table } from "./table";

/** What the model is asked to read. Returns one reading per cell, in the same order. */
export type Reader = (cells: Float32Array[]) => Promise<Reading[]>;

/** `lines` is a second model, asked only about the agency's form. */
export type Readers = { cells: Reader; lines?: (lines: Line[]) => Promise<Reading[]> };

export type SheetKind = "day" | "week" | "month";

/** One child on one day. `day` counts from 0: the first day the sheet covers. */
export type SheetEntry = {
  /** Which written row it came from, counted from 0. */
  row: number;
  name: string;
  /** False when the name was a guess, or isn't on the educator's list. */
  nameIsSure: boolean;
  day: number;
  absent: boolean;
  dropOff: string;
  pickUp: string;
  totalHours: string;
  unclear: string[];
};

/** The work behind a reading, for showing how it was done. */
export type SheetTrace = {
  table: Table;
  /** Top and bottom of each row people write in. */
  rows: [number, number][];
  /** Every box with writing in it, exactly as the model was given it. */
  boxes: { row: number; column: number; ink: Float32Array; reading: Reading }[];
};

/** Where a box sits in the flattened table, as fractions of its width and height. */
export type Place = { left: number; top: number; right: number; bottom: number };

/** Told about each stage as it happens, for showing progress. It can't change the reading. */
export type Watch = {
  onTable: (table: Table) => void;
  /** One place per box, in the order `cells` is given them. */
  onBoxes: (places: Place[]) => void;
  /** The boxes `lines` is about to read again. */
  onSecondLook: (boxes: number[]) => void;
};

export type SheetReading = { kind: SheetKind; days: number; cells: number; entries: SheetEntry[] };

type Layout = { kind: SheetKind; days: number; paired: boolean };

/** Works out what kind of sheet this is from its columns. The first is always the name. */
function findLayout(columns: number): Layout | null {
  const rest = columns - 1;
  if (rest === 2) return { kind: "day", days: 1, paired: true };
  if (rest === 10 || rest === 12 || rest === 14) return { kind: "week", days: rest / 2, paired: true };
  if (rest === 5 || rest === 7) return { kind: "week", days: rest, paired: false };
  if (rest >= 28 && rest <= 32) return { kind: "month", days: Math.min(rest, 31), paired: false };
  return null;
}

/**
 * On a monthly sheet, a missed names column leaves 29 or 30 boxes, which still looks like a month but
 * puts every day one column out. The names column is always much wider than a day.
 */
function hasNames(columns: number[]): boolean {
  const widths = columns.slice(1).map((x, i) => x - columns[i]);
  const day = widths.slice(1).sort((a, b) => a - b)[Math.floor((widths.length - 1) / 2)];
  return widths.length < 20 || widths[0] > day * 1.5;
}

/** Header rows sit at the top and are clearly shorter than the rows people write in. */
function writingRows(rows: number[]): [number, number][] {
  const spans = rows.slice(1).map((y, i): [number, number] => [rows[i], y]);
  const heights = spans.map(([a, b]) => b - a).sort((a, b) => a - b);
  const typical = heights[Math.floor(heights.length * 0.6)];
  let start = 0;
  while (start < spans.length && spans[start][1] - spans[start][0] < typical * 0.7) start++;
  return spans.slice(start).filter(([a, b]) => b - a > typical * 0.5);
}

export async function readSheet(
  photo: Gray,
  children: KnownChild[],
  read: Readers,
  onTrace?: (trace: SheetTrace) => void,
  watch?: Watch
): Promise<SheetReading> {
  const table = findTable(photo, (columns) => findLayout(columns.length - 1) !== null && hasNames(columns), isAgencyForm, isWholeForm);
  watch?.onTable(table);
  table.image = darken(table.image);
  if (isAgencyForm(table.columns, table.rows)) return readForm(table, read, onTrace, watch);
  const layout = findLayout(table.columns.length - 1)!;

  // Collect every cell with writing in it, then read them together.
  const cells: Float32Array[] = [];
  const place = (cell: Float32Array | null) => (cell ? cells.push(cell) - 1 : -1);
  const width = layout.paired ? 2 : 1;
  const rows = writingRows(table.rows);
  const plan = rows.map((row) => {
    const { cut, isContested } = ownStrokes(table, row);
    const cell = (from: number, to: number) => place(prepareCell(cut(from, to)));
    return {
      name: cell(0, 1),
      days: Array.from({ length: layout.days }, (_, d) => {
        const from = 1 + d * width;
        return {
          isShared: isContested(from) || (layout.paired && isContested(from + 1)),
          first: cell(from, from + 1),
          second: layout.paired ? cell(from + 1, from + 2) : -1,
          // "Absent" is often written right across both boxes.
          both: layout.paired ? cell(from, from + 2) : -1
        };
      })
    };
  });
  if (cells.length === 0) throw new SheetError("No writing was found on this sheet.");

  if (watch) {
    const places: Place[] = [];
    plan.forEach(({ name, days }, row) => {
      const mark = (cell: number, from: number, to: number) => {
        if (cell >= 0) places[cell] = placeOf(table, table.columns[from], table.columns[to], rows[row]);
      };
      mark(name, 0, 1);
      days.forEach(({ first, second, both }, d) => {
        const from = 1 + d * width;
        mark(first, from, from + 1);
        mark(second, from + 1, from + 2);
        mark(both, from, from + 2);
      });
    });
    watch.onBoxes(places);
  }

  const readings = await read.cells(cells);
  onTrace?.({
    table,
    rows,
    boxes: plan.flatMap(({ name, days }, row) =>
      [name, ...days.flatMap(({ first, second }) => (layout.paired ? [first, second] : [first]))].flatMap((cell, column) =>
        cell < 0 ? [] : [{ row, column, ink: cells[cell], reading: readings[cell] }]
      )
    )
  });
  const entries: SheetEntry[] = [];

  for (const [row, line] of plan.entries()) {
    if (line.name < 0) continue; // An unused row.
    const name = readName(readings[line.name], children);
    const nameIsSure = name.confidence > 0.9;

    line.days.forEach((box, day) => {
      if (box.first < 0 && box.second < 0) return;
      const entry: SheetEntry = { row, name: name.value, nameIsSure, day, absent: false, dropOff: "", pickUp: "", totalHours: "", unclear: [] };

      if (!layout.paired) {
        const answer = readHours(readings[box.first]);
        if (answer.value === "off") return;
        if (answer.value === "absent") entry.absent = true;
        else entry.totalHours = answer.value;
        if (!isSure(answer, "hours") || box.isShared) entry.unclear.push("total_hours");
        entries.push(entry);
        return;
      }

      const mark = box.both >= 0 ? readMark(readings[box.both]) : null;
      const start = box.first >= 0 ? readDropOff(readings[box.first]) : null;
      const end = box.second >= 0 ? readPickUp(readings[box.second]) : null;
      const isMark = (answer: Answer | null) => answer?.value === "absent" || answer?.value === "off";

      // A word across both boxes reads well as a mark and badly as two times.
      const timeStretch = (start?.stretch ?? 6) + (end?.stretch ?? 6);
      if (mark && ((isMark(start) && !end) || (isMark(end) && !start) || mark.stretch < Math.min(6, timeStretch - 1))) {
        const answer = isMark(start) && !end ? start! : isMark(end) && !start ? end! : mark;
        if (answer.value === "off") return;
        entry.absent = true;
        if (!isSure(answer, "dropOff")) entry.unclear.push("absent");
        entries.push(entry);
        return;
      }

      if (start && !isMark(start)) entry.dropOff = start.value;
      if (end && !isMark(end)) entry.pickUp = end.value;
      if (start && (!isSure(start, "dropOff") || isMark(start))) entry.unclear.push("drop_off");
      if (end && (!isSure(end, "pickUp") || isMark(end))) entry.unclear.push("pick_up");
      entries.push(entry);
    });
  }

  checkReadable(entries);
  return { kind: layout.kind, days: layout.days, cells: cells.length, entries };
}

const placeOf = ({ image }: Table, left: number, right: number, [top, bottom]: [number, number]): Place => ({
  left: left / image.width,
  right: right / image.width,
  top: top / image.height,
  bottom: bottom / image.height
});

async function readForm(table: Table, read: Readers, onTrace?: (trace: SheetTrace) => void, watch?: Watch): Promise<SheetReading> {
  const cells: Float32Array[] = [];
  const plan = planAgencyForm(table, (cell) => (cell ? cells.push(cell) - 1 : -1));
  if (watch) {
    const places: Place[] = [];
    for (const { column, boxes } of planColumns(plan)) {
      boxes.forEach((cell, day) => {
        if (cell >= 0) places[cell] = placeOf(table, table.columns[column], table.columns[column + 1], [table.rows[day + 1], table.rows[day + 2]]);
      });
    }
    watch.onBoxes(places);
  }
  const readings = await read.cells(cells);
  if (read.lines) await askAgain(table, plan, readings, read.lines, watch);
  onTrace?.({
    table,
    rows: table.rows.slice(1, -1).map((top, i) => [top, table.rows[i + 2]]),
    boxes: planColumns(plan).flatMap(({ column, boxes }) =>
      boxes.flatMap((cell, row) => (cell < 0 ? [] : [{ row, column, ink: cells[cell], reading: readings[cell] }]))
    )
  });
  const entries = readAgencyForm(plan, readings);
  checkReadable(entries, filledDays(plan)); // Days marked X were read too, though they make no entry.
  return { kind: "month", days: plan.date.length, cells: cells.length, entries };
}

/**
 * Rubbing out the form's lines also takes the bottoms off zeros that sit on them, so 4:30 can look like 4:35.
 * A second model reads each time with the lines left in, and `choose` weighs both.
 */
async function askAgain(table: Table, plan: FormPlan, readings: Reading[], readLines: NonNullable<Readers["lines"]>, watch?: Watch) {
  const boxes = timeBoxes(plan).flatMap(({ cell, column, row }) => {
    if (/^[axu]$/.test(plainText(readings[cell]))) return []; // A plain mark. The second model is no better at those.
    const line = cutLine(table, column, row);
    return line ? [{ cell, line }] : [];
  });
  watch?.onSecondLook(boxes.map(({ cell }) => cell));
  const second = await readLines(boxes.map(({ line }) => line));
  boxes.forEach(({ cell }, i) => (readings[cell] = { ...readings[cell], second: second[i] }));
}

function checkReadable(entries: SheetEntry[], total = entries.length) {
  if (entries.length === 0) throw new SheetError("No attendance was found on this sheet.");
  const doubtful = entries.filter((entry) => entry.unclear.length > 0).length;
  if (entries.length >= 4 && doubtful > total * 0.6) {
    throw new SheetError("Most of this sheet couldn't be read. Check that none of it is cut off, then try a sharper photo.");
  }
}

/** The calendar date for a sheet's nth day. */
export const entryDate = (kind: SheetKind, start: string, day: number) =>
  kind === "month" ? dateKey(Number(start.slice(0, 4)), Number(start.slice(5, 7)), day + 1) : addDays(start, day);
