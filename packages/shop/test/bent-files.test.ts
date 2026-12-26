// Step 3.1i: a design with a bent plate has it in its STEP, GLB and STL, and the forming shop gets a STEP of each bent plate.
// 11 ga is 0.1196 in, T. The shop bends round a radius of one thickness: at 90 degrees a bend takes 2 T of the plate and 2 T of the lip,
// and is a quarter ring from T to 2 T. Its blank is cut for an arc at 0.4 of the thickness. Every file is read back, never asked of its writer.
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildDesign, cutList, isWeighed, SCHEMA, sketchTools as S, solidsWith, walk, weight, type Design } from "@gerarden-cad/core";
import { getOC, makeBox } from "replicad";
import { initKernel } from "@gerarden-cad/brep";
import { solidsOf } from "../../server/src/solids.ts";
import { readStep } from "../../brep/test/step-file.ts";
import { cutListCSV, exportsOf, formingFiles, glb, laserPack, shopSolids, stl, type Bents } from "../src/index.ts";
import { looseEnds } from "./dxf-read.ts";

const T = 0.1196, PI = Math.PI;
type More = Record<string, unknown>;
const plate = (name: string, more: More = {}) => ({ kind: "plate", name, plane: "top", at: [0, 0, 1], stock: "sheet 11ga", w: 12, h: 6, ...more });
const lip = (of: string, edge = "bottom", more: More = {}) => ({ kind: "flange", name: `${of} ${edge}`, plate: of, edge, height: 2, angle: 90, way: "up", ...more });
const tube = { kind: "member", name: "Post", stock: "tube 2x2 11ga", from: [30, 1, 0], to: [30, 1, 16] };
const design = (drawn: unknown[], qty = 1) => ({ schema: SCHEMA, customer: "Shop Stock", job: "Bent", item: "Bracket", version: "v1", qty, template: "blank@1", params: {}, overrides: [], drawn }) as unknown as Design;
/** A 3 x 2 x 1 block, 6 cu in. */
function block() {
  const s = structuredClone(S.rectangle(S.newSketch("Block sketch", "top", [40, 0, 0]), [0, 0], [3, 2]).sketch);
  Object.assign(s.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 3 }, k7: { size: "l2", value: 2 } });
  return [s, { kind: "extrude", name: "Block", sketch: s.name, distance: 1, way: "toward" }];
}
/** The plate in to the bend, the leg past it, and the quarter ring, 12 long. */
const ONE = 12 * (6 - 2 * T) * T + 12 * (2 - 2 * T) * T + 12 * PI / 4 * ((2 * T) ** 2 - T ** 2);
const near = (a: number, b: number, by: number, what: string) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a}, not ${b}`);
const boxIs = (a: readonly number[], b: readonly number[], by: number, what: string) => b.forEach((x, i) => near(a[i]!, x, by, `${what}, side ${i}`));

const INSIDE = `
  import { readFileSync } from "node:fs";
  import { getOC, importSTEP, measureVolume } from "replicad";
  import { boxOf, initKernel } from "@gerarden-cad/brep";
  await initKernel();
  getOC().Interface_Static.SetCVal("xstep.cascade.unit", "MM");
  const all = await importSTEP(new Blob([readFileSync(process.argv[1])]));
  const mm = 25.4, out = (all.solids ?? [all]).map((s) => {
    const check = new (getOC().BRepCheck_Analyzer)(s.wrapped);
    return { valid: check.IsValid(), volume: measureVolume(s) / mm ** 3, box: boxOf(s).map((x) => x / mm),
      edges: s.edges.map((e) => ({ kind: e.geomType, length: e.length / mm, mid: [e.pointAt(0.5).x / mm, e.pointAt(0.5).y / mm, e.pointAt(0.5).z / mm] })) };
  });
  console.log(JSON.stringify(out));`;
interface Body { valid: boolean; volume: number; box: number[]; edges: { kind: string; length: number; mid: number[] }[] }
/** The solids of a STEP file, as a program that has just started reads them, in inches. */
function fresh(step: Uint8Array): Body[] {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-bent-")), file = path.join(dir, "a.step");
  try {
    fs.writeFileSync(file, step);
    return JSON.parse(execFileSync(process.execPath, ["--input-type=module", "-e", INSIDE, file], { cwd: import.meta.dirname, encoding: "utf8" })) as Body[];
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
type Tri = number[][];
/** The volume inside triangles, their box, and how many of their sides have no other side against them: none, when they are closed. */
function ofTriangles(tris: Tri[]) {
  const o = tris[0]![0]!, box = [Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity], sides = new Map<string, number>();
  const key = (p: number[]) => p.map((x) => Math.round(x * 2e4)).join(); // CAD: a mesh is stored in float32
  let volume = 0;
  for (const t of tris) {
    for (const p of t) p.forEach((x, k) => { box[2 * k] = Math.min(box[2 * k]!, x); box[2 * k + 1] = Math.max(box[2 * k + 1]!, x); });
    const [p, q, r] = t.map((c) => c.map((x, k) => x - o[k]!)) as [number[], number[], number[]];
    volume += (p[0]! * (q[1]! * r[2]! - q[2]! * r[1]!) + p[1]! * (q[2]! * r[0]! - q[0]! * r[2]!) + p[2]! * (q[0]! * r[1]! - q[1]! * r[0]!)) / 6;
    for (const [i, j] of [[0, 1], [1, 2], [2, 0]] as const) {
      const a = key(t[i]!), b = key(t[j]!);
      if (a === b) continue;
      const [k, way] = a < b ? [`${a} ${b}`, 1] : [`${b} ${a}`, -1];
      sides.set(k, (sides.get(k) ?? 0) + way);
    }
  }
  return { volume, box, open: [...sides.values()].filter((n) => n).length };
}
function stlTriangles(b: Uint8Array): Tri[] {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  return Array.from({ length: v.getUint32(80, true) }, (_, t) => [0, 1, 2].map((c) => [0, 1, 2].map((k) => v.getFloat32(84 + 50 * t + 12 + 12 * c + 4 * k, true) / 25.4)));
}
/** Each named thing of a GLB: its triangles in inches, Z up as the model, and its look. Read from the file's own numbers. */
function glbThings(b: Uint8Array): Map<string, { tris: Tri[]; look: string }> {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), js = v.getUint32(12, true), bin = 20 + js + 8;
  const f = JSON.parse(new TextDecoder().decode(b.subarray(20, 20 + js))) as { nodes: { name: string; mesh?: number; translation: number[] }[]; meshes: { primitives: { attributes: { POSITION: number }; indices: number; material: number }[] }[]; accessors: { bufferView: number; count: number }[]; bufferViews: { byteOffset: number }[]; materials: { name: string }[] };
  const things = f.nodes.filter((n) => n.mesh !== undefined);
  assert.equal(new Set(things.map((n) => n.name)).size, things.length, "no two of one name");
  return new Map(things.map((n) => {
    const [{ attributes, indices, material }] = f.meshes[n.mesh!]!.primitives as [{ attributes: { POSITION: number }; indices: number; material: number }];
    const from = (a: number) => bin + f.bufferViews[f.accessors[a]!.bufferView]!.byteOffset;
    const p = from(attributes.POSITION), ix = from(indices);
    const at = (i: number) => { const [x, y, z] = [0, 1, 2].map((k) => (v.getFloat32(p + 12 * i + 4 * k, true) + n.translation[k]!) / 0.0254) as [number, number, number]; return [x, -z, y]; };
    return [n.name, { look: f.materials[material]!.name, tris: Array.from({ length: f.accessors[indices]!.count / 3 }, (_, t) => [0, 1, 2].map((k) => at(v.getUint32(ix + 4 * (3 * t + k), true)))) }] as const;
  }));
}

before(() => initKernel());

test("E08 E57: a bent plate turned and moved beside a tube and a modelled block: the STEP, read in a fresh program, the GLB and the STL each have every part once, by name, the plate where the screen has it", async () => {
  // On the front plane its 12 is along X and its 6 up; the face you see is at Y -3.5, the plate behind it, and the lip comes forward, its end 2 from the back of the plate.
  const d = design([plate("Tray", { plane: "front", at: [-10.0625, -3.5, 2] }), lip("Tray"), tube, ...block()]);
  const want = [-10.0625, 1.9375, -3.5 + T - 2, -3.5 + T, 2, 8];
  const screen = (await solidsOf({ design: d })).solids.find((s) => s.name === "Tray")!;
  boxIs(screen.box, want, 5e-3, "the screen"); // its mesh is 0.005 in fine
  const { parts } = buildDesign(d), lines = solidsWith(parts), e = await exportsOf(d, shopSolids(walk(d).drawn, lines));

  const names = ["Drawn / Post 16", "Drawn / Tray 12 x 6", "Modelled / Block"], { products } = readStep(new TextDecoder().decode(e.step));
  assert.deepEqual(products.map((p) => p.name).sort(), names);
  assert.equal(products.length, parts.length + lines.length);
  boxIs(products.find((p) => p.name === names[1])!.box, want, 1e-6, "STEP, by our own reader");
  const bodies = fresh(e.step), tray = bodies.find((b) => Math.abs(b.box[0]! + 10.0625) < 1e-4)!;
  assert.deepEqual(bodies.map((b) => b.valid), [true, true, true]);
  near(tray.volume, ONE, 1e-6, "STEP volume");
  boxIs(tray.box, want, 1e-4, "STEP box");

  const things = glbThings(e.glb), all = stlTriangles(e.stl);
  assert.deepEqual([...things.keys()].sort(), names);
  // The STL has no names: the plate's triangles are the ones left of X 2.
  for (const [what, tris] of [["GLB", things.get(names[1]!)!.tris], ["STL", all.filter((t) => t.every((p) => p[0]! < 2))]] as const) {
    const m = ofTriangles(tris);
    near(m.volume, ONE, 1e-3 * ONE, `${what} volume`); // a mesh is flats, so a round face reads a little under
    boxIs(m.box, want, 1e-4, `${what} box`);
    assert.equal(m.open, 0, `${what} is closed`);
  }
  // The lists have the flat's weight: 12 x (8 - 4 T + pi / 2 x 1.4 T) x T.
  near(parts.filter(isWeighed).reduce((a, p) => a + (p.name.startsWith("Tray") ? weight(p) : 0), 0), 12 * (8 - 4 * T + PI / 2 * 1.4 * T) * T * 0.2836, 1e-6, "weight");
  assert.equal(cutListCSV(cutList(parts)).match(/Tray \(bent\)/g)?.length, 1);
});

/** The laser's lines and arcs by their middles, from the DXF's own numbers, moved so the flat's lower left corner is at 0, 0. */
function cutMiddles(dxf: string, w: number, h: number) {
  const out: number[][] = [], groups = dxf.split("\r\n");
  for (let i = groups.indexOf("ENTITIES") + 1; i < groups.length; ) {
    const kind = groups[i + 1]!, g = new Map<string, string>();
    for (i += 2; i < groups.length && groups[i] !== "0"; i += 2) g.set(groups[i]!, groups[i + 1]!);
    if (g.get("8") !== "0") continue;
    const [x, y, x1, y1, r, a0, a1] = ["10", "20", "11", "21", "40", "50", "51"].map((k) => Number(g.get(k))) as [number, number, number, number, number, number, number];
    const turn = (((a1 - a0) % 360) + 360) % 360, a = (a0 + turn / 2) * PI / 180;
    if (kind === "LINE") out.push([(x + x1) / 2, (y + y1) / 2, Math.hypot(x1 - x, y1 - y)]);
    if (kind === "ARC") out.push([x + r * Math.cos(a), y + r * Math.sin(a), r * turn * PI / 180]);
    if (kind === "CIRCLE") throw new Error("a flat's holes are cut as arcs");
  }
  return out.map(([x, y, l]) => [x! + w / 2, y! + h / 2, l!]).sort((a, b) => a[0]! - b[0]! || a[1]! - b[1]!);
}
const pieces = (drawn: unknown[], qty = 1) => { const { design: d, parts } = buildDesign(design(drawn, qty)); return [{ design: d, parts }]; };
const forming = async (ps: Parameters<typeof laserPack>[0]) => {
  const pack = laserPack(ps), bents: Bents[] = [];
  for (const p of ps) bents.push((await exportsOf(p.design)).bent);
  return { pack, files: await formingFiles(ps, pack, bents) };
};

test("E33 E39: the forming shop's file is the plate folded and its flat beside it, both sound and by name, the flat the outline the laser cuts, closed", async () => {
  // A lip stopped 1 in short at both ends, a hole and a round ended slot in it, a hole and a square slot in the plate, and a notch.
  const cuts = { holes: [{ x: 3, y: 1, d: 0.5 }], slots: [{ x: 6, y: 1, w: 1, h: 0.5, r: 0.25 }] };
  const base = { plane: "front", at: [-10.0625, -3.5, 2], holes: [{ x: 3, y: 3, d: 0.5 }], slots: [{ x: 8, y: 3, w: 1, h: 0.5, r: 0 }], notches: [{ edge: "top", at: 6, w: 1, depth: 0.5 }] };
  const { pack, files } = await forming(pieces([plate("Tray", base), lip("Tray", "bottom", { from: 1, to: 1, ...cuts })]));
  // The flat is 6 + 2 less 4 T, and pi / 2 x 1.4 T for the bend: 7.7846.
  const h = 8 - 4 * T + PI / 2 * 1.4 * T, area = 12 * 6 - 10 * 2 * T - 2 * T * 3 * T - 3 * PI / 16 - 0.25 - 1, leg = 10 * (2 - 2 * T);
  assert.deepEqual([pack.files.map((f) => f.name), files.map((f) => f.name)], [["Tray 12 x 7.7846 - 11ga - QTY 1.dxf"], ["Tray 12 x 7.7846 - 11ga - QTY 1.step"]]);
  const { products } = readStep(new TextDecoder().decode(files[0]!.step));
  assert.deepEqual(products.map((p) => p.name), ["Tray / folded", "Tray / flat"]);
  boxIs(products[0]!.box, [0, 12, 0, 6, 0, 2], 1e-6, "folded, as it is folded and not where the design has it");
  boxIs(products[1]!.box, [13, 25, 0, h, 0, T], 1e-6, "the flat, 1 in to its right");
  const [folded, flat] = fresh(files[0]!.step) as [Body, Body];
  assert.deepEqual([folded.valid, flat.valid], [true, true]);
  near(folded.volume, (area + leg + 10 * PI / 2 * 1.5 * T) * T, 1e-6, "folded volume");
  near(flat.volume, (area + leg + 10 * PI / 2 * 1.4 * T) * T, 1e-6, "flat volume");
  // Every line and arc of the laser file is an edge of the flat's underside, and there is no other: 18 lines round the outside (the
  // left and right, 5 along the top and its notch, 2 beside the slots, 3 a slot, and the lip's 3), 4 arcs a hole, 4 lines, and 4 arcs and 2 lines.
  const dxf = pack.files[0]!.text, cut = cutMiddles(dxf, 12, h);
  assert.deepEqual(looseEnds(dxf, "0"), []);
  const under = flat.edges.filter((e) => Math.abs(e.mid[2]!) < 1e-6);
  assert.equal(under.length, cut.length);
  assert.equal(cut.length, 18 + 2 * 4 + 4 + 6);
  for (const [x, y, l] of cut) assert.ok(under.some((e) => Math.abs(e.length - l!) < 1e-5 && Math.hypot(e.mid[0]! - 13 - x!, e.mid[1]! - y!) < 1e-5), `${x}, ${y} is not on the flat`);
});

test("E33: two plates the same are one forming file with the laser file's quantity, one that differs is a second, each with its own flat", async () => {
  // Big twice in a design made 3 times is 6; Small is 10 x 5 with a 1-1/2 in lip.
  const drawn = [plate("Big"), lip("Big"), plate("Big 2", { at: [0, 20, 1] }), lip("Big 2"), plate("Small", { at: [20, 0, 1], w: 10, h: 5 }), lip("Small", "bottom", { height: 1.5 })];
  const [piece] = pieces(drawn, 3), alike = piece!.parts.map((p) => (p.shape === "sheet" && p.laser === "Big 2" ? { ...p, laser: "Big" } : p));
  const { pack, files } = await forming([{ ...piece!, parts: alike }]);
  assert.deepEqual(files.map((f) => f.name), ["Big 12 x 7.7846 - 11ga - QTY 6.step", "Small 10 x 6.2846 - 11ga - QTY 3.step"]);
  assert.deepEqual(files.map((f) => f.name.replace(".step", ".dxf")), pack.files.map((f) => f.name));
  const flats = files.map((f) => readStep(new TextDecoder().decode(f.step)).products[1]!.box);
  for (const [i, w, h] of [[0, 12, 6 + 2], [1, 10, 5 + 1.5]] as const) boxIs(flats[i]!, [w + 1, 2 * w + 1, 0, h - 4 * T + PI / 2 * 1.4 * T, 0, T], 1e-6, files[i]!.name);
  assert.deepEqual((await forming(pieces([plate("Flat")]))).files, [], "a flat plate has none");
});

test("E33: two pieces of a job each have a plate called Tray, of two sizes: each forming file has the fold and the flat of its own", async () => {
  const { files } = await forming([...pieces([plate("Tray"), lip("Tray")]), ...pieces([plate("Tray", { w: 10, h: 5 }), lip("Tray", "bottom", { height: 1.5 })])]);
  assert.deepEqual(files.map((f) => [f.name, ...readStep(new TextDecoder().decode(f.step)).products.map((p) => Math.round(p.box[1]! - p.box[0]!))]),
    [["Tray 10 x 6.2846 - 11ga - QTY 1.step", 10, 10], ["Tray 12 x 7.7846 - 11ga - QTY 1.step", 12, 12]]);
});

test("a long plate name fits a file's name and is whole in the STEP; two names that differ in a letter's case are refused, not one file over the other", async () => {
  const long = `Wrap ${"for the left side of the frame ".repeat(12)}end`, { files } = await forming(pieces([plate(long), lip(long)]));
  assert.ok(Buffer.byteLength(files[0]!.name) <= 255 && files[0]!.name.endsWith(" 12 x 7.7846 - 11ga - QTY 1.step"), files[0]!.name);
  assert.deepEqual(readStep(new TextDecoder().decode(files[0]!.step)).products.map((p) => p.name), [`${long} / folded`, `${long} / flat`]);
  await assert.rejects(forming([...pieces([plate("Tray"), lip("Tray")]), ...pieces([plate("TRAY"), lip("TRAY")])]), /Two different laser parts would both be called "TRAY/);
});

test("E57: two bent plates of one name are told apart in the GLB, and each has the look of the sheet it is made of", async () => {
  const d = design([plate("Tray"), lip("Tray"), plate("Tray 12 x 6", { at: [20, 0, 1] }), lip("Tray 12 x 6"), plate("Side", { at: [40, 0, 1], w: 8 }), lip("Side")]);
  const things = glbThings((await exportsOf(d)).glb);
  assert.deepEqual([...things.keys()], ["Drawn / Tray 12 x 6 (1 of 2)", "Drawn / Tray 12 x 6 (2 of 2)", "Drawn / Side 8 x 6"]);
  const plain = glbThings((await exportsOf(design([plate("Flat")]))).glb);
  assert.deepEqual(new Set([...things.values()].map((t) => t.look)), new Set([...plain.values()].map((t) => t.look)));
});

test("a GLB or an STL asked for with no folds is refused by the plate's name, never made with its flat", () => {
  const { parts } = buildDesign(design([plate("Tray"), lip("Tray")]));
  for (const make of [glb, stl]) assert.throws(() => make(parts, "Tray"), /Tray 12 x 6/);
});

test("E08: a bent plate whose mesh fails is refused by its name, with the first cause kept", async () => {
  let shape = makeBox([0, 0, 0], [1, 1, 1]) as object;
  while (!Object.hasOwn(shape, "mesh")) shape = Object.getPrototypeOf(shape) as object;
  const of = shape as { mesh: unknown }, real = of.mesh, stop = new Error("the modeller stopped");
  of.mesh = () => { throw stop; };
  try {
    await assert.rejects(exportsOf(design([plate("Tray"), lip("Tray")])), (e: Error) => /^"Tray 12 x 6" folded into a shape that could not be proven right, so no STEP, GLB or STL file was written/.test(e.message) && e.cause === stop);
  } finally { of.mesh = real; }
});

test("the forming shop's file is made of the shapes the design's own files have: nothing is folded again for it", async () => {
  const ps = pieces([plate("Tray"), lip("Tray"), plate("Side", { at: [20, 0, 1], w: 8 }), lip("Side")]), { bent } = await exportsOf(ps[0]!.design), fuse = getOC().BRepAlgoAPI_Fuse.prototype, real = fuse.Shape;
  fuse.Shape = () => { throw new Error("folded again"); };
  try { assert.equal((await formingFiles(ps, laserPack(ps), [bent])).length, 2); } finally { fuse.Shape = real; }
});
