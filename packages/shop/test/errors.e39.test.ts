// Step 2.38, row E39: an outline whose ends miss by next to nothing goes to the laser, and is built as a solid, truly closed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { initKernel, replayDrawn, volumeOf } from "@gerarden-cad/brep";
import { buildDesign, SCHEMA, sketchTools as T, type Design, type DrawnSketch } from "@gerarden-cad/core";
import { laserPack } from "@gerarden-cad/shop";
import { arcsOf, looseEnds } from "./dxf-read.ts";

/** A 6 x 4 plate with one corner rounded to 1 in; its lines miss the arc, and each other at the first corner, by `gap`. */
const outline = (gap: number): DrawnSketch => ({
  ...T.newSketch("Sketch 1", "front", [0, 0, 0]),
  points: { p1: [0, 0], p2: [6, 0], p3: [6, 3], p4: [5, 4], p5: [5, 3], p6: [0, 4], p7: [0, gap], p8: [6 + gap, 3], p9: [5, 4 + gap] },
  items: { l1: { line: ["p1", "p2"] }, l2: { line: ["p2", "p8"] }, a1: { arc: ["p5", "p3", "p4"] }, l3: { line: ["p9", "p6"] }, l4: { line: ["p6", "p7"] } },
});
const AREA = 24 - (1 - Math.PI / 4);
const files = (s: DrawnSketch) => {
  const { design, parts } = buildDesign({ schema: SCHEMA, customer: "Shop Stock", job: "Sketch", item: "Sketch", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [],
    drawn: [s, { kind: "plate", name: "Base", stock: "sheet 11ga", sketch: "Sketch 1" }] } as Design);
  return laserPack([{ design, parts }]).files;
};

test("E39: a plate whose outline misses by 0.0000001 in cuts from the same laser file as one drawn shut", () => {
  const [hair] = files(outline(0.0000001)), [shut] = files(outline(0));
  assert.equal(hair!.text, shut!.text);
  assert.deepEqual(looseEnds(hair!.text), []);
  assert.deepEqual([hair!.text.match(/^LINE$/gm)?.length, arcsOf(hair!.text).map((a) => a.r)], [4, [1]]);
});

test("E39: an extrude of that outline is one sound solid of its area times its depth", async () => {
  await initKernel();
  const part = replayDrawn([outline(0.0000001), { kind: "extrude", name: "Block", sketch: "Sketch 1", distance: 2 }]).get("Block")!;
  assert.equal(part.steps.at(-1)!.status, "ok", part.steps.at(-1)!.message);
  assert.ok(Math.abs(volumeOf(part.body!) - 2 * AREA) < 1e-5, `volume ${volumeOf(part.body!)}`);
});
