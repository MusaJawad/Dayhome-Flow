// Turns the model's letter probabilities into something that makes sense in that column.
// Instead of trusting the likeliest letters, it scores every answer that could be right.

const CHARS = "0123456789abcdefghijklmnopqrstuvwxyz:.-' ";
const SIZE = CHARS.length + 1;
const index = new Map([...CHARS].map((c, i) => [c, i + 1]));

/** `second` is what another model made of the same box. */
export type Reading = { logs: Float32Array; steps: number; second?: Reading };

/** The likeliest letters and where each one was seen, counted in steps from the left. */
export function letterSpots({ logs, steps }: Reading): { letter: string; step: number }[] {
  const out: { letter: string; step: number }[] = [];
  let last = 0;
  for (let t = 0; t < steps; t++) {
    let best = 0;
    for (let c = 1; c < SIZE; c++) if (logs[t * SIZE + c] > logs[t * SIZE + best]) best = c;
    if (best !== last && best !== 0) out.push({ letter: CHARS[best - 1], step: t });
    last = best;
  }
  return out;
}

/** The likeliest letters, with no rules applied. */
export const plainText = (reading: Reading) => letterSpots(reading).map(({ letter }) => letter).join("").trim();

const addLogs = (a: number, b: number) => {
  if (a < b) [a, b] = [b, a];
  return b < a - 30 ? a : a + Math.log1p(Math.exp(b - a));
};

/**
 * Every allowed answer, stored as a tree so that "8:15", "8:15am" and "8:20" share their work.
 * That makes scoring thousands of answers quick enough for a phone.
 */
class Lexicon {
  readonly options: Option[];
  private readonly parents: number[] = [0];
  private readonly codes: number[] = [0];
  private readonly ends: number[] = [];

  constructor(options: Option[]) {
    this.options = options;
    const children = new Map<number, number>();
    for (const { text } of options) {
      let node = 0;
      for (const c of text) {
        const code = index.get(c);
        if (code === undefined) throw new Error(`The model can't read "${c}".`);
        const key = node * SIZE + code;
        let next = children.get(key);
        if (next === undefined) {
          next = this.parents.push(node) - 1;
          this.codes.push(code);
          children.set(key, next);
        }
        node = next;
      }
      this.ends.push(node);
    }
  }

  /** Log-probability that the cell says exactly each option (the CTC forward algorithm). */
  score({ logs, steps }: Reading): Float64Array {
    const { parents, codes } = this;
    const count = parents.length;
    const onBlank = new Float64Array(count);
    const onLetter = new Float64Array(count);
    const chance = new Float64Array(SIZE);
    onBlank[0] = 1;
    let scale = 0;

    for (let t = 0; t < steps; t++) {
      for (let c = 0; c < SIZE; c++) chance[c] = Math.exp(logs[t * SIZE + c]);
      let most = 0;
      // Backwards, so each letter still sees its parent as it was one step ago.
      for (let n = count - 1; n > 0; n--) {
        const parent = parents[n];
        const arriving = onBlank[parent] + (codes[parent] === codes[n] ? 0 : onLetter[parent]);
        onBlank[n] = (onBlank[n] + onLetter[n]) * chance[0];
        onLetter[n] = (onLetter[n] + arriving) * chance[codes[n]];
        if (onBlank[n] > most) most = onBlank[n];
        if (onLetter[n] > most) most = onLetter[n];
      }
      onBlank[0] *= chance[0];
      if (onBlank[0] > most) most = onBlank[0];

      // Keep the numbers from shrinking away to nothing.
      if (most > 0 && most < 1e-30) {
        for (let n = 0; n < count; n++) {
          onBlank[n] /= most;
          onLetter[n] /= most;
        }
        scale += Math.log(most);
      }
    }
    return Float64Array.from(this.ends, (n) => Math.log(onBlank[n] + onLetter[n]) + scale);
  }
}

export type Answer = {
  value: string;
  /** What the letters say, with no rules applied. */
  text: string;
  secondText?: string;
  /** Share of belief in this answer among all allowed ones. */
  confidence: number;
  /** How much less likely the best allowed answer is than the best unrestricted text, for whichever model it suits better. */
  stretch: number;
};

type Option = { text: string; value: string; prior: number };

/** An answer one reader finds hopeless can still win if the other is sure of it. */
const HOPELESS = -14;

function choose(reading: Reading, lexicon: Lexicon): Answer {
  const first = weigh(reading, lexicon);
  const second = reading.second && weigh(reading.second, lexicon);
  let all = -Infinity;
  let top = { value: "", score: -Infinity };
  for (const [value, own] of first.chances) {
    const score = second ? (Math.max(HOPELESS, own) + Math.max(HOPELESS, second.chances.get(value)!)) / 2 : own;
    all = addLogs(all, score);
    if (score > top.score) top = { value, score };
  }
  return {
    value: top.value,
    text: first.text,
    secondText: second?.text,
    confidence: Math.exp(top.score - all),
    stretch: Math.min(first.stretch, second?.stretch ?? Infinity)
  };
}

/** How likely one reader finds each answer, as logarithms that add up to 1. */
function weigh(reading: Reading, lexicon: Lexicon) {
  const chances = new Map<string, number>();
  let best = -Infinity;
  const scores = lexicon.score(reading);
  lexicon.options.forEach(({ value, prior }, i) => {
    best = Math.max(best, scores[i]);
    chances.set(value, addLogs(chances.get(value) ?? -Infinity, scores[i] + prior));
  });
  let all = -Infinity;
  for (const score of chances.values()) all = addLogs(all, score);
  for (const [value, score] of chances) chances.set(value, score - all);
  const text = plainText(reading);
  const [freely] = new Lexicon([{ text, value: "", prior: 0 }]).score(reading);
  return { chances, text, stretch: freely - best };
}

