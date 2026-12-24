// Step 2.18, row E40: a push or a turn of 0.0000001 never reaches the modeller.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkDesign, Refusal, SCHEMA, sketchTools as T, type Design } from "@gerarden-cad/core";

const design = (o: object) => ({ schema: SCHEMA, customer: "Shop Stock", job: "J", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], ...o }) as unknown as Design;

const outline = T.rectangle(T.newSketch("S", "front", [0, 0, 0]), [1, 0], [2, 1]).sketch;
for (const [what, step] of [["a push of 0.0000001 in", { kind: "extrude", name: "Block", sketch: "S", distance: 1e-7 }], ["a turn of 0.0000001 degrees", { kind: "revolve", name: "Block", sketch: "S", axis: "y", angle: 1e-7 }]] as const) {
  test(`E40: ${what} is refused in words that name the step and the range`, () => {
    assert.throws(() => checkDesign(design({ drawn: [outline, step] })), (e: Error) => e instanceof Refusal && /Block/.test(e.message), `${what} is taken, and makes a solid too thin to be a part`);
  });
}
