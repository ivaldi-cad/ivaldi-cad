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

test("Mirror keeps the seed and reflects one sketch coordinate on the same Hole", () => {
  for (const axis of ["x", "y"]) {
    // Local (-1,-2) is world (1,0,1). Reflecting about x=0 or y=-1 moves only that coordinate.
    const sk = { ...circles([-1, -2]), at: [2, 0, 3] };
    const mirror = { axis, at: axis === "x" ? 0 : -1 };
    const list = extrudeFeatures(checkDrawn([plate, body, sk, { ...hole, mirror }])).Plate!;
    assert.deepEqual(list.map((f) => f.sourceName), ["Plate", "Drill"]);
    const built = replay(list);
    assert.deepEqual(built.steps.map((s) => s.status), ["ok", "ok"]);
    assert.ok(Math.abs(volumeOf(built.body!) - (16 - Math.PI / 2)) < 1e-6);
    const centres = built.body!.faces.filter((face) => face.geomType === "CYLINDRE").map((face) => {
      const [a, b] = face.boundingBox.bounds;
      return [0, 2].map((k) => Number(((a[k]! + b[k]!) / 2).toFixed(6)));
    });
    assert.deepEqual(centres.sort(), [[1, 1], axis === "x" ? [3, 1] : [1, 3]]);
  }
});

test("Mirror requires an aligned rectangular extrusion and never switches targets", () => {
  const mirrored = { ...hole, mirror: { axis: "x", at: 2 } };
  const other = { ...body, name: "Other", distance: 2 };
  const lists = extrudeFeatures(checkDrawn([plate, body, other, circles([1, 2]), mirrored]));
  assert.ok(Math.abs(volumeOf(replay(lists.Other!).body!) - 32) < 1e-6);
  const drill = lists.Plate![1]!;
  assert.ok(drill.op === "drill");
  assert.deepEqual(drill.circles, [{ id: "o1", x: 1, y: 2, d: 1 }]);
  const round = T.circle(T.newSketch("Profile", "front", [0, 0, 0]), [2, 2], [4, 2]).sketch;
  for (const drawn of [[round, body, circles([1, 2]), mirrored],
    [plate, body, { ...circles([1, 2]), plane: "top" }, mirrored],
    [plate, body, circles([1, 2]), hole, { ...mirrored, name: "Again" }]]) {
    const list = extrudeFeatures(checkDrawn(drawn)).Plate!;
    const built = replay(list);
    assert.equal(built.steps.at(-1)!.status, "broken");
    assert.match(built.steps.at(-1)!.message!, /rectangular extrude/);
    assert.equal(volumeOf(built.body!), built.steps.at(-2)!.volume);
  }
});

test("Mirror refuses ambiguous settings and unsupported Hole seeds", () => {
  const mirror = { axis: "x", at: 2 };
  const check = (extra: object, sk = circles([1, 2])) => checkDrawn([plate, body, sk, { ...hole, mirror, ...extra }]);
  for (const bad of [null, [], {}, { at: 2 }, { axis: "z", at: 2 }, { axis: "x" }, { axis: "x", at: "2" },
    { axis: "x", at: Infinity }, { ...mirror, ignored: true }]) assert.throws(() => check({ mirror: bad }), /mirror/i);
  assert.throws(() => check({ row: { n: 2 } }), /row/i);
  assert.throws(() => check({ depth: 1 }), /through/i);
  assert.throws(() => check({}, circles([1, 2], [2, 2])), /one/i);
});

test("Mirror refuses coincidence, overlap, contact and misses atomically and skips later cuts", () => {
  for (const [x, at] of [[1, 1], [1, 1.25], [1, 1.5], [1, 2.25], [1, 4], [0.5, 1.5], [-1, 1]] as const) {
    const list = extrudeFeatures(checkDrawn([plate, body, circles([x, 2]), { ...hole, mirror: { axis: "x", at } },
      { ...hole, name: "Later" }])).Plate!;
    const built = replay(list);
    assert.deepEqual(built.steps.map((s) => s.status), ["ok", "broken", "skipped"]);
    assert.match(built.steps[1]!.message!, /mirror/i);
    assert.ok(Math.abs(volumeOf(built.body!) - 16) < 1e-6);
  }
});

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

function directRow() {
  const [blank, drill] = extrudeFeatures(checkDrawn([plate, body, circles([1, 2]), row(2, [2, 0, 0])])).Plate!;
  assert.ok(blank?.op === "extrude" && drill?.op === "drill");
  return { blank, drill };
}

test("direct drill replay also rejects a blind or out-of-plane row", () => {
  const { blank, drill } = directRow();
  const invalidRows: Feature[] = [{ ...drill, depth: 0.5 }, { ...drill, copies: { row: { n: 2, step: [2, 1, 0] } } }];
  invalidRows.forEach((invalid) => {
    const built = replay<Feature>([blank, invalid]);
    assert.equal(built.steps[1]!.status, "broken");
    assert.ok(Math.abs(volumeOf(built.body!) - 16) < 1e-6);
  });
});

test("direct rows refuse invalid diameters before cutting the box", () => {
  const { blank, drill } = directRow();
  for (const d of [-1, 0, NaN, Infinity, -Infinity]) {
    const bad: Feature = { ...drill, circles: [{ ...drill.circles[0]!, d }] };
    const built = replay<Feature>([blank, bad]);
    assert.equal(built.steps[1]!.status, "broken");
    assert.match(built.steps[1]!.message!, /diameter/);
    assert.ok(Math.abs(volumeOf(built.body!) - 16) < 1e-6);
  }
});

