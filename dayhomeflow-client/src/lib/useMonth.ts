import { useSearchParams } from "react-router-dom";
import { parseKey, todayKey } from "./dates";

/** Keeps the chosen month in the URL, so it survives refresh and links. */
export function useMonth() {
  const [params, setParams] = useSearchParams();
  const today = parseKey(todayKey());
  const match = /^(\d{4})-(\d{2})$/.exec(params.get("month") ?? "");

  let year = today.year;
  let month = today.month;

  if (match) {
    const y = Number(match[1]);
    const m = Number(match[2]);
    const isPast = y < today.year || (y === today.year && m <= today.month);
    if (y >= 2000 && m >= 1 && m <= 12 && isPast) {
      year = y;
      month = m;
    }
  }

  const setMonth = (next: { year: number; month: number }) =>
    setParams({ month: monthParam(next.year, next.month) });

  return { year, month, setMonth };
}

export const monthParam = (year: number, month: number) =>
  `${year}-${String(month).padStart(2, "0")}`;
