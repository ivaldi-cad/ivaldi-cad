// Step 2.18, found beside row E16: renaming a named size must reach every formula that uses it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { SCHEMA, type Design } from "../src/design.ts";
import { renameSize, resolveSizes } from "../src/sizes.ts";

const design = (o: object) => ({ schema: SCHEMA, customer: "Shop Stock", job: "J", item: "I", version: "v1", qty: 1, overrides: [], sizes: [{ name: "span", value: 60 }], ...o }) as unknown as Design;

test("E16: a renamed size still reaches a template setting that uses it", () => {
  const before = design({ template: "table-conference@1", params: { L: "span + 12", kind: "queen" } });
  assert.equal(resolveSizes(before).design.params.L, 72);
  assert.equal(resolveSizes(renameSize(before, "span", "reach")).design.params.L, 72);
});

test("E16: a renamed size still reaches a flange that is switched off, for when it is switched on again", () => {
  const drawn = (off: boolean) => [{ kind: "plate", name: "Tray", stock: "sheet 11ga", plane: "front", at: [0, 0, 0], w: 10, h: 6 },
    { kind: "flange", name: "Lip", plate: "Tray", edge: "bottom", height: "span / 30", angle: 90, way: "up", ...(off ? { off } : {}) }];
  const after = renameSize(design({ template: "blank@1", params: {}, drawn: drawn(true) }), "span", "reach");
  const lip = after.drawn![1] as unknown as { height: string };
  assert.equal(lip.height, "reach / 30");
});
