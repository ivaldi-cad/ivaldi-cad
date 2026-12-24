// Step 2.18, row E61: size text on top of a line. The position sizes of a row of six holes stack below the plate, off the
// drawing area: a line runs through the notes, and the plate's name sits on the title block's edge.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { DrawnPlate } from "@gerarden-cad/core";
import { plateSheet } from "../src/plates.ts";
import { VIEW_AREA } from "../src/beds.ts";
import { DIM } from "../src/dims.ts";

test("E61: the sizes of a plate with six 1/4 holes 3/8 apart stay in the drawing area, clear of the notes and the title block", () => {
  const plate = { kind: "plate", name: "Plate", stock: "sheet 11ga", plane: "top", at: [0, 0, 0.1196], w: 12, h: 4,
    holes: Array.from({ length: 6 }, (_, i) => ({ x: 1 + 0.375 * i, y: 2, d: 0.25 })), notches: [{ edge: "bottom", at: 9, w: 0.0625, depth: 0.0625 }] } as unknown as DrawnPlate;
  const sheet = plateSheet([plate]);
  // The area under the views is the title block's height: the notes are on its left, the block on its right.
  const lowest = Math.min(...sheet.dims!.map((d) => (d.axis === "h" ? d.at - DIM.size : Infinity)), ...sheet.labels!.map((l) => l.at[1] - DIM.size));
  assert.ok(lowest >= VIEW_AREA.y0, `the sizes and name reach down to ${lowest.toFixed(0)} pt; the drawing area ends at ${VIEW_AREA.y0}`);
});
