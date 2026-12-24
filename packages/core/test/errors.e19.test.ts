// Step 2.18, row E19: alike parts are one line of the cut list with their count.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDesign, cutList, SCHEMA, type Design } from "@gerarden-cad/core";

test("E19: two alike brackets are listed as 2, and the one 1/8 in longer as 1", () => {
  const bracket = (name: string, x: number, w: number) => ({ kind: "plate", name, stock: "sheet 11ga", plane: "front", at: [x, 0, 0], w, h: 3, holes: [{ x: 1, y: 1.5, d: 0.5 }] });
  const drawn = [bracket("Bracket A", 0, 7.5), bracket("Bracket B", 10, 7.5), bracket("Bracket C", 20, 7.625)];
  const { parts } = buildDesign({ schema: SCHEMA, customer: "Shop Stock", job: "J", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn } as unknown as Design);
  assert.deepEqual(cutList(parts).laser.map((l) => [l.qty, l.sizeText]), [[2, "7-1/2 x 3"], [1, "7-5/8 x 3"]]);
});
