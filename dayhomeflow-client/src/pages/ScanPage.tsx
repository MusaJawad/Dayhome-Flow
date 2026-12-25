import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import api, { errorText } from "../api/api";
import BusyButton from "../components/BusyButton";
import { PhotoProgress, ScanSteps } from "../components/ScanProgress";
import ScanReview from "../components/ScanReview";
import Tick from "../components/Tick";
import { useToast } from "../components/toastContext";
import { addDays, formatDay, todayKey } from "../lib/dates";
import type { ScanProgress } from "../scan/reader.worker";
import { MODEL_VERSION, openReader } from "../scan/scanPhoto";
import type { Reader } from "../scan/scanPhoto";
import { entryDate } from "../scan/sheet";
import type { SheetKind, SheetReading } from "../scan/sheet";
import type { Child, ScanResult } from "../types";

type Photo = { file: File; url: string };
type Read = { sheet: SheetReading; durationMs: number };

const questions: Record<SheetKind, string> = {
  day: "What day is this sheet for?",
  week: "What's the first day on this sheet?",
  month: "What month is this sheet for?"
};

/** Paper is usually entered on the day, or at the end of its week or month. */
function likelyStart(kind: SheetKind) {
  const today = todayKey();
  if (kind === "month") return today.slice(0, 7);
  if (kind === "day") return today;
  return addDays(today, -((new Date(`${today}T12:00`).getDay() + 6) % 7));
}

function ScanPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [read, setRead] = useState<Read | null>(null);
  const [start, setStart] = useState("");
  const [result, setResult] = useState<ScanResult | null>(null);
  const [busy, setBusy] = useState<"" | "reading" | "checking">("");
  const [progress, setProgress] = useState<ScanProgress | null>(null);
  const [error, setError] = useState("");
  const reader = useRef<Reader | null>(null);
  const list = useRef<Promise<Child[]> | null>(null);
  const turn = useRef(0);

  // Free the photo from memory once it is replaced or the page closes.
  useEffect(() => () => void (photo && URL.revokeObjectURL(photo.url)), [photo]);

  const closeReader = () => {
    reader.current?.close();
    reader.current = null;
  };
  useEffect(() => closeReader, []);

  const getList = () => {
    const asked = api.get<Child[]>("/Children/active").then(({ data }) => data);
    asked.catch(() => (list.current = null));
    return (list.current = asked);
  };

  /** Everything the reading needs, fetched while the photo is still being taken. */
  const getReady = () => {
    (reader.current ??= openReader()).warm();
    void getList();
  };

  const readPhoto = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    const mine = ++turn.current;
    setPhoto({ file, url: URL.createObjectURL(file) });
    setRead(null);
    setError("");
    setProgress(null);
    setBusy("reading");
    try {
      const began = performance.now();
      const children = await (list.current ?? getList());
      if (mine !== turn.current) return;
      reader.current ??= openReader();
      const sheet = await reader.current.read(file, children.map((child) => ({ first: child.firstName, last: child.lastName })), setProgress);
      setRead({ sheet, durationMs: Math.round(performance.now() - began) });
      setStart(likelyStart(sheet.kind));
      setBusy("");
    } catch (err) {
      if (mine !== turn.current) return;
      closeReader();
      setBusy("");
      setError(errorText(err, err instanceof Error ? err.message : "This photo couldn't be read. Try a clearer one."));
    }
  };

  const check = async (event: FormEvent) => {
    event.preventDefault();
    if (!read || !start) return;
    const { sheet, durationMs } = read;

    setError("");
    setBusy("checking");
    try {
      const { data } = await api.post<ScanResult>("/Scans", {
        model: MODEL_VERSION,
        today: todayKey(),
        durationMs,
        entries: sheet.entries
          .map((entry) => ({
            name: entry.name,
            nameUnsure: !entry.nameIsSure,
            date: entryDate(sheet.kind, start, entry.day),
            absent: entry.absent,
            dropOff: entry.dropOff ? `${entry.dropOff}:00` : null,
            pickUp: entry.pickUp ? `${entry.pickUp}:00` : null,
            totalHours: entry.totalHours ? Number(entry.totalHours) : null,
            unclear: entry.unclear.length > 0
          }))
          // A 31-column sheet used for a shorter month has spare boxes at the end.
          .filter((entry) => sheet.kind !== "month" || entry.date.startsWith(start))
      });
      setResult(data);
    } catch (err) {
      setError(errorText(err, "The reading couldn't be checked. Try again."));
    } finally {
      setBusy("");
    }
  };

  /** Also stops a reading that's under way. */
  const restart = () => {
    turn.current++;
    if (busy === "reading") closeReader();
    setBusy("");
    setProgress(null);
    setResult(null);
    setRead(null);
    setPhoto(null);
    setError("");
  };

  if (result && photo) {
    return (
      <>
        <header className="page-head">
          <div>
            <h1>Check the reading</h1>
            <p>Nothing is saved until you say so.</p>
          </div>
        </header>
        <ScanReview
          result={result}
          photoUrl={photo.url}
          onRestart={restart}
          onSaved={(message) => {
            toast(message);
            navigate(`/attendance?month=${start.slice(0, 7)}`);
          }}
        />
      </>
    );
  }

  const picker = (
    <label className={photo ? "button-quiet scan-file" : "button button-large scan-file"}>
      <input type="file" accept="image/*" onClick={getReady} onChange={readPhoto} />
      {photo ? "Use another photo" : "Take or choose a photo"}
    </label>
  );

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Scan a paper sheet</h1>
          <p>Take a photo and the names and times are filled in for you to check.</p>
        </div>
      </header>

      <div className={photo ? "scan-start has-photo" : "scan-start"}>
        {photo && <PhotoProgress key={photo.url} url={photo.url} progress={progress} isReading={busy === "reading"} />}
        <div className="scan-side">
          {error && <p className="form-error" role="alert">{error}</p>}
          {busy === "reading" && (
            <>
              <ScanSteps progress={progress} />
              <button type="button" className="button-quiet scan-cancel" onClick={restart}>Cancel</button>
            </>
          )}

          {read && (
            <form className="scan-when" onSubmit={check}>
              <p role="status" className="scan-found"><Tick /><strong>{read.sheet.entries.length} {read.sheet.entries.length === 1 ? "entry" : "entries"} found.</strong></p>
              <label className="field">
                {questions[read.sheet.kind]}
                <input
                  type={read.sheet.kind === "month" ? "month" : "date"}
                  value={start}
                  max={read.sheet.kind === "month" ? todayKey().slice(0, 7) : todayKey()}
                  required
                  pattern={read.sheet.kind === "month" ? "\\d{4}-\\d{2}" : undefined}
                  placeholder={read.sheet.kind === "month" ? "2026-12" : undefined}
                  onChange={(event) => setStart(event.target.value)}
                />
              </label>
              {read.sheet.kind === "week" && start && (
                <p className="form-small">{formatDay(start)} to {formatDay(addDays(start, read.sheet.days - 1))}</p>
              )}
              <BusyButton type="submit" className="button button-large" isBusy={busy === "checking"} busyLabel="Checking" disabled={busy !== "" || !start}>
                Check the reading
              </BusyButton>
            </form>
          )}

          {busy === "" && (
            <>
              <div className="scan-actions">{picker}</div>
              {!read && (
                <>
                  <p className="scan-tip">
                    Lay the sheet flat in good light and fit all of it in the photo. It can be the agency's
                    monthly form for one child, or any ruled sheet with names down the left. <Link to="/sheet">Print a sheet that reads well</Link>
                  </p>
                  <p className="form-small">The photo is read on this device and never uploaded. <Link to="/privacy">Privacy policy</Link></p>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </>
  );
}

export default ScanPage;
