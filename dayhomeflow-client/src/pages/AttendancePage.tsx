import { useCallback, useState } from "react";
import { Link } from "react-router-dom";
import api from "../api/api";
import DayDialog from "../components/DayDialog";
import HoursSheet from "../components/HoursSheet";
import type { SheetCell, SheetRow } from "../components/HoursSheet";
import ScanLink from "../components/ScanLink";
import LoadError from "../components/LoadError";
import Loading from "../components/Loading";
import MonthNav from "../components/MonthNav";
import { dateKey, formatTime, hoursBetween, parseKey } from "../lib/dates";
import { useLoad } from "../lib/useLoad";
import { useMonth } from "../lib/useMonth";
import type { AttendanceRecord, Child } from "../types";

function toCell(record?: AttendanceRecord): SheetCell {
  if (!record) return { value: "", kind: "blank", label: "nothing recorded" };
  if (!record.wasPresent) return { value: "a", kind: "absent", label: "absent" };

  const hours = hoursBetween(record.dropOffTime, record.pickUpTime);
  if (hours > 0) {
    return {
      value: String(hours),
      kind: "hours",
      label: `${formatTime(record.dropOffTime)} to ${formatTime(record.pickUpTime)}, ${hours} hours`
    };
  }

  return { value: "?", kind: "gap", label: "missing a time" };
}

function AttendancePage() {
  const { year, month, setMonth } = useMonth();
  const [picked, setPicked] = useState<{ childId: number; day: number } | null>(null);
  const [saved, setSaved] = useState<{ childId: number; day: number } | null>(null);

  const load = useCallback(async () => {
    const [children, records] = await Promise.all([
      api.get<Child[]>("/Children"),
      api.get<AttendanceRecord[]>("/Attendance/monthly", { params: { year, month } })
    ]);
    return {
      children: children.data.filter(
        (child) => child.isActive || records.data.some((record) => record.childId === child.id)
      ),
      records: new Map(records.data.map((r) => [`${r.childId}-${parseKey(r.date).day}`, r]))
    };
  }, [year, month]);

  const { data, error, isReloading, isStale, reload } = useLoad(load, `month ${year}-${month}`);
  const dayCount = new Date(year, month, 0).getDate();

  const rows: SheetRow[] = (data?.children ?? []).map((child) => {
    const records = Array.from({ length: dayCount }, (_, i) => data?.records.get(`${child.id}-${i + 1}`));
    return {
      id: child.id,
      name: `${child.firstName} ${child.lastName}`,
      cells: records.map(toCell),
      total: records.reduce(
        (sum, r) => sum + (r?.wasPresent ? hoursBetween(r.dropOffTime, r.pickUpTime) : 0),
        0
      )
    };
  });

  const pickedRow = picked && rows.find((row) => row.id === picked.childId);

  return (
    <>
      {isStale && <span className="refreshing" aria-hidden="true" />}
      <header className="page-head">
        <div>
          <h1>Attendance</h1>
          <p>Choose any day to add or correct it.</p>
          <ScanLink />
        </div>
        <MonthNav year={year} month={month} onChange={setMonth} />
      </header>

      {error && <LoadError message={error} isRetrying={isReloading} onRetry={reload} />}
      {!data && !error && <Loading label="Loading the month" shape="sheet" />}

      {data && rows.length === 0 && (
        <div className="empty">
          <h2>No children to show</h2>
          <p>Add the children in your care and their month will appear here.</p>
          <Link className="button" to="/children?add=1">Add a child</Link>
        </div>
      )}

      {rows.length > 0 && (
        <>
          <HoursSheet year={year} month={month} rows={rows} saved={saved} onPick={(childId, day) => setPicked({ childId, day })} />
          <ul className="sheet-key">
            <li><b className="cell-hours">8.5</b> hours in care</li>
            <li><b className="cell-absent">a</b> absent</li>
            <li><b className="cell-gap">?</b> missing a time</li>
          </ul>
        </>
      )}

      {picked && pickedRow && (
        <DayDialog
          childId={picked.childId}
          childName={pickedRow.name}
          date={dateKey(year, month, picked.day)}
          record={data?.records.get(`${picked.childId}-${picked.day}`)}
          onClose={() => setPicked(null)}
          onSaved={() => {
            setSaved(null);
            void reload().then(() => setSaved(picked));
          }}
        />
      )}
    </>
  );
}

export default AttendancePage;
