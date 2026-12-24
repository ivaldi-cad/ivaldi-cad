// Row E57: no two things in the 3D file share a name (found in step 2.18, fixed in 2.39). Alike parts are numbered in the design's order.
import { test } from "node:test";
import assert from "node:assert/strict";
import { look, isSolid } from "@gerarden-cad/geom";
import { bedPlatform, buildDesign, SCHEMA } from "@gerarden-cad/core";
import { glb } from "../src/glb.ts";

test("E57: no two things in the house platform bed's 3D file share a name", () => {
  const { parts } = buildDesign({ schema: SCHEMA, customer: "Shop Stock", job: "Glb", item: "Bed", version: "v1", qty: 1, template: bedPlatform.ID, params: { size: "king", finish: "black-matte" }, overrides: [] });
  const out = glb(parts, "Bed");
  const json = JSON.parse(new TextDecoder().decode(out.subarray(20, 20 + new DataView(out.buffer, out.byteOffset).getUint32(12, true)))) as { nodes: { name: string; mesh?: number }[] };
  const names = json.nodes.filter((n) => n.mesh !== undefined).map((n) => n.name);
  assert.deepEqual(names.filter((n, i) => names.indexOf(n) !== i), [], "names used twice");
  const solids = parts.filter(isSolid);
  assert.equal(names.length, solids.length, "as many as the parts");
  // A person can tell alike ones apart: the part's own name, which one it is and of how many. A name of its own is left alone.
  solids.forEach((p, i) => {
    const plain = `${p.assembly} / ${p.name}`, alike = solids.filter((q) => `${q.assembly} / ${q.name}` === plain);
    assert.equal(names[i], alike.length > 1 ? `${plain} (${alike.indexOf(p) + 1} of ${alike.length})` : plain);
  });
  assert.deepEqual(glb(parts, "Bed"), out, "the same design gives the same file");
  const f = json as unknown as { nodes: { mesh: number }[]; meshes: { primitives: { material: number }[] }[]; materials: { name: string }[] };
  assert.deepEqual(solids.map((_, i) => f.materials[f.meshes[f.nodes[i]!.mesh]!.primitives[0]!.material]!.name), solids.map(look), "each part's finish");
});
