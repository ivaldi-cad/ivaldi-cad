// Step 2.18, row E39: ends that miss by next to nothing are a closed outline.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loopArea, profileOf, sketchTools as T } from "@gerarden-cad/core";

test("E39: an outline whose ends miss by 0.0000001 in is still a closed area of 4 x 2 = 8", () => {
  let s = T.line(T.newSketch("Sketch 1", "front", [0, 0, 0]), [0, 0], [4, 0]).sketch;
  s = T.line(s, "p2", [4, 2]).sketch;
  s = T.line(s, "p3", [0, 2]).sketch;
  s = T.line(s, "p4", [0, 0.0000001]).sketch;
  assert.ok(Math.abs(loopArea(profileOf(s).outline.outer) - 8) < 1e-5);
});
