// Row E57: no two things in the 3D file share a name (found in step 2.18, fixed in 2.39). Alike parts are numbered in the design's order.
import { test } from "node:test";
import assert from "node:assert/strict";
import { look, isSolid } from "@gerarden-cad/geom";
import { bedPlatform, buildDesign, cutList, SCHEMA } from "@gerarden-cad/core";
import { glb } from "../src/glb.ts";
import { laserPack } from "../src/laser.ts";
import { sawList, sawListCSV } from "../src/lists.ts";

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

const drawn = (list: object[]) => buildDesign({ schema: SCHEMA, customer: "Shop Stock", job: "Glb", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: list });
const plate = (name: string, i: number, holes: [number, number][] = []) => ({ kind: "plate", name, stock: "sheet 11ga", plane: "top", at: [20 * i, 0, 0.1196], w: 8, h: 4, holes: holes.map(([x, y]) => ({ x, y, d: 0.25 })) });
const nodes = (parts: Parameters<typeof glb>[0]) => {
  const out = glb(parts, "I");
  return (JSON.parse(new TextDecoder().decode(out.subarray(20, 20 + new DataView(out.buffer, out.byteOffset).getUint32(12, true)))) as { nodes: { name: string; mesh?: number }[] }).nodes.filter((n) => n.mesh !== undefined).map((n) => n.name);
};

test("Part of E57: parts of one name with other holes are not counted together: the 3D file numbers as the cut list does", () => {
  const unlike = drawn([plate("Gauge", 0, [[2, 2]]), plate("Gauge 8 x 4", 1, [[3, 2]])]).parts;
  assert.deepEqual(cutList(unlike).laser.map((l) => l.qty), [1, 1]);
  assert.deepEqual(nodes(unlike), ["Drawn / Gauge 8 x 4 (kind 1)", "Drawn / Gauge 8 x 4 (kind 2)"]);
  assert.deepEqual(nodes(drawn([plate("Gauge", 0), plate("Gauge 8 x 4", 1)]).parts), ["Drawn / Gauge 8 x 4 (1 of 2)", "Drawn / Gauge 8 x 4 (2 of 2)"]);
});

test("a laser part's file name is one Windows takes, and two long names stay two files; the parts list has them as typed", () => {
  const long = "Bracket ".repeat(40), { design, parts } = drawn([plate("COM1.x", 0), plate(`${long}A`, 1), plate(`${long}B`, 2)]);
  const { files, csv } = laserPack([{ design, parts }]);
  assert.ok(files.some((f) => f.name === "_COM1.x 8 x 4 - 11ga - QTY 1.dxf"), files.map((f) => f.name).join());
  assert.equal(new Set(files.map((f) => f.name.toLowerCase())).size, 3);
  for (const f of files) assert.ok(Buffer.byteLength(f.name) <= 255 && f.name.endsWith(" 8 x 4 - 11ga - QTY 1.dxf"), f.name);
  for (const n of ["COM1.x", `${long}A`, `${long}B`]) assert.ok(csv.includes(n), n);
});

test("the saw list gives a drawn member's exact length in brackets and a row for each length, and leaves a template's at 1/16", () => {
  const leg = (name: string, x: number, h: number) => ({ kind: "member", name, stock: "tube 1x1 16ga", from: [x, 0, 0], to: [x, 0, h] });
  const rows = sawList([drawn([leg("A", 0, 24.02), leg("B", 5, 24.04), leg("C", 10, 24.02), leg("D", 15, 24)])]).members[0]!;
  assert.deepEqual(rows.rows.map((r) => [r.qty, r.lengthText, r.length]), [[1, "24-1/16 [24.04]", 24.04], [2, "24 [24.02]", 24.02], [1, "24", 24]]);
  const bed = buildDesign({ schema: SCHEMA, customer: "Shop Stock", job: "Saw", item: "Bed", version: "v1", qty: 1, template: bedPlatform.ID, params: { size: "king", finish: "black-matte" }, overrides: [] });
  const csv = sawListCSV(sawList([bed]));
  assert.ok(csv.includes("80-5/8,80.625,") && !/\[/.test(csv), "a template's rows are as they were");
});
