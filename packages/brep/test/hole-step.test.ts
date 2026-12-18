import { before, test } from "node:test";
import assert from "node:assert/strict";
import { Compound } from "replicad";
import { checkDrawn, sketchTools as T } from "@gerarden-cad/core";
import { extrudeFeatures, initKernel, replay, volumeOf, type Feature } from "../src/index.ts";

before(() => initKernel());

const plate = T.rectangle(T.newSketch("Profile", "front", [0, 0, 0]), [0, 0], [4, 4]).sketch;
const body = { kind: "extrude", name: "Plate", sketch: "Profile", distance: 1 };
const hole = { kind: "hole", name: "Drill", sketch: "Circles", into: "Plate", depth: "through" };
const circles = (...centres: [number, number][]) => centres.reduce(
  (sk, [x, y]) => T.circle(sk, [x, y], [x + 0.5, y]).sketch, T.newSketch("Circles", "front", [0, 0, 0]));
const features = (sk = circles([1, 2]), depth: number | "through" = "through") =>
  extrudeFeatures(checkDrawn([plate, body, sk, { ...hole, depth }])).Plate!;

test("a drawn Hole drills each non-construction circle at its own diameter and depth", () => {
  const sk = circles([1, 2], [3, 3], [8, 8]);
  sk.items.o2 = { circle: "p2", d: 0.5 };
  sk.items.o3 = { circle: "p3", d: 1, construction: true };
  for (const depth of [0.25, 3, "through"] as const) {
    const built = replay(features(sk, depth));
    assert.deepEqual(built.steps.map((s) => s.status), ["ok", "ok"]);
    const cut = (depth === 0.25 ? 0.25 : 1) * Math.PI * (0.5 ** 2 + 0.25 ** 2);
    assert.ok(Math.abs(volumeOf(built.body!) - (16 - cut)) < 1e-6);
  }
});

test("a circle that misses refuses the whole Hole and leaves the previous body intact", () => {
  const built = replay(features(circles([1, 2], [7, 7])));
  assert.deepEqual(built.steps.map((s) => s.status), ["ok", "broken"]);
  assert.match(built.steps[1]!.message!, /o2.*does not cut.*target/i);
  assert.ok(Math.abs(volumeOf(built.body!) - 16) < 1e-6);
});

test("blind depth starts at the circle plane and drills away, regardless of extrude direction", () => {
  const sk = circles([1, 2]);
  const cut = (way: string, depth: number | "through", placement = sk) =>
    replay(extrudeFeatures(checkDrawn([plate, { ...body, way }, placement, { ...hole, depth }])).Plate!);

  for (const [way, thickness] of [["away", 0.75], ["both", 0.5], ["toward", 0]] as const) {
    const blind = cut(way, 0.75);
    assert.equal(blind.steps[1]!.status, thickness ? "ok" : "broken", way);
    assert.ok(Math.abs(volumeOf(blind.body!) - (16 - Math.PI / 4 * thickness)) < 1e-6, way);
    const through = cut(way, "through");
    assert.equal(through.steps[1]!.status, "ok", way);
    assert.ok(Math.abs(volumeOf(through.body!) - (16 - Math.PI / 4)) < 1e-6, way);
  }

  // The front plane's normal points along -Y. Place the circles on the toward extrude's outer face.
  const fromFace = cut("toward", 0.75, { ...sk, at: [0, -1, 0] });
  assert.equal(fromFace.steps[1]!.status, "ok");
  assert.ok(Math.abs(volumeOf(fromFace.body!) - (16 - Math.PI / 4 * 0.75)) < 1e-6);
});

test("Hole requires an earlier active circle sketch, an earlier modelled part and a valid depth", () => {
  const sk = circles([1, 2]);
  assert.throws(() => checkDrawn([plate, body, { ...sk, items: {} }, hole]), /no non-construction circles/);
  assert.throws(() => checkDrawn([plate, sk, hole, body]), /earlier new extrude or revolve/);
  assert.throws(() => checkDrawn([plate, { ...body, off: true }, sk, hole]), /turned off/);
  assert.throws(() => checkDrawn([plate, body, { ...sk, off: true }, hole]), /turned off/);
  for (const depth of [0, -1, Infinity, 1001, "1/2"]) {
    assert.throws(() => checkDrawn([plate, body, sk, { ...hole, depth }]), /depth/i);
  }
});

const row = (n: number, step: number[]) => ({ ...hole, copies: { row: { n, step } } });

