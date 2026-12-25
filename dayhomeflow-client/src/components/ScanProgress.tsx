import type { ScanProgress as Progress } from "../scan/reader.worker";
import { useSlow } from "../lib/useSlow";
import Tick from "./Tick";
import { apply, onto } from "./scan-demo/lens";

/** The photo, with the table outlined once it's found and each box lit as it's read. */
export function PhotoProgress({ url, progress, isReading }: { url: string; progress: Progress | null; isReading: boolean }) {
  const table = progress?.table;
  const lens = table && onto(table.corners);
  const shape = (points: [number, number][]) =>
    lens ? points.map(([x, y]) => apply(lens, { x, y })).map(({ x, y }) => `${x},${y}`).join(" ") : "";

  return (
    <div className="scan-preview" data-step={isReading ? (progress?.step ?? "ready") : "done"}>
      <img src={url} alt="Your photo of the sheet" />
      {table && (
        <svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
          <polygon className="scan-outline" pathLength={1} points={shape([[0, 0], [1, 0], [1, 1], [0, 1]])} />
          {table.read.map((box, i) => {
            const { left, right, top, bottom } = table.places[box];
            return (
              <polygon
                key={box}
                className="scan-box"
                style={{ animationDelay: `${(i % 16) * 25}ms` }}
                points={shape([[left, top], [right, top], [right, bottom], [left, bottom]])}
              />
            );
          })}
        </svg>
      )}
    </div>
  );
}

const names = { ready: "Get the reader ready", find: "Find the table", read: "Read the writing", check: "Double-check the times" };
const order = ["ready", "find", "read", "check"] as const;

/** Where the reading has got to. The numbers are real: boxes read, and how much has downloaded. */
export function ScanSteps({ progress }: { progress: Progress | null }) {
  const isSlow = useSlow(true, 12000);
  const step = progress?.step ?? "ready";
  const at = order.indexOf(step);
  // Only the agency's form gets a second look.
  const steps = progress?.table?.isForm ? order : order.slice(0, 3);
  const download = progress?.download;
  const isDownloading = download !== undefined && download < 1;
  const part = isDownloading ? download : progress?.total ? progress.done / progress.total : undefined;

  return (
    <div className="reading">
      <p className="visually-hidden" role="status">{names[step]}</p>
      <ol>
        {steps.map((name, i) => {
          const isNow = i === at;
          return (
            <li key={name} className={isNow ? "is-now" : i < at ? "is-done" : undefined} aria-current={isNow ? "step" : undefined}>
              <span className="reading-mark" aria-hidden="true">{i < at ? <Tick /> : isNow && <span className="spinner" />}</span>
              <span>{names[name]}</span>
              {isNow && isDownloading && <span className="reading-count">Downloading, {Math.round(download * 100)}%</span>}
              {isNow && download === 1 && <span className="reading-count">Starting it</span>}
              {isNow && download === undefined && !!progress?.total && <span className="reading-count">{progress.done} of {progress.total} boxes</span>}
              {isNow && part !== undefined && <span className="reading-bar" aria-hidden="true"><i style={{ transform: `scaleX(${part})` }} /></span>}
            </li>
          );
        })}
      </ol>
      <p className="form-small">
        {isSlow ? "Still working. A phone can take up to a minute." : "It's read on this device. Your photo isn't uploaded."}
      </p>
    </div>
  );
}
