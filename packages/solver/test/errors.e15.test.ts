// Step 2.16c, row E15: the same sketch solves to the same place, first after a start, again, and after other sketches. The engine lined its
// unknowns up by where they lay in memory, and that hung on what it had solved before.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { sketchTools as T, type DrawnSketch, type SketchLock } from "@gerarden-cad/core";
import { solveSketch, type SolveOptions } from "../src/index.ts";

type P = [number, number];
type Question = [name: string, s: DrawnSketch, opts?: SolveOptions];
const sketch = (points: Record<string, P>, items: DrawnSketch["items"], locks: Record<string, SketchLock>): DrawnSketch =>
  ({ kind: "sketch", name: "S", plane: "top", at: [0, 0, 0], points, items, locks });
const rng = (seed: number) => () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };

/** The smallest one: a line made level at the length it has, and three points beside it. It came level at 1.75 up the first time, and at 6.35 after that. */
const LEVEL = sketch({ p1: [0, 9], p2: [1, 9], p3: [2, 9], p4: [6.73, 6.35], p5: [2.18, 1.75] }, { l1: { line: ["p4", "p5"] } }, { k1: { horizontal: "l1" }, k2: { size: "l1", value: 6.4746 } });
/** Two made-up sketches from step 2.16a's comparison: the second ask landed 0.003 in and 1.2 in from the first. */
const OFF_0_003 = sketch(
  { p1: [2.5594664234668016, 0.09995349682867527], p2: [5.619529375806451, 0.0016362760215997696], p3: [1.5001358389854431, 1.5686035845428705], p4: [0.616972878575325, 1.9983964506536722],
    p5: [3.296175165101886, 5.604894641786814], p6: [1.2921478189527988, 5.053001381456852], p7: [4.032883906736971, 11.109835786744952] },
  { l1: { line: ["p3", "p6"] }, l3: { line: ["p5", "p3"] }, a1: { arc: ["p5", "p1", "p7"] } },
  { k1: { parallel: ["l3", "l1"] }, k2: { across: ["p4", "p7"], value: 3.4593352355761464 }, k3: { size: "l3", value: 4.389789100228061 } });
const OFF_1_2 = sketch(
  {p1: [37.15290058217943, 4.663901014253497], p2: [33.118330432102084, 7.671529848128557], p3: [34.325947880744934, 7.038527604192495], p4: [32.43052171729505, 3.4495773259550333], p5: [23.26072875596583, 0.8796045146882534], p6: [26.96266265772283, 6.886818557977676], p7: [24.261248517781496, 2.4447818137705326], p8: [23.664397429674864, 3.4794176183640957], p9: [25.20029736869037, 2.1642901208251715]},
  {l1: {line: ["p1", "p2"]}, l2: {line: ["p4", "p1"]}, l3: {line: ["p8", "p6"]}, l4: {line: ["p7", "p9"]}, l5: {line: ["p9", "p8"]}},
  {k1: {up: ["p2", "p1"], value: -3.00762883387506}, k2: {equal: ["l2", "l1"]}, k3: {size: "l2", value: 4.876006989686278}, k4: {parallel: ["l2", "l1"]}, k5: {coincident: ["p8", "p5"]}, k6: {distance: ["p9", "l3"], value: 2.018254261751731}, k7: {size: "l3", value: 4.742249959442229}, k8: {coincident: ["p5", "p8"]}, k9: {horizontal: "l4"}, k10: {equal: ["l4", "l3"]}});

