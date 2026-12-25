import { useCallback, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import api, { errorText } from "../api/api";
import BusyButton from "../components/BusyButton";
import DayDialog from "../components/DayDialog";
import LoadError from "../components/LoadError";
import Loading from "../components/Loading";
import ScanLink from "../components/ScanLink";
import { useToast } from "../components/toastContext";
import { addDays, formatDay, formatTime, hoursBetween, isDateKey, nowTime, parseKey, todayKey } from "../lib/dates";
import { useLoad } from "../lib/useLoad";
import type { AttendanceRecord, Child } from "../types";

function TodayPage() {
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const today = todayKey();
  const requested = params.get("date");
  const date = isDateKey(requested) && requested < today ? requested : today;
  const isToday = date === today;

  const [editing, setEditing] = useState<Child | null>(null);
  const [busy, setBusy] = useState<Record<number, "absent" | "in" | "out" | undefined>>({});

  const load = useCallback(async () => {
    const { year, month } = parseKey(date);
    const [children, records] = await Promise.all([
      api.get<Child[]>("/Children/active"),
      api.get<AttendanceRecord[]>("/Attendance/monthly", { params: { year, month } })
    ]);
    return {
      children: children.data,
      records: new Map(
        records.data.filter((r) => r.date.slice(0, 10) === date).map((r) => [r.childId, r])
      )
    };
  }, [date]);

  const { data, error, isReloading, isStale, reload } = useLoad(load, `today ${date}`);

  const goTo = (key: string) => setParams(key === today ? {} : { date: key });

  const act = async (child: Child, kind: "absent" | "in" | "out", request: () => Promise<unknown>, done: string) => {
    setBusy((all) => ({ ...all, [child.id]: kind }));
    try {
      await request();
      toast(done);
    } catch (err) {
      toast(errorText(err, `Couldn't save ${child.firstName}'s day. Try again.`), "error");
    } finally {
      // The row keeps its spinner until the new status is there to replace it.
      await reload();
      setBusy((all) => ({ ...all, [child.id]: undefined }));
    }
  };

  const create = (child: Child, wasPresent: boolean) => {
    const time = nowTime();
    return act(
      child,
      wasPresent ? "in" : "absent",
      () =>
        api.post("/Attendance", {
          childId: child.id,
          date: `${date}T00:00:00`,
          wasPresent,
          dropOffTime: wasPresent ? `${time}:00` : null,
          pickUpTime: null
        }),
      wasPresent
        ? `${child.firstName} dropped off at ${formatTime(time)}`
        : `${child.firstName} marked absent`
    );
  };

  const pickUp = (child: Child, record: AttendanceRecord) => {
    const time = nowTime();
    return act(
      child,
      "out",
      () =>
        api.put(`/Attendance/${record.id}`, {
          childId: child.id,
          date: `${date}T00:00:00`,
          wasPresent: true,
          dropOffTime: record.dropOffTime,
          pickUpTime: `${time}:00`,
          notes: record.notes
        }),
      `${child.firstName} picked up at ${formatTime(time)}`
    );
  };

  const renderRow = (child: Child) => {
    const record = data?.records.get(child.id);
    const working = busy[child.id];
    const isHere = !!record?.wasPresent && !!record.dropOffTime && !record.pickUpTime;

    let status = "Not marked yet";
    let state = "none";

    if (record && !record.wasPresent) {
      status = "Absent";
      state = "absent";
    } else if (isHere) {
      status = isToday
        ? `Here since ${formatTime(record.dropOffTime)}`
        : `Dropped off ${formatTime(record.dropOffTime)}, no pick-up time`;
      state = isToday ? "here" : "gap";
    } else if (record?.dropOffTime) {
      status = `${formatTime(record.dropOffTime)} to ${formatTime(record.pickUpTime)}`;
      state = "done";
    } else if (record) {
      status = "Here, but no times entered";
      state = "gap";
    }

    return (
      <li key={child.id} className={`roster-row state-${state}`}>
        <div className="roster-who">
          <strong>{child.firstName} {child.lastName}</strong>
          <span key={status} className="fresh">{status}</span>
        </div>

        {state === "done" && (
          <span className="roster-hours">
            {hoursBetween(record?.dropOffTime, record?.pickUpTime)} h
          </span>
        )}

        <div className="roster-actions">
          {!record && isToday && (
            <>
              <BusyButton className="button-quiet" isBusy={working === "absent"} disabled={!!working} onClick={() => create(child, false)}>
                Absent
              </BusyButton>
              <BusyButton isBusy={working === "in"} disabled={!!working} onClick={() => create(child, true)}>
                Drop off
              </BusyButton>
            </>
          )}
          {isHere && isToday && (
            <BusyButton className="button button-navy" isBusy={working === "out"} onClick={() => pickUp(child, record)}>
              Pick up
            </BusyButton>
          )}
          <button
            type="button"
            className="button-quiet"
            disabled={!!working}
            aria-label={`${record ? "Edit" : "Enter"} times for ${child.firstName} ${child.lastName}`}
            onClick={() => setEditing(child)}
          >
            {record ? "Edit" : "Enter times"}
          </button>
        </div>
      </li>
    );
  };

  const records = data ? [...data.records.values()] : [];
  const activeIds = new Set(data?.children.map((child) => child.id));
  const shown = records.filter((record) => activeIds.has(record.childId));
  const hereNow = shown.filter((r) => r.wasPresent && r.dropOffTime && !r.pickUpTime).length;
  const unmarked = (data?.children.length ?? 0) - shown.length;

  return (
    <>
      {isStale && <span className="refreshing" aria-hidden="true" />}
      <header className="page-head">
        <div>
          <h1>{isToday ? "Today" : formatDay(date)}</h1>
          <p className="today-line">
            {isToday && formatDay(date)}
            {data && data.children.length > 0 && (
              <>
                {isToday && ". "}
                {isToday ? `${hereNow} here now, ` : ""}
                {unmarked === 0 ? "everyone is marked." : `${unmarked} not marked yet.`}
              </>
            )}
          </p>
        </div>

        <div className="stepper">
          <button type="button" className="icon-button" aria-label="Previous day" onClick={() => goTo(addDays(date, -1))}>
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M12.500 4 6.500 10l6 6" /></svg>
          </button>
          <input
            type="date"
            aria-label="Choose a day"
            value={date}
            max={today}
            onChange={(event) => isDateKey(event.target.value) && goTo(event.target.value)}
          />
          <button type="button" className="icon-button" aria-label="Next day" disabled={isToday} onClick={() => goTo(addDays(date, 1))}>
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m7.500 4 6 6-6 6" /></svg>
          </button>
        </div>
      </header>

      {error && <LoadError message={error} isRetrying={isReloading} onRetry={reload} />}
      {!data && !error && <Loading label="Loading the day" shape="list" />}

      {data?.children.length === 0 && (
        <div className="empty">
          <h2>Add the children in your care</h2>
          <p>Once they're on your list, you can mark drop-offs and pick-ups here with one tap.</p>
          <Link className="button" to="/children?add=1">Add a child</Link>
        </div>
      )}

      {data && data.children.length > 0 && <ul className="roster">{data.children.map(renderRow)}</ul>}
      <ScanLink />

      {editing && (
        <DayDialog
          childId={editing.id}
          childName={`${editing.firstName} ${editing.lastName}`}
          date={date}
          record={data?.records.get(editing.id)}
          onClose={() => setEditing(null)}
          onSaved={reload}
        />
      )}
    </>
  );
}

export default TodayPage;
