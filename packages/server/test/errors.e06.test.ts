// Step 2.18, row E06: the 3D view, GLB or STL has a hole or turned over triangles where the solid is sound. The row's plate
// (10 x 6 x 1/4 in, four 1 in corner radii, a 1 in hole in the middle: 14.5891 cu in), a 1 in round bar 10 in long, and the two
// joined. Drawn plates and modelled solids go to the view, the GLB and the STL (step 2.8d).
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDesign, SCHEMA, solidsWith, walk, type Design } from "@gerarden-cad/core";
import { mesh } from "@gerarden-cad/geom";
import { exportsOf, shopSolids } from "@gerarden-cad/shop";
import { solidsOf } from "../src/solids.ts";

type Tri = [number[], number[], number[]];
/** Every edge must be shared by two triangles, running opposite ways; gives back the volume the triangles hold (positive when they face out). */
function closedVolume(what: string, tris: Tri[]): number {
  const id = (p: number[]) => p.map((x) => Math.round(x * 1e5)).join(",");
  const edges = new Map<string, number>();
  let six = 0;
  for (const [a, b, c] of tris) {
    for (const [from, to] of [[a, b], [b, c], [c, a]] as const) edges.set(`${id(from)}>${id(to)}`, (edges.get(`${id(from)}>${id(to)}`) ?? 0) + 1);
    six += a[0]! * (b[1]! * c[2]! - b[2]! * c[1]!) + a[1]! * (b[2]! * c[0]! - b[0]! * c[2]!) + a[2]! * (b[0]! * c[1]! - b[1]! * c[0]!);
  }
  const bad = [...edges].filter(([k, n]) => n !== 1 || edges.get(k.split(">").reverse().join(">")) !== 1);
  assert.equal(bad.length, 0, `${what}: ${bad.length} edges are not shared by exactly two triangles facing the same way`);
  return six / 6;
}
const indexed = (positions: ArrayLike<number>, indices: ArrayLike<number>): Tri[] => Array.from({ length: indices.length / 3 }, (_, t) =>
  [0, 1, 2].map((c) => [0, 1, 2].map((k) => positions[indices[3 * t + c]! * 3 + k]!)) as Tri);
const within = (what: string, got: number, want: number) => assert.ok(Math.abs(got - want) <= 0.005 * want, `${what}: ${got} cu in, not ${want}`);

function glbTris(bytes: Uint8Array): Tri[] {
  const v = new DataView(bytes.buffer, bytes.byteOffset), length = v.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + length))) as {
    meshes: { primitives: { attributes: { POSITION: number }; indices: number }[] }[]; nodes: { mesh?: number; translation?: number[] }[];
    accessors: { bufferView: number; count: number }[]; bufferViews: { byteOffset: number; byteLength: number }[];
  };
  const bin = bytes.slice(20 + length + 8);
  const read = (a: number) => { const b = json.bufferViews[json.accessors[a]!.bufferView]!; return bin.slice(b.byteOffset, b.byteOffset + b.byteLength).buffer; };
  return json.nodes.filter((n) => n.mesh !== undefined).flatMap((n) => {
    const p = json.meshes[n.mesh!]!.primitives[0]!;
    const inches = Array.from(new Float32Array(read(p.attributes.POSITION)), (x, i) => (x + n.translation![i % 3]!) / 0.0254);
    return indexed(inches, new Uint32Array(read(p.indices)));
  });
}
function stlTris(bytes: Uint8Array): Tri[] {
  const v = new DataView(bytes.buffer, bytes.byteOffset);
  return Array.from({ length: v.getUint32(80, true) }, (_, t) => [0, 1, 2].map((c) => [0, 1, 2].map((k) => v.getFloat32(84 + 50 * t + 12 + 12 * c + 4 * k, true) / 25.4)) as Tri);
}

