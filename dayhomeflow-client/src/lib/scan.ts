import type { AttendanceRecord, Child, ScanResult } from "../types";
import { FORM_CHILD } from "../scan/agencyForm";
import { formatTime, hoursBetween, isDateKey } from "./dates";

/** Who a written name refers to: a child's id, "new", "skip", or "" when undecided. */
export type NameChoice = { written: string; days: number; choice: string; guessed: boolean; first: string; last: string };

export type ReviewRow = {
  id: number;
  written: string;
  date: string;
  wasPresent: boolean;
  dropOff: string;
  pickUp: string;
  hoursOnly?: number;
  replace: boolean;
  skip: boolean;
  /** Whether the reading itself was doubtful. Decides which list the row starts in. */
  doubtful: boolean;
  notes: string[];
  original: string;
};

const notesFor: Record<string, string> = {
  unclear: "The writing was hard to read.",
  "odd-hours": "Unusual hours for one day."
};

const fingerprint = (row: Pick<ReviewRow, "date" | "wasPresent" | "dropOff" | "pickUp">) =>
  [row.date, row.wasPresent, row.dropOff, row.pickUp].join("|");

export const isChanged = (row: ReviewRow) => fingerprint(row) !== row.original;

export function startReview(result: ScanResult): { names: NameChoice[]; rows: ReviewRow[] } {
  const names = new Map<string, NameChoice>();

  const rows = result.rows.map((row, id): ReviewRow => {
    const known = names.get(row.name);
    if (known) known.days += 1;
    else {
      const [first = "", ...rest] = row.name === FORM_CHILD ? [] : row.name.split(/\s+/);
      names.set(row.name, {
        written: row.name,
        days: 1,
        choice: row.childId ? String(row.childId) : "",
        guessed: row.issues.includes("check-name"),
        first,
        last: rest.join(" ")
      });
    }

    const fields = {
      date: row.date ?? "",
      wasPresent: row.wasPresent,
      dropOff: row.dropOff ?? "",
      pickUp: row.pickUp ?? ""
    };

    return {
      id,
      written: row.name,
      ...fields,
      hoursOnly: row.hoursOnly ?? undefined,
      replace: false,
      skip: false,
      doubtful: row.issues.some((issue) => !["unknown-child", "check-name", "already-recorded"].includes(issue)),
      notes: row.issues.flatMap((issue) => notesFor[issue] ?? []),
      original: fingerprint(fields)
    };
  });

  return { names: [...names.values()], rows };
}

export type CheckedRow = ReviewRow & {
  who: string;
  /** Has to be fixed or skipped before saving. */
  problem?: string;
  existing?: AttendanceRecord;
  /** The same day is already saved, so there is nothing to do. */
  alreadySaved: boolean;
  willSave: boolean;
};

/** Checks every row again after each edit, using the same rules as the server. */
export function checkRows(
  rows: ReviewRow[],
  names: NameChoice[],
  children: Child[],
  records: AttendanceRecord[],
  today: string
): CheckedRow[] {
  const byName = new Map(names.map((name) => [name.written, name]));
  const childNames = new Map(children.map((c) => [String(c.id), `${c.firstName} ${c.lastName}`]));
  const saved = new Map(records.map((r) => [`${r.childId}|${r.date.slice(0, 10)}`, r]));

  const keyOf = (row: ReviewRow) => {
    const name = byName.get(row.written);
    return name?.choice === "new" ? `new:${name.written}` : (name?.choice ?? "");
  };

  const seen = new Map<string, number>();
  for (const row of rows) {
    const key = `${keyOf(row)}|${row.date}`;
    if (!row.skip) seen.set(key, (seen.get(key) ?? 0) + 1);
  }

  return rows.map((row) => {
    const choice = keyOf(row);
    const who = childNames.get(choice) ?? row.written;
    const isSkipped = row.skip || choice === "skip";
    const existing = saved.get(`${choice}|${row.date}`);
    const alreadySaved =
      !!existing &&
      existing.wasPresent === row.wasPresent &&
      (!row.wasPresent ||
        (existing.dropOffTime?.slice(0, 5) === row.dropOff && (existing.pickUpTime?.slice(0, 5) ?? "") === row.pickUp));

    let problem: string | undefined;
    if (!isSkipped && !alreadySaved) {
      if (!choice) problem = `Choose who "${row.written}" is above.`;
      else if (!isDateKey(row.date)) problem = "Enter the date.";
      else if (row.date > today) problem = "This date hasn't happened yet.";
      else if ((seen.get(`${choice}|${row.date}`) ?? 0) > 1) problem = "This child has two rows for the same day. Skip one.";
      else if (row.wasPresent && !row.dropOff)
        problem = row.hoursOnly ? `The sheet only says ${row.hoursOnly} hours. Enter the times.` : "Enter a drop-off time.";
      else if (row.wasPresent && !row.pickUp) problem = "Enter a pick-up time.";
      else if (row.wasPresent && row.pickUp <= row.dropOff) problem = "Pick-up has to be later than drop-off.";
    }

    return {
      ...row,
      who,
      problem,
      existing,
      alreadySaved,
      willSave: !isSkipped && !alreadySaved && !problem && (!existing || row.replace)
    };
  });
}

export function describeRecord(record: AttendanceRecord) {
  if (!record.wasPresent) return "absent";
  if (!record.dropOffTime) return "here, with no times";
  return record.pickUpTime
    ? `${formatTime(record.dropOffTime)} to ${formatTime(record.pickUpTime)}`
    : `dropped off ${formatTime(record.dropOffTime)}`;
}

/** Adds written hours to a usual drop-off time: 07:30 and 8.5 give 16:00. */
export function addHours(start: string, hours: number) {
  const [h, m] = start.split(":").map(Number);
  const total = Math.min(h * 60 + m + Math.round(hours * 60), 23 * 60 + 59);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

export const rowHours = (row: ReviewRow) => (row.wasPresent ? hoursBetween(row.dropOff, row.pickUp) : 0);
