// Step 2.8b: a solid is a part with a size, a material and a weight. Every weight is worked by hand from its volume.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildAround, buildDesign, checkDesign, countSolids, cutList, Refusal, SCHEMA, sketchTools as T, solidsWith, weightText, type CutList, type Design } from "@gerarden-cad/core";
import { solidsLeftOut, solidsOf } from "../src/solids.ts";

const design = (drawn: unknown[]) => ({ schema: SCHEMA, customer: "Shop Stock", job: "J", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn }) as unknown as Design;
const plate = { kind: "plate", name: "Plate", stock: "sheet 11ga", plane: "top", at: [20, 0, 0.1196], w: 4, h: 4 };
const box = (name: string, x: number) => T.rectangle(T.newSketch(name, "top", [x, 0, 0]), [0, 0], [4, 3]).sketch;
const block = (more = {}, name = "Block", sketch = "S") => ({ kind: "extrude", name, sketch, distance: 2, ...more });
const cut = async (d: Design): Promise<CutList> => { await solidsLeftOut(d); return cutList(buildDesign(d).parts); };
const near = (got: number | null | undefined, want: number) => assert.ok(typeof got === "number" && Math.abs(got - want) < 0.005, `${got} is not ${want}`);

test("a 4 x 3 x 2 block and a 4 x 4 plate of 11 ga are 7.35 lb, and the block says its size, material and volume", async () => {
  const cl = await cut(design([plate, box("S", 0), block()]));
  near(cl.weightLb, 7.35); // 24 x 0.2836 = 6.806, plus 16 x 0.1196 x 0.2836 = 0.543
  assert.deepEqual(cl.solids!.map((s) => [s.name, s.sizeText, s.material, s.why]), [["Block", "4 x 3 x 2", "steel", undefined]]);
  near(cl.solids![0]!.volume, 24);
  assert.equal(weightText(cl.weightLb, cl.solids), "7.35 lb");
});

test("aluminum weighs by its own density, and a material with none shows no weight and says so", async () => {
  near((await cut(design([box("S", 0), block({ material: "aluminum" })]))).weightLb, 2.34); // 24 x 0.0975
  near((await cut(design([box("S", 0), block({ material: "stainless steel" })]))).weightLb, 6.96); // 24 x 0.29
  const cl = await cut(design([plate, box("S", 0), block({ material: "brass" })]));
  assert.equal(cl.solids![0]!.weightLb, null);
  assert.equal(weightText(cl.weightLb, cl.solids), "0.54 lb for the parts that are weighed, 1 solid not weighed (Block: no known density for brass)");
  assert.equal((await solidsOf({ design: design([box("S", 0), block({ material: "brass" })]) })).solids[0]!.weightLb, null);
});

test("a solid nobody has measured says so, and is never 0 lb", () => {
  const cl = cutList(buildDesign(design([box("S", 0), block({ distance: 1.875 })])).parts);
  assert.equal(weightText(cl.weightLb, cl.solids), "weight not known, 1 solid not weighed (Block: not weighed yet)");
  assert.equal(weightText(cl.weightLb, cl.solids, false), "weight not known, 1 solid not weighed");
});

test("turned 30 degrees, grouped with a plate and reopened from its file, the block still weighs 6.81 lb and the total is the sum", async () => {
  const [c, s] = [Math.cos(Math.PI / 6), Math.sin(Math.PI / 6)];
  const at = (x: number, y: number): [number, number] => [x * c - y * s, x * s + y * c];
  let turned = T.newSketch("S", "top", [0, 0, 0]);
  const points = Object.entries({ p1: at(0, 0), p2: at(4, 0), p3: at(4, 3), p4: at(0, 3) });
  turned = { ...turned, points: Object.fromEntries(points), items: { l1: { line: ["p1", "p2"] }, l2: { line: ["p2", "p3"] }, l3: { line: ["p3", "p4"] }, l4: { line: ["p4", "p1"] } } } as typeof turned;
  const d = design([{ ...plate, assembly: "Modelled" }, turned, block()]);
  for (const x of [d, JSON.parse(JSON.stringify(d)) as Design]) {
    const cl = await cut(x);
    near(cl.solids![0]!.weightLb, 6.81);
    near(cl.weightLb, 7.35);
  }
});

test("a Join of two materials is refused by both names; a Cut or an Intersect keeps the material of the part it changes", async () => {
  const two = (op: string, a: string, b: string) => design([box("S", 0), box("S2", 1), block({ material: a }), block({ material: b }, "Pad", "S2"), { kind: "combine", name: "One", into: "Block", tool: "Pad", op }]);
  const said = /"One" joins "Block", which is aluminum, and "Pad", which is steel\. One solid is one material/;
  assert.throws(() => checkDesign(two("join", "aluminum", "steel")), (e) => e instanceof Refusal && said.test(e.message));
  assert.match(buildAround(two("join", "aluminum", "steel")).steps.at(-1)!.why!, said);
  near((await cut(two("join", "aluminum", "aluminum"))).weightLb, 30 * 0.0975); // 5 x 3 x 2
  near((await cut(two("cut", "aluminum", "steel"))).weightLb, 6 * 0.0975); // 1 x 3 x 2 is left
  near((await cut(two("intersect", "aluminum", "steel"))).weightLb, 18 * 0.0975); // 3 x 3 x 2 is shared
});

