// Step 2.18, row E55: a big sketch is slow to drag. 50 squares, 200 locks, one corner pulled.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sketchTools as T, type DrawnSketch, type SketchLock } from "@gerarden-cad/core";
import { GcsWrapper } from "@salusoft89/planegcs";
import { solveSketch } from "../src/index.ts";
import { fixedWork, LIMIT, middle } from "./fixed-work.ts";

/**
 * The solver's own work for a frame of a drag, counted in fixed works (fixed-work.ts), each timed right before its frame: the
 * middle of 20 frames, each from where the last one left it. Processor time of this program, so neither a slow machine
 * nor another program on it can fail the test.
 */
async function frame(s: DrawnSketch, free = true): Promise<number> {
  assert.ok(Object.keys(s.locks!).length >= 200);
  const FRAMES = 20, [x, y] = s.points.p3!; let now = s;
  const drag = async (n: number) => {
    const to: [number, number] = [x + 0.02 * n, y + 0.01 * n], r = await solveSketch(now, { drag: { point: "p3", to } });
    assert.equal(r.status, "solved", r.message);
    assert.equal(r.loose.includes("p3"), free);
    now = r.sketch;
    assert.ok(Math.hypot(now.points.p3![0] - (free ? to[0] : x), now.points.p3![1] - (free ? to[1] : y)) < 1e-6, `p3 went to ${now.points.p3}, and the hand to ${to}`);
  };
  const spent = async (what: () => unknown) => { const from = process.cpuUsage(); await what(); const { user, system } = process.cpuUsage(from); return user + system; };
  for (let n = 1; n <= 3; n++) { await drag(n); fixedWork(); } // the solver's own start is not what is timed
  const each: number[] = [];
  for (let n = 1; n <= FRAMES; n++) { const work = await spent(fixedWork); each.push(await spent(() => drag(n)) / work); }
  return middle(each);
}

const squares = (n: number): DrawnSketch => {
  let s = T.newSketch("Big", "top", [0, 0, 0]);
  for (let i = 0; i < n; i++) s = T.rectangle(s, [(i % 10) * 3, Math.floor(i / 10) * 3], [(i % 10) * 3 + 2, Math.floor(i / 10) * 3 + 2]).sketch;
  return s;
};
/** Lines of 1 in up a stair, each level or plumb, and one in so many sized. */
const stairs = (lines: number, sized = 0): DrawnSketch => {
  let s = T.newSketch("Stairs", "top", [0, 0, 0]), at: [number, number] = [0, 0];
  for (let i = 0; i < lines; i++) {
    const to: [number, number] = i % 2 ? [at[0], at[1] + 1] : [at[0] + 1, at[1]], r = T.line(s, i ? `p${i + 1}` : at, to), id = r.items[0]!;
    s = T.addLock(r.sketch, i % 2 ? { vertical: id } : { horizontal: id }).sketch;
    if (sized && i % sized === 0) s = T.addLock(s, { size: id, value: 1 }).sketch;
    at = to;
  }
  return s;
};

// Step 2.16a. Counted, not timed: no busy computer can blur it. Before it, a frame here filled the engine's tables with 141,908 to 162,008 numbers and
// measured 6,600 to 7,558 lengths and slopes. A slope takes one for each number its lock names, and each line is measured once.
test("E55: a frame of a drag works out only what moved, by the count of the engine's numbers and of the lengths and slopes measured", async (t) => {
  const engine = GcsWrapper.prototype, solve = engine.solve, hypot = Math.hypot;
  let numbers = 0, measured = 0;
  engine.solve = function (...a) { numbers += this.gcs.params_size() * this.sketch_index.get_primitives().filter((p) => !["point", "line", "circle", "arc"].includes(p.type)).length; return solve.apply(this, a); };
  Math.hypot = (...a) => { measured++; return hypot(...a); };
  try {
    for (const [name, start] of Object.entries({ squares: squares(50), stairs: stairs(200), "stairs with sizes": stairs(150, 3) })) {
      const locks = Object.keys(start.locks!).length, [x, y] = start.points.p3!; let s = start;
      assert.ok(locks >= 200, `${locks} locks`);
      for (let n = 1; n <= 4; n++) {
        numbers = measured = 0;
        const r = await solveSketch(s, { drag: { point: "p3", to: [x + 0.02 * n, y + 0.01 * n] } });
        assert.equal(r.status, "solved", r.message);
        s = r.sketch;
      }
      t.diagnostic(`${name}: ${numbers} numbers for the engine, ${measured} lengths and slopes`);
      assert.ok(numbers > 0 && numbers < 8_000, `${name}: ${numbers} numbers for the engine`);
      assert.ok(measured > 0 && measured < 1_000, `${name}: ${measured} lengths and slopes`);
    }
  } finally { engine.solve = solve; Math.hypot = hypot; }
});