const design = (drawn: unknown[]) => ({ schema: SCHEMA, customer: "Shop Stock", job: "Mesh", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn }) as unknown as Design;
const PLATE = 14.5891, BAR = Math.PI * 0.25 * 10;
// The same plate as a sketch: four lines, four arcs (centre, start, end) and the hole.
const outline = {
  kind: "sketch", name: "Outline", plane: "top", at: [0, 0, 0],
  points: { p1: [9, 1], p2: [9, 0], p3: [10, 1], p4: [9, 5], p5: [10, 5], p6: [9, 6], p7: [1, 5], p8: [1, 6], p9: [0, 5], p10: [1, 1], p11: [0, 1], p12: [1, 0], p13: [5, 3] },
  items: {
    l1: { line: ["p12", "p2"] }, a1: { arc: ["p1", "p2", "p3"] }, l2: { line: ["p3", "p5"] }, a2: { arc: ["p4", "p5", "p6"] },
    l3: { line: ["p6", "p8"] }, a3: { arc: ["p7", "p8", "p9"] }, l4: { line: ["p9", "p11"] }, a4: { arc: ["p10", "p11", "p12"] }, o1: { circle: "p13", d: 1 },
  },
};
const bar = { kind: "sketch", name: "Round", plane: "top", at: [0, 0, 0], points: { p1: [2, 3] }, items: { o1: { circle: "p1", d: 1 } } };
const extrude = (name: string, sketch: string, distance: number) => ({ kind: "extrude", name, sketch, distance });

test("E06: the drawn plate with round corners and a hole is closed, faces out and holds 14.5891 cu in within 0.5 percent in the view, the GLB and the STL", async () => {
  const d = design([{ kind: "plate", name: "Plate", stock: "plate 1/4", plane: "top", at: [0, 0, 0.25], w: 10, h: 6, r: 1, holes: [{ x: 5, y: 3, d: 1 }] }]);
  const view = mesh(buildDesign(d).parts[0] as Parameters<typeof mesh>[0]);
  within("view", closedVolume("view", indexed(view.positions, view.indices)), PLATE);
  const out = await exportsOf(d);
  within("GLB", closedVolume("GLB", glbTris(out.glb)), PLATE);
  within("STL", closedVolume("STL", stlTris(out.stl)), PLATE);
});

test("E06: a modelled 1 in round bar, the same plate modelled, and the two joined are closed, face out and hold their volume within 0.5 percent in the view, the GLB and the STL, and a face with no triangles stops the file by name", async () => {
  const solids = async (drawn: unknown[]) => (await solidsOf({ design: design(drawn) })).solids;
  for (const [what, drawn, want] of [
    ["bar", [bar, extrude("Bar", "Round", 10)], BAR],
    ["plate", [outline, extrude("Plate", "Outline", 0.25)], PLATE],
    // The bar stands through the plate at (2, 3): what they share, 1/4 in of the bar, is counted once.
    ["joined", [outline, extrude("Plate", "Outline", 0.25), bar, extrude("Bar", "Round", 10), { kind: "combine", name: "Join", into: "Plate", tool: "Bar", op: "join" }], PLATE + BAR - Math.PI * 0.25 * 0.25],
  ] as const) {
    const d = design(drawn as unknown as unknown[]), all = await solids(drawn as unknown as unknown[]);
    assert.equal(all.length, 1, `${what}: one solid`);
    assert.equal(all[0]!.unbuilt, undefined, `${what}: ${all[0]!.unbuilt}`);
    within(what, closedVolume(what, indexed(all[0]!.mesh.positions, all[0]!.mesh.indices)), want);
    await solidsOf({ design: d });
    const [solid] = shopSolids(walk(d).drawn, solidsWith(buildDesign(d).parts)), out = await exportsOf(d, [solid!]);
    within(`${what}, GLB`, closedVolume(`${what}, GLB`, glbTris(out.glb)), want);
    within(`${what}, STL`, closedVolume(`${what}, STL`, stlTris(out.stl)), want);
    // The same solid with one face left without triangles, as the kernel's open faults leave it.
    const shape = solid!.shapes[0]!, mesh = shape.mesh.bind(shape);
    shape.mesh = (o) => { const m = mesh(o); return { ...m, faceGroups: m.faceGroups.map((g, i) => (i ? g : { ...g, count: 0 })) }; };
    const name = solid!.line.name;
    await assert.rejects(exportsOf(d, [solid!]), new RegExp(`"${name}" has a face that came out with no triangles`));
  }
});
