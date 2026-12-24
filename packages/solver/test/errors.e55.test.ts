// Step 2.18, row E55: a big sketch is slow to drag. 50 squares, 200 locks, one corner pulled.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sketchTools as T, type DrawnSketch, type SketchLock } from "@gerarden-cad/core";
import { solveSketch } from "../src/index.ts";

/** The solver's own work for a frame of a drag, in ms: this program's processor time over 20 frames, each from where the last one left it, so another program on the same computer cannot fail it. */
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
  for (let n = 1; n <= 3; n++) await drag(n); // the solver's own start is not what is timed
  const from = process.cpuUsage();
  for (let n = 1; n <= FRAMES; n++) await drag(n);
  const { user, system } = process.cpuUsage(from);
  return (user + system) / 1000 / FRAMES;
}

test("E55: a corner of a sketch with 200 locks drags in under 50 ms a frame", async () => {
  let s = T.newSketch("Big", "top", [0, 0, 0]);
  for (let i = 0; i < 50; i++) s = T.rectangle(s, [(i % 10) * 3, Math.floor(i / 10) * 3], [(i % 10) * 3 + 2, Math.floor(i / 10) * 3 + 2]).sketch;
  const ms = await frame(s);
  assert.ok(ms < 50, `a drag frame took ${ms.toFixed(0)} ms`);
});

test("E55: so does one of 200 locks that all hang together, a staircase of 200 lines", async () => {
  let s = T.newSketch("Stairs", "top", [0, 0, 0]), at: [number, number] = [0, 0];
  for (let i = 0; i < 200; i++) {
    const to: [number, number] = i % 2 ? [at[0], at[1] + 1] : [at[0] + 1, at[1]], r = T.line(s, i ? `p${i + 1}` : at, to), id = r.items[0]!;
    s = T.addLock(r.sketch, i % 2 ? { vertical: id } : { horizontal: id }).sketch;
    at = to;
  }
  const ms = await frame(s);
  assert.ok(ms < 50, `a drag frame took ${ms.toFixed(0)} ms`);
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

test("E55: and one of 200 locks that only touch, sliding with the hand or held by one fixed point", async () => {
  for (const [s, free] of [[touching(100), true], [touching(100, { fixed: "p1" }), false]] as const) {
    const ms = await frame(s, free);
    assert.ok(ms < 50, `a drag frame took ${ms.toFixed(0)} ms, ${free ? "nothing" : "p1"} fixed`);
  }
});

test("E55: what is loose among 80 locks that only touch is known in under a second", async () => {
  for (const [s, dof] of [[touching(40), 2], [touching(40, { fixed: "p1" }), 0]] as const) {
    const from = process.cpuUsage(), r = await solveSketch(s), { user, system } = process.cpuUsage(from), ms = (user + system) / 1000;
    assert.equal(r.dof, dof, r.message);
    assert.ok(ms < 1000, `it took ${ms.toFixed(0)} ms`);
  }
});
