import { useState } from "react";
import type { SyntheticEvent } from "react";
import api, { errorText } from "../api/api";
import { formatDay } from "../lib/dates";
import type { AttendanceRecord } from "../types";
import Dialog from "./Dialog";
import { useToast } from "./toastContext";

type Props = {
  childId: number;
  childName: string;
  date: string;
  record?: AttendanceRecord;
  onClose: () => void;
  onSaved: () => void;
};

/** Add, correct or clear one child's record for one day. */
function DayDialog({ childId, childName, date, record, onClose, onSaved }: Props) {
  const toast = useToast();
  const [wasPresent, setWasPresent] = useState(record?.wasPresent ?? true);
  const [dropOff, setDropOff] = useState(record?.dropOffTime?.slice(0, 5) ?? "");
  const [pickUp, setPickUp] = useState(record?.pickUpTime?.slice(0, 5) ?? "");
  const [notes, setNotes] = useState(record?.notes ?? "");
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const run = async (action: () => Promise<unknown>, done: string, failed: string) => {
    setError("");
    setIsSaving(true);
    try {
      await action();
      toast(done);
      onSaved();
      onClose();
    } catch (err) {
      setError(errorText(err, failed));
      setIsSaving(false);
    }
  };

  const save = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (wasPresent && !dropOff) {
      setError("Enter a drop-off time, or mark the day as absent.");
      return;
    }
    if (wasPresent && pickUp && pickUp <= dropOff) {
      setError("Pick-up has to be later than drop-off.");
      return;
    }

    const body = {
      childId,
      date: `${date}T00:00:00`,
      wasPresent,
      dropOffTime: wasPresent ? `${dropOff}:00` : null,
      pickUpTime: wasPresent && pickUp ? `${pickUp}:00` : null,
      notes: notes.trim() || null
    };

    void run(
      () => (record ? api.put(`/Attendance/${record.id}`, body) : api.post("/Attendance", body)),
      `${childName}'s day saved`,
      "Couldn't save this day. Try again."
    );
  };

  return (
    <Dialog title={childName} onClose={onClose}>
      <form className="form" onSubmit={save}>
        <p className="form-context">{formatDay(date)}</p>

        <fieldset className="choice">
          <legend className="visually-hidden">Attendance</legend>
          <label>
            <input type="radio" name="present" checked={wasPresent} onChange={() => setWasPresent(true)} />
            Here
          </label>
          <label>
            <input type="radio" name="present" checked={!wasPresent} onChange={() => setWasPresent(false)} />
            Absent
          </label>
        </fieldset>

        {wasPresent && (
          <div className="form-row">
            <label className="field">
              Drop-off
              <input type="time" value={dropOff} onChange={(event) => setDropOff(event.target.value)} />
            </label>
            <label className="field">
              Pick-up
              <input type="time" value={pickUp} onChange={(event) => setPickUp(event.target.value)} />
            </label>
          </div>
        )}

        <label className="field">
          Note (optional)
          <input maxLength={500} value={notes} onChange={(event) => setNotes(event.target.value)} />
        </label>

        {error && <p className="form-error" role="alert">{error}</p>}

        <div className="form-actions">
          <button type="submit" className="button" disabled={isSaving}>
            {isSaving ? "Saving" : "Save day"}
          </button>
          {record && (
            <button
              type="button"
              className="button-quiet is-danger"
              disabled={isSaving}
              onClick={() =>
                run(
                  () => api.delete(`/Attendance/${record.id}`),
                  `${childName}'s day cleared`,
                  "Couldn't clear this day. Try again."
                )
              }
            >
              Clear day
            </button>
          )}
        </div>
      </form>
    </Dialog>
  );
}

export default DayDialog;
