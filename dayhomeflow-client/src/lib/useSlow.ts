import { useEffect, useState } from "react";

/** True once something has kept people waiting for a while. */
export function useSlow(isWaiting: boolean, after: number) {
  const [isSlow, setIsSlow] = useState(false);

  useEffect(() => {
    if (!isWaiting) return;
    const timer = window.setTimeout(() => setIsSlow(true), after);
    return () => {
      window.clearTimeout(timer);
      setIsSlow(false);
    };
  }, [isWaiting, after]);

  return isWaiting && isSlow;
}
