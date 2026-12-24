// Step 2.18, row E51: what was loosened is shown as loose. A point that can move only as another turns round a corner
// is not named.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sketchTools as T } from "@gerarden-cad/core";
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
