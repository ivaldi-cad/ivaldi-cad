// Row E17 of the error list for a table's shop drawing set (the platform bed's is platform-bed-lost.test.ts): the drawing
// follows the model. The numbers are worked by hand from the leg table: its frame is 2 shorter than the top (1 over each
// end), 48 then 52 between the legs, the shelf 1/2 short of that and its long ledgers 2 short.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { SCHEMA, type Design } from "@gerarden-cad/core";
import { shopDrawingSet, VIEW_AREA, WEIGHT } from "@gerarden-cad/drawings";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const table = (L: number, holeX: number) => ({
  schema: SCHEMA, customer: "House template", job: "Leg tables", item: "Coffee table", version: "v1", qty: 1, template: "table.leg@1", params: { kind: "coffee", L }, overrides: [],
  drawn: [{ kind: "plate", name: "Mounting Plate", stock: "sheet 11ga", plane: "front", at: [1, 1, 4], w: 4, h: 4, toward: true, holes: [{ x: holeX, y: 1, d: 0.375 }] }],
}) as unknown as Design;
const COVER = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYGAAAAAEAAH2FzhVAAAAAElFTkSuQmCC", "base64")); // one black dot

type Seg = [number, number, number, number, number];
/** The set of a design file, read back from its PDF: each sheet's words and its views' lines. */
async function setOf(saved: string) {
  const pdf = `${saved}.pdf`;
  fs.writeFileSync(pdf, await shopDrawingSet(JSON.parse(fs.readFileSync(saved, "utf8")) as Design, { drawn: "Claude", date: "12/24/2026", cover: COVER }));
  const py = (...a: string[]) => JSON.parse(execFileSync("python", [path.join(ROOT, "tools", a[0]!), ...a.slice(1)], { encoding: "utf8", maxBuffer: 2 ** 27 }));
  return (py("pdf_runs.py", pdf) as { runs: { text: string; x: number; y: number }[] }[]).map((p, i) => ({
    runs: p.runs, text: p.runs.map((r) => r.text).join(" "),
    // The figures of the sizes in the view area: a stacked fraction is its whole number, top and bottom.
    sizes: p.runs.filter((r) => r.y > VIEW_AREA.y0 && r.x > 44.6 && /^\d+$/.test(r.text)).map((r) => r.text).sort(),
    lines: i ? (py("pdf_svg.py", pdf, String(i), "-") as Seg[]).filter((g) => Math.abs(g[4] - WEIGHT.object) < 0.01) : [],
  }));
}
const figures = (s: string) => s.split(" ").sort();
/** A sheet's views from left to right, each a run of lines that a clear space parts from the next, with its own width and height in the model's inches. */
const views = (p: { runs: { text: string }[]; lines: Seg[] }) => {
  const k = 72 / Number(p.runs.find((r) => /^1:\d+$/.test(r.text))!.text.slice(2));
  const out: { x0: number; x1: number; y0: number; y1: number; lines: number }[] = [];
  for (const g of [...p.lines].sort((a, b) => Math.min(a[0], a[2]) - Math.min(b[0], b[2]))) {
    const x0 = Math.min(g[0], g[2]), x1 = Math.max(g[0], g[2]), y0 = Math.min(g[1], g[3]), y1 = Math.max(g[1], g[3]), v = out.at(-1);
    if (v && x0 <= v.x1 + 1) { v.x1 = Math.max(v.x1, x1); v.y0 = Math.min(v.y0, y0); v.y1 = Math.max(v.y1, y1); v.lines++; }
    else out.push({ x0, x1, y0, y1, lines: 1 });
  }
  return out.map((v) => ({ w: +((v.x1 - v.x0) / k).toFixed(1), h: +((v.y1 - v.y0) / k).toFixed(1), lines: v.lines }));
};
/** The drawn plate's hole: how far its middle is from the plate's left edge, in inches (the plate is 4 wide). */
const holeAt = (p: { lines: Seg[] }) => {
  const xs = (g: Seg[]) => g.flatMap((q) => [q[0], q[2]]), mid = (v: number[]) => (Math.min(...v) + Math.max(...v)) / 2;
  const length = (g: Seg) => Math.hypot(g[2] - g[0], g[3] - g[1]), side = Math.max(...p.lines.map(length));
  const hole = p.lines.filter((g) => length(g) < side / 4);
  return ((mid(xs(hole)) - Math.min(...xs(p.lines))) / side) * 4;
};

