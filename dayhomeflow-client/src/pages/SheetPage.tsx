import { useState } from "react";
import { addDays, formatDay, todayKey } from "../lib/dates";
import { useLoad } from "../lib/useLoad";
import api from "../api/api";
import type { Child } from "../types";

const load = async () => (await api.get<Child[]>("/Children/active")).data;
const monday = (key: string) => addDays(key, -((new Date(`${key}T12:00`).getDay() + 6) % 7));

/** A weekly sign-in sheet to print, laid out so the scanner reads it well. */
function SheetPage() {
  const [start, setStart] = useState(() => monday(todayKey()));
  const { data: children, error, reload } = useLoad(load);

  if (error) return <p className="load-error" role="alert">{error} <button type="button" onClick={reload}>Try again</button></p>;
  if (!children) return <p className="loading">Getting your children</p>;

  const days = Array.from({ length: 5 }, (_, i) => addDays(start, i));
  const blanks = Math.max(1, 8 - children.length);

  return (
    <>
      <header className="page-head no-print">
        <div>
          <h1>Weekly sign-in sheet</h1>
          <p>Print it, fill it in by hand, then scan it at the end of the week.</p>
        </div>
        <div className="sheet-tools">
          <label className="field">
            Week of
            <input type="date" value={start} onChange={(event) => event.target.value && setStart(monday(event.target.value))} />
          </label>
          <button type="button" className="button" onClick={() => window.print()}>Print</button>
        </div>
      </header>

      <div className="sheet-frame">
        <section className="sheet">
          <h2>Sign-in sheet, week of {formatDay(start)}</h2>
          <table>
            <thead>
              <tr>
                <th scope="col">Child</th>
                {days.flatMap((day) => [
                  <th key={`${day}-in`} scope="col">{formatDay(day).split(",")[0].slice(0, 3)} {Number(day.slice(8))}<br />In</th>,
                  <th key={`${day}-out`} scope="col"><br />Out</th>
                ])}
              </tr>
            </thead>
            <tbody>
              {[...children.map((child) => `${child.firstName} ${child.lastName}`), ...Array<string>(blanks).fill("")].map((name, i) => (
                <tr key={i}>
                  <th scope="row">{name}</th>
                  {days.flatMap((day) => [<td key={`${day}-in`} />, <td key={`${day}-out`} />])}
                </tr>
              ))}
            </tbody>
          </table>
          <p>Write times like 8:15 and 4:30, inside the box. Write "absent" or "a" for a missed day.</p>
        </section>
      </div>
    </>
  );
}

export default SheetPage;
