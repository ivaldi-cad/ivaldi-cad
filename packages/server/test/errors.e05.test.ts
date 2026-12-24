// Row E05 of docs/errors: the clash check on the real shapes, and the gap. Numbers worked by hand: a 1 in bar through 1/4 in is pi / 16.
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { initKernel, runFeatures, type Feature, type PlaneSpec } from "@gerarden-cad/brep";
import { cast, getOC, type Shape3D } from "replicad";
import { meeting, unsound } from "../src/solid-checks.ts";

before(() => initKernel());
const at = (origin: [number, number, number], x: [number, number, number] = [1, 0, 0], normal: [number, number, number] = [0, 0, 1]): PlaneSpec => ({ origin, x, normal });
const block = (o: [number, number, number], w: number, h: number, depth: number, hole = 0): Shape3D =>
  runFeatures([{ op: "extrude", plane: at(o), region: { outer: { rect: [0, 0, w, h] }, ...(hole ? { holes: [{ circle: { x: w / 2, y: h / 2, r: hole / 2 } }] } : {}) }, depth, mode: "new" }]);
/** A round bar d across from its lower end, leaning `lean` degrees towards +X. */
const bar = (o: [number, number, number], long: number, lean = 0, d = 1): Shape3D => {
  const [c, s] = [Math.cos(lean * Math.PI / 180), Math.sin(lean * Math.PI / 180)];
  return runFeatures([{ op: "extrude", plane: at(o, [c, 0, -s], [s, 0, c]), region: { outer: { circle: { x: 0, y: 0, r: d / 2 } } }, depth: long, mode: "new" }]);
};
const plate = () => block([0, 0, 0], 12, 12, 0.25);
/** Both ways round, the same answer to 0.0001 in, or nearer. near: too near a limit to call. */
function meet(a: Shape3D, b: Shape3D, volume: number, depth: number, gap: number, to = 1e-4, near = false) {
  for (const m of [meeting(a, b), meeting(b, a)]) {
    assert.ok(m, "the modeller is not sure");
    for (const [what, got, want] of [["shared", m.volume, volume], ["deep", m.depth, depth], ["gap", m.gap, gap]] as const) assert.ok(Math.abs(got - want) < to, `${what} ${got}, worked by hand ${want}`);
    assert.equal(m.near ?? false, near, `${m.depth} deep: too near the limit to call`);
  }
}
const THROUGH = Math.PI / 16;

test("E05: 0.19635 cu in and 0.25 deep, a 1 in round bar through a 12 x 12 x 0.25 in plate, both orders", () => meet(plate(), bar([6, 6, -3], 6), THROUGH, 0.25, 0));

test("E05: 0 cu in and gap 0, the bar standing on the plate, and lying against its edge", () => {
  meet(plate(), bar([6, 6, 0.25], 6), 0, 0, 0);
  meet(plate(), bar([12.5, 6, -3], 6), 0, 0, 0);
});

test("E05: gap 0.01 in and 0 cu in, the bar held 0.01 clear", () => {
  meet(plate(), bar([6, 6, 0.26], 6), 0, 0, 0.01);
  meet(plate(), bar([12.51, 6, -3], 6), 0, 0, 0.01);
});

test("E05: 0.19638 cu in, the bar leaning 1 degree through the plate", () => meet(plate(), bar([6, 6, -3], 6, 1), THROUGH / Math.cos(Math.PI / 180), 0.25, 0));

test("E05: gap 0.4 in, a 1 in bar loose inside a 1.8 in hole; 0.1 off its middle the gap is 0.3; against the wall it touches", () => {
  const tube = block([0, 0, 0], 2, 2, 10, 1.8);
  meet(tube, bar([1, 1, 1], 6), 0, 0, 0.4);
  meet(tube, bar([1.1, 1, 1], 6), 0, 0, 0.3);
  meet(tube, bar([1.4, 1, 1], 6), 0, 0, 0);
});

test("E05: 0 cu in, a 1 in bar in its own 1 in hole touches it all round; 0.0002 tight it is as deep as the skin, not as the plate", () => {
  const holed = block([0, 0, 0], 12, 12, 0.25, 1);
  meet(holed, bar([6, 6, -3], 6), 0, 0, 0);
  const m = meeting(holed, bar([6, 6, -3], 6, 0, 1.0004))!;
  assert.ok(m.depth < 0.0003 && Math.abs(m.volume - Math.PI * (0.5002 ** 2 - 0.25) * 0.25) < 1e-6, JSON.stringify(m));
});

