// Step 2.18, row E09: the overall size of a leaned tube with 45 degree ends, against every point of the part.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDesign, SCHEMA, worldBox, type Design, type LinearPart } from "@gerarden-cad/core";
import { mesh, meshBox } from "../src/index.ts";

test("E09: a tube leaned 45 degrees with its ends cut plumb is as long as its furthest points, not longer", () => {
  // A brace up at 45 degrees with both ends cut plumb, as against two posts. The mesh is the part itself.
  // The part runs from 0.3536 to 9.6464 in; the overall size says 0.7071 in more at each end, 1.4142 in too long.
  const drawn = [{ kind: "member", name: "Brace", stock: "tube 1x1 16ga", from: [0, 0, 0], to: [10, 0, 10], ends: ["45 long bottom", "45 long top"] }];
  const { parts } = buildDesign({ schema: SCHEMA, customer: "Shop Stock", job: "J", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn } as unknown as Design);
  const brace = parts[0] as LinearPart, said = worldBox(brace), real = meshBox(mesh(brace));
  for (let k = 0; k < 6; k++) assert.ok(Math.abs(said[k]! - real[k]!) <= 0.001, `side ${"XXYYZZ"[k]}: the overall size says ${said[k]!.toFixed(4)}, and the part ends at ${real[k]!.toFixed(4)}`);
});
