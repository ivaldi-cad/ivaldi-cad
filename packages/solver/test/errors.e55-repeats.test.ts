// Step 2.16f, row E55: a lock is only said to repeat others when taking it off frees nothing. The engine names the lock it left out, and where locks only
// touch that one may be needed: a line sized 1 in with its ends 1 in across is held level by the two of them, and swings without either.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sketchTools as T, type DrawnSketch, type SketchLock } from "@gerarden-cad/core";
import { solveSketch, type SolveOptions } from "../src/index.ts";
import { fixedWork, LIMIT, middle } from "./fixed-work.ts";

type P = [number, number];
const sketch = (points: Record<string, P>, items: DrawnSketch["items"], ...locks: SketchLock[]): DrawnSketch =>
  ({ kind: "sketch", name: "S", plane: "top", at: [0, 0, 0], points, items, locks: Object.fromEntries(locks.map((k, i) => [`k${i + 1}`, k])) });
/** The same numbers every time for one seed (mulberry32). */
const dice = (seed: number) => () => { let t = seed = (seed + 0x6d2b79f5) | 0; t = Math.imul(t ^ (t >>> 15), 1 | t); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
const without = (s: DrawnSketch, ids: string[]): DrawnSketch => ({ ...s, locks: Object.fromEntries(Object.entries(s.locks!).filter(([id]) => !ids.includes(id))) });
const solved = async (s: DrawnSketch, opts?: SolveOptions) => { const r = await solveSketch(s, opts); assert.equal(r.status, "solved", r.message); return r; };
const canMove = async (s: DrawnSketch) => { const { dof, loose } = await solved(s); return `${dof}: ${loose}`; };
/** The locks named that free something when they are taken off, one by one and all together. */
async function wrongIn(s: DrawnSketch, named: string[]): Promise<string[]> {
  const before = await canMove(s), wrong: string[] = [];
  for (const ids of [...named.map((id) => [id]), named]) { const after = await canMove(without(s, ids)); if (after !== before) wrong.push(`${ids} off: ${before} before, ${after} after`); }
  return wrong;
}

const line: [Record<string, P>, DrawnSketch["items"]] = [{ p1: [0, 0], p2: [1, 0] }, { l1: { line: ["p1", "p2"] } }];
const size: SketchLock = { size: "l1", value: 1 }, across: SketchLock = { across: ["p1", "p2"], value: 1 }, level: SketchLock = { horizontal: "l1" };

test("E55: a line sized 1 in with its ends 1 in across has no lock that repeats, still or dragged: without either it swings", async () => {
  for (const locks of [[size, across], [across, size], [{ fixed: "p1" }, size, across]] as SketchLock[][]) for (const opts of [{}, { drag: { point: "p2", to: [1.5, 0.5] as P } }]) {
    const s = sketch(...line, ...locks), r = await solved(s, opts);
    assert.deepEqual([r.redundant, r.message.includes("repeat")], [[], false], r.message);
    for (const id of Object.keys(s.locks!).slice(-2)) assert.notEqual(await canMove(without(s, [id])), await canMove(s), `${id} is needed`);
  }
});

test("E55: of several locks that would do the one set last is named, and when one is taken off the rest are asked again", async () => {
  const named = async (...locks: SketchLock[]) => (await solved(sketch(...line, ...locks))).redundant;
  assert.deepEqual(await named(size, across, level), ["k3"]);
  assert.deepEqual(await named(level, size, across), ["k3"]);
  assert.deepEqual(await named(level, across, size), ["k3"]);
  assert.deepEqual(await named(size, size, size), ["k2", "k3"]);
  // Two ends fixed say both sizes and the level; of the locks that fix them neither can go.
  assert.deepEqual(await named({ fixed: "p1" }, { fixed: "p2" }, size, level), ["k3", "k4"]);
  assert.match((await solved(sketch(...line, size, across, level))).message, / k3 repeats what other locks say\.$/);
});

/** Points on whole inches with lines and a circle between them, and some of the locks that are true there: many only touch. */
function madeUp(seed: number): DrawnSketch {
  const R = dice(seed), int = (n: number) => Math.floor(R() * n), points: Record<string, P> = {}, items: DrawnSketch["items"] = {}, all: SketchLock[] = [];
  while (Object.keys(points).length < 4 + seed % 3) { const p: P = [int(5), int(3)]; if (!Object.values(points).some((q) => q.join() === p.join())) points[`p${Object.keys(points).length + 1}`] = p; }
  const ids = Object.keys(points), way = (a: string, b: string): P => [points[b]![0] - points[a]![0], points[b]![1] - points[a]![1]], cross = (a: P, b: P) => a[0] * b[1] - a[1] * b[0];
  for (let i = 1; i < ids.length; i++) items[`l${i}`] = { line: [ids[int(i)]!, ids[i]!] };
  const lines = Object.entries(items).map(([id, it]) => ({ id, ends: (it as { line: [string, string] }).line })), rim = way("p1", "p2");
  items.o1 = { circle: "p1", d: 2 * Math.hypot(...rim) };
  for (const p of ids) all.push({ fixed: p });
  for (const { id, ends } of lines) {
    const w = way(...ends);
    all.push({ size: id, value: Math.hypot(...w) });
    if (!w[1]) all.push({ horizontal: id }); if (!w[0]) all.push({ vertical: id });
    for (const p of ids) if (!ends.includes(p) && !cross(w, way(ends[0], p))) all.push({ on: [p, id] });
    for (const o of lines) if (o.id > id) { const v = way(...o.ends); if (!cross(w, v)) all.push({ parallel: [id, o.id] }); if (!(w[0] * v[0] + w[1] * v[1])) all.push({ square: [id, o.id] }); if (Math.hypot(...w) === Math.hypot(...v)) all.push({ equal: [id, o.id] }); }
  }
  ids.forEach((a, i) => ids.slice(i + 1).forEach((b) => { const w = way(a, b); all.push({ distance: [a, b], value: Math.hypot(...w) }, { across: [a, b], value: w[0] }, { up: [a, b], value: w[1] }); }));
  all.push({ size: "o1", value: 2 * Math.hypot(...rim) }, { on: ["p2", "o1"] });
  return sketch(points, items, ...Array.from({ length: 3 + int(2 * ids.length + 4) }, () => all.splice(int(all.length), 1)[0]!));
}

test("E55: in 400 made-up sketches where locks touch each lock named can be taken off, alone and with the others named, still or dragged, and as many things can move; in any order the same are named", async (t) => {
  const wrong: string[] = []; let named = 0, some = 0, none = 0;
  for (let seed = 1; seed <= 400; seed++) {
    const s = madeUp(seed), r = await solved(s);
    named += r.redundant.length;
    if (r.redundant.length) some++; else none++;
    wrong.push(...(await wrongIn(r.sketch, r.redundant)).map((w) => `${seed}: ${w}`));
    const turned = await solved({ ...s, locks: Object.fromEntries(Object.entries(s.locks!).reverse()) });
    if (turned.redundant.join() !== r.redundant.join()) wrong.push(`${seed}: ${r.redundant} named, and ${turned.redundant} the other way round`);
    // One in four is dragged. The names of the frame before are proved anew: so all frames first, as a question between them would be asked from the start.
    const frames = [r]; for (let n = 1; n <= 3 && seed % 4 === 0; n++) { const from = frames.at(-1)!.sketch, [x, y] = from.points.p4!; frames.push(await solved(from, { drag: { point: "p4", to: [x + 0.2, y + 0.1] } })); }
    for (const f of frames.slice(1)) wrong.push(...(await wrongIn(f.sketch, f.redundant)).map((w) => `${seed}, dragged: ${w}`));
  }
  t.diagnostic(`${named} named in ${some} sketches, none in ${none}`);
  assert.deepEqual(wrong, []);
  assert.ok(named > 300 && none > 50, `${named} named, and none in ${none}`);
});

/** Lines of 1 in up a stair, each sized and 1 in across or up, which only touch, and then these. */
function touching(lines: number, ...more: SketchLock[]): DrawnSketch {
  let s = T.newSketch("Stairs", "top", [0, 0, 0]), at: P = [0, 0];
  for (let i = 0; i < lines; i++) {
    const to: P = i % 2 ? [at[0], at[1] + 1] : [at[0] + 1, at[1]], r = T.line(s, i ? `p${i + 1}` : at, to), ends = [`p${i + 1}`, `p${i + 2}`] as [string, string];
    s = r.sketch;
    for (const k of [{ size: r.items[0]!, value: 1 }, i % 2 ? { up: ends, value: 1 } : { across: ends, value: 1 }] as SketchLock[]) s = T.addLock(s, k).sketch;
    at = to;
  }
  for (const k of more) s = T.addLock(s, k).sketch;
  return s;
}

test("E55: among 200 locks that only touch the few that repeat are named, and a corner drags in under 50 ms a frame", async (t) => {
  // The last asks for what only the whole chain says: that is looked for once, not in every frame.
  for (const [s, want] of [[touching(100), []], [touching(100, { horizontal: "l51" }, { horizontal: "l5" }, { vertical: "l78" }), ["k201", "k202", "k203"]], [touching(100, { fixed: "p1" }, { fixed: "p101" }), undefined]] as [DrawnSketch, string[] | undefined][]) {
    const whole = await solved(s), [x, y] = s.points.p3!, each: number[] = [];
    if (want) assert.deepEqual(whole.redundant, want);
    let now = whole.sketch;
    const spent = async (what: () => unknown) => { const from = process.cpuUsage(); await what(); const { user, system } = process.cpuUsage(from); return user + system; };
    for (let n = 1; n <= 15; n++) {
      const work = await spent(fixedWork);
      each.push(await spent(async () => { const r = await solved(now, { drag: { point: "p3", to: [x + 0.02 * n, y + 0.01 * n] } }); assert.deepEqual(r.redundant, whole.redundant); now = r.sketch; }) / work);
    }
    t.diagnostic(`a frame is ${middle(each).toFixed(2)} fixed works`);
    assert.ok(middle(each) < LIMIT, `a drag frame took ${middle(each).toFixed(1)} fixed works`);
  }
  // Each of the two can go, and both.
  const few = touching(10, { horizontal: "l5" }, { vertical: "l8" }), r = await solved(few);
  assert.deepEqual([r.redundant, await wrongIn(r.sketch, r.redundant)], [["k21", "k22"], []]);
});
