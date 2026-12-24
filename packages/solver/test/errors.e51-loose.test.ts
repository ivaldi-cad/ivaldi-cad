// Step 2.18, row E51: what was loosened is shown as loose. A point that can move only as another turns round a corner
// is not named.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sketchTools as T, type DrawnSketch, type SketchLock } from "@gerarden-cad/core";
import { solveSketch } from "../src/index.ts";

test("E51: with the right side's plumb lock taken off an 8 x 4 outline, both corners that can now move are shown loose", async () => {
  let s = T.rectangle(T.newSketch("Outline", "top", [0, 0, 0]), [0, 0], [8, 4]).sketch;
  for (const k of [{ fixed: "p1" }, { size: "l1", value: 8 }, { size: "l2", value: 4 }]) s = T.addLock(s, k).sketch;
  s = T.removeLock(s, "k2"); // l2 is plumb
  const pulled = await solveSketch(s, { drag: { point: "p3", to: [9, 4] } });
  assert.equal(pulled.status, "solved", pulled.message);
  assert.ok(pulled.sketch.points.p4![1] < 3.9, `the drag moves p4 too: ${pulled.sketch.points.p4}`); // to sqrt(15) = 3.87
  assert.deepEqual((await solveSketch(s)).loose, ["p3", "p4"]);
});

/** A sketch in a few words: its points, its items and its locks. */
const sketch = (points: DrawnSketch["points"], items: DrawnSketch["items"], ...locks: SketchLock[]): DrawnSketch =>
  ({ kind: "sketch", name: "S", plane: "top", at: [0, 0, 0], points, items, locks: Object.fromEntries(locks.map((k, i) => [`k${i + 1}`, k])) });
const looseIn = async (s: DrawnSketch) => { const r = await solveSketch(s); assert.equal(r.status, "solved", r.message); assert.equal(r.dof === 0, r.loose.length === 0, r.message); return r.loose; };

test("E51: a point held by its mirror image is not loose, and both are when neither is held", async () => {
  const s = (...more: SketchLock[]) => sketch({ p1: [0, 0], p2: [0, 4], p3: [-2, 1], p4: [2, 1] }, { l1: { line: ["p1", "p2"] } }, { fixed: "p1" }, { fixed: "p2" }, { symmetric: ["p3", "p4", "l1"] }, ...more);
  assert.deepEqual(await looseIn(s({ fixed: "p3" })), []);
  assert.deepEqual(await looseIn(s()), ["p3", "p4"]);
});

test("E51: locks that say the same thing twice neither hold nor free a corner", async () => {
  let s = T.rectangle(T.newSketch("Outline", "top", [0, 0, 0]), [0, 0], [8, 4]).sketch;
  for (const k of [{ fixed: "p1" }, { size: "l1", value: 8 }, { size: "l3", value: 8 }, { equal: ["l1", "l3"] }, { parallel: ["l1", "l3"] }] as SketchLock[]) s = T.addLock(s, k).sketch;
  assert.deepEqual(await looseIn(s), ["p3", "p4"]);
  assert.deepEqual(await looseIn(T.addLock(s, { distance: ["p1", "p3"], value: Math.hypot(8, 4) }).sketch), []);
});

test("E51: a circle touching a line slides along it, and is named when its size is free", async () => {
  // It touches at p4, on them both and straight below the centre.
  const s = (...more: SketchLock[]) => sketch({ p1: [0, 0], p2: [8, 0], p3: [4, 1], p4: [4, 0] }, { l1: { line: ["p1", "p2"] }, o1: { circle: "p3", d: 2 } },
    { fixed: "p1" }, { fixed: "p2" }, { on: ["p4", "l1"] }, { on: ["p4", "o1"] }, { across: ["p3", "p4"], value: 0 }, ...more);
  assert.deepEqual(await looseIn(s()), ["p3", "p4", "o1"]);
  assert.deepEqual(await looseIn(s({ size: "o1", value: 2 })), ["p3", "p4"]);
  assert.deepEqual(await looseIn(s({ size: "o1", value: 2 }, { distance: ["p3", "l1"], value: 1 })), ["p3", "p4"]);
  assert.deepEqual(await looseIn(s({ size: "o1", value: 2 }, { across: ["p1", "p3"], value: 4 })), []);
});

test("E51: a point where a line just touches a circle is held, though each lock alone lets it slide that way", async () => {
  const s = (y: number) => sketch({ p1: [0, 0], p2: [-4, y], p3: [4, y], p4: [0.3, 1.9] }, { l1: { line: ["p2", "p3"] }, o1: { circle: "p1", d: 4 } },
    { fixed: "p1" }, { fixed: "p2" }, { fixed: "p3" }, { size: "o1", value: 4 }, { on: ["p4", "o1"] }, { on: ["p4", "l1"] });
  assert.deepEqual(await looseIn(s(2)), []);
  assert.deepEqual(await looseIn(s(1.5)), []);
});

test("E51: a chain pulled straight is held between its ends, and swings with an end that is free", async () => {
  const s = (...more: SketchLock[]) => sketch({ p1: [0, 0], p2: [4, 0.2], p3: [8, 0] }, { l1: { line: ["p1", "p2"] }, l2: { line: ["p2", "p3"] } }, { fixed: "p1" }, { size: "l1", value: 4 }, { size: "l2", value: 4 }, ...more);
  assert.deepEqual(await looseIn(s({ fixed: "p3" })), []);
  assert.deepEqual(await looseIn(s({ distance: ["p1", "p3"], value: 8 })), ["p2", "p3"]);
});

test("E51: links folded flat that can part two ways are loose", async () => {
  assert.deepEqual(await looseIn(sketch({ p1: [0, 0], p2: [4, 0], p3: [3, 0], p4: [7, 0] }, { l1: { line: ["p1", "p3"] }, l2: { line: ["p3", "p4"] }, l3: { line: ["p4", "p2"] } },
    { fixed: "p1" }, { fixed: "p2" }, { size: "l1", value: 3 }, { size: "l2", value: 4 }, { size: "l3", value: 3 })), ["p3", "p4"]);
});