/** A shape with four corners, numbers taken from where they stand, then shaken: so the locks can hold and there is something to solve. */
function shaken(kind: string, R: () => number): DrawnSketch {
  const w = 2 + 6 * R(), h = 2 + 6 * R(), x = 10 * R(), y = 10 * R();
  const points: Record<string, P> = { p1: [x, y], p2: [x + w, y], p3: [x + w, y + h], p4: [x, y + h] };
  const items: DrawnSketch["items"] = { l1: { line: ["p1", "p2"] }, l2: { line: ["p2", "p3"] }, l3: { line: ["p3", "p4"] }, l4: { line: ["p4", "p1"] } };
  const square: SketchLock[] = [{ horizontal: "l1" }, { vertical: "l2" }, { horizontal: "l3" }, { vertical: "l4" }], sizes: SketchLock[] = [{ size: "l1", value: w }, { size: "l2", value: h }];
  let locks: SketchLock[] = [];
  if (kind === "nothing fixed") locks = [...square, sizes[0]!];
  if (kind === "one point fixed") locks = [{ fixed: "p1" }, { size: "l1", value: w }, { square: ["l1", "l2"] }, { size: "l3", value: w }];
  if (kind === "fully sized") locks = [{ fixed: "p1" }, ...square, ...sizes];
  if (kind === "arcs") {
    points.p5 = [x + w, y + h / 2]; items.a1 = { arc: ["p5", "p2", "p3"] };
    locks = [{ horizontal: "l1" }, { horizontal: "l3" }, { tangent: ["l1", "a1"] }, { tangent: ["l3", "a1"] }, { size: "a1", value: h / 2 }];
  }
  if (kind === "mirrored") {
    points.p5 = [x + w / 2, y - 1]; points.p6 = [x + w / 2, y + h + 1]; items.l5 = { line: ["p5", "p6"] };
    locks = [{ symmetric: ["p1", "p2", "l5"] }, { symmetric: ["p4", "p3", "l5"] }, sizes[1]!];
  }
  if (kind === "equal") locks = [{ equal: ["l1", "l3"] }, { equal: ["l2", "l4"] }, { square: ["l1", "l2"] }, sizes[0]!];
  for (const [id, p] of Object.entries(points)) if (kind !== "fully sized" || id !== "p1") points[id] = [p[0] + (R() - 0.5) * 1.5, p[1] + (R() - 0.5) * 1.5];
  // Points and lines beside it, in any number: sketches of one size leave the engine's memory in one order.
  for (let n = Math.floor(R() * 8); n > 0; n--) { const a = `p${Object.keys(points).length + 1}`; points[a] = [20 + 5 * R(), 5 * R()]; if (n % 2) items[`l${10 + n}`] = { line: ["p1", a] }; }
  return sketch(points, items, Object.fromEntries(locks.map((k, i) => [`k${i + 1}`, k])));
}
const KINDS = ["nothing fixed", "one point fixed", "fully sized", "arcs", "mirrored", "equal"];
const questions = (): Question[] => {
  const R = rng(216), out: Question[] = [["the smallest", LEVEL], ["0.003 in off", OFF_0_003], ["1.2 in off", OFF_1_2]];
  for (let n = 0; n < 6; n++) for (const kind of KINDS) {
    const s = shaken(kind, R), [x, y] = s.points.p3!;
    out.push([`${kind} ${n}`, s], [`${kind} ${n}, dragged`, s, { drag: { point: "p3", to: [x + R() - 0.5, y + R() - 0.5] } }]);
  }
  return out;
};
type Answer = Awaited<ReturnType<typeof solveSketch>>;
/** A fresh start of the program that answers these, in this order: each in a solver just loaded, or all in one. */
function freshly(asked: Question[], each: "each in its own" | "all in one"): Answer[] {
  const src = `const file = ${JSON.stringify(new URL("../src/index.ts", import.meta.url).href)};
    let text = ""; for await (const chunk of process.stdin) text += chunk;
    const out = []; for (const [i, [, s, opts]] of JSON.parse(text).entries()) out.push(await (await import(file + ${each === "all in one" ? '""' : '"?" + i'})).solveSketch(s, opts ?? {}));
    console.log(JSON.stringify(out));`;
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", src], { input: JSON.stringify(asked), encoding: "utf8", cwd: import.meta.dirname });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout.trim().split("\n").at(-1)!) as Answer[];
}
const SAME = 1e-7; // inches

test("E15: a sketch solves to the same place first after a start, again, and after others in another order: nothing fixed, one point fixed, fully sized, arcs, mirrored, equal, and dragged", async (t) => {
  const asked = questions(), first = freshly(asked, "each in its own"), wrong = new Map<string, number>();
  assert.ok(first.filter((r) => r.status === "solved").length >= 60, `${first.filter((r) => r.status === "solved").length} of ${asked.length} solved`);
  const check = (when: string, i: number, r: Answer) => {
    const [name] = asked[i]!, a = first[i]!;
    const off = r.message === a.message ? Math.max(...Object.keys(a.sketch.points).map((p) => Math.hypot(a.sketch.points[p]![0] - r.sketch.points[p]![0], a.sketch.points[p]![1] - r.sketch.points[p]![1]))) : Infinity;
    if (!(off <= SAME)) wrong.set(`${name}, ${when}`, off);
  };
  const here = async (when: string, order: number[]) => { for (const i of order) { const [, s, opts] = asked[i]!; check(when, i, await solveSketch(s, opts)); } };
  const all = asked.map((_, i) => i), back = [...all].reverse();
  await here("here", all);
  await here("again", all);
  await here("in another order", back);
  freshly(back.map((i) => asked[i]!), "all in one").forEach((r, j) => check("another start in another order", back[j]!, r));
  t.diagnostic(`${asked.length} questions, asked in five ways`);
  assert.deepEqual([...wrong], [], `${wrong.size} answers landed elsewhere`);
});

test("E15: where more than one place holds the locks, the nearer of the engine's two ways stands: a 2 in arc typed 1 1/2 keeps its centre and its ends come in 1/2 in each", async () => {
  const s = T.addLock(T.arcThrough(T.newSketch("S", "top", [0, 0, 0]), [2, 0], [0, 2], [-2, 0]).sketch, { size: "a1", value: 1.5 }).sketch;
  const { sketch: { points } } = await solveSketch(s), way = Object.entries(s.points).map(([id, [x, y]]) => Math.hypot(points[id]![0] - x, points[id]![1] - y));
  assert.deepEqual(way.map((w) => Math.round(w * 1e6) / 1e6).sort(), [0, 0.5, 0.5]);
});
