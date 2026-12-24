// Step 2.18, row E51: taking off a lock breaks the sketch. An 8 x 4 plate outline with a 4 x 1 slot, fully held by 15 locks;
// each lock is taken off in turn and the corner p3 dragged half an inch out each way.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sketchTools as T, type DrawnSketch } from "@gerarden-cad/core";
import { solveSketch } from "../src/index.ts";

const outline = () => {
  let s = T.rectangle(T.newSketch("Outline", "top", [0, 0, 0]), [0, 0], [8, 4]).sketch; // k1 to k4, level and plumb
  s = T.slot(s, [2, 2], [6, 2], 1).sketch; // k5 to k8 tangent, k9 equal arcs
  for (const k of [{ fixed: "p1" }, { size: "l1", value: 8 }, { size: "l2", value: 4 }, { fixed: "p5" }, { fixed: "p6" }, { size: "a1", value: 0.5 }]) s = T.addLock(s, k).sketch;
  return s;
};

// The points each lock holds still, by hand. A point in brackets can move too, but only as a curve turns, so it may be named or not.
const FREED: Record<string, [string, string?]> = {
  k1: ["p2 p3 p4"], k2: ["p3", "p4"], k3: ["p4"], k4: ["p4"], k5: ["p8", "p7"], k6: ["p9", "p10"], k7: ["p10", "p9"], k8: ["p7", "p8"], k9: ["p7 p8 p9 p10"],
  k10: ["p1 p2 p3 p4"], k11: ["p2 p3"], k12: ["p3 p4"], k13: ["p5 p7 p8 p9 p10"], k14: ["p6 p7 p8 p9 p10"], k15: ["p7 p8 p9 p10"],
};
// Where the drag leaves the corners, for the locks that let p3 go that way.
const DRAGGED: Record<string, Record<string, [number, number]>> = {
  k10: { p1: [0.5, 0.5], p3: [8.5, 4.5] },
  k11: { p2: [8.5, 0], p3: [8.5, 4], p4: [0, 4] },
  k12: { p2: [8, 0], p3: [8, 4.5], p4: [0, 4.5] },
};

test("Part of E51: with each of the 15 locks of a slotted plate outline taken off in turn, it still solves, the freed points are shown loose, and a dragged corner goes where the other locks let it (the program cannot yet trim, extend, break or delete a line)", async () => {
  const s = outline();
  const held = await solveSketch(s);
  assert.deepEqual([held.status, held.loose, Object.keys(s.locks!)], ["solved", [], Object.keys(FREED)]);
  const at = (of: DrawnSketch, want: Record<string, [number, number]>, what: string) => {
    for (const [id, p] of Object.entries(want)) for (const k of [0, 1] as const) assert.ok(Math.abs(of.points[id]![k] - p[k]) <= 1e-6, `${what}: ${id} is at ${of.points[id]}, not ${p}`);
  };
  for (const [lock, [sure, may]] of Object.entries(FREED)) {
    const loosened = T.removeLock(s, lock);
    const free = await solveSketch(loosened);
    assert.equal(free.status, "solved", `${lock}: ${free.message}`);
    assert.deepEqual(free.loose.filter((p) => p !== may).sort(), sure.split(" ").sort(), `${lock} taken off`);
    const pulled = await solveSketch(loosened, { drag: { point: "p3", to: [8.5, 4.5] } });
    assert.equal(pulled.status, "solved", `${lock}, dragged: ${pulled.message}`);
    assert.deepEqual(Object.keys(pulled.sketch.points), Object.keys(s.points), lock);
    // What the other locks still hold does not go with the drag.
    at(pulled.sketch, Object.fromEntries(Object.entries(free.sketch.points).filter(([id]) => !sure.split(" ").includes(id) && id !== may)) as Record<string, [number, number]>, `${lock}: a held point moved`);
    const again = await solveSketch(pulled.sketch);
    assert.equal(again.status, "solved", `${lock}, after the drag: ${again.message}`);
    at(again.sketch, pulled.sketch.points as Record<string, [number, number]>, `${lock}: the locks left do not hold after the drag`);
    if (DRAGGED[lock]) at(pulled.sketch, DRAGGED[lock], lock);
  }
});
