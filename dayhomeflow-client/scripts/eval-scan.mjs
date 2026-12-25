// Scores the sheet reader on practice sheets, using the same code the browser runs.
//
//   npm run eval:scan                 every sheet in ../ml/scan/sheets
//   npm run eval:scan -- week-clean   just one
//   SHEETS=../ml/scan/real npm run eval:scan   your own sheets (never commit these)
import fs from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";
import jpeg from "jpeg-js";
import * as ort from "onnxruntime-web";
import { createServer } from "vite";

const folder = path.resolve(process.env.SHEETS ?? "../ml/scan/sheets");
const model = process.env.MODEL ?? "public/models/cell-reader-4.onnx";
const only = process.argv.slice(2);

const vite = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
const { toGray } = await vite.ssrLoadModule("/src/scan/image.ts");
const { readSheet } = await vite.ssrLoadModule("/src/scan/sheet.ts");
const { usedWidth, CELL_HEIGHT, CELL_WIDTH } = await vite.ssrLoadModule("/src/scan/cells.ts");

ort.env.wasm.numThreads = 1;
const session = await ort.InferenceSession.create(fs.readFileSync(model));

async function read(cells) {
  const out = [];
  for (const cell of cells) {
    const width = Math.min(CELL_WIDTH, Math.ceil((usedWidth(cell) + 16) / 8) * 8);
    const input = new Float32Array(CELL_HEIGHT * width);
    for (let y = 0; y < CELL_HEIGHT; y++) input.set(cell.subarray(y * CELL_WIDTH, y * CELL_WIDTH + width), y * width);
    const { logs } = await session.run({ cells: new ort.Tensor("float32", input, [1, 1, CELL_HEIGHT, width]) });
    out.push({ logs: logs.data, steps: logs.dims[1] });
  }
  return out;
}

/** Stands in for the server's NameMatcher, which allows two slips and asks the educator to confirm. */
function slips(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}
function findChild(written, children) {
  const given = written.split(" ")[0].toLowerCase();
  const near = children.filter(({ first }) => slips(given, first.toLowerCase()) <= (given.length <= 4 ? 1 : 2));
  return near.length === 1 ? near[0].first : written;
}

const totals = { days: 0, right: 0, wrong: 0, silent: 0, missed: 0, extra: 0, flagged: 0 };
const rows = [];

for (const file of fs.readdirSync(folder).filter((f) => f.endsWith(".json")).sort()) {
  const name = file.slice(0, -5);
  if (only.length && !only.includes(name)) continue;
  const truth = JSON.parse(fs.readFileSync(path.join(folder, file)));
  const photo = jpeg.decode(fs.readFileSync(path.join(folder, `${name}.jpg`)), { useTArray: true });
  const children = truth.children.map(([first, last]) => ({ first, last }));
  const score = { days: truth.entries.length, right: 0, wrong: 0, silent: 0, missed: 0, extra: 0, flagged: 0 };
  const start = performance.now();
  let note = "";

  const wanted = new Map();
  const isForm = name.endsWith("-form"); // The agency's form: one child, whose name is above the table.
  const isMonth = isForm || truth.entries.some((e) => e.total_hours);
  const firstDay = isMonth ? 1 : Math.min(...truth.entries.map((e) => Number(e.date.slice(8))));
  for (const e of truth.entries) wanted.set(`${isForm ? children[0].first : e.child}|${Number(e.date.slice(8)) - firstDay}`, e);

  try {
    const sheet = await readSheet(toGray(photo), children, read);
    for (const e of sheet.entries) {
      const child = isForm ? children[0].first : findChild(e.name, children);
      const key = `${child}|${e.day}`;
      const want = wanted.get(key);
      const flagged = (!isForm && !e.nameIsSure) || e.unclear.length > 0 || (!e.absent && !e.totalHours && (!e.dropOff || !e.pickUp || e.pickUp <= e.dropOff));
      score.flagged += flagged;
      if (!want) {
        score.extra++;
        score.silent += !flagged;
        if (process.env.SHOW) console.log("  extra", key, e.dropOff, e.pickUp, e.totalHours, e.absent, e.unclear.join());
        continue;
      }
      wanted.delete(key);
      const same = e.absent === want.absent && e.dropOff === want.drop_off && e.pickUp === want.pick_up &&
        Number(e.totalHours) === Number(want.total_hours);
      if (same) score.right++;
      else {
        score.wrong++;
        score.silent += !flagged;
        if (process.env.SHOW) {
          console.log("  wrong", key, `read ${e.absent ? "absent" : `${e.dropOff}-${e.pickUp}${e.totalHours}`}`,
            `is ${want.absent ? "absent" : `${want.drop_off}-${want.pick_up}${want.total_hours}`}`, flagged ? "(flagged)" : "SILENT");
        }
      }
    }
    if (process.env.SHOW) for (const key of wanted.keys()) console.log("  missed", key);
  } catch (error) {
    note = error.message;
  }
  score.missed = wanted.size;
  for (const key of Object.keys(totals)) totals[key] += score[key];
  rows.push({ sheet: name, ...score, seconds: Number(((performance.now() - start) / 1000).toFixed(1)), note });
}

if (rows.length <= 20) console.table(rows);
else console.table(rows.filter((row) => row.note || row.wrong + row.missed + row.extra > 0));
for (const hand of ["font", "real"]) {
  const group = rows.filter((row) => row.sheet.includes(`-${hand}-`));
  const sum = (key) => group.reduce((total, row) => total + row[key], 0);
  if (group.length) {
    console.log(`${hand}: ${group.length} sheets, ${((100 * sum("right")) / sum("days")).toFixed(1)}% of ${sum("days")} days right, ` +
      `${sum("silent")} silent errors, ${sum("flagged")} flagged, ${sum("missed")} missed`);
  }
}
console.log(`Read correctly: ${((100 * totals.right) / totals.days).toFixed(1)}% of ${totals.days} days`);
console.log(`Silent errors (wrong, not flagged): ${totals.silent}. This is the number to drive to zero.`);
await vite.close();
