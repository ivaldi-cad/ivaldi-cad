// Step 2.16f, row E55: a lock is only said to repeat others when taking it off frees nothing. The engine names the lock it left out, and where locks only
// touch that one may be needed: a line sized 1 in with its ends 1 in across is held level by the two of them, and swings without either.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sketchTools as T, type DrawnSketch, type SketchLock } from "@gerarden-cad/core";
import { solveSketch, type SolveOptions } from "../src/index.ts";
import { fixedWork, LIMIT, middle } from "./fixed-work.ts";
import { GcsWrapper } from "@salusoft89/planegcs";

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

// From the review of step 2.16f. Each of these was seen to fail on the code reviewed.

/** Sliders on crossed lines, each `rise` out of level or plumb in 50, and each pushing the next one: the last goes next to nowhere when the first goes an inch, and still it goes. */
function sliders(lines: number, rise: number, ...more: SketchLock[]): DrawnSketch {
  const points: Record<string, P> = {}, items: DrawnSketch["items"] = {}, locks: SketchLock[] = [];
  for (let i = 0; i < lines; i++) {
    const [a, b, c] = [1, 2, 3].map((n) => `p${3 * i + n}`) as [string, string, string], [w, h] = i % 2 ? [rise, 50] : [50, rise];
    points[a] = [i - w, i - h]; points[b] = [i + w, i + h]; points[c] = [i, i];
    items[`l${i + 1}`] = { line: [a, b] };
    locks.push({ fixed: a }, { fixed: b }, { on: [c, `l${i + 1}`] });
    if (i) locks.push({ [i % 2 ? "up" : "across"]: [`p${3 * i}`, c], value: 1 } as SketchLock);
  }
  const last = [`p${3 * lines - 2}`, `p${3 * lines}`] as [string, string];
  return sketch(points, items, ...locks, { [lines % 2 ? "up" : "across"]: last, value: rise } as SketchLock, ...more);
}

test("E55: a lock that stops a slider is no repeat however little it moves the one it is on: chains of 2 to 8 lines at slopes from 1/2 to 1/1000, still and dragged", async () => {
  const wrong: string[] = [];
  for (let lines = 2; lines <= 8; lines++) for (const rise of [25, 5, 0.5, 0.05]) {
    // By hand: the first slider moved t, the last moves t times the slope as often as there are lines, so the lock on it keeps t at 0. Only the size of a line fixed at both ends says nothing.
    const s = sliders(lines, rise, { size: "l1", value: 2 * Math.hypot(50, rise) }), id = `k${4 * lines + 1}`;
    for (const opts of [{}, { drag: { point: "p3", to: [1, rise / 50] as P } }]) { const r = await solved(s, opts); if (r.redundant.join() !== id) wrong.push(`${lines} lines, slope ${rise / 50}: ${r.redundant || "none"}, not ${id}`); }
  }
  assert.deepEqual(wrong, []);
  // A point on a line that rises next to nothing is stopped by its height too. The line's own end on it says nothing.
  for (const e of [1e-14, 1e-12, 1e-10, 1e-9, 1e-8, 1e-6, 0.01]) {
    const r = await solved(sketch({ p1: [0, 0], p2: [2, 2 * e], p3: [1, e] }, { l1: { line: ["p1", "p2"] }, l2: { line: ["p1", "p3"] } }, { across: ["p1", "p2"], value: 2 }, { up: ["p1", "p2"], value: 2 * e }, { on: ["p3", "l1"] }, { up: ["p1", "p3"], value: e }, { on: ["p1", "l1"] }));
    assert.deepEqual(r.redundant, ["k5"], `a rise of ${e}`);
  }
});

test("E55, a guard on what was so before: links that hang on each other's swing: the lock that stops the last one, which moves by the fourth power of the first, is no repeat", async () => {
  for (const long of [1, 8, 40]) {
    const s = sketch({ p1: [0, 0], p2: [0, long], p3: [3, long], p4: [3 + long, long], p5: [3 + long, long + 3], p6: [3 + long, 2 * long + 3] }, { l1: { line: ["p1", "p2"] }, l2: { line: ["p3", "p4"] }, l3: { line: ["p5", "p6"] } },
      { fixed: "p1" }, { fixed: "p3" }, { fixed: "p5" }, { size: "l1", value: long }, { size: "l2", value: long }, { size: "l3", value: long }, { up: ["p2", "p4"], value: 0 }, { across: ["p4", "p6"], value: 0 }, { up: ["p5", "p6"], value: long }, { distance: ["p1", "p2"], value: long });
    const { redundant } = await solved(s);
    assert.ok(redundant.every((id) => id === "k10"), `${long} long: ${redundant}`);
  }
});

