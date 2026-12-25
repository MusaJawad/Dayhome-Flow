import { useEffect, useRef } from "react";
import { isWeekend, parseKey, todayKey, weekdayLetter } from "../lib/dates";

export type SheetCell = { value: string; kind: "hours" | "absent" | "blank" | "gap"; label: string };
export type SheetRow = { id: number; name: string; cells: SheetCell[]; total: number };

type Props = {
  year: number;
  month: number;
  rows: SheetRow[];
  /** The day that was just changed, which lights up for a moment. */
  saved?: { childId: number; day: number } | null;
  onPick?: (rowId: number, day: number) => void;
};

/** The month as the agency form lays it out: a row per child, a column per day. */
function HoursSheet({ year, month, rows, saved, onPick }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const today = parseKey(todayKey());
  const todayColumn = today.year === year && today.month === month ? today.day : 0;
  const dayCount = new Date(year, month, 0).getDate();
  const days = Array.from({ length: dayCount }, (_, index) => index + 1);

  // On small screens, start with today in view instead of the 1st.
  useEffect(() => {
    const box = wrap.current;
    const column = box?.querySelector<HTMLElement>("th.is-today");
    const total = box?.querySelector<HTMLElement>("thead .sheet-total");
    if (box && column && total) {
      // The totals column floats over the right edge, so stop just before it.
      box.scrollLeft = column.offsetLeft + column.offsetWidth + total.offsetWidth - box.clientWidth;
    }
  }, [year, month]);

  const columnClass = (day: number) =>
    [isWeekend(year, month, day) && "is-weekend", day === todayColumn && "is-today"]
      .filter(Boolean)
      .join(" ");

  return (
    <div className="sheet-scroll" ref={wrap} tabIndex={0} role="region" aria-label="Hours for the month">
      <table className="sheet">
        <thead>
          <tr>
            <th scope="col" className="sheet-name">Child</th>
            {days.map((day) => (
              <th key={day} scope="col" className={columnClass(day)}>
                <span>{weekdayLetter(year, month, day)}</span>
                {day}
              </th>
            ))}
            <th scope="col" className="sheet-total">Hours</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <th scope="row" className="sheet-name">{row.name}</th>
              {row.cells.map((cell, index) => {
                const day = index + 1;
                const isSaved = saved?.childId === row.id && saved.day === day;
                const isFuture = todayColumn > 0 && day > todayColumn;
                return (
                  <td key={day} className={`${columnClass(day)} cell-${cell.kind}${isSaved ? " is-saved" : ""}`}>
                    {onPick && !isFuture ? (
                      <button
                        type="button"
                        aria-label={`${row.name}, day ${day}: ${cell.label}`}
                        onClick={() => onPick(row.id, day)}
                      >
                        {cell.value}
                      </button>
                    ) : (
                      cell.value
                    )}
                  </td>
                );
              })}
              <td className="sheet-total">{row.total}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default HoursSheet;
