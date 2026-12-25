import { useCallback, useMemo, useState } from "react";
import BusyButton from "./BusyButton";
import LoadError from "./LoadError";
import Loading from "./Loading";
import api, { errorText } from "../api/api";
import { formatDay, isDateKey, todayKey } from "../lib/dates";
import { addHours, checkRows, describeRecord, isChanged, rowHours, startReview } from "../lib/scan";
import type { CheckedRow, NameChoice, ReviewRow } from "../lib/scan";
import { useLoad } from "../lib/useLoad";
import type { AttendanceRecord, Child, ScanResult } from "../types";

type Props = { result: ScanResult; photoUrl: string; onSaved: (message: string) => void; onRestart: () => void };

const load = async () => {
  const [children, records] = await Promise.all([
    api.get<Child[]>("/Children/active"),
    api.get<AttendanceRecord[]>("/Attendance")
  ]);
  return { children: children.data, records: records.data };
};

function ScanReview({ result, photoUrl, onSaved, onRestart }: Props) {
  const initial = useMemo(() => startReview(result), [result]);
  const [names, setNames] = useState(initial.names);
  const [rows, setRows] = useState(initial.rows);
  const [usualStart, setUsualStart] = useState("");
  const [isZoomed, setIsZoomed] = useState(false);
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const { data, error: loadError, isReloading, reload } = useLoad(load);

  const setName = (written: string, change: Partial<NameChoice>) =>
    setNames((all) => all.map((name) => (name.written === written ? { ...name, ...change } : name)));
  const setRow = useCallback(
    (id: number, change: Partial<ReviewRow>) =>
      setRows((all) => all.map((row) => (row.id === id ? { ...row, ...change } : row))),
    []
  );

  if (loadError) {
    return <LoadError message={loadError} isRetrying={isReloading} onRetry={reload} />;
  }
  if (!data) return <Loading label="Matching names to your list" shape="list" />;

  const today = todayKey();
  const checked = checkRows(rows, names, data.children, data.records, today);
  const visible = checked.filter((row) => !row.alreadySaved);
  const toCheck = visible.filter((row) => row.doubtful || row.existing || (row.problem && names.find((n) => n.written === row.written)?.choice));
  const clear = visible.filter((row) => !toCheck.includes(row));
  const toSave = checked.filter((row) => row.willSave);
  const blocked = checked.filter((row) => row.problem).length;
  const openNames = names.filter((name) => !initial.names.find((n) => n.written === name.written)?.choice || name.guessed);
  const missingNewName = names.some((n) => n.choice === "new" && (!n.first.trim() || !n.last.trim()));
  const hoursOnly = rows.filter((row) => row.hoursOnly && !row.dropOff);
  const already = checked.length - visible.length;

  const save = async () => {
    setError("");
    setIsSaving(true);
    try {
      const response = await api.post<{ saved: number; childrenAdded: number }>("/Scans/save", {
        scanId: result.scanId,
        newChildren: names
          .filter((n) => n.choice === "new" && toSave.some((row) => row.written === n.written))
          .map((n) => ({ key: n.written, firstName: n.first.trim(), lastName: n.last.trim() })),
        rows: toSave.map((row) => {
          const choice = names.find((n) => n.written === row.written)?.choice;
          return {
            childId: choice === "new" ? null : Number(choice),
            newChildKey: choice === "new" ? row.written : null,
            date: row.date,
            wasPresent: row.wasPresent,
            dropOff: row.wasPresent ? `${row.dropOff}:00` : null,
            pickUp: row.wasPresent ? `${row.pickUp}:00` : null,
            replace: row.replace
          };
        }),
        correctedCount: toSave.filter((row) => !row.hoursOnly && isChanged(row)).length
      });
      const { saved } = response.data;
      onSaved(`${saved} ${saved === 1 ? "day" : "days"} saved`);
    } catch (err) {
      setError(errorText(err, "Couldn't save. Nothing was changed. Try again."));
      setIsSaving(false);
    }
  };

  return (
    <div className="scan-review">
      <div className="scan-photo">
        <div className={isZoomed ? "scan-photo-frame is-zoomed" : "scan-photo-frame"} tabIndex={0} role="region" aria-label="Your photo">
          <img src={photoUrl} alt="The sheet you photographed" />
        </div>
        <button type="button" className="button-quiet" aria-pressed={isZoomed} onClick={() => setIsZoomed((value) => !value)}>
          {isZoomed ? "Fit photo" : "Zoom in"}
        </button>
      </div>

      <div className="scan-rows">
        {openNames.length > 0 && (
          <section>
            <h2>Who are these?</h2>
            <ul className="scan-list">
              {openNames.map((name) => (
                <li key={name.written} className={name.choice ? "scan-name" : "scan-name is-open"}>
                  <p>
                    <strong>{name.written || "No name"}</strong>
                    <span>{name.days} {name.days === 1 ? "day" : "days"} on the sheet</span>
                  </p>
                  <label>
                    <span className="visually-hidden">Child for {name.written}</span>
                    <select value={name.choice} onChange={(event) => setName(name.written, { choice: event.target.value })}>
                      <option value="">Choose</option>
                      {data.children.map((child) => (
                        <option key={child.id} value={child.id}>{child.firstName} {child.lastName}</option>
                      ))}
                      <option value="new">Add as a new child</option>
                      <option value="skip">Skip this name</option>
                    </select>
                  </label>
                  {name.choice === "new" && (
                    <div className="form-row">
                      <label className="field">First name<input value={name.first} maxLength={100} onChange={(e) => setName(name.written, { first: e.target.value })} /></label>
                      <label className="field">Last name<input value={name.last} maxLength={100} onChange={(e) => setName(name.written, { last: e.target.value })} /></label>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        {hoursOnly.length > 0 && (
          <section className="scan-usual">
            <label className="field">
              {hoursOnly.length} {hoursOnly.length === 1 ? "day shows" : "days show"} only a total. Usual drop-off time
              <input type="time" value={usualStart} onChange={(event) => setUsualStart(event.target.value)} />
            </label>
            <button
              type="button"
              className="button"
              disabled={!usualStart}
              onClick={() =>
                setRows((all) =>
                  all.map((row) =>
                    row.hoursOnly && !row.dropOff
                      ? { ...row, dropOff: usualStart, pickUp: addHours(usualStart, row.hoursOnly) }
                      : row
                  )
                )
              }
            >
              Work out pick-ups
            </button>
          </section>
        )}

        {toCheck.length > 0 && (
          <section>
            <h2>Check these</h2>
            <ul className="scan-list">{toCheck.map((row) => <Row key={row.id} row={row} today={today} onChange={setRow} />)}</ul>
          </section>
        )}

        {clear.length > 0 && (
          <details className="scan-clear" open={toCheck.length === 0}>
            <summary>{clear.length} {clear.length === 1 ? "day" : "days"} read clearly</summary>
            <ul className="scan-list">{clear.map((row) => <Row key={row.id} row={row} today={today} onChange={setRow} />)}</ul>
          </details>
        )}

        {already > 0 && <p className="scan-already">{already} {already === 1 ? "day matches" : "days match"} what's already saved, so {already === 1 ? "it's" : "they're"} left alone.</p>}

        <div className="scan-save">
          {error && <p className="form-error" role="alert">{error}</p>}
          <p role="status">
            {blocked > 0
              ? `${blocked} ${blocked === 1 ? "day needs" : "days need"} fixing or skipping first.`
              : missingNewName
                ? "Enter a first and last name for each new child."
                : "Compare with your photo, then save."}
          </p>
          <div>
            <button type="button" className="button-quiet" disabled={isSaving} onClick={onRestart}>Use another photo</button>
            <BusyButton className="button button-large" isBusy={isSaving} busyLabel="Saving" disabled={blocked > 0 || missingNewName || toSave.length === 0} onClick={save}>
              {`Save ${toSave.length} ${toSave.length === 1 ? "day" : "days"}`}
            </BusyButton>
          </div>
        </div>
      </div>
    </div>
  );
}

type RowProps = { row: CheckedRow; today: string; onChange: (id: number, change: Partial<ReviewRow>) => void };

function Row({ row, today, onChange }: RowProps) {
  const label = `${row.who}, ${isDateKey(row.date) ? formatDay(row.date) : "no date"}`;
  const change = (values: Partial<ReviewRow>) => onChange(row.id, values);

  if (row.skip) {
    return (
      <li className="scan-row is-skipped">
        <strong>{label}</strong>
        <button type="button" className="button-quiet" aria-label={`Bring back ${label}`} onClick={() => change({ skip: false })}>Bring back</button>
      </li>
    );
  }

  return (
    <li className={row.problem ? "scan-row is-problem" : "scan-row"}>
      <div className="scan-row-head">
        <strong>{label}</strong>
        {rowHours(row) > 0 && <span>{rowHours(row)} h</span>}
        <button type="button" className="button-quiet" aria-label={`Skip ${label}`} onClick={() => change({ skip: true })}>Skip</button>
      </div>

      {(row.problem || row.notes.length > 0) && <p className="scan-note">{[row.problem, ...row.notes].filter(Boolean).join(" ")}</p>}

      <div className="scan-fields" role="group" aria-label={label}>
        <label>Date<input type="date" max={today} value={row.date} onChange={(event) => change({ date: event.target.value })} /></label>
        <label>
          Status
          <select value={row.wasPresent ? "here" : "absent"} onChange={(event) => change({ wasPresent: event.target.value === "here" })}>
            <option value="here">Here</option>
            <option value="absent">Absent</option>
          </select>
        </label>
        {row.wasPresent && (
          <>
            <label>Drop-off<input type="time" value={row.dropOff} onChange={(event) => change({ dropOff: event.target.value })} /></label>
            <label>Pick-up<input type="time" value={row.pickUp} onChange={(event) => change({ pickUp: event.target.value })} /></label>
          </>
        )}
      </div>

      {row.existing && (
        <label className="scan-replace">
          <input type="checkbox" checked={row.replace} onChange={(event) => change({ replace: event.target.checked })} />
          Already saved as {describeRecord(row.existing)}. Replace it
        </label>
      )}
    </li>
  );
}

export default ScanReview;
