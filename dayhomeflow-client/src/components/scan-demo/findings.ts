import type { SheetEntry } from "../../scan/sheet";
import type { TracedReading } from "../../scan/scanPhoto";
import { letterSpots } from "../../scan/decode";
import { closestKid, EMPTY } from "./sample";

/** One box of the sheet: what was seen in it, and what it was taken to mean. */
export type Finding = {
  row: number;
  column: number;
  ink: Float32Array;
  letters: { letter: string; step: number }[];
  value: string;
  isSure: boolean;
  isYours: boolean;
};

export const clock = (time: string) => {
  const [hour, minute] = time.split(":");
  return `${Number(hour) % 12 || 12}:${minute} ${Number(hour) < 12 ? "am" : "pm"}`;
};

/** Hours for the invoice, rounded to a quarter like InvoicesController.cs does. */
export function hoursBetween(from: string, to: string): number {
  const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  return from && to ? Math.round((minutes(to) - minutes(from)) / 15) / 4 : 0;
}

export function findingsIn({ reading, trace }: TracedReading): Finding[] {
  const entries = new Map<number, SheetEntry>(reading.entries.map((entry) => [entry.row, entry]));
  return trace.boxes.map(({ row, column, ink, reading: seen }) => {
    const entry = entries.get(row);
    const unclear = entry?.unclear ?? [];
    let value = "";
    let isSure = !!entry;
    if (entry && column === 0) {
      value = entry.name.split(" ")[0];
      isSure = entry.nameIsSure;
    } else if (entry?.absent) {
      value = "Absent";
      isSure = !unclear.includes("absent");
    } else if (entry) {
      const time = column === 1 ? entry.dropOff : entry.pickUp;
      value = time && clock(time);
      isSure = !!time && !unclear.includes(column === 1 ? "drop_off" : "pick_up");
    }
    return { row, column, ink, letters: letterSpots(seen), value, isSure, isYours: row === EMPTY.row && column === EMPTY.column };
  });
}

/** Something the educator settles before anything is saved. */
export type Doubt = { id: string; row: number; column: number; kind: "name" | "time"; read: string; suggestion: string; isYours: boolean; isSure: boolean };

export function doubtsIn({ reading }: TracedReading): Doubt[] {
  return reading.entries
    .flatMap((entry): Doubt[] => {
      const { row } = entry;
      const time = (column: number, value: string, key: string): Doubt[] => {
        const isYours = row === EMPTY.row && column === EMPTY.column;
        const isSure = !!value && !entry.absent && !entry.unclear.includes(key);
        if (!isYours && (isSure || entry.absent || !value)) return [];
        return [{ id: `${row}-${column}`, row, column, kind: "time", read: value, suggestion: value, isYours, isSure }];
      };
      return [
        ...(entry.nameIsSure ? [] : [{ id: `${row}-0`, row, column: 0, kind: "name" as const, read: entry.name, suggestion: closestKid(entry.name), isYours: false, isSure: false }]),
        ...time(1, entry.dropOff, "drop_off"),
        ...time(2, entry.pickUp, "pick_up")
      ];
    })
    .sort((a, b) => Number(b.isYours) - Number(a.isYours));
}
