// Step 2.18, row E40: a notch 0.0000001 in wide never reaches the laser.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDesign, Refusal, SCHEMA, type Design } from "@gerarden-cad/core";

import { laserPack } from "@gerarden-cad/shop";

const design = (o: object) => ({ schema: SCHEMA, customer: "Shop Stock", job: "J", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], ...o }) as unknown as Design;

test("E40: a notch 0.0000001 in wide or deep is refused by name, as a hole or a slot that small is, and is not cut by the laser", () => {
  for (const tiny of [{ w: 1e-7, depth: 0.5 }, { w: 1, depth: 1e-7 }]) {
    const d = design({ drawn: [{ kind: "plate", name: "Top", stock: "plate 1/4", plane: "front", at: [0, 0, 0], w: 12, h: 8, notches: [{ edge: "top", at: 6, ...tiny }] }] });
    assert.throws(() => { const b = buildDesign(d); laserPack([{ design: b.design, parts: b.parts }]); }, (e: Error) => e instanceof Refusal && /Top.*notch/.test(e.message), `a notch ${tiny.w} wide and ${tiny.depth} deep is in the laser file`);
  }
});
