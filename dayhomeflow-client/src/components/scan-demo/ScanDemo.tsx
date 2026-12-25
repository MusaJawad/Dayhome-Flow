import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { MODEL_FACTS, openReader } from "../../scan/scanPhoto";
import type { Reader, TracedReading } from "../../scan/scanPhoto";
import type { ScanProgress } from "../../scan/reader.worker";
import BusyButton from "../BusyButton";
import { photoPrivacy, scannerCode } from "../../lib/site";
import { doubtsIn, findingsIn, hoursBetween, clock } from "./findings";
import type { Finding } from "./findings";
import InkStrip from "./InkStrip";
import Pad from "./Pad";
import Stage from "./Stage";
import { sampleStrokes, writeOnSheet } from "./ink";
import type { Stroke } from "./ink";
import { earlier, kids, PHOTO } from "./sample";

const steps = ["Write", "Flatten", "Cut", "Read", "Check"];
const [WRITE, FLATTEN, CUT, READ, CHECK] = [0, 1, 2, 3, 4];

/** How long a step plays before the next one starts by itself. Reading and checking wait for the visitor. */
const PLAY_MS: Record<number, number> = { [FLATTEN]: 2700, [CUT]: 2300 };

/** What the button says while the sheet is read. */
function describe(progress: ScanProgress | null) {
  if (progress?.step === "find") return "Finding the table";
  if (progress?.step === "read" && progress.total > 0) return `Reading box ${Math.min(progress.done + 1, progress.total)} of ${progress.total}`;
  if (progress?.download !== undefined && progress.download < 1) return `Getting the reader, ${Math.round(progress.download * 100)}%`;
  return "Getting ready";
}

const loadSheet = () =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("The sample sheet didn't load. Check your connection and try again."));
    image.src = PHOTO.url;
  });

const toPhoto = (canvas: HTMLCanvasElement) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("This browser can't make the photo. Try another one."))), "image/jpeg", 0.92)
  );