test("through rows count the seed once at both limits and follow a world step in the sketch plane", () => {
  for (const n of [2, 32]) {
    const long = T.rectangle(T.newSketch("Profile", "front", [0, 0, 0]), [0, 0], [4, 64]).sketch;
    const sk = circles([2, 63], [7, 7]);
    sk.items.o2 = { circle: "p2", d: 1, construction: true };
    const steps = [long, body, sk, row(n, [0, 0, -2])];
    const built = replay(extrudeFeatures(checkDrawn(steps)).Plate!);
    assert.deepEqual(built.steps.map((s) => s.status), ["ok", "ok"], built.steps[1]?.message);
    assert.equal(built.body!.solids.length, 1);
    const centres = built.body!.faces.filter((f) => f.geomType === "CYLINDRE").map((f) => f.center.z).sort((a, b) => b - a);
    assert.equal(centres.length, n);
    centres.forEach((z, i) => assert.ok(Math.abs(z - (63 - 2 * i)) < 1e-6));
    assert.ok(Math.abs(volumeOf(built.body!) - (256 - n * Math.PI / 4)) < 1e-6);
    const off = replay(extrudeFeatures(checkDrawn([...steps.slice(0, 3), { ...steps[3], off: true }])).Plate!);
    assert.equal(off.steps.length, 1);
    assert.ok(Math.abs(volumeOf(off.body!) - 256) < 1e-6);
  }
});

test("an unchanged second kernel cut discards the successful seed cut", (t) => {
  const list = extrudeFeatures(checkDrawn([plate, body, circles([1, 2]), row(2, [2, 0, 0])])).Plate!;
  const cut = t.mock.method(Compound.prototype, "cut", function (this: Compound) { return this; });
  const built = replay(list);
  assert.equal(cut.mock.callCount(), 1);
  assert.deepEqual(built.steps.map((s) => s.status), ["ok", "broken"]);
  assert.match(built.steps[1]!.message!, /did not cut every through hole/);
  assert.ok(Math.abs(volumeOf(built.body!) - 16) < 1e-6);
});

test("malformed, out-of-plane, blind and multi-seed rows are refused before replay", () => {
  const valid = row(2, [2, 0, 0]);
  const check = (step: unknown, sk = circles([1, 2])) => checkDrawn([plate, body, sk, step]);
  for (const n of [0, 1, 2.5, 33, Infinity]) assert.throws(() => check(row(n, [2, 0, 0])), /2.*32/);
  for (const step of [[], [1, 2], [1, 0, 0, 0], [0, 0, 0], [1, 1, 0], [NaN, 0, 1], [Infinity, 0, 0], ["2", 0, 0]]) {
    assert.throws(() => check({ ...hole, copies: { row: { n: 2, step } } }), /step/);
  }
  for (const copies of [null, [], {}, { circle: {} }, { row: null }, { ...valid.copies, mirror: {} }, { row: { ...valid.copies.row, axis: "Z" } }]) {
    assert.throws(() => check({ ...hole, copies }), /row|copies/);
  }
  assert.throws(() => check({ ...valid, depth: 1 }), /through/);
  assert.throws(() => check(valid, circles([1, 2], [3, 2])), /one non-construction/);
});

test("a touching, overlapping, clipped or missed row keeps the whole previous solid and skips later steps", () => {
  for (const pitch of [0.75, 1, 1.25, 1.4, 2]) {
    const list = extrudeFeatures(checkDrawn([plate, body, circles([1, 2]), row(3, [pitch, 0, 0]), { ...hole, name: "Later" }])).Plate!;
    const built = replay(list);
    assert.deepEqual(built.steps.map((s) => s.status), ["ok", "broken", "skipped"]);
    assert.match(built.steps[1]!.message!, pitch <= 1 ? /touch|overlap/ : /instance 3/);
    assert.ok(Math.abs(volumeOf(built.body!) - 16) < 1e-6);
    assert.equal(built.body!.faces.length, 6);
  }
  const modified = replay(extrudeFeatures(checkDrawn([plate, body, circles([1, 2]), { ...hole, name: "First" }, row(2, [2, 0, 0])])).Plate!);
  assert.match(modified.steps[2]!.message!, /rectangular box/);
  assert.ok(Math.abs(volumeOf(modified.body!) - (16 - Math.PI / 4)) < 1e-6);
});

test("direct drill replay also rejects a blind or out-of-plane row", () => {
  const [blank, drill] = extrudeFeatures(checkDrawn([plate, body, circles([1, 2]), row(2, [2, 0, 0])])).Plate!;
  assert.ok(blank && drill?.op === "drill");
  const invalidRows: Feature[] = [{ ...drill, depth: 0.5 }, { ...drill, copies: { row: { n: 2, step: [2, 1, 0] } } }];
  invalidRows.forEach((invalid) => {
    const built = replay<Feature>([blank, invalid]);
    assert.equal(built.steps[1]!.status, "broken");
    assert.ok(Math.abs(volumeOf(built.body!) - 16) < 1e-6);
  });
});