test("E55: what is wrong beside the dragged square is still seen: a lock that repeats, one that says nothing, locks that fight, a square out of true", async () => {
  const drag = { drag: { point: "p3", to: [2.5, 2.25] as [number, number] } }, two = squares(2), far = (s: DrawnSketch) => [s.points.p5, s.points.p6, s.points.p7, s.points.p8];
  const clean = await solveSketch(two, drag), out = [[0, 0], [2.5, 0], [2.5, 2.25], [0, 2.25]];
  assert.deepEqual([clean.redundant, Object.values(clean.sketch.points)], [[], [...out, ...far(two)]]);
  const aside = T.line(two, [1.8435543570667505, 3.031866669654846], [3.085697991773486, 7.499205876141787]).sketch; // l9, p9 to p10: here a line's end is off its own line by rounding
  for (const [s, lock] of [[two, { parallel: ["l5", "l7"] }], [aside, { on: ["p9", "l9"] }]] as [DrawnSketch, SketchLock][]) {
    const r = await solveSketch(T.addLock(s, lock).sketch, drag);
    assert.deepEqual([r.redundant, r.sketch.points], [["k9"], { ...s.points, ...clean.sketch.points }], r.message);
  }
  const fight = await solveSketch(T.addLock(T.addLock(two, { size: "l5", value: 2 }).sketch, { size: "l7", value: 3 }).sketch, drag);
  assert.equal(fight.status, "fight", fight.message);
  const crooked = structuredClone(two); crooked.points.p7 = [5.25, 2.125];
  const put = await solveSketch(crooked, drag), [a, b, c, d] = far(put.sketch) as [number, number][];
  assert.deepEqual(Object.values(put.sketch.points).slice(0, 4), out);
  for (const off of [a![1] - b![1], b![0] - c![0], c![1] - d![1], d![0] - a![0]]) assert.ok(Math.abs(off) < 1e-9, `${JSON.stringify(far(put.sketch))}`);
});

// The engine calls a lock empty by the steepest lock beside it and by how many there are, so a piece asked alone can say less than the whole sketch.
test("E55: a drag says the same of locks that repeat as the whole sketch does, frame by frame: beside short lines, a line dragged short, and many locks", async () => {
  const z = 1 / 64, flat = Math.hypot(1, 1e-12);
  const beside = (points: DrawnSketch["points"], locks: DrawnSketch["locks"], long: number): DrawnSketch => ({
    ...T.newSketch("Flat", "top", [0, 0, 0]), points: { ...points, p3: [5, 0], p4: [5 + long, 0], p5: [5, z], p6: [5 + long, z] },
    items: { l1: { line: ["p1", "p2"] }, l2: { line: ["p3", "p4"] }, l3: { line: ["p5", "p6"] } }, locks: { ...locks, k9: { parallel: ["l2", "l3"] } } });
  const own = { p1: [1.2, 1.3], p2: [1.22, 1.316] } as DrawnSketch["points"], rise = { p1: [0, 0], p2: [1, 1e-12] } as DrawnSketch["points"];
  const onItself: DrawnSketch["locks"] = { k1: { on: ["p1", "l1"] } }, sized: DrawnSketch["locks"] = { k1: { size: "l1", value: flat }, k2: { across: ["p1", "p2"], value: 1 } };
  let many = squares(50); // 200 locks, then a line that rises 1e-12
  const l = T.line(many, [40, 0], [41, 1e-12]), [a, b] = (l.sketch.items[l.items[0]!] as { line: [string, string] }).line;
  many = T.addLock(T.addLock(l.sketch, { size: l.items[0]!, value: flat }).sketch, { across: [a, b], value: 1 }).sketch;
  const cases: [string, DrawnSketch, string, [number, number][], string[]][] = [
    ["a point on its own line, short lines beside it", beside(own, onItself, z), "p3", [[5.001, 0], [5.002, 0]], ["k1", "k1"]],
    ["a size that says what across says, short lines beside it", beside(rise, sized, z), "p3", [[5.001, 0], [5.002, 0]], ["k2", "k2"]],
    ["a line dragged short", beside(own, onItself, 2), "p4", [[6, 0], [5.1, 0], [5 + z, 0], [5 + 2 * z, 0]], ["", "", "k1", "k1"]],
    ["200 locks beside it", many, "p3", [[2.02, 2.01], [2.04, 2.02]], ["k202", "k202"]],
  ];
  for (const [name, start, point, way, want] of cases) {
    let s = start; const said: string[] = [], whole: string[] = [];
    for (const to of way) {
      whole.push((await solveSketch(s)).redundant.join());
      const r = await solveSketch(s, { drag: { point, to } });
      said.push(r.redundant.join()); s = r.sketch;
    }
    assert.deepEqual([said, whole], [want, want], name);
  }
});