test("Part of E17: a saved coffee table made 6 in longer, its plate's hole moved 1 in and saved again, gets a set with the new sizes, lines, notes and cut list, no view empty and every title block filled (this table only; no part taken out)", async () => {
  const saved = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "e17-")), "table.design.json");
  fs.writeFileSync(saved, JSON.stringify(table(48, 1)));
  const before = await setOf(saved);
  fs.writeFileSync(saved, JSON.stringify(table(54, 2)));
  const after = await setOf(saved);

  assert.deepEqual([before.length, after.length], [5, 5], "cover, front, end and plan, cut list, plate");
  // Sheet 2 from the front, sheet 3 the end and the plan, sheet 5 the plate: each list whole, so no old size is left over.
  assert.deepEqual(before[1]!.sizes, figures("48 46 18 16 1 2 42 4"));
  assert.deepEqual(after[1]!.sizes, figures("54 52 18 16 1 2 48 4"));
  assert.deepEqual(before[2]!.sizes, figures("24 22 14 1 2 22 46"));
  assert.deepEqual(after[2]!.sizes, figures("24 22 14 1 2 22 52"));
  assert.deepEqual(before[4]!.sizes, figures("4 4 1 1"));
  assert.deepEqual(after[4]!.sizes, figures("4 4 2 1"));
  // The views themselves: each has its own lines at its own width and height, so a view left empty or left old fails.
  // Front, then the end and the base from above with the top off, then the plate. The 22.1 is the frame's 22 and the
  // thickness of the drawn plate that stands in front of it.
  const drawnViews = (set: Awaited<ReturnType<typeof setOf>>) => [1, 2, 4].map((i) => views(set[i]!));
  const want = (front: number, plan: number) => [[[front, 18]], [[24, 18], [plan, 22.1]], [[4, 4]]];
  for (const [set, front, plan] of [[before, 48, 46], [after, 54, 52]] as const) {
    assert.deepEqual(drawnViews(set).map((s) => s.map((v) => [v.w, v.h])), want(front, plan), `the views of the ${front} in table`);
    for (const v of drawnViews(set).flat()) assert.ok(v.lines > 3, "a view is more than a box");
  }
  assert.ok(Math.abs(holeAt(before[4]!) - 1) < 0.02 && Math.abs(holeAt(after[4]!) - 2) < 0.02, `the hole: ${holeAt(before[4]!)} then ${holeAt(after[4]!)}`);
  // The notes and the cut list.
  for (const s of ["54 L x 24 W x 18 H", "under a 52 x 22", "47-1/2 x 17-7/8", "(46 front and back"]) assert.ok(after[1]!.text.includes(s), s);
  for (const s of ["52 45/45", "48 90/90", "46 90/90", "54 \u00d7 24 \u00d7 1-1/2", "47-1/2 \u00d7 17-7/8 \u00d7 1-1/2"]) assert.ok(after[3]!.text.includes(s), s);
  for (const s of ["46 45/45", "42 90/90", "40 90/90", "48 \u00d7 24", "41-1/2"]) assert.ok(!after[3]!.text.includes(s), `old: ${s}`);
  for (const s of ["48 L x", "under a 46", "41-1/2", "(40 front"]) assert.ok(!after[1]!.text.includes(s) && !after[2]!.text.includes(s), `old: ${s}`);
  // Every sheet has its title block with all its text.
  const weight = (s: string) => Number(/([\d.]+) lb steel\+wood/.exec(s)![1]);
  assert.ok(weight(after[0]!.text) > weight(before[0]!.text), "a longer table weighs more");
  after.forEach((p, i) => {
    for (const t of ["PROJECT", "TITLE", "DRAWN", "SCALE", "WEIGHT", "SHEET", "Gerarden Fabrication", "House template - Coffee table v1", "Claude", "12/24/2026", `${weight(after[0]!.text).toFixed(1)} lb steel+wood`, `${i + 1}/5`]) assert.ok(p.text.includes(t), `sheet ${i + 1}: ${t}`);
  });
});
