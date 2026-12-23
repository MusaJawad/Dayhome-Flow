import { formatMonth, parseKey, todayKey } from "../lib/dates";

type Month = { year: number; month: number };
type Props = Month & { onChange: (value: Month) => void };

function MonthNav({ year, month, onChange }: Props) {
  const today = parseKey(todayKey());
  const isLatest = year === today.year && month === today.month;

  const move = (step: number) => {
    const date = new Date(year, month - 1 + step, 1);
    onChange({ year: date.getFullYear(), month: date.getMonth() + 1 });
  };

  return (
    <div className="stepper">
      <button type="button" className="icon-button" aria-label="Previous month" onClick={() => move(-1)}>
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M12.500 4 6.500 10l6 6" /></svg>
      </button>
      <strong aria-live="polite">{formatMonth(year, month)}</strong>
      <button type="button" className="icon-button" aria-label="Next month" disabled={isLatest} onClick={() => move(1)}>
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m7.500 4 6 6-6 6" /></svg>
      </button>
    </div>
  );
}

export default MonthNav;