const pad = (n: number) => String(n).padStart(2, "0");
const say = (value: string, prior: number, ...texts: string[]): Option[] => texts.map((text) => ({ text, value, prior }));

const marks = [
  ...say("absent", -1.5, "absent", "abs", "away", "sick", "a"),
  ...say("off", -1.5, "x", "off", "closed", "-")
];

/** Most full days of care look alike. Anything else is still allowed, but needs clearer writing. */
const usual = {
  dropOff: (time: string) => time >= "06:00" && time <= "10:00",
  pickUp: (time: string) => time >= "14:30" && time <= "18:30",
  hours: (hours: string) => Number(hours) >= 6 && Number(hours) <= 11
};
const UNUSUAL = -2.5;

/** Every way to write a time, from the first hour to the last. */
function timeOptions(first: number, last: number, isUsual: (time: string) => boolean): Option[] {
  const out: Option[] = [];
  for (let hour = first; hour <= last; hour++) {
    const twelve = hour % 12 || 12;
    const half = hour < 12 ? "a" : "p";
    for (let minute = 0; minute < 60; minute++) {
      // People round: most written times end in 0 or 5.
      const value = `${pad(hour)}:${pad(minute)}`;
      const prior = (minute % 5 === 0 ? 0 : -2.5) + (isUsual(value) ? 0 : UNUSUAL);
      const bodies = [`${twelve}:${pad(minute)}`, `${twelve}.${pad(minute)}`, `${twelve}${pad(minute)}`, `${twelve}-${pad(minute)}`];
      if (twelve < 10) bodies.push(`0${twelve}:${pad(minute)}`);
      if (minute === 0) bodies.push(`${twelve}`);
      for (const body of bodies) {
        out.push(...say(value, prior, body, `${body}${half}m`, `${body} ${half}m`, `${body}${half}`, `${body}${half}.m.`, `${body} ${half}.m.`));
      }
      // Few people here write 16:50, and a stray stroke before 4:50 looks like it.
      if (hour > 12) out.push(...say(value, prior - 5, value));
    }
  }
  return out;
}

const markWords = new Lexicon(marks);
const dropOffs = new Lexicon([...timeOptions(5, 13, usual.dropOff), ...marks]);
/** The agency's form has a mark on every day without times: A for absent, X for not booked, U for closed. */
const formDropOffs = new Lexicon([...timeOptions(5, 13, usual.dropOff), ...say("absent", 0, "a"), ...say("off", 0, "x", "u")]);
const pickUps = new Lexicon([...timeOptions(11, 20, usual.pickUp), ...marks]);
const hours = new Lexicon([
  ...Array.from({ length: 56 }, (_, i) => (i + 1) / 4).flatMap((n) => {
    const prior = (n % 1 === 0 ? 0 : n % 0.5 === 0 ? -0.2 : -0.8) + (usual.hours(String(n)) ? 0 : UNUSUAL);
    return say(String(n), prior, ...new Set([String(n), n.toFixed(2), n.toFixed(1), String(n).replace(".", "")].filter((t) => n % 0.5 === 0 || !/^\d+\.\d$/.test(t))));
  }),
  ...marks.map((mark) => ({ ...mark, prior: 0 }))
]);

export const readDropOff = (reading: Reading) => choose(reading, dropOffs);
export const readFormDropOff = (reading: Reading) => choose(reading, formDropOffs);
export const readPickUp = (reading: Reading) => choose(reading, pickUps);
export const readHours = (reading: Reading) => choose(reading, hours);
export const readMark = (reading: Reading) => choose(reading, markWords);

export type KnownChild = { first: string; last: string };

const tidy = (text: string) => text.normalize("NFD").replace(/[^a-zA-Z' -]/g, "").toLowerCase();

/** Prefers a child on the list. Falls back to the plain letters when none fits. */
export function readName(reading: Reading, children: KnownChild[]): Answer {
  const text = plainText(reading);
  const asWritten = text.replace(/(^|[\s'-])[a-z]/g, (c) => c.toUpperCase());
  const options = children.flatMap(({ first, last }) => {
    const [f, l] = [tidy(first), tidy(last)];
    return say(`${first} ${last}`.trim(), 0, ...new Set([f, `${f} ${l}`.trim(), `${f} ${l[0] ?? ""}`.trim(), `${f} ${l[0] ?? ""}.`, `${l} ${f}`.trim()]));
  });
  if (options.length === 0) return { value: asWritten, text, confidence: 0, stretch: 0 };

  const answer = choose(reading, new Lexicon(options));
  // Allow roughly one badly read letter in three before deciding it's someone new.
  return answer.stretch > 2.5 + text.length * 1.3 ? { value: asWritten, text, confidence: 0, stretch: 0 } : answer;
}

const MARKS = new Set(["absent", "off", ""]);

/** Whether an answer can be shown as read clearly. Unusual ones have to be clearer. */
export function isSure({ value, text, confidence, stretch }: Answer, kind: keyof typeof usual): boolean {
  if (value === "absent" && text.length < 3) return false; // A lone "a" looks just like a 9.
  const isPlain = MARKS.has(value) || (usual[kind](value) && (kind === "hours" || Number(value.slice(3)) % 5 === 0));
  return isPlain ? confidence > SURE.confidence && stretch < SURE.stretch : confidence > 0.995 && stretch < 1;
}
const SURE = { confidence: 0.95, stretch: 4 };