test("a material is a word on the step that starts the solid, nowhere else", () => {
  for (const material of [5, "", " steel"]) assert.throws(() => checkDesign(design([box("S", 0), block({ material })])), /"material" is what it is made of/);
  assert.throws(() => checkDesign(design([box("S", 0), block(), block({ op: "join", into: "Block", material: "brass" }, "More")])), /give the material to "Block"/);
});

test("a Combine that does not work leaves both solids in the list, each with its weight", async () => {
  const d = design([box("S", 0), box("S2", 40), block(), block({}, "Pad", "S2"), { kind: "combine", name: "One", into: "Block", tool: "Pad", op: "join" }]);
  await solidsLeftOut(d);
  assert.deepEqual(solidsWith(buildDesign(d).parts).map((s) => [s.name, s.weightLb?.toFixed(2)]), [["Block", "6.81"], ["Pad", "6.81"]]);
});

test("a rolled back preview does not change a design's kept weight, and the app and the command weigh it the same", async () => {
  // Drawn 4 wide with a size of 2 on it: the modeller solves the sketch only for a hole, so the same steps can be two shapes.
  const s = box("S", 0);
  Object.assign(s.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 2 }, k7: { size: "l2", value: 3 } });
  const centre = { ...T.newSketch("H", "top", [0, 0, 0]), points: { p1: [1, 1] }, items: { o1: { circle: "p1", d: 0.5 } }, locks: { k1: { fixed: "p1" }, k2: { size: "o1", value: 0.5 } } };
  const hole = { kind: "hole", name: "Hole", sketch: "H", into: "Block", depth: "through" };
  const read = (d: Design) => cutList(buildAround(d).parts).weightLb;
  const off = design([s, block(), centre, { ...hole, off: true }]), waits = design([s, block(), { ...centre, off: true }, hole]), drilled = design([s, block(), centre, hole]);
  for (const d of [off, waits]) {
    await solidsLeftOut(d);
    near(read(d), 6.81); // 4 x 3 x 2
    near((await solidsOf({ design: d })).solids[0]!.weightLb, 6.81);
    for (const other of [d, waits, drilled]) await solidsOf({ design: other, marker: 2 });
    near(read(d), 6.81);
  }
});

test("a solid with a step the modeller refuses or leaves waiting counts nothing, weighs nothing, and is named with the reason", async () => {
  const drill = (x: number) => [T.circle(T.newSketch("Centre", "top", [0, 0, 0]), [x, 1.5], [x + 0.25, 1.5]).sketch, { kind: "hole", name: "Drill", sketch: "Centre", into: "Block", depth: "through" }];
  const two = (off: boolean, x: number) => design([plate, box("S", 0), box("S2", 1.5), block(), block({}, "Pad", "S2"), { kind: "combine", name: "Join", into: "Block", tool: "Pad", op: "join", off }, ...drill(x)]);
  for (const [d, why, pad] of [
    [two(true, 5), /^Drill waits on Join, which is turned off$/, true], // only the joined Pad has steel there
    [two(false, 30), /^Drill does not build: .*does not cut the target part/, false],
  ] as const) {
    assert.ok((await solidsLeftOut(d)).includes("Block"));
    const parts = buildDesign(d).parts, cl = cutList(parts), one = cl.solids!.find((s) => s.name === "Block")!;
    assert.deepEqual([one.weightLb, one.volume, one.sizeText, one.unbuilt], [null, null, "", true]);
    assert.match(one.why!, why);
    near(cl.weightLb, pad ? 7.35 : 0.54);
    assert.equal(countSolids(cl.solids), pad ? 1 : 0);
    assert.match(weightText(cl.weightLb, cl.solids), /1 solid not weighed \(Block: Drill /);
    const shown = (await solidsOf({ design: d })).solids.find((s) => s.name === "Block")!;
    assert.match(shown.unbuilt!, why);
    assert.ok(shown.mesh.indices.length > 0); // the view still draws it as it was before that step
  }
});

test("alike plates stay one line with solids beside them, and each solid has its own line", async () => {
  const cl = await cut(design([plate, { ...plate, name: "Plate 2", at: [30, 0, 0.1196] }, box("S", 0), box("S2", 40), block(), block({}, "Pad", "S2")]));
  assert.deepEqual(cl.laser.map((l) => [l.qty, l.where]), [[2, "Plate, Plate 2"]]);
  assert.deepEqual(cl.solids!.map((s) => s.name), ["Block", "Pad"]);
});
