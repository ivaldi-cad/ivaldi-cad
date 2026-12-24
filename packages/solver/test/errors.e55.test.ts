// Step 2.18, row E55: a big sketch is slow to drag. 50 squares, 200 locks, one corner pulled.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sketchTools as T } from "@gerarden-cad/core";
import { solveSketch } from "../src/index.ts";

test("E55: a corner of a sketch with 200 locks drags in under 50 ms a frame", async () => {
  let s = T.newSketch("Big", "top", [0, 0, 0]);
  for (let i = 0; i < 50; i++) s = T.rectangle(s, [(i % 10) * 3, Math.floor(i / 10) * 3], [(i % 10) * 3 + 2, Math.floor(i / 10) * 3 + 2]).sketch;
  assert.equal(Object.keys(s.locks!).length, 200);
  await solveSketch(s); // the solver's own start is not what is timed
  const frames: number[] = [];
  for (const to of [2.1, 2.2, 2.3]) {
    const from = performance.now();
    const r = await solveSketch(s, { drag: { point: "p3", to: [to, to] } });
    frames.push(performance.now() - from);
    assert.equal(r.status, "solved", r.message);
  }
  const middle = frames.sort((a, b) => a - b)[1]!;
  assert.ok(middle < 50, `a drag frame took ${middle.toFixed(0)} ms`);
});
