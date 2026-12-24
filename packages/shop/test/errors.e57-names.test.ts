// Step 2.18, row E57: no two things in the 3D file share a name. FAILS at main: parts alike in size share one node name,
// "assembly / name" (packages/shop/src/glb.ts), in every house design: 44 of the 66 things in the king picket bed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bedPlatform, buildDesign, SCHEMA } from "@gerarden-cad/core";
import { glb } from "../src/glb.ts";

test("E57: no two things in the house platform bed's 3D file share a name", () => {
  const { parts } = buildDesign({ schema: SCHEMA, customer: "Shop Stock", job: "Glb", item: "Bed", version: "v1", qty: 1, template: bedPlatform.ID, params: { size: "king", finish: "black-matte" }, overrides: [] });
  const out = glb(parts, "Bed");
  const json = JSON.parse(new TextDecoder().decode(out.subarray(20, 20 + new DataView(out.buffer, out.byteOffset).getUint32(12, true)))) as { nodes: { name: string; mesh?: number }[] };
  const names = json.nodes.filter((n) => n.mesh !== undefined).map((n) => n.name);
  assert.deepEqual(names.filter((n, i) => names.indexOf(n) !== i), [], "names used twice");
});
