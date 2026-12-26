// Step 4.15: one part, one flat face or one sketch saved alone (docs/errors E08, E20, E37, E47). Every file is read back by our own
// readers and measured against sizes worked by hand, and against the same part in the whole set.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildDesign, profileOf, SCHEMA, sketchTools as T, solidsWith, stock, type Design, type DrawnSketch } from "@gerarden-cad/core";
import { dxfIn, initKernel, openStep, solidsMade } from "@gerarden-cad/brep";
import { exportsOf, laserPack, shopSolids } from "@gerarden-cad/shop";
import { block, stepBytes } from "../../brep/test/outside-files.ts";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-save-out-"));
process.env.IVALDI_DATA = path.join(root, "data");
process.env.IVALDI_BACKUP = "off";
const { oneFile, putFile } = await import("../src/save-out.ts");
const { onlyIfBuilt } = await import("../src/solids.ts");
const { keep, fingerprint } = await import("../src/kept.ts");
before(() => initKernel());
after(() => fs.rmSync(root, { recursive: true, force: true }));

const design = (drawn: unknown[], more: object = {}) => ({ schema: SCHEMA, customer: "Shop Stock", job: "Save", item: "Stand", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn, ...more }) as unknown as Design;
const rect = (name: string, at: [number, number, number], w: number, h: number, plane: "top" | "front" | "side" = "top"): DrawnSketch => {
  const s = structuredClone(T.rectangle(T.newSketch(name, plane, at), [0, 0], [w, h]).sketch);
  Object.assign(s.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: w }, k7: { size: "l2", value: h } });
  return s;
};
const box = (name: string, at: [number, number, number], w: number, h: number, distance: number, plane?: "top" | "front" | "side") =>
  [rect(`${name} sketch`, at, w, h, plane), { kind: "extrude", name, sketch: `${name} sketch`, distance, way: "toward" }];
/** A 6 x 4 plate of 11 ga lying flat, its one 1/2 in hole 1 in from the left and 1 in from the front: told apart from its mirror picture. */
const PLATE = { kind: "plate", name: "Plate", stock: "sheet 11ga", plane: "top", at: [6, 0, 0.1196], w: 6, h: 4, holes: [{ x: 1, y: 1, d: 0.5 }] };
const near = (got: number, want: number, what: string, by = 1e-6) => assert.ok(Math.abs(got - want) <= by, `${what}: ${got}, by hand ${want}`);
const text = (bytes: Uint8Array) => Buffer.from(bytes).toString("utf8");
/** A DXF read back as a sketch, and that as an outline from its lower left corner. */
const read = (bytes: Uint8Array) => { const d = dxfIn(bytes, "back.dxf", { name: "Back" }); assert.equal(d.unit, "in"); return { ...d, ...profileOf(d.sketch) }; };
const holesOf = (bytes: Uint8Array) => read(bytes).holes.map(({ x, y, d }) => [x, y, d].map((n) => Math.round(n * 1e5) / 1e5)).sort((a, b) => a[0]! - b[0]!);
async function step(bytes: Uint8Array) {
  const { box: b, volume, bodies, unit } = await openStep(bytes, "back.step");
  assert.equal(unit, "in");
  return { volume, box: [...b], bodies: bodies.length };
}
const at = (got: readonly number[], want: readonly number[], what: string, by?: number) => { assert.equal(got.length, want.length, what); want.forEach((x, i) => near(got[i]!, x, `${what} [${i}]`, by)); };
const refused = (drawn: unknown[], ask: Parameters<typeof oneFile>[1], words: RegExp) => assert.rejects(oneFile(design(drawn), ask), (e: Error) => { assert.equal(e.name, "Refusal", e.stack); assert.match(e.message, words); assert.match(e.message, /Nothing was written\.|is not finished|take it out\./); return true; });

