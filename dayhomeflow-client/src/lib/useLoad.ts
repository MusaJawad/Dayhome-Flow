import { useCallback, useEffect, useState } from "react";
import { errorText } from "../api/api";

type State<T> = { source?: () => Promise<T>; data?: T; error?: string };

/** Loads data when `load` changes. Wrap `load` in useCallback. */
export function useLoad<T>(load: () => Promise<T>) {
  const [state, setState] = useState<State<T>>({});
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let current = true;

    load().then(
      (data) => current && setState({ source: load, data }),
      (error) =>
        current &&
        setState({
          source: load,
          error: errorText(error, "Couldn't load this page. Try again.")
        })
    );

    return () => {
      current = false;
    };
  }, [load, version]);

  const reload = useCallback(() => setVersion((value) => value + 1), []);
  const isCurrent = state.source === load;

  return {
    data: isCurrent ? state.data : undefined,
    error: isCurrent ? state.error : undefined,
    reload
  };
}
