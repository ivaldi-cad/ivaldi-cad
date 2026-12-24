// Step 2.18, row E12: the weight on screen, by command and on the cut list is one figure.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDesign, cutList, SCHEMA, sketchTools as T, type Design } from "@gerarden-cad/core";
import { solidsOf } from "../src/solids.ts";

test("E12: a 4 x 3 x 2 in steel block weighs 6.81 lb in the 3D view and in the design's own total", async () => {
  const design = { schema: SCHEMA, customer: "Shop Stock", job: "J", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [],
    drawn: [T.rectangle(T.newSketch("S", "top", [0, 0, 0]), [0, 0], [4, 3]).sketch, { kind: "extrude", name: "Block", sketch: "S", distance: 2 }] } as unknown as Design;
  const [block] = (await solidsOf({ design })).solids;
  assert.ok(Math.abs(block!.volume - 24) < 1e-6 && Math.abs(block!.weightLb! - 6.81) < 0.005);
  const total = cutList(buildDesign(design).parts).weightLb; // what the top bar, the cut list and the command all show
  assert.ok(Math.abs(total - block!.weightLb!) < 0.005, `the 3D view says ${block!.weightLb!.toFixed(2)} lb, and the design's total says ${total.toFixed(2)} lb`);
});
