// Step 2.18, row E57: parts in the 3D file share a name or show the wrong finish. Read back from the GLB's own JSON. The house
// templates give alike parts one name in the file (44 of the 66 in the king picket bed): that failing test is on its own branch.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDesign, SCHEMA } from "@gerarden-cad/core";
import { glb } from "../src/glb.ts";

test("Part of E57: two alike drawn legs in two finishes and a walnut top are one named thing each in the 3D file, no two alike, each in its finish, as many as the parts (not house templates, which repeat names)", () => {
  const leg = (name: string, x: number, finish: string) => ({ kind: "member", name, stock: "tube 2x2 11ga", from: [x, 1, 0], to: [x, 1, 16], finish });
  const { parts } = buildDesign({ schema: SCHEMA, customer: "Shop Stock", job: "Glb", item: "Stool", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [
    leg("Leg 1", 1, "black-matte"), leg("Leg 2", 11, "gold-satin"),
    { kind: "plate", name: "Top", stock: "walnut 3/4", plane: "top", at: [0, 0, 16], w: 12, h: 8, grain: "lengthwise" },
  ] });
  const out = glb(parts, "Stool");
  const json = JSON.parse(new TextDecoder().decode(out.subarray(20, 20 + new DataView(out.buffer, out.byteOffset).getUint32(12, true)))) as {
    nodes: { name: string; mesh?: number }[]; meshes: { primitives: { material: number }[] }[]; materials: { name: string }[];
  };
  const things = json.nodes.filter((n) => n.mesh !== undefined);
  assert.equal(parts.length, 3);
  assert.equal(things.length, 3, "one for each part in the parts tree");
  assert.equal(new Set(things.map((n) => n.name)).size, 3, "no two alike");
  assert.deepEqual(things.map((n) => [n.name.split(" / ")[1], json.materials[json.meshes[n.mesh!]!.primitives[0]!.material]!.name]),
    [["Leg 1 16", "black-matte"], ["Leg 2 16", "gold-satin"], ["Top 12 x 8", "walnut"]]);
});
