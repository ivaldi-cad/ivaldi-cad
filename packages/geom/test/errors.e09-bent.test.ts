// Step 3.1b, row E09: the house checks read the overall size of a bent part's folded shape.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDesign, intentOf, SCHEMA, type Design } from "@gerarden-cad/core";
import { runChecks } from "../src/index.ts";

/** A 10 x 6 plate drawn on the top with a 2 in lip on each side. */
function tray(way: "up" | "down"): Design {
  const drawn = [{ kind: "plate", name: "Tray", stock: "sheet 16ga", plane: "top", at: [0, 0, way === "up" ? 0.0598 : 2], w: 10, h: 6 },
    ...["bottom", "right", "top", "left"].map((edge) => ({ kind: "flange", name: `Lip ${edge}`, plate: "Tray", edge, height: 2, angle: 90, way }))];
  return { schema: SCHEMA, customer: "Shop Stock", job: "J", item: "Tray", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn } as unknown as Design;
}

test("E09: the overall size the checks give for a tray with 2 in lips is 10 x 6 x 2", () => {
  // The lips stand 2 in from the plate's far face, up from a base at 0, or down from a top at 2.
  for (const way of ["up", "down"] as const) {
    const d = tray(way), r83 = runChecks(buildDesign(d).parts, intentOf(d)).find((c) => c.rule === "R83")!;
    assert.equal(r83.measured, "base at z 0.000; overall 10 x 6 x 2 (X x Y x Z)", way);
    assert.equal(r83.state, "PASS", way);
  }
  // Drawn on the front instead, the front lip toward the viewer: 2 deep, 6 tall, and the base still reads a plain 0.
  const d = tray("up");
  Object.assign(d.drawn![0]!, { plane: "front", at: [0, 0, 0] });
  assert.equal(runChecks(buildDesign(d).parts, intentOf(d)).find((c) => c.rule === "R83")!.measured, "base at z 0.000; overall 10 x 2 x 6 (X x Y x Z)");
});

test("E09: a down lip hanging under z 0 fails R83 with the measured base, and passes once the plate is lifted clear", () => {
  // A 12 x 6 plate, a 2 in lip up in front, a 1 in lip down at 45 behind: that lip's inner corner hangs
  // (1 + t) sin 45 = 0.749392 under the plate's top face, and it leans out 0.707 past the 6 in.
  const r83 = (top: number) => {
    const drawn = [{ kind: "plate", name: "Tray", stock: "sheet 16ga", plane: "top", at: [0, 0, top], w: 12, h: 6 },
      { kind: "flange", name: "Front lip", plate: "Tray", edge: "bottom", height: 2, angle: 90, way: "up" },
      { kind: "flange", name: "Back lip", plate: "Tray", edge: "top", height: 1, angle: 45, way: "down" }];
    const d = { ...tray("up"), drawn } as unknown as Design;
    return runChecks(buildDesign(d).parts, intentOf(d)).find((c) => c.rule === "R83")!;
  };
  const low = r83(0.0598);
  assert.deepEqual([low.state, low.measured], ["FAIL", "base at z -0.690; overall 12 x 6-11/16 x 2-11/16 (X x Y x Z)"]);
  assert.equal(r83(0.749392).state, "PASS");
});
