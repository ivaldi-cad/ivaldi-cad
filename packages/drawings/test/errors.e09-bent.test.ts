// Step 3.1b, row E09: the outside sizes a customer reads on a drawing count the bends.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDesign, placement, SCHEMA, type Design, type SheetPart } from "@gerarden-cad/core";
import { scratchNotes } from "../src/approval.ts";

test("E09: the outside sizes on a drawing of a tray with 2 in lips are 10 x 6 x 2", () => {
  // The lips stand 2 in from the plate's far face; at 90 degrees their outside faces are on the 10 x 6 outside edges.
  for (const way of ["up", "down"]) {
    const drawn = [{ kind: "plate", name: "Tray", stock: "sheet 16ga", plane: "top", at: [0, 0, way === "up" ? 0.0598 : 2], w: 10, h: 6 },
      ...["bottom", "right", "top", "left"].map((edge) => ({ kind: "flange", name: `Lip ${edge}`, plate: "Tray", edge, height: 2, angle: 90, way }))];
    const d = { schema: SCHEMA, customer: "Shop Stock", job: "J", item: "Tray", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn } as unknown as Design;
    assert.equal(scratchNotes(d, buildDesign(d).parts).spec[0], `Overall 10" W x 6" D x 2" H.`, way);
  }
});

test("E09: the outside sizes on a drawing of the same tray leaned 30 degrees back", () => {
  // Lips up, turned about X: depth from the back lip end (-2 sin 30 = -1) to the far bend's arc (6 cos 30 - 0.1196 x 0.366 =
  // 5.152), so 6.152; height from the near arc (0.1196 x 0.366 = 0.044) to the far lip end (6 sin 30 + 2 cos 30 = 4.732), so 4.688.
  const drawn = [{ kind: "plate", name: "Tray", stock: "sheet 16ga", plane: "top", at: [0, 0, 0.0598], w: 10, h: 6 },
    ...["bottom", "right", "top", "left"].map((edge) => ({ kind: "flange", name: `Lip ${edge}`, plate: "Tray", edge, height: 2, angle: 90, way: "up" }))];
  const d = { schema: SCHEMA, customer: "Shop Stock", job: "J", item: "Tray", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn } as unknown as Design;
  const tray = buildDesign(d).parts[0] as SheetPart;
  const leaned = { ...tray, place: placement(tray.place.o, [1, 0, 0], [0, Math.cos(Math.PI / 6), Math.sin(Math.PI / 6)]) };
  assert.equal(scratchNotes(d, [leaned]).spec[0], `Overall 10" W x 6-1/8 [6.1524]" D x 4-11/16 [4.6883]" H.`);
});
