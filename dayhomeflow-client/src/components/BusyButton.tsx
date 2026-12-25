import type { ComponentProps, ReactNode } from "react";
import Tick from "./Tick";

type Props = ComponentProps<"button"> & {
  isBusy: boolean;
  /** Without one, only the spinner shows. */
  busyLabel?: string;
  isDone?: boolean;
  doneLabel?: string;
  children: ReactNode;
};

/** A button that shows its work. Every label is laid out at once, so its width never jumps. */
function BusyButton({ isBusy, busyLabel, isDone = false, doneLabel, children, className = "button", disabled, ...rest }: Props) {
  const face = isBusy ? "busy" : isDone && doneLabel ? "done" : "idle";
  return (
    <button type="button" {...rest} className={`${className} has-faces`} data-face={face} aria-busy={isBusy} disabled={disabled || isBusy}>
      <span className="face face-idle">{children}</span>
      <span className="face face-busy">
        <span className="spinner" aria-hidden="true" />
        {busyLabel ?? <span className="visually-hidden">Saving</span>}
      </span>
      {doneLabel && <span className="face face-done">{face === "done" && <Tick />}{doneLabel}</span>}
    </button>
  );
}

export default BusyButton;
