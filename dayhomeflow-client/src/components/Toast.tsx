import { useCallback, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import Tick from "./Tick";
import { ToastContext } from "./toastContext";
import type { ShowToast } from "./toastContext";

const OK_MS = 4000;
const ERROR_MS = 8000;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ id: number; message: string; kind: string } | null>(null);
  const count = useRef(0);
  const timer = useRef<number | undefined>(undefined);

  const show = useCallback<ShowToast>((message, kind = "ok") => {
    window.clearTimeout(timer.current);
    setToast({ id: ++count.current, message, kind });
    timer.current = window.setTimeout(() => setToast(null), kind === "error" ? ERROR_MS : OK_MS);
  }, []);

  return (
    <ToastContext value={show}>
      {children}
      <div className="toast-region" role="status">
        {toast && (
          <p key={toast.id} className={`toast toast-${toast.kind}`} style={{ "--stay": `${toast.kind === "error" ? ERROR_MS : OK_MS}ms` } as CSSProperties}>
            {toast.kind === "ok" && <Tick />}
            {toast.message}
          </p>
        )}
      </div>
    </ToastContext>
  );
}
