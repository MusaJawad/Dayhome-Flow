import { prepareCell, usedWidth } from "./cells";
import { isSure, plainText, readFormDropOff, readPickUp } from "./decode";
import type { Answer, Reading } from "./decode";
import type { SheetEntry } from "./sheet";
import { ownRows } from "./spill";
import { SheetError } from "./table";
import type { Table } from "./table";

/** The form has one child, whose name is above the table, so the educator says who it is. */
export const FORM_CHILD = "This child";

const DAYS = 31;
/** Anything narrower is a speck or a tail from the next line. Every time and mark is wider. */
const SPECK = 14;
/** Directions, date, A.M. in, A.M. out, initials, P.M. in, P.M. out, initials. */
const COLUMNS = 8;
const [DATE, AM_IN, AM_OUT, PM_IN, PM_OUT] = [1, 2, 3, 5, 6];

/** The agency's monthly record: one child, with days 1 to 31 down the side. */
export const isAgencyForm = (columns: number[], rows: number[]) => columns.length - 1 === COLUMNS && rows.length > DAYS * 0.75;

/** One heading and a line for each day. */
export const isWholeForm = (columns: number[], rows: number[]) => columns.length - 1 === COLUMNS && rows.length === DAYS + 2;

export function planAgencyForm(table: Table, place: (cell: Float32Array | null) => number) {
  // A line too many or too few would put times on the wrong day.
  if (!isWholeForm(table.columns, table.rows)) {
    throw new SheetError("Some of the 31 days couldn't be found. Fit the whole table in the photo, flat and in good light.");
  }
  const { columns } = table;
  const column = (c: number) => {
    const cut = ownRows(table, [columns[c], columns[c + 1]]);
    return Array.from({ length: DAYS }, (_, day) => {
      const cell = prepareCell(cut(day + 1));
      return place(cell && usedWidth(cell) >= SPECK ? cell : null);
    });
  };
  return { date: column(DATE), amIn: column(AM_IN), amOut: column(AM_OUT), pmIn: column(PM_IN), pmOut: column(PM_OUT) };
}

export type FormPlan = ReturnType<typeof planAgencyForm>;

/** The printed dates have to agree that the first line is day 1. */
function checkDates(plan: FormPlan, readings: Reading[]) {
  const seen = plan.date.map((cell) => (cell < 0 ? "" : plainText(readings[cell])));
  const agree = (shift: number) => seen.filter((text, i) => text === String(i + 1 + shift)).length;
  const right = agree(0);
  if (right < 6 || [-2, -1, 1, 2].some((shift) => agree(shift) >= right)) {
    throw new SheetError("The dates down the side couldn't be read. Fit the whole table in the photo, flat and in good light.");
  }
}

/** Each box read, with where its column sits on the form. */
export const planColumns = (plan: FormPlan) => [
  { column: DATE, boxes: plan.date },
  { column: AM_IN, boxes: plan.amIn },
  { column: AM_OUT, boxes: plan.amOut },
  { column: PM_IN, boxes: plan.pmIn },
  { column: PM_OUT, boxes: plan.pmOut }
];

/** The boxes for times and marks, with the model's cell for each. */
export const timeBoxes = (plan: FormPlan) =>
  planColumns(plan).flatMap(({ column, boxes }) => (column === DATE ? [] : boxes.flatMap((cell, day) => (cell < 0 ? [] : [{ cell, column, row: day + 1 }]))));

/** How many days have anything written on them. */
export const filledDays = ({ amIn, amOut, pmIn, pmOut }: FormPlan) =>
  amIn.filter((cell, day) => Math.max(cell, amOut[day], pmIn[day], pmOut[day]) >= 0).length;

/** The form asks for the exact time, so a lone hour usually means the minutes were missed. */
const isExact = ({ text, secondText = "" }: Answer) => [text, secondText].some((t) => t.replace(/\D/g, "").length >= 3);

/** Initials run into the P.M. in box beside them. A time always has a digit. */
const isInitials = (cell: number, readings: Reading[]) => cell >= 0 && !/\d/.test(plainText(readings[cell]));

export function readAgencyForm(plan: FormPlan, readings: Reading[]): SheetEntry[] {
  checkDates(plan, readings);
  const entries: SheetEntry[] = [];

  for (let day = 0; day < DAYS; day++) {
    const [amIn, amOut, pmOut] = [plan.amIn, plan.amOut, plan.pmOut].map((column) => column[day]);
    const pmIn = amIn >= 0 && isInitials(plan.pmIn[day], readings) ? -1 : plan.pmIn[day];
    if (Math.max(amIn, amOut, pmIn, pmOut) < 0) continue;
    const entry: SheetEntry = {
      row: day, name: FORM_CHILD, nameIsSure: false, day, absent: false, dropOff: "", pickUp: "", totalHours: "", unclear: []
    };
    const isOnlyMark = Math.max(amOut, pmIn, pmOut) < 0;
    const start = amIn >= 0 ? readFormDropOff(readings[amIn]) : pmIn >= 0 ? readPickUp(readings[pmIn]) : null;
    const end = pmOut >= 0 ? readPickUp(readings[pmOut]) : amOut >= 0 ? readFormDropOff(readings[amOut]) : null;
    const isMark = start?.value === "absent" || start?.value === "off";

    if (start && isMark && isOnlyMark) {
      const isClear = start.confidence > (start.value === "absent" ? 0.98 : 0.95) && start.stretch < 4;
      if (start.value === "off" && isClear) continue;
      // An unclear X is kept, so that a day in care can't quietly disappear.
      if (start.value === "absent") entry.absent = true;
      if (!isClear) entry.unclear.push("absent");
      entries.push(entry);
      continue;
    }

    if (start && !isMark) entry.dropOff = start.value;
    if (end && end.value !== "absent" && end.value !== "off") entry.pickUp = end.value;
    if (!start || isMark || !isSure(start, "dropOff") || !isExact(start)) entry.unclear.push("drop_off");
    // A morning time in the last column is more likely a misread afternoon one.
    const isMorning = pmOut >= 0 && entry.pickUp < "12:00";
    if (!end || !entry.pickUp || !isSure(end, "pickUp") || !isExact(end) || isMorning) entry.unclear.push("pick_up");
    // Two stays in one day, such as before and after school, don't fit in one record.
    if (pmIn >= 0 && amIn >= 0) entry.unclear.push("two_stays");
    entries.push(entry);
  }
  return entries;
}