test("one leg of a table Ivaldi draws itself: its STEP is its steel, and its STL is letter for letter what the whole set has of it", { timeout: 120000 }, async () => {
  const table = design([], { template: "table.leg@1", params: { kind: "end" } }), was = structuredClone(table), { parts } = buildDesign(table);
  const legs = parts.filter((p) => p.shape === "linear" && /leg/i.test(p.role)), [leg] = legs;
  assert.ok(leg?.shape === "linear" && legs.length === 4, parts.map((p) => p.role).join(", "));
  const one = await oneFile(table, { what: "part", name: leg.role, as: "step" }), got = await step(one.bytes);
  assert.equal(got.bodies, 1);
  near(got.box[5]! - got.box[4]!, leg.length, "how tall the leg is");
  const whole = await exportsOf(table), stl = await oneFile(table, { what: "part", name: leg.id, as: "stl" });
  const mine = Buffer.from(stl.bytes).subarray(84); // CAD: an STL's title and count
  assert.ok(mine.length > 0 && Buffer.from(whole.stl).includes(mine), "the leg's triangles are in the whole set's STL");
  assert.match(text(stl.bytes.subarray(0, 80)), /\(Ivaldi CAD, mm\)/);
  const { w, h, wall: t } = stock(leg.stock) as { w: number; h: number; wall: number };
  near(got.volume, (w * h - (w - 2 * t) * (h - 2 * t)) * leg.length, "the leg's steel"); // CAD: a tube's wall on each side
  assert.deepEqual(table, was);
});

test("copies with one name: the name alone never picks one, its number does, and the answer says how many there are", { timeout: 120000 }, async () => {
  const bed = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "../../../fixtures/beds/king.design.json"), "utf8")) as Design, name = "1x1 Picket Headboard 28";
  await assert.rejects(oneFile(bed, { what: "part", name, as: "step" }), /16 parts are called "1x1 Picket Headboard 28".*: p5 \(headboard\.picket\.1\), p6 .*Nothing was written/);
  const one = await oneFile(bed, { what: "part", name: "p6", as: "stl" });
  assert.match(one.lines.join("\n"), /16 parts of the design have this name; the file is one of them/);
  assert.equal(one.saved, name);
});

test("a drilled plate: its DXF is the laser's own file, its hole where it was drilled, and its STEP and STL are its steel", { timeout: 120000 }, async () => {
  const d = design([PLATE, ...box("Block", [0, 0, 0], 6, 4, 1)]), one = await oneFile(d, { what: "face", name: "Plate" });
  const [laser] = laserPack([{ design: d, parts: buildDesign(d).parts }]).files;
  assert.equal(text(one.bytes), laser!.text);
  assert.equal(one.file, laser!.name);
  assert.equal(one.seen, "above");
  at(read(one.bytes).size, [6, 4], "the outline");
  assert.deepEqual(holesOf(one.bytes), [[1, 1, 0.5]]);
  const got = await step((await oneFile(d, { what: "part", name: "Plate", as: "step" })).bytes);
  near(got.volume, (24 - Math.PI / 16) * 0.1196, "the plate's steel"); // CAD: a 1/2 in hole is pi/16 sq in
  at(got.box, [6, 12, 0, 4, 0, 0.1196], "where the plate is");
});

test("a face is seen square on from outside: the same plate from above and from below, each its own way round", { timeout: 120000 }, async () => {
  const save = (face: string, plate: object = PLATE) => oneFile(design([plate]), { what: "face", name: "Plate", face });
  const top = await save("top"), under = await save("bottom");
  assert.deepEqual([top.seen, holesOf(top.bytes)], ["above", [[1, 1, 0.5]]]);
  // From below, right stays right and the front is up: the hole is 1 in from the left and 3 from the bottom.
  assert.deepEqual([under.seen, holesOf(under.bytes)], ["below", [[1, 3, 0.5]]]);
  assert.deepEqual((await save("near")).bytes, top.bytes);
  // "top" is the side of the room, never the plate's own edge of that name, which looks to the back.
  at(read((await save("back")).bytes).size, [6, 0.1196], "the back edge");
  // Taller than wide, it is turned a quarter, never turned over. Stood up it is seen from the front.
  const tall = await save("front", { ...PLATE, plane: "front", at: [0, 0, 0], w: 4, h: 6 });
  assert.equal(tall.seen, "the front");
  at(read(tall.bytes).size, [6, 4], "the tall plate, lying down");
  assert.deepEqual(holesOf(tall.bytes), [[5, 1, 0.5]]);
  await refused([PLATE], { what: "face", name: "Plate", face: "hole 1" }, /round or bent.*STEP or an STL.*"near" \(seen from above\)/s);
  await refused([PLATE], { what: "face", name: "Plate", face: "lid" }, /has no face called "lid".*Its flat faces: /s);
});

