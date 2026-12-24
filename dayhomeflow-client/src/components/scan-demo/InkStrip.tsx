import { useEffect, useRef } from "react";
import { CELL_HEIGHT, CELL_WIDTH, usedWidth } from "../../scan/cells";
import type { Finding } from "./findings";

const STEP = 4; // The model looks at a slice four pixels wide at a time.

/** The tiny picture the model is given, with each letter under the place it was seen. */
function InkStrip({ ink, letters }: { ink: Float32Array; letters?: Finding["letters"] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const width = Math.min(CELL_WIDTH, usedWidth(ink) + 4);

  useEffect(() => {
    const pen = ref.current?.getContext("2d");
    if (!pen) return;
    const image = pen.createImageData(width, CELL_HEIGHT);
    for (let y = 0; y < CELL_HEIGHT; y++) {
      for (let x = 0; x < width; x++) {
        image.data.set([255, 241, 194, ink[y * CELL_WIDTH + x] * 255], (y * width + x) * 4);
      }
    }
    pen.putImageData(image, 0, 0);
  }, [ink, width]);

  return (
    <div className={letters ? "ink-strip" : "ink-strip is-small"} style={{ aspectRatio: `${width} / ${CELL_HEIGHT + (letters ? 16 : 0)}` }}>
      <canvas ref={ref} width={width} height={CELL_HEIGHT} role="img" aria-label="The picture given to the model" />
      {letters?.map(({ letter, step }) => (
        <span key={step} style={{ left: `${(((step + 0.5) * STEP) / width) * 100}%` }}>{letter}</span>
      ))}
    </div>
  );
}

export default InkStrip;
