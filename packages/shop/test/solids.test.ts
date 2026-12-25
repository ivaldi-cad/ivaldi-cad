// Step 2.8d: the shop's files hold the solids a design was modelled with. Every volume and weight here is worked out by hand from
// the sizes drawn: a block is w x d x h, a hole takes pi r squared, a rounded corner takes (4 - pi) / 4 r squared, a 45 chamfer
// takes d squared / 2, each times its length. Steel is 0.2836 lb a cubic inch. Every file is read back, never asked of its writer.
import { before, test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { buildDesign, cutList, SCHEMA, sketchTools as T, solidsWith, walk, type Design } from "@gerarden-cad/core";
import { initKernel, stepIn } from "@gerarden-cad/brep";
import { solidsOf } from "../../server/src/solids.ts";
import { readStep } from "../../brep/test/step-file.ts";
import { cutListCSV, exportsOf, laserPack, modelledOf, orderLists, sawList, sawListCSV, sawListHTML, shopSolids, type ShopSolid } from "../src/index.ts";
import { looseEnds } from "./dxf-read.ts";

const PI = Math.PI, INCH = 0.0254;
type Vec = [number, number, number];
type Plane = "top" | "front" | "side";
const rect = (name: string, plane: Plane, at: Vec, w: number, h: number) => {
  const s = structuredClone(T.rectangle(T.newSketch(name, plane, at), [0, 0], [w, h]).sketch);
  Object.assign(s.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: w }, k7: { size: "l2", value: h } });
  return s;
};
const circle = (name: string, plane: Plane, at: Vec, c: [number, number], d: number) => {
  const s = T.circle(T.newSketch(name, plane, at), c, [c[0] + d / 2, c[1]]).sketch;
  s.locks = { k1: { fixed: "p1" }, k2: { size: "o1", value: d } };
  return s;
};
/** A box on the floor plane: w along X, h along Y, up from z. */
const box = (name: string, at: Vec, w: number, h: number, up: number, more: object = {}) => [rect(`${name} sketch`, "top", at, w, h), { kind: "extrude", name, sketch: `${name} sketch`, distance: up, way: "toward", ...more }];
const hole = (into: string, at: Vec, c: [number, number], d: number) => [circle(`${into} centre`, "top", at, c, d), { kind: "hole", name: `${into} hole`, sketch: `${into} centre`, into, depth: "through" }];
const design = (drawn: unknown[], item = "Foot") => ({ schema: SCHEMA, customer: "Shop Stock", job: "Solids", item, version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn }) as unknown as Design;
const PLATE = { kind: "plate", name: "Plate", stock: "sheet 11ga", plane: "top", at: [6, 0, 0.1196], w: 4, h: 4 };