test("a part drawn solid: its volume, its laser outline when it is a sheet, and one face with its hole and rounded corners", { timeout: 120000 }, async () => {
  const drawn = [...box("Block", [0, 0, 0], 6, 4, 1), { kind: "fillet", name: "Ease", into: "Block", edges: { straightAxis: "Z" }, r: 0.25 }, { kind: "sketch", name: "Bolt", plane: "top", at: [0, 0, 1], points: { p1: [1, 1] }, items: { o1: { circle: "p1", d: 0.5 } }, locks: { k1: { fixed: "p1" }, k2: { size: "o1", value: 0.5 } } }, { kind: "hole", name: "Drill", sketch: "Bolt", into: "Block", depth: "through" }];
  const d = design(drawn), got = await step((await oneFile(d, { what: "part", name: "Block", as: "step" })).bytes);
  near(got.volume, 24 - (4 - Math.PI) * 0.0625 - Math.PI / 16, "the block"); // CAD: four 1/4 in corners and a 1/2 in hole
  at(got.box, [0, 6, 0, 4, 0, 1], "where the block is");
  const above = await oneFile(d, { what: "face", name: "Block", face: "top" }), r = read(above.bytes);
  at(r.size, [6, 4], "the top");
  assert.deepEqual(holesOf(above.bytes), [[1, 1, 0.5]]);
  const arcs = r.outline.outer.filter((s) => s.kind === "arc").map((s) => [s.c[0], s.c[1], Math.hypot(s.a[0] - s.c[0], s.a[1] - s.c[1])].map((n) => Math.round(n * 1e4) / 1e4).join(" ")).sort();
  assert.deepEqual(arcs, ["0.25 0.25 0.25", "0.25 3.75 0.25", "5.75 0.25 0.25", "5.75 3.75 0.25"]);
  await refused(drawn, { what: "face", name: "Block" }, /no laser outline: it is 1 in thick.*Say which face.*STEP or an STL/s);
  await refused(drawn, { what: "part", name: "Drill", as: "step" }, /"Drill" is a step of "Block".*Save "Block"/);
  await refused(drawn, { what: "part", name: "Bolt", as: "step" }, /is a sketch, not a part/);

  // Pushed out the thickness of a sheet, it is cut by the laser: the same file as in the whole set.
  const thin = design(box("Pad", [0, 0, 0], 5, 3, 0.1196)), { parts } = buildDesign(thin);
  await onlyIfBuilt(thin);
  const pad = await oneFile(thin, { what: "face", name: "Pad" }), [laser] = laserPack([{ design: thin, parts, solids: shopSolids(thin.drawn!, solidsWith(parts)) }]).files;
  assert.deepEqual([text(pad.bytes), pad.file, pad.seen], [laser!.text, laser!.name, "above"]);
});

test("a part with a mirrored hole: both holes on their own side, in the face and in the steel", { timeout: 120000 }, async () => {
  const seed = { kind: "sketch", name: "Seed", plane: "front", at: [0, 0, 0], points: { p1: [2.25, 1.5] }, items: { o1: { circle: "p1", d: 0.75 } }, locks: { k1: { fixed: "p1" }, k2: { size: "o1", value: 0.75 } } };
  const drawn = [...box("Bar", [0, 0, 0], 8, 7, 0.75, "front"), seed, { kind: "hole", name: "Bores", sketch: "Seed", into: "Bar", depth: "through", mirror: { axis: "y", at: 3 } }], d = design(drawn);
  const face = await oneFile(d, { what: "face", name: "Bar", face: "front" });
  assert.equal(face.seen, "the front");
  at(read(face.bytes).size, [8, 7], "the bar");
  assert.deepEqual(holesOf(face.bytes).sort((a, b) => a[1]! - b[1]!), [[2.25, 1.5, 0.75], [2.25, 4.5, 0.75]]);
  near((await step((await oneFile(d, { what: "part", name: "Bar", as: "step" })).bytes)).volume, (56 - 2 * Math.PI * 0.375 ** 2) * 0.75, "the bar less two bores"); // CAD: two round holes
});

