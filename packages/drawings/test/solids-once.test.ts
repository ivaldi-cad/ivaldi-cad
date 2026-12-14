// One shop run makes a design's exact solids once (architecture review 13 Dec 2026, weak spot 4): the STEP, the shop
// drawing set and the customer approval set drew from three separate makings of the same solids.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { buildDesign } from "@gerarden-cad/core";
import { exportsOf } from "@gerarden-cad/shop";
import { initKernel, solids, solidsMade } from "@gerarden-cad/brep";
import { approvalSet, shopDrawingSet } from "@gerarden-cad/drawings";

const KING = path.resolve(import.meta.dirname, "../../../goldens/beds/codey-king-v1r2.design.json");
// A small solid-grey PNG in place of the renderer's cover (the cover test covers that).
const COVER = new Uint8Array(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64"));

test("the STEP, the shop drawing set and the approval set of one design make its solids once between them", { timeout: 240000 }, async () => {
  const design = JSON.parse(fs.readFileSync(KING, "utf8"));
  await initKernel();
  const n = solids(buildDesign({ ...design, params: { ...design.params, foot_h: 26 } }).parts).length; // a design of the same size, to know how many
  const before = solidsMade();
  await exportsOf(design);
  const first = solidsMade() - before;
  assert.equal(first, n, "the first output makes the design's solids");
  const dwg = { drawn: "Test", date: "12/13/2026", cover: COVER };
  await shopDrawingSet(design, dwg);
  await approvalSet(design, dwg);
  assert.equal(solidsMade() - before, first, "the shop drawing set and the approval set make none of their own");
});
