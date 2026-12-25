import { useSlow } from "../lib/useSlow";

type Props = { label: string; shape: "list" | "sheet" | "form" };

const some = (count: number) => Array.from({ length: count }, (_, i) => i);

/** Grey shapes where the page is about to appear, sized like the real thing so nothing jumps. */
function Loading({ label, shape }: Props) {
  return (
    <div className="waiting">
      <p className="visually-hidden" role="status">{label}</p>
      <SlowNote />
      {shape === "list" && (
        <ul className="bones bones-list" aria-hidden="true">
          {some(4).map((i) => <li key={i}><span><i /><i /></span><b /></li>)}
        </ul>
      )}
      {shape === "sheet" && (
        <div className="bones bones-sheet" aria-hidden="true">
          {some(5).map((i) => <div key={i}><i />{some(12).map((day) => <b key={day} />)}</div>)}
        </div>
      )}
      {shape === "form" && (
        <div className="bones bones-form" aria-hidden="true">
          {some(4).map((i) => <div key={i}><i /><b /></div>)}
        </div>
      )}
    </div>
  );
}

/** The server sleeps when no one has used it for a while. Better to say so than to look stuck. */
export function SlowNote({ isWaiting = true }: { isWaiting?: boolean }) {
  const isSlow = useSlow(isWaiting, 4000);
  return (
    <div role="status">
      {isSlow && <p className="slow-note">Waking up the server. This can take a minute.</p>}
    </div>
  );
}

export default Loading;
