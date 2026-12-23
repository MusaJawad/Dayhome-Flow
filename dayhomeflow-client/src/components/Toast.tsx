import { useCallback, useRef, useState } from "react";
import type { ReactNode } from "react";
import { ToastContext } from "./toastContext";
import type { ShowToast } from "./toastContext";

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ message: string; kind: string } | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const show = useCallback<ShowToast>((message, kind = "ok") => {
    window.clearTimeout(timer.current);
    setToast({ message, kind });
    timer.current = window.setTimeout(() => setToast(null), kind === "error" ? 8000 : 4000);
  }, []);

  return (
    <ToastContext value={show}>
      {children}
      <div className="toast-region" role="status">
        {toast && <p className={`toast toast-${toast.kind}`}>{toast.message}</p>}
      </div>
    </ToastContext>
  );
}
