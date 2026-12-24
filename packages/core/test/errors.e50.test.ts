// Step 2.18, row E50: a part that needs a bend row the table lacks is refused by name. FAILS at main: the refusal names the
// thickness but not the part or the flange step, so "ivaldi check" does not say which part (packages/core/src/flange-part.ts,
// bend.ts bendRow). On the screen the step is marked broken. No flat is made from a number of the program's own.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDesign, checkDesign, Refusal, SCHEMA } from "../src/index.ts";

test("E50: a bent part on a thickness the bend table lacks is refused naming the part", () => {
  const design = { schema: SCHEMA, customer: "Shop Stock", job: "Bend", item: "Lid", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [
    { kind: "plate", name: "Lid", stock: "plate 1/4", plane: "front", at: [0, 0, 0], w: 12, h: 6 },
    { kind: "flange", name: "Lip", plate: "Lid", edge: "bottom", height: 1.5, angle: 90, way: "up" },
  ] };
  for (const make of [() => checkDesign(design), () => buildDesign(design as never)]) {
    assert.throws(make, (e: unknown) => e instanceof Refusal && /no row for steel 0\.25/.test(e.message) && /Lid|Lip/.test(e.message));
  }
});