test("direct rows work on both signs of every principal axis and require exactly in-plane steps", () => {
  const { blank, drill } = directRow();
  for (const normal of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const) {
    const x = normal[0] ? [0, 1, 0] as const : [1, 0, 0] as const;
    const plane = { ...drill.plane, normal, x };
    const step: [number, number, number] = [2 * x[0], 2 * x[1], 0];
    const build = () => replay<Feature>([{ ...blank, plane }, { ...drill, plane, copies: { row: { n: 2, step } } }]);
    const built = build();
    assert.equal(built.steps[1]!.status, "ok", built.steps[1]!.message);
    assert.ok(Math.abs(volumeOf(built.body!) - (16 - Math.PI / 2)) < 1e-6);
    step[normal.findIndex((v) => v !== 0)] = 1e-15;
    assert.match(build().steps[1]!.message!, /sketch plane/);
  }
});

test("direct rows require principal unit normals but allow an in-plane rotated box", () => {
  const { blank, drill } = directRow();
  for (const normal of [[0, -0.6, 0.8], [0, -1, 1e-12]] as const) {
    const plane = { ...drill.plane, normal };
    const built = replay<Feature>([{ ...blank, plane }, { ...drill, plane }]);
    assert.equal(built.steps[1]!.status, "broken");
    assert.match(built.steps[1]!.message!, /principal/);
    assert.ok(Math.abs(volumeOf(built.body!) - 16) < 1e-6);
  }
  // How long the normal is does not count (step 2.46e): this one is the principal -Y.
  const long = { ...drill.plane, normal: [0, -2, 0] as const };
  assert.ok(Math.abs(volumeOf(replay<Feature>([{ ...blank, plane: long }, { ...drill, plane: long }]).body!) - (16 - Math.PI / 2)) < 1e-6);
  const tilted = { ...drill.plane, normal: [0, -0.6, 0.8] as const };
  // The old dot product rejected this mathematically in-plane step on floating-point roundoff.
  const rounded = replay<Feature>([{ ...blank, plane: tilted }, { ...drill, plane: tilted, copies: { row: { n: 2, step: [0, 1.2, 0.9] } } }]);
  assert.match(rounded.steps[1]!.message!, /principal/);
  // A field that is there with nothing in it is refused (step 2.46e); the ordinary hole has no such field.
  const { copies: _, ...single } = drill;
  assert.match(replay<Feature>([{ ...blank, plane: tilted }, { ...single, plane: tilted, copies: undefined }]).steps[1]!.message!, /this step's copies is \(nothing\)/);
  const ordinary = replay<Feature>([{ ...blank, plane: tilted }, { ...single, plane: tilted }]);
  assert.ok(Math.abs(volumeOf(ordinary.body!) - (16 - Math.PI / 4)) < 1e-6);
  const legacy = replay<Feature>([{ ...blank, plane: tilted }, { op: "hole", plane: tilted, x: 1, y: 2, d: 1, depth: "through", copies: drill.copies }]);
  assert.ok(Math.abs(volumeOf(legacy.body!) - (16 - Math.PI / 2)) < 1e-6);
  const plane = { origin: [0, 0, 0], normal: [0, 0, 1], x: [0.6, 0.8, 0] } as const;
  const rotated = replay<Feature>([{ ...blank, plane }, { ...drill, plane, copies: { row: { n: 2, step: [1.2, 1.6, 0] } } }]);
  assert.equal(rotated.steps[1]!.status, "ok", rotated.steps[1]!.message);
  assert.ok(Math.abs(volumeOf(rotated.body!) - (16 - Math.PI / 2)) < 1e-6);
});

test("row step components respect the design distance limit, undefined copies keep an ordinary Hole", () => {
  const check = (step: number[]) => checkDrawn([plate, body, circles([1, 2]), row(2, step)]);
  check([1000, 0, -1000]);
  for (const step of [[1001, 0, 0], [0, 0, -1001], [1e308, 0, 0]]) assert.throws(() => check(step), /step.*1000/);
  const { blank, drill } = directRow();
  const huge = replay<Feature>([blank, { ...drill, copies: { row: { n: 2, step: [1e308, 0, 0] } } }]);
  assert.match(huge.steps[1]!.message!, /step.*1000/);
  const ordinary = checkDrawn([plate, body, circles([1, 2]), { ...hole, copies: undefined }]);
  assert.deepEqual(extrudeFeatures(ordinary).Plate, features());
  // A malformed copies value passed straight to the adapter must not silently drill just the seed.
  Object.assign(ordinary[3]!, { copies: null });
  const built = replay(extrudeFeatures(ordinary).Plate!);
  assert.equal(built.steps[1]!.status, "broken");
  assert.ok(Math.abs(volumeOf(built.body!) - 16) < 1e-6);
});

test("Row and Mirror are exclusive even for explicitly malformed fields and direct replay", () => {
  const copies = { row: { n: 2, step: [2, 0, 0] } };
  const mirror = { axis: "x", at: 2 };
  const [base, drill] = features();
  for (const extra of [{ copies, mirror }, { copies: null, mirror }, { copies, mirror: undefined },
    { copies: undefined, mirror }, { mirror: undefined }, { copies: false }, { mirror: false }]) {
    assert.throws(() => checkDrawn([plate, body, circles([1, 2]), { ...hole, ...extra }]),
      "copies" in extra && "mirror" in extra ? /copies.*mirror/i : /copies|mirror/i);
    const unchecked = checkDrawn([plate, body, circles([1, 2]), hole]);
    unchecked[3] = Object.assign({ ...unchecked[3]! }, extra);
    assert.equal(replay(extrudeFeatures(unchecked).Plate!).steps[1]!.status, "broken");
    const built = replay([base!, { ...drill, ...extra } as Feature]);
    assert.equal(built.steps[1]!.status, "broken");
    assert.equal(volumeOf(built.body!), built.steps[0]!.volume);
  }
});
