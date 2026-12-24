// Step 2.18, row E14: an outline turned about a centre line it just misses, or crosses, gives a sound solid or a refusal in words.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { getOC } from "replicad";
import { SCHEMA, sketchTools as T, walk, type Design, type DrawnSketch } from "@gerarden-cad/core";
import { initKernel, replayDrawn } from "../src/index.ts";

before(() => initKernel());

/** A sketch on the front turned all the way round its up axis, as the drawn list keeps it: the step's line, and the solid. */
function turned(sketch: DrawnSketch) {
  const design = { schema: SCHEMA, customer: "Shop Stock", job: "J", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [sketch, { kind: "revolve", name: "Ball", sketch: "S", axis: "y" }] } as unknown as Design;
  const { infos, drawn } = walk(design), part = replayDrawn(drawn).get("Ball");
  return { why: infos[1]!.why ?? part?.steps[0]!.message, body: part?.body ?? null };
}
const front = T.newSketch("S", "front", [0, 0, 0]);

test("E14: a half circle with its ends 0.0000001 in off the centre line gives one valid ball, or a refusal in words", () => {
  const off = 1e-7, h = Math.sqrt(1 - off * off);
  const { why, body } = turned({ ...front, points: { p1: [0, 0], p2: [off, -h], p3: [off, h] }, items: { l1: { line: ["p3", "p2"] }, a1: { arc: ["p1", "p2", "p3"] } } });
  if (!body) { assert.match(why!, /p2|p3/, "the refusal names the point"); return; }
  const check = new (getOC().BRepCheck_Analyzer)(body.wrapped);
  try { assert.ok(check.IsValid(), "the step says it is done, and the solid is not valid"); } finally { check.delete(); }
});

test("E14: an outline that crosses the centre line is refused in words", () => {
  const { why, body } = turned(T.rectangle(front, [-1, 0], [2, 1]).sketch);
  assert.equal(body, null);
  assert.doesNotMatch(why!, /\[object/, "a code word from the modeller is not a reason");
});
