// Step 2.18, row E55: a big sketch is slow to drag. 50 squares, 200 locks, one corner pulled.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sketchTools as T, type DrawnSketch, type SketchLock } from "@gerarden-cad/core";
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

// 50 ms means: on the computer where step 2.38 measured 16 ms a frame. Anywhere else it is 3 fixed works. The old way took over 50 of them.
test("E55: a corner of a sketch with 200 locks drags in under 50 ms a frame", async (t) => {
  let s = T.newSketch("Big", "top", [0, 0, 0]);
  for (let i = 0; i < 50; i++) s = T.rectangle(s, [(i % 10) * 3, Math.floor(i / 10) * 3], [(i % 10) * 3 + 2, Math.floor(i / 10) * 3 + 2]).sketch;
  const works = await frame(s);
  t.diagnostic(`a frame is ${works.toFixed(2)} fixed works`);
  assert.ok(works < LIMIT, `a drag frame took ${works.toFixed(1)} fixed works`);
});

test("E55: so does one of 200 locks that all hang together, a staircase of 200 lines", async (t) => {
  let s = T.newSketch("Stairs", "top", [0, 0, 0]), at: [number, number] = [0, 0];
  for (let i = 0; i < 200; i++) {
    const to: [number, number] = i % 2 ? [at[0], at[1] + 1] : [at[0] + 1, at[1]], r = T.line(s, i ? `p${i + 1}` : at, to), id = r.items[0]!;
    s = T.addLock(r.sketch, i % 2 ? { vertical: id } : { horizontal: id }).sketch;
    at = to;
  }
  const works = await frame(s);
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