// 50 ms means: on the computer where step 2.38 measured 16 ms a frame. Anywhere else it is 3 fixed works. The old way took over 50 of them.
test("E55: a corner of a sketch with 200 locks drags in under 50 ms a frame", async (t) => {
  const works = await frame(squares(50));
  t.diagnostic(`a frame is ${works.toFixed(2)} fixed works`);
  assert.ok(works < LIMIT, `a drag frame took ${works.toFixed(1)} fixed works`);
});

test("E55: so does one of 200 locks that all hang together, a staircase of 200 lines", async (t) => {
  const works = await frame(stairs(200));
  t.diagnostic(`a frame is ${works.toFixed(2)} fixed works`);
  assert.ok(works < LIMIT, `a drag frame took ${works.toFixed(1)} fixed works`);
});

test("E55: and so does an outline with every line sized, 200 locks in one piece (step 2.16a: it took 3.6 fixed works)", async (t) => {
  const works = await frame(stairs(100, 1));
  t.diagnostic(`a frame is ${works.toFixed(2)} fixed works`);
  assert.ok(works < LIMIT, `a drag frame took ${works.toFixed(1)} fixed works`);
});

/** Lines of 1 in up a stair, each level or plumb only as its length is its reach: locks that touch. */
function touching(lines: number, ...more: SketchLock[]): DrawnSketch {
  let s = T.newSketch("Stairs", "top", [0, 0, 0]), at: [number, number] = [0, 0];
  for (let i = 0; i < lines; i++) {
    const to: [number, number] = i % 2 ? [at[0], at[1] + 1] : [at[0] + 1, at[1]], r = T.line(s, i ? `p${i + 1}` : at, to), ends = [`p${i + 1}`, `p${i + 2}`] as [string, string];
    s = r.sketch;
    for (const k of [{ size: r.items[0]!, value: 1 }, i % 2 ? { up: ends, value: 1 } : { across: ends, value: 1 }, ...(i ? [] : more)] as SketchLock[]) s = T.addLock(s, k).sketch;
    at = to;
  }
  return s;
}

test("E55: and one of 200 locks that only touch, sliding with the hand or held by one fixed point", async (t) => {
  for (const [s, free] of [[touching(100), true], [touching(100, { fixed: "p1" }), false]] as const) {
    const works = await frame(s, free);
    t.diagnostic(`a frame is ${works.toFixed(2)} fixed works`);
    assert.ok(works < LIMIT, `a drag frame took ${works.toFixed(1)} fixed works, ${free ? "nothing" : "p1"} fixed`);
  }
});

test("E55: what is loose among 80 locks that only touch is known in under a second", async () => {
  for (const [s, dof] of [[touching(40), 2], [touching(40, { fixed: "p1" }), 0]] as const) {
    const from = process.cpuUsage(), r = await solveSketch(s), { user, system } = process.cpuUsage(from), ms = (user + system) / 1000;
    assert.equal(r.dof, dof, r.message);
    assert.ok(ms < 1000, `it took ${ms.toFixed(0)} ms`);
  }
});
