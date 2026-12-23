import { useState } from "react";

type Status = { in?: string; out?: string; absent?: boolean };
type DemoChild = { name: string; week: string[]; arrives: string; leaves: string; hours: number };

// Made-up children. "week" holds November 2 (a Monday) to November 11, 2026.
const kids: DemoChild[] = [
  { name: "Ayaan", week: ["8.5", "8.5", "a", "9", "8.25", "x", "x", "8.5", "8.75", "8.5"], arrives: "7:30 am", leaves: "4:15 pm", hours: 8.75 },
  { name: "Sophie", week: ["9", "9", "9", "8.75", "9", "x", "x", "9", "a", "a"], arrives: "7:45 am", leaves: "4:45 pm", hours: 9 },
  { name: "Mateo", week: ["x", "7.5", "x", "7.5", "x", "x", "x", "x", "7.75", "x"], arrives: "8:15 am", leaves: "3:45 pm", hours: 7.5 },
  { name: "Harper", week: ["8", "8", "8.25", "8", "8", "x", "x", "8", "8", "8.5"], arrives: "8:30 am", leaves: "4:30 pm", hours: 8 }
];

const start: Status[] = [{ in: "7:30 am", out: "4:15 pm" }, { in: "7:45 am" }, {}, {}];
const days = Array.from({ length: 12 }, (_, index) => index + 1);

function HeroDemo() {
  const [statuses, setStatuses] = useState(start);

  const update = (index: number, status: Status) =>
    setStatuses((all) => all.map((current, i) => (i === index ? status : current)));

  const cellFor = (index: number) => {
    const status = statuses[index];
    if (status.absent) return "a";
    return status.out ? String(kids[index].hours) : "";
  };

  const totalFor = (index: number) =>
    [...kids[index].week, cellFor(index)].reduce((sum, value) => sum + (Number(value) || 0), 0);

  const isFinished = statuses.every((status) => status.absent || status.out);

  return (
    <div className="demo">
      <section className="demo-app" aria-label="Try it: mark drop-offs and pick-ups">
        <header>
          <strong>Thursday, November 12</strong>
          <button type="button" onClick={() => setStatuses(start)}>Start over</button>
        </header>
        <ul>
          {kids.map((kid, index) => {
            const status = statuses[index];
            return (
              <li key={kid.name}>
                <div>
                  <strong>{kid.name}</strong>
                  <span>
                    {status.absent
                      ? "Absent"
                      : status.out
                        ? `${status.in} to ${status.out}`
                        : status.in
                          ? `Here since ${status.in}`
                          : "Not marked yet"}
                  </span>
                </div>
                {!status.in && !status.absent && (
                  <>
                    <button type="button" className="button-quiet" aria-label={`Mark ${kid.name} absent`} onClick={() => update(index, { absent: true })}>
                      Absent
                    </button>
                    <button type="button" className="button" aria-label={`Drop off ${kid.name}`} onClick={() => update(index, { in: kid.arrives })}>
                      Drop off
                    </button>
                  </>
                )}
                {status.in && !status.out && (
                  <button type="button" className="button button-navy" aria-label={`Pick up ${kid.name}`} onClick={() => update(index, { in: status.in, out: kid.leaves })}>
                    Pick up
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        <p>{isFinished ? "Everyone's marked, and the invoice is up to date." : "Go ahead, tap a button. Watch the 12th on the form."}</p>
      </section>

      <section className="demo-sheet" aria-label="The invoice, filling in">
        <header>
          <strong>Educator invoice</strong>
          <span>Month: <b>November</b></span>
          <span>Year: <b>2026</b></span>
        </header>
        <table>
          <thead>
            <tr>
              <th scope="col">First name</th>
              {days.map((day) => <th key={day} scope="col" className={day < 9 ? "is-early" : undefined}>{day}</th>)}
              <th scope="col">Total</th>
            </tr>
          </thead>
          <tbody>
            {kids.map((kid, index) => {
              const value = cellFor(index);
              return (
                <tr key={kid.name}>
                  <th scope="row">{kid.name}</th>
                  {/* November 1 is a Sunday */}
                  <td className="is-early">x</td>
                  {kid.week.map((entry, i) => (
                    <td key={i} className={i < 7 ? "is-early" : undefined}>{entry}</td>
                  ))}
                  <td className="is-now">{value && <span key={value}>{value}</span>}</td>
                  <td>{totalFor(index)}</td>
                </tr>
              );
            })}
            {[0, 1].map((row) => (
              <tr key={row} aria-hidden="true" className="is-empty">
                <th>&nbsp;</th>
                {days.map((day) => <td key={day} className={day < 9 ? "is-early" : undefined} />)}
                <td />
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}

export default HeroDemo;
