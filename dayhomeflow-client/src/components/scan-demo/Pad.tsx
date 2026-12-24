import { useEffect, useRef } from "react";
import type { PointerEvent } from "react";
import { draw } from "./ink";
import type { Stroke } from "./ink";

type Props = {
  strokes: Stroke[];
  onChange: (strokes: Stroke[]) => void;
  /** Called as soon as someone starts, so the reader can get ready. */
  onStart: () => void;
};

/** A box to write in with a finger, pen or mouse. */
function Pad({ strokes, onChange, onStart }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const current = useRef<Stroke | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const paint = () => {
      const { clientWidth: width, clientHeight: height } = canvas;
      const sharp = Math.min(3, window.devicePixelRatio || 1);
      canvas.width = width * sharp;
      canvas.height = height * sharp;
      const pen = canvas.getContext("2d");
      if (!pen) return;
      pen.scale(sharp, sharp);
      draw(pen, strokes, Math.max(3, width / 95), ({ x, y }) => ({ x: x * width, y: y * height }));
    };
    paint();
    const resized = new ResizeObserver(paint);
    resized.observe(canvas);
    return () => resized.disconnect();
  }, [strokes]);

  const at = (event: { clientX: number; clientY: number }) => {
    const { left, top, width, height } = ref.current!.getBoundingClientRect();
    const inside = (v: number) => Math.min(1, Math.max(0, v));
    return { x: inside((event.clientX - left) / width), y: inside((event.clientY - top) / height) };
  };

  const down = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!event.isPrimary || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    onStart();
    current.current = [at(event)];
    onChange([...strokes, current.current]);
  };
  const move = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!current.current || !event.isPrimary) return;
    // Browsers bundle quick movements together. Unpacking them keeps curves round.
    const events = event.nativeEvent.getCoalescedEvents?.() ?? [];
    current.current = [...current.current, ...(events.length ? events : [event]).map(at)];
    onChange([...strokes.slice(0, -1), current.current]);
  };
  const up = () => void (current.current = null);

  return (
    <div className="pad">
      {strokes.length === 0 && <span aria-hidden="true">Write here</span>}
      <canvas ref={ref} role="img" aria-label="A box to write a time in" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
    </div>
  );
}

export default Pad;
