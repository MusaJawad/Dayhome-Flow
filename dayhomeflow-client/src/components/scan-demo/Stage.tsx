import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, ReactNode, RefObject } from "react";
import type { Point } from "../../scan/image";
import type { TracedReading } from "../../scan/scanPhoto";
import type { Finding } from "./findings";
import { between, toCss } from "./lens";
import { EMPTY_BOX, PHOTO } from "./sample";

type Props = {
  canvas: RefObject<HTMLCanvasElement | null>;
  /** 0 write, 1 straighten, 2 cut, 3 read, 4 check */
  view: number;
  result: TracedReading | null;
  findings: Finding[];
  selected: Finding | undefined;
  onSelect: (finding: Finding) => void;
  /** The sample sheet has arrived. */
  isLoaded: boolean;
  isWaiting: boolean;
  children: ReactNode;
};

// Everything here is measured in photo pixels, then the whole stage is scaled to fit.
const LEFT = 60;
const WIDE = PHOTO.width - 2 * LEFT;
const FIRST_ROW = 108;
const ROW_STEP = 210;
const ROW_HEIGHT = 192;

const path = (points: Point[]) => `M${points.map(({ x, y }) => `${x} ${y}`).join("L")}Z`;

/** The cleaned-up table as see-through ink, so it can lie on any paper. */
function inkPicture({ trace }: TracedReading): string {
  const { data, width, height } = trace.table.image;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const pen = canvas.getContext("2d");
  if (!pen) return "";
  const image = pen.createImageData(width, height);
  for (let i = 0; i < data.length; i++) image.data.set([24, 40, 104, Math.max(0, 240 - data[i]) * 1.3], i * 4);
  pen.putImageData(image, 0, 0);
  return `url(${canvas.toDataURL()})`;
}

function Stage({ canvas, view, result, findings, selected, onSelect, isLoaded, isWaiting, children }: Props) {
  const frame = useRef<HTMLDivElement>(null);
  const photo = useRef<HTMLDivElement>(null);
  const flatness = useRef(0);
  const [fit, setFit] = useState({ scale: 0.5, top: 0 });

  useEffect(() => {
    if (!frame.current) return;
    const resized = new ResizeObserver(([{ contentRect: { width, height } }]) => {
      const scale = width / PHOTO.width;
      setFit({ scale, top: (height - PHOTO.height * scale) / 2 });
    });
    resized.observe(frame.current);
    return () => resized.disconnect();
  }, []);

  const table = result?.trace.table;
  const tall = table ? (WIDE * table.image.height) / table.image.width : 0;
  const top = (PHOTO.height - tall) / 2;

  // Swings the photo until its table is square to the viewer.
  useEffect(() => {
    const layer = photo.current;
    if (!layer) return;
    if (!table) {
      flatness.current = 0;
      layer.style.transform = "";
      return;
    }
    const goal = [{ x: LEFT, y: top }, { x: LEFT + WIDE, y: top }, { x: LEFT + WIDE, y: top + tall }, { x: LEFT, y: top + tall }];
    const show = (t: number) => {
      flatness.current = t;
      const now = table.corners.map((p, i) => ({ x: p.x + (goal[i].x - p.x) * t, y: p.y + (goal[i].y - p.y) * t }));
      layer.style.transform = t === 0 ? "" : toCss(between(table.corners, now));
    };
    const [from, to] = [flatness.current, view > 0 ? 1 : 0];
    if (from === to) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return show(to);

    const began = performance.now() + (view === 1 ? 900 : 0); // Let the outline draw first.
    let request = requestAnimationFrame(function step(now) {
      const t = Math.min(1, Math.max(0, (now - began) / 1000));
      show(from + (to - from) * (t * t * (3 - 2 * t)));
      if (t < 1) request = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(request);
  }, [table, view, tall, top]);

  const picture = useMemo(() => (result ? inkPicture(result) : ""), [result]);

  return (
    <div className="stage" ref={frame} data-view={view} data-loaded={isLoaded}>
      <div className="stage-inner" style={{ width: PHOTO.width, height: PHOTO.height, top: fit.top, transform: `scale(${fit.scale})` }} inert={view === 4}>
        <div className="stage-photo" ref={photo}>
          <canvas ref={canvas} width={PHOTO.width} height={PHOTO.height} role="img" aria-label="A photo of a handwritten sign-in sheet for five children" />
          <svg viewBox={`0 0 ${PHOTO.width} ${PHOTO.height}`} aria-hidden="true">
            {isWaiting && <path className="stage-empty" d={path(EMPTY_BOX)} />}
            {table && view > 0 && <path className="stage-outline" pathLength={1} d={path(table.corners)} />}
          </svg>
        </div>

        {result && table && (
          <div className="stage-boxes">
            {["Child", "In", "Out"].map((title, c) => (
              <span key={title} className="stage-title" style={{ left: LEFT + 20 + (table.columns[c] * WIDE) / table.image.width }}>{title}</span>
            ))}
            {result.trace.rows.flatMap(([from, to], row) =>
              table.columns.slice(0, -1).map((x, column) => {
                const zoom = WIDE / table.image.width;
                const finding = findings.find((f) => f.row === row && f.column === column);
                const at = findings.indexOf(finding!);
                const isSpread = view > 1;
                const style = {
                  left: LEFT + x * zoom,
                  width: (table.columns[column + 1] - x) * zoom,
                  top: isSpread ? FIRST_ROW + row * ROW_STEP : top + from * zoom,
                  height: isSpread ? ROW_HEIGHT : (to - from) * zoom,
                  "--lean": `${(((row * 5 + column * 3) % 5) - 2) * 0.35}deg`,
                  "--turn": at
                } as CSSProperties;
                const ink = {
                  height: (to - from) * zoom,
                  backgroundImage: picture,
                  backgroundSize: `${WIDE}px ${tall}px`,
                  backgroundPosition: `${-x * zoom}px ${-from * zoom}px`
                };
                const key = `${row}-${column}`;
                if (!finding) return <span key={key} className="box" style={style}><span className="box-ink" /></span>;
                return (
                  <button
                    key={key}
                    type="button"
                    className={`box${finding.isSure ? "" : " is-unsure"}${finding === selected ? " is-selected" : ""}`}
                    style={style}
                    disabled={view !== 3}
                    aria-pressed={finding === selected}
                    aria-label={`${finding.value || "Unreadable"}${finding.isSure ? "" : ", not sure"}`}
                    onClick={() => onSelect(finding)}
                  >
                    <span className="box-ink" style={ink} />
                    {view >= 3 && <span className="box-value">{finding.value || "?"}{finding.isSure || !finding.value ? "" : "?"}</span>}
                  </button>
                );
              })
            )}
          </div>
        )}
      </div>
      {children}
    </div>
  );
}

export default Stage;