/** Lines from one point: in a row, sized and as far across, or round it, sized and as long from end to end. */
function star(lines: number, round: boolean, ...more: SketchLock[]): DrawnSketch {
  const points: Record<string, P> = { p1: [0, 0] }, items: DrawnSketch["items"] = {}, locks: SketchLock[] = [];
  for (let i = 1; i <= lines; i++) {
    const ends = ["p1", `p${i + 1}`] as [string, string];
    points[ends[1]] = round ? [i * Math.cos(i), i * Math.sin(i)] : [i, 0];
    items[`l${i}`] = { line: ends };
    locks.push({ size: `l${i}`, value: i }, round ? { distance: ends, value: i } : { across: ends, value: i });
  }
  return sketch(points, items, ...locks, ...more);
}
/** What f takes of this program's processor time, in fixed works, the least of a few goes. */
async function works(f: () => Promise<unknown>, goes = 5): Promise<number> {
  const spent = async (what: () => unknown) => { const from = process.cpuUsage(); await what(); const { user, system } = process.cpuUsage(from); return user + system; };
  let least = Infinity;
  for (let i = 0; i < goes; i++) { const work = await spent(fixedWork); least = Math.min(least, await spent(f) / work); }
  return least;
}

test("E55: the search for repeats has an end: no solve of 200 locks that share a point, touch or hang between two fixed points takes over a tenth of a second for it", async (t) => {
  const ends: SketchLock[] = [{ fixed: "p2" }, { fixed: "p3" }];
  for (const [name, s] of Object.entries({ "99 in a row": star(99, false, ...ends), "40 in a row": star(40, false, ...ends), "99 round": star(99, true), "a chain between two fixed points": touching(99, { fixed: "p1" }, { fixed: "p100" }) })) {
    const took = await works(() => solved(s), 3);
    t.diagnostic(`${name}: ${took.toFixed(1)} fixed works`);
    assert.ok(took < 8, `${name} took ${took.toFixed(1)} fixed works`); // main takes 1 to 2 of the 16 ms, and a tenth of a second is 6
  }
  // The same work, so the same answer, every time.
  const s = star(99, true), names = (await solved(s)).redundant.join();
  for (let i = 0; i < 3; i++) assert.equal((await solved(s)).redundant.join(), names);
});

test("E55: a drag beside 30 locks that repeat stays under 50 ms a frame, and names no other lock than the solve before it", async (t) => {
  let r = await solved(star(30, true)); const all = r.redundant, each: number[] = [];
  assert.equal(all.length, 30);
  for (let n = 1; n <= 9; n++) each.push(await works(async () => { r = await solved(r.sketch, { drag: { point: "p3", to: [2, 0.01 * n] } }); }, 1));
  t.diagnostic(`a frame is ${middle(each).toFixed(2)} fixed works`);
  assert.ok(middle(each) < LIMIT, `a drag frame took ${middle(each).toFixed(1)} fixed works`);
  assert.ok(r.redundant.every((id) => all.includes(id)), r.redundant.join());
});

test("E55: a drag that comes back to where it was names the lock a fresh solve names, and on the way no needed one", async () => {
  // With l1 level, up says what on says and k4 is what stops p3; at any other slope each of the last two can go.
  let s = sketch({ p1: [0, 0], p2: [2, 1], p3: [0, 0] }, { l1: { line: ["p1", "p2"] }, l2: { line: ["p3", "p2"] } }, { fixed: "p1" }, { on: ["p3", "l1"] }, { up: ["p1", "p3"], value: 0 }, { across: ["p1", "p3"], value: 0 });
  const said: string[] = [];
  for (const y of [1, 0, 1]) { const r = await solved(s, { drag: { point: "p2", to: [2, y] } }); said.push(r.redundant.join()); s = r.sketch; }
  assert.deepEqual([said[0], said[2], (await solved(s)).redundant.join()], ["k4", "k4", "k4"]);
  assert.notEqual(said[1], "k4");
});