test("every arc bends the right way (E20): an 8 x 4 plate with round corners, a hole and a half round bite is 30.0617 sq in after its trip through a DXF", { timeout: 120000 }, async () => {
  // Its corners p1 to p10 from the lower left round, the middles of its corners p11 to p14, of the bite p15 and of the hole p16.
  const xy = [[1, 0], [7, 0], [8, 1], [8, 3], [7, 4], [3.75, 4], [2.25, 4], [1, 4], [0, 3], [0, 1], [7, 1], [7, 3], [1, 3], [1, 1], [3, 4], [6, 1.5]], points = Object.fromEntries(xy.map((p, i) => [`p${i + 1}`, p]));
  const items = { l1: { line: ["p1", "p2"] }, a1: { arc: ["p11", "p2", "p3"] }, l2: { line: ["p3", "p4"] }, a2: { arc: ["p12", "p4", "p5"] }, l3: { line: ["p5", "p6"] }, a3: { arc: ["p15", "p7", "p6"] }, l4: { line: ["p7", "p8"] },
    a4: { arc: ["p13", "p8", "p9"] }, l5: { line: ["p9", "p10"] }, a5: { arc: ["p14", "p10", "p1"] }, o1: { circle: "p16", d: 0.5 } };
  const held = (k: DrawnSketch) => ({ ...k, locks: Object.fromEntries([...Object.keys(k.points).map((p, i) => [`k${i + 1}`, { fixed: p }]), ...Object.entries(k.items).flatMap(([id, it]) => ("circle" in it ? [["k999", { size: id, value: it.d }]] : []))]) });
  const d = design([held({ kind: "sketch", name: "Outline", plane: "top", at: [0, 0, 0], points, items } as unknown as DrawnSketch), { kind: "extrude", name: "Plate", sketch: "Outline", distance: 1, way: "toward" }]);
  for (const one of [await oneFile(d, { what: "face", name: "Plate", face: "top" }), await oneFile(d, { what: "sketch", name: "Outline" })]) {
    const back = read(one.bytes), arcs = back.outline.outer.filter((s) => s.kind === "arc").map((s) => [...s.c, Math.hypot(s.a[0] - s.c[0], s.a[1] - s.c[1])].map((n) => Math.round(n * 1e4) / 1e4).join(" ")).sort();
    assert.deepEqual(arcs, ["1 1 1", "1 3 1", "3 4 0.75", "7 1 1", "7 3 1"]);
    assert.deepEqual(holesOf(one.bytes), [[6, 1.5, 0.5]]);
    // Pushed out 1 in, what came back holds as many cubic inches as its outline has square ones.
    const again = await oneFile(design([held({ ...back.sketch, name: "Again", plane: "top", at: [0, 0, 0] }), { kind: "extrude", name: "Block", sketch: "Again", distance: 1, way: "toward" }]), { what: "part", name: "Block", as: "step" });
    near((await step(again.bytes)).volume, 30.0617, "its area", 1e-4);
  }
});

test("a leaning face lies flat in its file: its true size, not its shadow", { timeout: 120000 }, async () => {
  // A wedge 3 wide and 4 high, 2 deep: its slope is 5 long.
  const sk = { kind: "sketch", name: "Wedge sketch", plane: "front", at: [0, 0, 0], points: { p1: [0, 0], p2: [3, 0], p3: [0, 4] }, items: { l1: { line: ["p1", "p2"] }, l2: { line: ["p2", "p3"] }, l3: { line: ["p3", "p1"] } },
    locks: { k1: { fixed: "p1" }, k2: { fixed: "p2" }, k3: { fixed: "p3" } } };
  const one = await oneFile(design([sk, { kind: "extrude", name: "Wedge", sketch: "Wedge sketch", distance: 2 }]), { what: "face", name: "Wedge", face: "Wedge > l2" });
  at(read(one.bytes).size, [5, 2], "the slope");
});

