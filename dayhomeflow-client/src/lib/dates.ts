// Attendance dates are calendar days, not moments in time. They are handled as
// "YYYY-MM-DD" strings so a time zone can never move a record to another day.

const pad = (value: number) => String(value).padStart(2, "0");

export const dateKey = (year: number, month: number, day: number) =>
  `${year}-${pad(month)}-${pad(day)}`;

export function todayKey(now = new Date()) {
  return dateKey(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

export function nowTime(now = new Date()) {
  return `${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

export function parseKey(key: string) {
  const [year, month, day] = key.slice(0, 10).split("-").map(Number);
  return { year, month, day };
}

function toLocalDate(key: string) {
  const { year, month, day } = parseKey(key);
  return new Date(year, month - 1, day);
}

export const addDays = (key: string, amount: number) => {
  const date = toLocalDate(key);
  date.setDate(date.getDate() + amount);
  return todayKey(date);
};

export const isDateKey = (value: string | null): value is string =>
  !!value && /^\d{4}-\d{2}-\d{2}$/.test(value) && addDays(value, 0) === value;

export const formatDay = (key: string) =>
  toLocalDate(key).toLocaleDateString("en-CA", {
    weekday: "long",
    month: "long",
    day: "numeric"
  });

export const formatMonth = (year: number, month: number) =>
  new Date(year, month - 1, 1).toLocaleDateString("en-CA", {
    month: "long",
    year: "numeric"
  });

export const isWeekend = (year: number, month: number, day: number) =>
  [0, 6].includes(new Date(year, month - 1, day).getDay());

export const weekdayLetter = (year: number, month: number, day: number) =>
  "SMTWTFS"[new Date(year, month - 1, day).getDay()];

/** "16:30:00" becomes "4:30 pm". */
export function formatTime(time?: string | null) {
  if (!time) return "";
  const [hours, minutes] = time.split(":").map(Number);
  return `${hours % 12 || 12}:${pad(minutes)} ${hours < 12 ? "am" : "pm"}`;
}

/** Hours to the nearest quarter hour, the same way the invoice counts them. */
export function hoursBetween(start?: string | null, end?: string | null) {
  if (!start || !end) return 0;
  const minutes = (time: string) => {
    const [h, m] = time.split(":").map(Number);
    return h * 60 + m;
  };
  return Math.max(0, Math.round((minutes(end) - minutes(start)) / 15) / 4);
}