const sheet = () => block([0, 0, 0], 12, 12, 0.0598, 1), ring = (d: number) => Math.PI / 4 * (d * d - 1) * 0.0598;

test("E05: 0.00205 in, a 1.0041 pin through a 1 in hole in 16 gauge: the ring they share is as deep as it is thick, its ends left out", () =>
  meet(sheet(), bar([6, 6, -1], 2, 0, 1.0041), 0.000385917, 0.00205, 0, 1e-6));

test("E05: 0.0025 in, a pin the size of its hole 0.0025 off its middle: as deep as the crescent is at its thickest", () => {
  for (const [dx, dy] of [[0.0025, 0], [0, 0.0025], [0.0015, 0.002]] as const) meet(sheet(), bar([6 + dx, 6 + dy, -1], 2), 0.0001495, 0.0025, 0, 2e-5);
});

test("E05: 0.0021 in, a 1 in bar an inch long lying that far into a plate: the lowest point of the round is not passed over", () => {
  const lying = runFeatures([{ op: "extrude", plane: at([5, 6, 0.25 + 0.5 - 0.0021], [0, 1, 0], [1, 0, 0]), region: { outer: { circle: { x: 0, y: 0, r: 0.5 } } }, depth: 1, mode: "new" }]);
  meet(plate(), lying, 0.000128, 0.0021, 0, 3e-5);
});

test("E05: 0.0018 to 0.002 in on a round part is too near the limit to call; under it, a fit, a touch and flat parts are called", () => {
  for (const d of [1.0037, 1.0039, 1.00398]) meet(sheet(), bar([6, 6, -1], 2, 0, d), ring(d), (d - 1) / 2, 0, 1e-6, true);
  for (const d of [1.0002, 1.001, 1.0035]) meet(sheet(), bar([6, 6, -1], 2, 0, d), ring(d), (d - 1) / 2, 0, 1e-6);
  for (const d of [1, 0.9995, 0.997]) meet(sheet(), bar([6, 6, -1], 2, 0, d), 0, 0, (1 - d) / 2, 1e-6); // the size of its hole, and loose in it
  meet(sheet(), bar([6.0015, 6, -1], 2, 0, 0.997), 0, 0, 0, 1e-6); // loose, and against one side
  meet(plate(), block([5, 5, 0.25 - 0.0019], 0.5, 0.5, 1), 0.000475, 0.0019, 0, 1e-6); // flat faces: exact
});

test("E05: 0.2233 cu in, a disc and a rod across its rim that the modeller sees only one way round: the right amount or not sure, never apart", () => {
  const turned = (origin: [number, number, number], normal: [number, number, number], rect: [number, number, number, number], dir: [number, number]): Feature =>
    ({ op: "revolve", plane: at(origin, [1, 0, 0], normal), region: { outer: { rect } }, axis: { origin: [0, 0], dir }, angle: 360, mode: "new" });
  const disc = runFeatures([turned([0, 0, 0], [0, -1, 0], [0, 0, 1, 1], [1, 0])]), rod = runFeatures([turned([0.5, 0, -1], [0, 0, 1], [0, -2, 0.5, 0], [0, 1])]);
  for (const m of [meeting(disc, rod), meeting(rod, disc)]) assert.ok(m === null || Math.abs(m.volume - 0.2233) < 1e-4, JSON.stringify(m));
});

test("an open box, a box turned inside out and a sound one: the first two are named for what is wrong", () => {
  const sound = block([0, 0, 0], 2, 2, 2), oc = getOC();
  assert.equal(unsound(sound), undefined);
  const made = (faces: Shape3D["faces"], reversed = false) => {
    const sew = new oc.BRepBuilderAPI_Sewing(1e-6, true, true, true, false); // CAD: inches
    for (const f of faces) sew.Add(f.wrapped);
    sew.Perform();
    const shell = oc.TopoDS.Shell(sew.SewedShape()), solid = new oc.BRepBuilderAPI_MakeSolid(shell).Solid();
    return cast(reversed ? solid.Reversed() : solid) as Shape3D;
  };
  assert.match(unsound(made(sound.faces.slice(1)))!, /open/);
  assert.match(unsound(made(sound.faces, true))!, /inside out|bad/);
});