test("a bought part from a STEP: its steel comes out again as STEP, a face of it as DXF, and it has no laser outline", { timeout: 120000 }, async () => {
  const bytes = await stepBytes([{ shape: block(0, 0, 0, 1, 2, 3) }, { shape: block(1, 0, 0, 1, 1, 1) }]);
  keep(bytes, "step");
  const drawn = [PLATE, { kind: "bought", name: "Caster", file: { name: "caster.step", sha256: fingerprint(bytes) }, at: [12, 0, 0], weight: 2 }];
  const d = design(drawn), one = await oneFile(d, { what: "part", name: "Caster", as: "step" });
  const side = await oneFile(d, { what: "face", name: "Caster", face: "body 1 face #4" }), got = await step(one.bytes);
  near(got.volume, 7, "both bodies");
  assert.equal(got.bodies, 2);
  at(got.box, [12, 14, 0, 2, 0, 3], "where it is");
  at(read(side.bytes).size, [3, 2], "its left side, 2 deep and 3 high, lying down");
  await refused(drawn, { what: "face", name: "Caster" }, /no laser outline: it is bought.*Its flat faces/s);
});

test("a sketch: every line, arc and circle at its own place, guides left out, and an open one says it cannot be cut", async () => {
  const points = { p1: [1, 1], p2: [5, 1], p3: [5, 3], p4: [1, 3], p5: [5, 2], p6: [2, 2], p7: [0, 0] };
  const items = { l1: { line: ["p1", "p2"] }, a1: { arc: ["p5", "p2", "p3"] }, l2: { line: ["p3", "p4"] }, l3: { line: ["p4", "p1"] }, o1: { circle: "p6", d: 0.5 }, l4: { line: ["p7", "p1"], construction: true } };
  const sk = { kind: "sketch", name: "Tab", plane: "side", at: [0, 0, 0], points, items };
  const one = await oneFile(design([sk]), { what: "sketch", name: "Tab" }), back = dxfIn(one.bytes, "b.dxf", { name: "B" });
  assert.equal(one.seen, "the right");
  assert.match(one.lines.join("\n"), /1 guide line is left out/);
  const r = profileOf(back.sketch);
  at(back.size, [5, 2], "its size"); // 4 and the half circle's 1
  at(r.shift, [1, 1], "its own zero point");
  assert.deepEqual(r.holes.map((h) => [h.x, h.y, h.d]), [[1, 1, 0.5]]);
  const { l3: _, ...open } = items;
  // A drawing may be open or cross itself; the file says so itself, for it travels without the answer.
  const crossed = { ...sk, points: { p1: [0, 0], p2: [5, 0], p3: [0, 12], p4: [6, 8] }, items: { l1: { line: ["p1", "p2"] }, l2: { line: ["p2", "p3"] }, l3: { line: ["p3", "p4"] }, l4: { line: ["p4", "p1"] } } };
  const told = /not one closed outline, so nothing can be cut from it as it is/;
  for (const s of [{ ...sk, items: open }, crossed]) {
    const it = await oneFile(design([s]), { what: "sketch", name: "Tab" });
    assert.match(it.lines.join("\n"), told);
    assert.match(text(it.bytes).split("\r\n")[1]!, told);
  }
  assert.doesNotMatch(text(one.bytes), told);
  await refused([sk], { what: "sketch", name: "Tub" }, /no sketch called "Tub".*"Tab"/);
  await refused([{ ...sk, off: true }], { what: "sketch", name: "Tab" }, /is turned off/);
  await refused([{ ...sk, items: { l4: items.l4 } }], { what: "sketch", name: "Tab" }, /nothing drawn in it but guide lines/);
  await refused([{ ...sk, locks: { k1: { size: "l1", value: 9 } } }], { what: "sketch", name: "Tab" }, /not drawn at the sizes typed/);
});

