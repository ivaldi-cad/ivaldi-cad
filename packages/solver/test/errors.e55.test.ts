// Step 2.18, row E55: a big sketch is slow to drag. 50 squares, 200 locks, one corner pulled.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sketchTools as T, type DrawnSketch } from "@gerarden-cad/core";
import { solveSketch } from "../src/index.ts";

/** The solver's own work for a frame of a drag, in ms: this program's processor time over 20 frames, so another program on the same computer cannot fail it. */
async function frame(s: DrawnSketch): Promise<number> {
  assert.equal(Object.keys(s.locks!).length, 200);
  const FRAMES = 20, drag = async (n: number) => {
    const [x, y] = s.points.p3!, r = await solveSketch(s, { drag: { point: "p3", to: [x + 0.02 * n, y + 0.01 * n] } });
    assert.equal(r.status, "solved", r.message);
    assert.ok(r.loose.includes("p3"));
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