function ScanDemo({ signUpTo }: { signUpTo: string }) {
  const section = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const reader = useRef<Reader | null>(null);
  const isWarm = useRef(false);
  const drawing = useRef(0);
  const samples = useRef(0);

  const [sheet, setSheet] = useState<HTMLImageElement | null>(null);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [view, setView] = useState(WRITE);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isReading, setIsReading] = useState(false);
  /** "Write one for me" is still writing, so there's only half a time to read. */
  const [isDrawing, setIsDrawing] = useState(false);
  const [progress, setProgress] = useState<ScanProgress | null>(null);
  const [error, setError] = useState("");
  const [result, setResult] = useState<TracedReading | null>(null);
  const [picked, setPicked] = useState<Finding | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [settled, setSettled] = useState<string[]>([]);

  // The sheet loads only when the visitor gets near it.
  useEffect(() => {
    if (!section.current) return;
    const near = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        near.disconnect();
        loadSheet().then(setSheet, (problem: Error) => setError(problem.message));
      },
      { rootMargin: "800px" }
    );
    near.observe(section.current);
    return () => near.disconnect();
  }, []);

  useEffect(() => () => {
    window.clearInterval(drawing.current);
    reader.current?.close();
    reader.current = null;
    isWarm.current = false;
  }, []);

  useEffect(() => {
    const pen = canvas.current?.getContext("2d");
    if (pen && sheet) writeOnSheet(pen, sheet, strokes);
  }, [sheet, strokes]);

  useEffect(() => {
    if (!isPlaying || !(view in PLAY_MS)) return;
    const next = window.setTimeout(() => setView(view + 1), PLAY_MS[view]);
    return () => window.clearTimeout(next);
  }, [isPlaying, view]);

  const findings = useMemo(() => (result ? findingsIn(result) : []), [result]);
  const doubts = useMemo(() => (result ? doubtsIn(result) : []), [result]);
  const selected = picked ?? findings.find((f) => f.isYours) ?? findings[0];
  const isDone = result !== null && doubts.every(({ id }) => settled.includes(id));

  const getReader = () => (reader.current ??= openReader());

  /** Reads the blank sheet once while the visitor is still writing, so the model is loaded by the time they finish. */
  const warmUp = () => {
    if (isWarm.current || !canvas.current || !sheet) return;
    isWarm.current = true;
    toPhoto(canvas.current).then((photo) => getReader().readWithTrace(photo, kids)).catch(() => (isWarm.current = false));
  };

  const change = (next: Stroke[]) => {
    window.clearInterval(drawing.current);
    setIsDrawing(false);
    setStrokes(next);
    setError("");
    // What was read before no longer matches the sheet.
    setResult(null);
  };

  const writeForMe = () => {
    warmUp();
    const whole = sampleStrokes(samples.current++);
    const length = whole.reduce((sum, stroke) => sum + stroke.length, 0);
    const upTo = (count: number) => whole.flatMap((stroke) => {
      const part = stroke.slice(0, Math.max(0, count));
      count -= stroke.length;
      return part.length ? [part] : [];
    });
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return change(whole);
    let count = 0;
    change([]);
    setIsDrawing(true);
    drawing.current = window.setInterval(() => {
      count += 2;
      setStrokes(upTo(count));
      if (count < length) return;
      window.clearInterval(drawing.current);
      setIsDrawing(false);
    }, 24);
  };

  const readSheet = async () => {
    if (!canvas.current) return;
    if (result) {
      setIsPlaying(true);
      return setView(FLATTEN);
    }
    setError("");
    setProgress(null);
    setIsReading(true);
    // On a phone the sheet may have scrolled out of sight above the pad.
    if (section.current && section.current.getBoundingClientRect().top < 0) section.current.scrollIntoView({ block: "start" });
    try {
      setResult(await getReader().readWithTrace(await toPhoto(canvas.current), kids, setProgress));
      setPicked(null);
      setAnswers({});
      setSettled([]);
      setIsPlaying(true);
      setView(FLATTEN);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "That didn't work. Try again.");
    } finally {
      setIsReading(false);
    }
  };

  const go = (to: number) => {
    setIsPlaying(false);
    setView(to);
  };

  const restart = () => {
    change([]);
    go(WRITE);
  };

  const hoursFor = (row: number) => {
    const entry = result?.reading.entries.find((e) => e.row === row);
    if (!entry || doubts.some((d) => d.row === row && !settled.includes(d.id))) return "?";
    const pickUp = answers[`${row}-2`] ?? entry.pickUp;
    if (entry.absent && !pickUp) return "a";
    return String(hoursBetween(answers[`${row}-1`] ?? entry.dropOff, pickUp));
  };

  /** A time only counts if it's after drop-off. */
  const canSettle = (row: number, column: number, value: string) => {
    const entry = result?.reading.entries.find((e) => e.row === row);
    if (!value || !entry) return false;
    const [from, to] = column === 1 ? [value, entry.pickUp] : [answers[`${row}-1`] ?? entry.dropOff, value];
    return !from || !to || to > from;
  };

  const seconds = result ? Math.max(0.1, result.durationMs / 1000).toFixed(1) : "";

  return (
    <div className="scan-demo" ref={section}>
      <Stage
        canvas={canvas}
        view={view}
        result={result}
        findings={findings}
        selected={selected}
        onSelect={setPicked}
        isLoaded={sheet !== null}
        isWaiting={sheet !== null && view === WRITE && strokes.length === 0}
      >
        <div className="stage-invoice" inert={view !== CHECK}>
          <header><strong>Educator invoice</strong><span>November 2026</span></header>
          <table>
            <thead>
              <tr>
                <th scope="col">First name</th>
                {[9, 10, 11, 12, 13].map((day) => <th key={day} scope="col">{day}</th>)}
              </tr>
            </thead>
            <tbody>
              {kids.map((kid, row) => {
                const hours = view === CHECK ? hoursFor(row) : "";
                return (
                  <tr key={kid.first}>
                    <th scope="row">{kid.first}</th>
                    {earlier[row].map((value, i) => <td key={i}>{value}</td>)}
                    <td className={hours === "?" ? "is-now is-open" : "is-now"}><span key={hours}>{hours}</span></td>
                    <td />
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Stage>

      <div className="scan-panel">
        <ol className="scan-steps">
          {steps.map((name, i) => (
            <li key={name}>
              <button type="button" aria-current={i === view ? "step" : undefined} disabled={i > 0 && !result} onClick={() => go(i)}>{name}</button>
            </li>
          ))}
        </ol>

        {view === WRITE && (
          <div className="scan-step">
            <h3>When did Mateo go home?</h3>
            <p>Write a time, like 4:30.</p>
            <Pad strokes={strokes} onChange={change} onStart={warmUp} />
            <div className="scan-row">
              <button type="button" className="button-quiet" disabled={!sheet || isReading} onClick={writeForMe}>Write one for me</button>
              <button type="button" className="button-quiet" disabled={strokes.length === 0 || isReading} onClick={() => change([])}>Clear</button>
            </div>
            {error && <p className="scan-error" role="alert">{error}</p>}
            <BusyButton className="button button-large" isBusy={isReading} busyLabel={describe(progress)} disabled={!sheet || strokes.length === 0 || isDrawing} onClick={readSheet}>
              Read the sheet
            </BusyButton>
          </div>
        )}

        {view === FLATTEN && (
          <div className="scan-step">
            <h3>Find the table</h3>
            <p>It looks for ruled lines, then turns a crooked photo into a flat page.</p>
            <button type="button" className="button button-large" onClick={() => go(CUT)}>Next</button>
          </div>
        )}

        {view === CUT && (
          <div className="scan-step">
            <h3>Cut out the boxes</h3>
            <p>Shadows and ruled lines are cleaned away, so only the writing is left.</p>
            <button type="button" className="button button-large" onClick={() => go(READ)}>Next</button>
          </div>
        )}

        {view === READ && selected && (
          <div className="scan-step">
            <h3>Read the writing</h3>
            <p>{findings.length} boxes, {seconds} seconds, on your device. Tap any box.</p>
            <figure className="scan-look">
              <InkStrip key={`${selected.row}-${selected.column}`} ink={selected.ink} letters={selected.letters} />
              <figcaption>
                <strong>{selected.value || "Couldn't read it"}</strong>
                <span className={selected.isSure ? undefined : "is-unsure"}>{selected.isSure ? "Clear" : "Not sure, so it will ask"}</span>
              </figcaption>
            </figure>
            <button type="button" className="button button-large" onClick={() => go(CHECK)}>Next</button>
          </div>
        )}

        {view === CHECK && (
          <div className="scan-step">
            <h3>{isDone ? "Thursday is on the invoice" : "You have the last word"}</h3>
            <p>{isDone ? "That was one sheet. Yours can be next." : "It asks about anything unclear. It can still misread, so check against the paper."}</p>
            <ul className="scan-doubts">
              {doubts.map(({ id, row, column, kind, read, suggestion }) => {
                const child = kids[row]?.first ?? "";
                const value = answers[id] ?? suggestion;
                const what = column === 1 ? "drop-off" : "pick-up";
                if (settled.includes(id)) {
                  return (
                    <li key={id} className="is-settled">
                      <span>{kind === "name" ? `${read} is ${suggestion || child}` : `${child}, ${what}`}</span>
                      {kind === "time" && <strong>{clock(value)}</strong>}
                    </li>
                  );
                }
                const ink = findings.find((f) => f.row === row && f.column === column)?.ink;
                const settle = () => {
                  if (kind === "time") setAnswers((all) => ({ ...all, [id]: value }));
                  setSettled((all) => [...all, id]);
                };
                return (
                  <li key={id}>
                    {ink && <InkStrip ink={ink} />}
                    {kind === "name" ? (
                      <span>Is “{read}” {suggestion || child}?</span>
                    ) : (
                      <label>
                        <span>{child}, {what}</span>
                        <input type="time" value={value} onChange={(event) => setAnswers((all) => ({ ...all, [id]: event.target.value }))} />
                      </label>
                    )}
                    <button type="button" className="button" disabled={kind === "time" && !canSettle(row, column, value)} onClick={settle}>
                      {kind === "name" ? "Yes" : "OK"}
                    </button>
                  </li>
                );
              })}
            </ul>
            {isDone && <Link className="button button-large" to={signUpTo}>Try it with your sheets</Link>}
            <button type="button" className="button-quiet" onClick={restart}>Write another time</button>
          </div>
        )}

        <p className="scan-facts">
          {photoPrivacy}. Our own model: {MODEL_FACTS}. <a href={scannerCode}>See how it's built</a>
        </p>
      </div>
    </div>
  );
}

export default ScanDemo;
