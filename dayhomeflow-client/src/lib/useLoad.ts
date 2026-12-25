import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { errorText } from "../api/api";
import { cacheVersion, recall, remember } from "./cache";

type State<T> = { source?: () => Promise<T>; data?: T; error?: string };

/**
 * Loads data when `load` changes. Wrap `load` in useCallback.
 * With a `key`, the last answer shows at once while a fresh one loads.
 */
export function useLoad<T>(load: () => Promise<T>, key?: string) {
  const [state, setState] = useState<State<T>>({});
  const [isReloading, setIsReloading] = useState(false);
  const newest = useRef<Promise<void>>(undefined);
  const before = useMemo(() => ({ load, data: recall<T>(key) }), [load, key]);

  const run = useCallback(() => {
    const askedAt = cacheVersion();
    const isNewest = () => newest.current === attempt;
    const attempt: Promise<void> = load().then(
      (data) => {
        if (!isNewest()) return newest.current;
        if (key !== undefined) remember(key, data, askedAt);
        setState({ source: load, data });
      },
      (error) => {
        if (!isNewest()) return newest.current;
        setState((last) => ({
          source: load,
          data: last.source === load ? last.data : recall<T>(key),
          error: errorText(error, "Couldn't load this page. Try again.")
        }));
      }
    );
    newest.current = attempt;
    return attempt;
  }, [load, key]);

  useEffect(() => {
    void run();
    return () => {
      newest.current = undefined;
    };
  }, [run]);

  /** Resolves once the newest data is on the page. */
  const reload = useCallback(async () => {
    setIsReloading(true);
    await run();
    setIsReloading(false);
  }, [run]);

  const isCurrent = state.source === load;

  return {
    data: isCurrent ? state.data : before.data,
    error: isCurrent ? state.error : undefined,
    isReloading,
    /** Showing what was here last time, until the fresh answer arrives. */
    isStale: !isCurrent && before.data !== undefined,
    reload
  };
}
