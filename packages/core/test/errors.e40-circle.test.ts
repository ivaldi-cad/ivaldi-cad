// Step 2.18, row E40: a circle 100000 in across never reaches the modeller.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkDesign, Refusal, SCHEMA, sketchTools as T, type Design } from "@gerarden-cad/core";

const design = (o: object) => ({ schema: SCHEMA, customer: "Shop Stock", job: "J", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], ...o }) as unknown as Design;

test("E40: a hole 100000 in across is refused in words that name the circle and the range", () => {
  const circle = T.circle(T.newSketch("C", "top", [0, 0, 0]), [1, 1], [50001, 1]).sketch;
  const drawn = [T.rectangle(T.newSketch("S", "top", [0, 0, 0]), [0, 0], [4, 3]).sketch, { kind: "extrude", name: "Block", sketch: "S", distance: 2 }, circle, { kind: "hole", name: "Hole", sketch: "C", into: "Block", depth: 1 }];
  assert.throws(() => checkDesign(design({ drawn })), (e: Error) => e instanceof Refusal && /circle|o1/.test(e.message), "the hole is taken, and shaves 1 in off the whole 4 x 3 x 2 block");
});

test("E40: a circle 1000 in across is taken, and 1/16 over is refused with the limit named", () => {
  const sketch = (across: number) => checkDesign(design({ drawn: [T.circle(T.newSketch("C", "top", [0, 0, 0]), [0, 0], [across / 2, 0]).sketch] }));
  sketch(1000);
  assert.throws(() => sketch(1000.0625), /circle o1 is more than 1000 across/);
});
