// Step 2.18, row E39: an open outline is said to be open, where it is.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loopArea, profileOf, Refusal, sketchTools as T } from "@gerarden-cad/core";

test("Part of E39: an outline whose ends miss by 0.01 in is refused naming the line and the point, and joined it is an area of 4 x 2 = 8 (no gap drawn on the screen; crossing shapes are refused, not picked; no offset or text yet)", () => {
  let s = T.line(T.newSketch("Sketch 1", "front", [0, 0, 0]), [0, 0], [4, 0]).sketch;
  s = T.line(s, "p2", [4, 2]).sketch;
  s = T.line(s, "p3", [0, 2]).sketch;
  s = T.line(s, "p4", [0, 0.01]).sketch;
  assert.throws(() => profileOf(s), (e: unknown) => e instanceof Refusal
    && (e as Error).message === '"Sketch 1": line l1 ends at p1 and goes nowhere; join it to another line or make it construction.');
  s.items.l4 = { line: ["p4", "p1"] };
  delete s.points.p5;
  assert.equal(loopArea(profileOf(s).outline.outer), 8);
});
