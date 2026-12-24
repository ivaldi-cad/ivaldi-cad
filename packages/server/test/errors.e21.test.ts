// Step 2.18, row E21: when an early sketch moves, a later step follows it or says what it lost. It never lands elsewhere without a word.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDesign, SCHEMA, sketchTools as T, worldBox, type Design, type SheetPart } from "@gerarden-cad/core";
import { solidsOf } from "../src/solids.ts";

/** A 6 x 4 block pushed 1 in, a 1/2 hole 1 in from its left and front edges, and a plate on its top face; the block's sketch starts at x. */
async function moved(x: number) {
  const circle = T.circle(T.newSketch("C1", "top", [0, 0, 0]), [1, 1], [1.25, 1]).sketch;
  const drawn = [T.rectangle(T.newSketch("S1", "top", [x, 0, 0]), [0, 0], [6, 4]).sketch,
    { kind: "extrude", name: "Block", sketch: "S1", distance: 1, way: "toward" },
    circle, { kind: "hole", name: "Hole", sketch: "C1", into: "Block", depth: "through" },
    { kind: "plate", name: "Plate", stock: "sheet 11ga", plane: "top", at: [0, 0, 1], w: 2, h: 2, toward: true }];
  const design = { schema: SCHEMA, customer: "Shop Stock", job: "J", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn } as unknown as Design;
  const built = buildDesign(design), block = (await solidsOf({ design })).solids[0]!;
  const words = [...built.notes, ...block.steps.map((s) => s.message ?? "")].join(" ");
  return { block, words, plateLeft: worldBox(built.parts[0] as SheetPart)[0] };
}

test("E21: a block moved 1/2 in under its hole: the hole stays 1 in from the edge, or the step says it lost the edge", async () => {
  const { block, words } = await moved(0.5);
  // The hole's wall is the only surface left of the middle and inside the outline: its leftmost point is the edge distance less 1/4.
  const p = block.mesh.positions;
  let wall = Infinity;
  for (let i = 0; i < p.length; i += 3) if (p[i + 1]! > 0.5 && p[i + 1]! < 1.5) wall = Math.min(wall, p[i]! > 0.5 + 1e-6 ? p[i]! : Infinity);
  const edge = wall + 0.25 - 0.5;
  assert.ok(Math.abs(edge - 1) < 0.01 || /Hole|circle/.test(words), `the hole is now ${edge.toFixed(3)} in from the edge, and nothing says so`);
});

test("E21: a block moved 2 in under the plate on its top face: the plate goes with it, or something says it lost the face", async () => {
  const { plateLeft, words } = await moved(2);
  assert.ok(Math.abs(plateLeft - 2) < 1e-6 || /Plate/.test(words), `the block now starts at 2 in and the plate still at ${plateLeft}, off its corner, and nothing says so`);
});