test("what is off, used up, unfinished or fails a check is refused by name, never another part", { timeout: 120000 }, async () => {
  const two = [...box("Block", [0, 0, 0], 6, 4, 1), ...box("Post", [1, 1, 1], 1, 1, 5)], ask = (name: string) => ({ what: "part" as const, name, as: "step" as const });
  await refused([PLATE, { ...PLATE, name: "Spare", at: [0, 0, 5], off: true }], ask("Spare"), /"Spare" is turned off/);
  await refused([...two, { kind: "combine", name: "Weld", into: "Block", tool: "Post", op: "join" }], ask("Post"), /"Post" was used up in "Weld".*Save "Block"/);
  await refused([PLATE, ...two, ...box("Far", [0, 30, 0], 1, 1, 1), { kind: "combine", name: "Weld", into: "Block", tool: "Far", op: "join" }], ask("Plate"), /is not finished.*"Weld" does not build/s);
  await refused([PLATE], ask("Plat"), /no part called "Plat".*"Plate 6 x 4"/);
  await refused([PLATE, { ...PLATE, name: "Second" }], ask("Plate"), /does not pass every house-rule check/);
  await refused([{ ...PLATE, name: "1/2 plate" }], ask("1/2 plate"), /has a "\/", which would make it a folder path/);
  await refused([], ask("Plate"), /no part called "Plate".*It has no parts yet/);
  await refused([PLATE, { kind: "bought", name: "Lost", file: { name: "lost.step", sha256: "0".repeat(64) }, at: [12, 0, 0], weight: 2 }], ask("Lost"), /"?Lost"?.*lost\.step/s);
  // One name for two parts, and one part's name that is another's number.
  const twice = [PLATE, { ...PLATE, name: "d1", at: [6, 0, 0.2392] }];
  await refused(twice, ask("d1"), /a name of the part "d1 6 x 4", number d2 \(drawn\.2\).*number or role of the part "Plate 6 x 4", number d1 \(drawn\.1\)/);
});

test("a bent plate: its DXF is the flat the laser cuts, with the bend line; a 3D file or one face of it is refused", { timeout: 120000 }, async () => {
  const drawn = [{ ...PLATE, name: "Tray" }, { kind: "flange", name: "Lip", plate: "Tray", edge: "top", height: 2, angle: 90, way: "up" }], d = design(drawn);
  const one = await oneFile(d, { what: "face", name: "Tray" }), [laser] = laserPack([{ design: d, parts: buildDesign(d).parts }]).files;
  assert.equal(text(one.bytes), laser!.text);
  assert.match(text(one.bytes), /BEND/);
  await refused(drawn, { what: "face", name: "Tray", face: "near" }, /bent plate.*flat pattern/);
  for (const as of ["step", "stl"] as const) await assert.rejects(oneFile(d, { what: "part", name: "Tray", as }), /Folded geometry for .* is unavailable/);
});