/** A design as the shop files tool has it: measured and checked first, then its shapes. */
async function made(d: Design) {
  await solidsOf({ design: d });
  const { parts } = buildDesign(d);
  return { parts, design: d, solids: shopSolids(walk(d).drawn, solidsWith(parts)) };
}
const load = (b: Uint8Array): Promise<GLTF> => new Promise((ok, no) => new GLTFLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, "", ok, no));
/** The volume inside triangles, each three corners, and their box: [x0, x1, y0, y1, z0, z1]. */
function ofTriangles(tris: number[][][]) {
  const o = tris[0]![0]!, b = [Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity];
  let v = 0;
  for (const t of tris) {
    for (const p of t) p.forEach((x, k) => { b[2 * k] = Math.min(b[2 * k]!, x); b[2 * k + 1] = Math.max(b[2 * k + 1]!, x); });
    const [p, q, r] = t.map((c) => c.map((x, k) => x - o[k]!)) as [number[], number[], number[]];
    v += (p[0]! * (q[1]! * r[2]! - q[2]! * r[1]!) + p[1]! * (q[2]! * r[0]! - q[0]! * r[2]!) + p[2]! * (q[0]! * r[1]! - q[1]! * r[0]!)) / 6;
  }
  return { volume: v, box: b };
}
function stlTriangles(b: Uint8Array): number[][][] {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  return Array.from({ length: v.getUint32(80, true) }, (_, t) => [0, 1, 2].map((c) => [0, 1, 2].map((k) => v.getFloat32(84 + 50 * t + 12 + 12 * c + 4 * k, true) / 25.4)));
}
/** A GLB's mesh by the name of its node, in inches, Z up as the model. */
async function glbMesh(bytes: Uint8Array, node: string) {
  const g = await load(bytes), names = (g.parser.json as { nodes: { name: string; extras?: { id?: string } }[] }).nodes, id = names.find((n) => n.name === node)?.extras?.id;
  assert.ok(id, `the GLB has ${node}: ${names.map((n) => n.name).join(", ")}`);
  g.scene.updateMatrixWorld(true);
  let found: THREE.Mesh | undefined;
  g.scene.traverse((o) => { if ((o as THREE.Mesh).isMesh && o.userData.id === id) found = o as THREE.Mesh; });
  const geo = found!.geometry, p = geo.getAttribute("position")!, ix = geo.getIndex()!;
  const at = (i: number) => { const w = new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(found!.matrixWorld); return [w.x / INCH, -w.z / INCH, w.y / INCH]; };
  return ofTriangles(Array.from({ length: ix.count / 3 }, (_, t) => [0, 1, 2].map((k) => at(ix.getX(3 * t + k)))));
}
const close = (a: number, b: number, by: number, what: string) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a}, not ${b}`);
const boxIs = (a: readonly number[], b: readonly number[], by: number, what: string) => b.forEach((x, i) => close(a[i]!, x, by, `${what}, side ${i}`));

before(() => initKernel());

test("STEP, GLB and STL each hold a modelled solid by name, beside the plate, at the volume and place worked out by hand", async (t) => {
  const cases: [string, unknown[], number, number[]][] = [
    ["an extruded block", [rect("S", "front", [0, 0, 0], 6, 4), { kind: "extrude", name: "Block", sketch: "S", distance: 1 }], 24, [0, 6, 0, 1, 0, 4]],
    ["with a hole through it", [...box("Block", [0, 0, 0], 6, 4, 1), ...hole("Block", [0, 0, 0], [3, 2], 0.5)], 24 - PI * 0.0625, [0, 6, 0, 4, 0, 1]],
    ["with its upright edges rounded", [...box("Block", [0, 0, 0], 6, 4, 1), { kind: "fillet", name: "F", into: "Block", edges: { straightAxis: "Z" }, r: 0.5 }], 24 - (4 - PI) * 0.25, [0, 6, 0, 4, 0, 1]],
    ["with its upright edges chamfered", [...box("Block", [0, 0, 0], 6, 4, 1), { kind: "chamfer", name: "C", into: "Block", edges: { straightAxis: "Z" }, d: 0.5 }], 24 - 4 * 0.125, [0, 6, 0, 4, 0, 1]],
    ["hollowed out", [...box("Block", [0, 0, 0], 6, 4, 1), { kind: "shell", name: "H", into: "Block", open: { axis: "Z", side: "max" }, thickness: 0.25 }], 24 - 5.5 * 3.5 * 0.75, [0, 6, 0, 4, 0, 1]],
    ["two joined", [...box("Block", [0, 0, 0], 6, 4, 1), ...box("Pad", [0, 0, 1], 2, 4, 1), { kind: "combine", name: "J", into: "Block", tool: "Pad", op: "join" }], 24 + 8, [0, 6, 0, 4, 0, 2]],
    ["a turned bar", [rect("S", "front", [0, 0, 0], 1, 4), { kind: "revolve", name: "Block", sketch: "S", axis: "y" }], PI * 4, [-1, 1, -1, 1, 0, 4]],
  ];
  for (const [what, drawn, volume, at] of cases) await t.test(what, async () => {
    const m = await made(design([PLATE, ...drawn])), e = await exportsOf(m.design, m.solids);
    assert.deepEqual(m.solids.map((s) => s.line.name), ["Block"]);
    const text = new TextDecoder().decode(e.step), products = readStep(text).products;
    assert.deepEqual(products.map((p) => p.name), ["Drawn / Plate 4 x 4", "Modelled / Block"]);
    if (what !== "a turned bar") boxIs(products[1]!.box, at, 1e-6, "STEP, by our own reader");
    const bodies = await stepIn(new Blob([text])), solid = bodies.find((b) => Math.abs(b.volume - 4 * 4 * 0.1196) > 1e-6)!;
    close(solid.volume, volume, 1e-6 * volume, "STEP volume");
    boxIs(solid.box, at, 1e-4, "STEP box");
    // A mesh is flats, so a round face reads a little under: within a thousandth of it.
    const mesh = await glbMesh(e.glb, "Modelled / Block"), stl = ofTriangles(stlTriangles(e.stl).slice(stlTriangles((await exportsOf(design([PLATE]))).stl).length));
    for (const [name, got] of [["GLB", mesh], ["STL", stl]] as const) { close(got.volume, volume, 1e-3 * volume, `${name} volume`); boxIs(got.box, at, 2e-3, `${name} box`); }
  });
});

test("a design with no solid keeps every file byte for byte, whether or not its solids are asked for", async () => {
  const d = design([PLATE]), m = await made(d);
  assert.deepEqual(m.solids, []);
  const [a, b] = [await exportsOf(d), await exportsOf(d, m.solids)];
  const undated = (s: Uint8Array) => new TextDecoder().decode(s).replace(/FILE_NAME\([^;]*;/, "");
  assert.equal(undated(a.step), undated(b.step));
  assert.deepEqual([a.glb, a.stl, a.json], [b.glb, b.stl, b.json]);
  // The cut list, letter for letter: 4 x 4 x 0.1196 x 0.2836 is 0.54 lb.
  assert.equal(cutListCSV(cutList(m.parts), m.solids), "Section,Qty,Member or part,Size or length,Cut,Where it goes\r\nLaser,1,11 ga,4 x 4,0 holes,Plate\r\n\r\nWeight (lb),0.5\r\n");
  assert.deepEqual(orderLists([m]), orderLists([{ design: d, parts: m.parts }]));
  assert.deepEqual(laserPack([m]), laserPack([{ design: d, parts: m.parts }]));
});

test("the cut list and the steel list hold each solid: its size, how it is made and its weight, and the total counts it", async () => {
  // 24 cu in is 6.81 lb of steel. 6 x 4 x 0.1196 less a 1/2 in hole is 2.84692 cu in, 0.81 lb. The plate is 0.54.
  const m = await made(design([PLATE, ...box("Block", [0, 0, 0], 6, 4, 1), ...box("Gusset", [0, 10, 0], 6, 4, 0.1196), ...hole("Gusset", [0, 10, 0], [3, 2], 0.5), ...box("Foot", [0, 20, 0], 2, 2, 1, { material: "red oak" })]));
  const csv = cutListCSV(cutList(m.parts), m.solids).split("\r\n");
  assert.deepEqual(csv.slice(2, 4), ['Modelled,1,"Block, steel",6 x 4 x 1,machined from a block,6.81 lb', 'Modelled,1,"Gusset, steel",6 x 4 x 1/8 [0.1196],"laser, 11 ga",0.81 lb']);
  const { kyleTone, brandon } = orderLists([{ ...m, qty: 3 }]);
  assert.deepEqual(kyleTone.map((r) => [r.qty, r.what, r.size]), [[3, "11 ga laser", "4 x 4"], [3, "steel for Block", "6 x 4 x 1 finished"], [3, "11 ga laser", "6 x 4"]]);
  assert.deepEqual(brandon.map((r) => [r.qty, r.what, r.size]), [[3, "red oak for Foot", "2 x 2 x 1 finished"]]);
  // A solid nobody can weigh is named, and is never 0 lb.
  const brass = await made(design([PLATE, ...box("Block", [0, 0, 0], 6, 4, 1, { material: "brass" })]));
  assert.match(cutListCSV(cutList(brass.parts), brass.solids), /not weighed: no known density for brass\r\n\r\nWeight,"0\.54 lb for the parts that are weighed, 1 solid not weighed \(Block: no known density for brass\)"\r\n$/);
  // Metals are Kyle and Tone's, one we have no weight for too; every other material is Brandon's.
  for (const [material, who] of [["cherry", "brandon"], ["walnut", "brandon"], ["ebony oak", "brandon"], ["brass", "kyleTone"], ["4140 steel", "kyleTone"], ["bronze", "kyleTone"]] as const) {
    const lists = orderLists([await made(design(box("Top", [0, 0, 0], 6, 4, 1, { material })))]);
    assert.deepEqual([lists.kyleTone.length, lists.brandon.length], who === "brandon" ? [0, 1] : [1, 0], material);
    assert.equal(lists[who][0]!.what, `${material} for Top`);
  }
});

/** What the laser has of one solid: its file, or why there is none. */
async function laser(drawn: unknown[], name = "Block") {
  const m = await made(design(drawn)), s = m.solids.find((x) => x.line.name === name) as ShopSolid;
  return { why: s.notFlat, files: laserPack([{ ...m, qty: 2 }]).files.filter((f) => f.part === name), flat: s.flat };
}
const area = (text: string, w: number, h: number) => { assert.deepEqual(looseEnds(text), []); const x = text.split("\r\n"), n = (k: string) => Number(x[x.indexOf(k) + 2]); assert.deepEqual([n("$EXTMIN"), Number(x[x.indexOf("$EXTMAX") + 2])], [-w / 2, w / 2]); assert.equal(Number(x[x.indexOf("$EXTMAX") + 4]), h / 2); };

test("a flat, square cut solid of a sheet we have is cut by its outline and holes, whichever way it was drawn", async () => {
  const flat = await laser([...box("Block", [0, 0, 0], 6, 4, 0.1196), { kind: "fillet", name: "F", into: "Block", edges: { straightAxis: "Z" }, r: 0.5 }, ...hole("Block", [0, 0, 0], [1, 1], 0.5)]);
  assert.deepEqual(flat.files.map((f) => [f.name, f.stock, f.t, f.qty]), [["Block 6 x 4 - 11ga - QTY 2.dxf", "sheet 11ga", 0.1196, 2]]);
  area(flat.files[0]!.text, 6, 4);
  const cut = flat.flat!.profile.entities;
  assert.deepEqual(["line", "arc", "circle"].map((k) => cut.filter((e) => e.kind === k).length), [4, 4, 1]);
  const round = cut.find((e) => e.kind === "circle")!;
  assert.ok(round.kind === "circle" && Math.hypot(round.c[0] + 2, round.c[1] + 1) < 1e-6 && Math.abs(round.r - 0.25) < 1e-6, JSON.stringify(round)); // 1, 1 from the lower left of a 6 x 4
  // Drawn standing up, from the front and from the side: the same plate.
  for (const plane of ["front", "side"] as const) {
    const up = await laser([rect("S", plane, [0, 0, 0], 6, 4), { kind: "extrude", name: "Block", sketch: "S", distance: 0.25 }]);
    assert.deepEqual(up.files.map((f) => f.name), ["Block 6 x 4 - 0.25in - QTY 2.dxf"], plane);
    area(up.files[0]!.text, 6, 4);
  }
  // A turned disc, 1/4 thick and 4 across.
  const disc = await laser([rect("S", "front", [0, 0, 0], 2, 0.25), { kind: "revolve", name: "Block", sketch: "S", axis: "y" }]);
  assert.deepEqual(disc.files.map((f) => f.name), ["Block 4 x 4 - 0.25in - QTY 2.dxf"]);
});

test("a half disc, a D and a lens with a hole or a slot in them go to the laser: an edge of two pieces is an edge", async (t) => {
  const two = (points: object, items: object) => [{ kind: "sketch", name: "S", plane: "top", at: [0, 0, 0], points, items }, { kind: "extrude", name: "Block", sketch: "S", distance: 0.25, way: "toward" }];
  const slot = box("Slit", [-0.5, 0.75, 0], 1, 0.5, 0.25, { op: "cut", into: "Block" });
  const D = two({ p1: [-2, 0], p2: [2, 0], p3: [0, 0] }, { l1: { line: ["p1", "p2"] }, a1: { arc: ["p3", "p2", "p1"] } });
  // Two arcs of 2.5 about (0, -1.5) and (0, 1.5), through (-2, 0) and (2, 0): 2 high.
  const lens = two({ p1: [-2, 0], p2: [2, 0], p3: [0, -1.5], p4: [0, 1.5] }, { a1: { arc: ["p3", "p2", "p1"] }, a2: { arc: ["p4", "p1", "p2"] } });
  for (const [what, drawn, w, h, cut] of [
    ["a D with a hole", [...D, ...hole("Block", [0, 0, 0], [0, 1], 0.5)], 4, 2, 3],
    ["a D with a slot", [...D, ...slot], 4, 2, 6],
    ["a lens with a hole", [...lens, ...hole("Block", [0, 0, 0], [0, 0], 0.5)], 4, 2, 3],
    ["a half disc turned", [rect("S", "front", [0, 0, 0], 2, 0.25), { kind: "revolve", name: "Block", sketch: "S", axis: "y", angle: 180 }, ...hole("Block", [0, 0, 0], [0, 1], 0.5)], 4, 2, undefined],
  ] as const) await t.test(what, async () => {
    const got = await laser(drawn as unknown as unknown[]);
    assert.equal(got.why, undefined);
    assert.equal(got.files[0]!.name, `Block ${w} x ${h} - 0.25in - QTY 2.dxf`);
    assert.deepEqual(looseEnds(got.files[0]!.text), []);
    if (cut) assert.equal(got.flat!.profile.entities.length, cut);
  });
  await t.test("and a hole too near its edge still says so", async () => {
    assert.equal((await laser([...D, ...hole("Block", [0, 0, 0], [0, 0.3], 0.5)])).why, "the steel between hole 1 and the edge is 0.05 in, under the 0.0625 in the laser can cut");
  });
});

test("a solid the laser cannot cut has no laser file, and says why in plain words; no thickness or material is guessed", async (t) => {
  const thin = box("Block", [0, 0, 0], 6, 4, 0.1196);
  const cases: [string, unknown[], string][] = [
    ["too thick", box("Block", [0, 0, 0], 6, 4, 1), "it is 1 in thick, and no sheet on the laser list is"],
    ["a hair off 11 ga", box("Block", [0, 0, 0], 6, 4, 0.12), "it is 0.12 in thick, and no sheet on the laser list is"],
    ["aluminum", box("Block", [0, 0, 0], 6, 4, 0.1196, { material: "aluminum" }), "it is aluminum, and the laser list has only steel"],
    ["stainless", box("Block", [0, 0, 0], 6, 4, 0.1196, { material: "stainless steel" }), "it is stainless steel, and the laser list has only steel"],
    ["mesh, which is cut by hand, is no sheet for the laser: 1/8 is plate", box("Block", [0, 0, 0], 6, 4, 0.125), ""],
    ["two thicknesses", [...thin, ...box("Pad", [0, 0, 0.1196], 2, 2, 0.1196), { kind: "combine", name: "J", into: "Block", tool: "Pad", op: "join" }], "it is not flat, of one thickness and square cut"],
    ["a bevelled edge", [...box("Block", [0, 0, 0], 6, 4, 0.25), { kind: "chamfer", name: "C", into: "Block", edges: { straightAxis: "X" }, d: 0.0625 }], "it is not flat, of one thickness and square cut"],
    ["a hole too near the edge", [...thin, ...hole("Block", [0, 0, 0], [0.3, 2], 0.5)], "the steel between hole 1 and the edge is 0.05 in, under the 0.0625 in the laser can cut"],
    // The rules of a drawn plate: the 60 x 120 sheet either way round, and no hole or slot under 1/16.
    ["bigger than the sheet", box("Block", [0, 0, 0], 80, 140, 0.25), "at 80 x 140 it will not fit the largest sheet the laser takes, 60 x 120 either way round; draw it in pieces that fit"],
    ["too long one way", box("Block", [0, 0, 0], 121, 10, 0.25), "at 121 x 10 it will not fit the largest sheet the laser takes, 60 x 120 either way round; draw it in pieces that fit"],
    ["the whole sheet, long way across", box("Block", [0, 0, 0], 120, 60, 0.25), ""],
    ["the whole sheet, long way up", box("Block", [0, 0, 0], 60, 120, 0.25), ""],
    ["a tiny hole", [...thin, ...hole("Block", [0, 0, 0], [3, 2], 0.02)], "hole 1 is 0.02 across, too small to cut; a hole must be at least 1/16"],
    ["the smallest hole", [...thin, ...hole("Block", [0, 0, 0], [3, 2], 0.0625)], ""],
    ["a thin slot", [...thin, ...box("Slit", [2, 2, 0], 2, 0.05, 0.1196, { op: "cut", into: "Block" })], "slot 1 is 0.05 across at its narrowest, too small to cut; a slot must be at least 1/16 across"],
    ["the thinnest slot", [...thin, ...box("Slit", [2, 2, 0], 2, 0.0625, 0.1196, { op: "cut", into: "Block" })], ""],
  ];
  for (const [what, drawn, why] of cases) await t.test(what, async () => {
    const got = await laser(drawn);
    assert.equal(got.why ?? "", why);
    assert.equal(got.files.length, why ? 0 : 1);
  });
});

test("a solid that is not the one that was measured and checked stops the files, and one that was not measured does too", async () => {
  const d = design(box("Block", [0, 0, 0], 6, 4, 1)), m = await made(d), [line] = m.solids.map((s) => s.line);
  for (const other of [{ ...line!, volume: 23.9 }, { ...line!, volume: null }, { ...line!, box: [1, 7, 0, 4, 0, 1] as const }]) assert.throws(() => shopSolids(walk(d).drawn, [other]), /"Block" did not come out as the solid that was measured and checked/);
  assert.equal(modelledOf(m.solids).length, 1);
});

/** A design's saw list: each solid's member and lengths, and what is not on it. */
async function sawn(drawn: unknown[], qty = 1) {
  const m = await made({ ...design(drawn), qty } as Design), list = sawList([{ ...m, qty }]);
  return { list, rows: list.members.filter((x) => x.solid).map((x) => [x.member, x.rows.map((r) => [r.qty, r.lengthText, r.where])]), not: list.notHere };
}

test("the saw list has a solid cut from bar or wood at its finished size, picks no stock, and leaves the laser's and the bought ones out", async () => {
  const caster = { kind: "bought", name: "Caster", file: { name: "caster.step", sha256: "a".repeat(64) }, weight: 2 };
  const pin = [rect("P", "front", [20, 0, 0], 0.5, 5), { kind: "revolve", name: "Pin", sketch: "P", axis: "y" }]; // 1 across, 5 long
  const { list, rows, not } = await sawn([PLATE, ...box("Block", [0, 0, 0], 6, 4, 1), ...hole("Block", [0, 0, 0], [3, 2], 0.5), ...pin, ...box("Rail", [0, 10, 0], 18, 0.75, 2, { material: "white oak" }), ...box("Gusset", [0, 20, 0], 6, 4, 0.25)], 3);
  assert.deepEqual(rows, [["Steel, 1 x 4", [[3, "6", "Block"]]], ["Steel round, 1 across", [[3, "5", "Pin"]]], ["White oak, 3/4 x 2", [[3, "18", "Rail"]]]]);
  assert.deepEqual(not, []); // the plate and the 1/4 gusset are the laser's
  const csv = sawListCSV(list);
  assert.match(csv, /"Steel, 1 x 4","finished size, stock not picked"/);
  assert.match(csv, /Modelled parts are listed at their finished size: pick the stock, and leave what the work on it needs\./);
  assert.match(sawListHTML(list, { title: "Foot", subtitle: "", date: "12/25/2026", saw: "" }), /White oak, 3\/4 x 2/);
  // The steel to buy has them already, as the solids they are: never twice.
  const m = await made(design([PLATE, ...pin]));
  assert.deepEqual(orderLists([m]).kyleTone.map((r) => r.what), ["11 ga laser", "steel for Pin"]);
  const bought = sawList([{ design: design([PLATE, caster]), parts: m.parts, solids: [] }]);
  assert.deepEqual([bought.members, bought.notHere], [[], []]);
});

test("a solid whose stock the design does not tell is named on the saw list with why, and nothing is guessed", async (t) => {
  const L = { kind: "sketch", name: "S", plane: "top", at: [0, 0, 0], points: { p1: [0, 0], p2: [6, 0], p3: [6, 1], p4: [1, 1], p5: [1, 4], p6: [0, 4] }, items: { l1: { line: ["p1", "p2"] }, l2: { line: ["p2", "p3"] }, l3: { line: ["p3", "p4"] }, l4: { line: ["p4", "p5"] }, l5: { line: ["p5", "p6"] }, l6: { line: ["p6", "p1"] } } };
  const tilted = { kind: "sketch", name: "S", plane: "top", at: [0, 0, 0], points: { p1: [0, 0], p2: [4, 3], p3: [2.5, 5], p4: [-1.5, 2] }, items: { l1: { line: ["p1", "p2"] }, l2: { line: ["p2", "p3"] }, l3: { line: ["p3", "p4"] }, l4: { line: ["p4", "p1"] } } };
  const up = { kind: "extrude", name: "Block", sketch: "S", distance: 2, way: "toward" }, unsure = "the design does not say what it is cut from: it is not a square cornered block with cuts in it, nor turned all the way round one line";
  for (const [what, drawn, why] of [
    ["an L", [L, up], unsure],
    ["two joined", [...box("Block", [0, 0, 0], 6, 4, 1), ...box("Pad", [0, 0, 1], 2, 4, 1), { kind: "combine", name: "J", into: "Block", tool: "Pad", op: "join" }], unsure],
    ["turned half round", [rect("S", "front", [0, 0, 0], 2, 3), { kind: "revolve", name: "Block", sketch: "S", axis: "y", angle: 180 }], unsure],
    ["at an angle", [tilted, up], "it stands at an angle to the piece, so its own size is not worked out"],
    ["of something we do not know", box("Block", [0, 0, 0], 6, 4, 1, { material: "ebony oak" }), "it is ebony oak, and the design does not say what that is cut from"],
  ] as const) await t.test(what, async () => {
    const { list, rows, not } = await sawn(drawn as unknown as unknown[]);
    assert.deepEqual([rows, not], [[], [{ name: "Block", why }]]);
    assert.ok(sawListCSV(list).includes(`Not on this list: Block, as ${why}.`));
  });
});
