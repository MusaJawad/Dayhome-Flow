import { useCallback, useEffect, useId, useImperativeHandle, useRef } from "react";
import type { ReactNode, Ref } from "react";

export type DialogHandle = { close: () => void };
type Props = { title: string; onClose: () => void; children: ReactNode; ref?: Ref<DialogHandle> };

const CLOSE_MS = 160; // Matches .dialog.is-closing in app.css.

/** A native modal dialog: focus trapping and Escape come from the browser. */
function Dialog({ title, onClose, children, ref }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const closing = useRef<number>(undefined);
  const titleId = useId();

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => {
      window.clearTimeout(closing.current);
      closing.current = undefined;
      element?.close();
    };
  }, []);

  /** Lets the dialog fade before it goes. */
  const close = useCallback(() => {
    if (closing.current !== undefined) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return onClose();
    dialog.current?.classList.add("is-closing");
    closing.current = window.setTimeout(onClose, CLOSE_MS);
  }, [onClose]);

  useImperativeHandle(ref, () => ({ close }), [close]);

  return (
    <dialog
      ref={dialog}
      className="dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <div className="dialog-head">
        <h2 id={titleId}>{title}</h2>
        <button type="button" className="icon-button" aria-label="Close" onClick={close}>
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="m4 4 12 12M16 4 4 16" />
          </svg>
        </button>
      </div>
      {children}
    </dialog>
  );
}

export default Dialog;