test("odd names: a file name every disk takes, the right part in it, and the unit still in the title", { timeout: 240000 }, async () => {
  for (const name of ["NUL", "Plate \u{1F529} a&b", "Tisch\u00e9 \u677f", "L".repeat(200), "a.b.c"]) {
    const d = design([{ ...PLATE, name }]), stl = await oneFile(d, { what: "part", name, as: "stl" }), one = await oneFile(d, { what: "part", name, as: "step" });
    assert.ok(Buffer.byteLength(one.file) <= 255 && /\.step$/.test(one.file) && !/[\\/:*?"<>|]/.test(one.file), one.file);
    assert.match(text(stl.bytes.subarray(0, 80)), /\(Ivaldi CAD, mm\)/, name);
    assert.equal(Buffer.from(stl.bytes).readUInt32LE(80) * 50 + 84, stl.bytes.length); // CAD: an STL's own count
    near((await step(one.bytes)).volume, (24 - Math.PI / 16) * 0.1196, name);
    const file = path.join(root, "odd", one.file);
    putFile(file, one.bytes);
    assert.deepEqual(new Uint8Array(fs.readFileSync(file)), one.bytes);
  }
});

test("two hundred parts: saving one makes one, and only one, exact solid", { timeout: 120000 }, async () => {
  const d = design(Array.from({ length: 200 }, (_, i) => ({ ...PLATE, name: `P${i + 1}`, at: [0, 0, 0.1196 * (i + 1)] }))), was = solidsMade();
  const one = await oneFile(d, { what: "part", name: "P150", as: "step" });
  assert.equal(solidsMade() - was, 1);
  near((await step(one.bytes)).box[5]!, 0.1196 * 150, "the one that was asked for", 1e-5);
});

test("a word is first a name, also of what is off, used up or no part; one thing's name that is another's number is refused with both said", { timeout: 120000 }, async () => {
  const ear = { ...PLATE, name: "Ear", at: [6, 0, 0.1196] }, ask = (name: string) => ({ what: "part" as const, name, as: "stl" as const });
  // The review's own case: what is off has the name, and a live plate has it as its number, its role or its long name.
  for (const name of ["d1", "drawn.1", "Ear 6 x 4"]) {
    await refused([ear, { ...PLATE, name, w: 5, off: true }], ask(name), new RegExp(`"${name.replaceAll(".", "\\.")}" is turned off.*"Ear 6 x 4".*d1.*drawn\\.1`, "s"));
    await refused([ear, rect(name, [0, 0, 0], 1, 1)], ask(name), /is a sketch, not a part.*"Ear 6 x 4".*d1.*drawn\.1/s);
  }
  const two = [...box("Block", [0, 0, 0], 6, 4, 1), ...box("d5", [1, 1, 1], 1, 1, 5), { ...PLATE, name: "Ear", at: [6, 0, 0.1196] }, { kind: "combine", name: "Weld", into: "Block", tool: "d5", op: "join" }];
  await refused(two, ask("d5"), /"d5" was used up in "Weld".*"Ear 6 x 4".*d5.*drawn\.5/s);
  // Only when nothing has that name is it a number or a role, and then the answer says whose.
  const d = design([ear]);
  for (const name of ["d1", "drawn.1", "Ear"]) {
    const one = await oneFile(d, ask(name));
    assert.equal(one.saved, "Ear 6 x 4");
    assert.match(one.lines.join("\n"), new RegExp(`"${name}" is the part "Ear 6 x 4", number d1\\.`));
  }
  assert.doesNotMatch((await oneFile(d, ask("Ear 6 x 4"))).lines.join("\n"), /number d1/);
});

test("every face a refusal offers is, typed as it stands, the face and the side it says", { timeout: 120000 }, async () => {
  const bytes = await stepBytes([{ shape: block(0, 0, 0, 1, 2, 3) }]);
  keep(bytes, "step");
  const table = design([], { template: "table.leg@1", params: { kind: "end" } }), leg = buildDesign(table).parts.find((p) => p.shape === "linear" && /leg/i.test(p.role))!;
  const cases: [Design, string, number][] = [
    [table, leg.id, 6], [design([PLATE]), "Plate", 6], [design([{ ...PLATE, plane: "front", at: [0, 0, 0] }]), "Plate", 6], [design([{ ...PLATE, plane: "side", at: [0, 0, 0] }]), "Plate", 6],
    [design([{ kind: "bought", name: "Caster", file: { name: "caster.step", sha256: fingerprint(bytes) }, at: [3, 0, 0], turn: [90, 0, 90], weight: 2 }]), "Caster", 6], [design(box("Block", [0, 0, 0], 6, 4, 1)), "Block", 6],
  ];
  for (const [d, name, least] of cases) {
    const said = await oneFile(d, { what: "face", name, face: "bad" }).then(() => "", (e: Error) => e.message), offered = [...said.matchAll(/"([^"]+)" \(seen from ([^)]+)\)/g)].map((m) => [m[1]!, m[2]!] as const);
    assert.ok(offered.length >= least, `${name}: ${said}`);
    const faces = new Set<string>();
    for (const [face, seen] of offered) {
      const one = await oneFile(d, { what: "face", name, face });
      assert.equal(one.seen, seen, `${name} ${face}: ${one.lines.join(" ")}`);
      faces.add(/^The face "([^"]+)"/m.exec(one.lines.join("\n"))![1]!);
    }
    assert.equal(faces.size, offered.length, `${name}: ${[...faces].join(", ")}`);
  }
});

test("on a disk without links, a write that fails takes away its own half file and never one another save has put there", () => {
  const folder = path.join(root, "no links"), file = path.join(folder, "one.step"), mine = new Uint8Array(100).fill(1), theirs = new Uint8Array([7, 8, 9]);
  const real = { linkSync: fs.linkSync, writeFileSync: fs.writeFileSync, copyFileSync: fs.copyFileSync }, disk = fs as unknown as Record<string, unknown>;
  const full = () => Object.assign(new Error("full"), { code: "ENOSPC" });
  let meanwhile = () => {}, faults = 1;
  const breaks = () => { faults--; meanwhile(); throw full(); };
  disk.linkSync = () => { throw Object.assign(new Error("no links"), { code: "ENOTSUP" }); };
  disk.writeFileSync = (to: string | number, data: Uint8Array, how: object) => { if (typeof to !== "number" || !faults) return real.writeFileSync(to, data, how); fs.writeSync(to, data.subarray(0, 1)); return breaks(); };
  disk.copyFileSync = (a: string, b: string, how: number) => { real.copyFileSync(a, b, how); if (faults) breaks(); };
  try {
    assert.throws(() => putFile(file, mine), /the disk is full.*Nothing was written/);
    assert.deepEqual(fs.readdirSync(folder), [], "no half file");
    // The half file goes, and another save of that name finishes before the first one hears that it failed.
    faults = 1; meanwhile = () => { fs.renameSync(file, path.join(root, "aside")); putFile(file, theirs); };
    assert.throws(() => putFile(file, mine), /the disk is full/);
    assert.deepEqual(new Uint8Array(fs.readFileSync(file)), theirs);
    assert.throws(() => putFile(file, mine), /is there already/);
    putFile(path.join(folder, "two.step"), mine);
    assert.deepEqual(new Uint8Array(fs.readFileSync(path.join(folder, "two.step"))), mine);
    assert.deepEqual(fs.readdirSync(folder).sort(), ["one.step", "two.step"]);
  } finally { Object.assign(disk, real); }
});

test("a file is never written over, and a write that fails leaves nothing behind", () => {
  const folder = path.join(root, "put"), file = path.join(folder, "one.step"), bytes = new Uint8Array([1, 2, 3]);
  putFile(file, bytes);
  assert.throws(() => putFile(file, new Uint8Array([9])), /is there already.*Nothing was written/);
  assert.deepEqual([...fs.readFileSync(file)], [1, 2, 3]);
  assert.throws(() => putFile(path.join(folder, "two.step"), new Uint8Array()), /came out empty/);
  assert.throws(() => putFile(path.join(file, "in.step"), bytes), /could not be written: a file stands where its folder should be/);
  fs.symlinkSync(path.join(root, "elsewhere.step"), path.join(folder, "link.step"));
  assert.throws(() => putFile(path.join(folder, "link.step"), bytes), /is there already/);
  assert.ok(!fs.existsSync(path.join(root, "elsewhere.step")));
  const real = fs.writeFileSync;
  (fs as { writeFileSync: unknown }).writeFileSync = (at: string, data: Uint8Array, how: object) => { real(at, data.subarray(0, 1), how); throw Object.assign(new Error("full"), { code: "ENOSPC" }); };
  try { assert.throws(() => putFile(path.join(folder, "three.step"), bytes), /three\.step" could not be written: the disk is full/); } finally { (fs as { writeFileSync: unknown }).writeFileSync = real; }
  assert.deepEqual(fs.readdirSync(folder).sort(), ["link.step", "one.step"]);
});
