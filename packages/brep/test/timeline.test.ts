// Counterbore and countersink holes, and the engine side of the feature timeline (D6): replay a stored list with a
// roll-back marker, say which step broke and why, and edit, insert, move or remove a step as pure list changes.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { initKernel, insertStep, moveStep, removeStep, replaceStep, replay, runFeatures, volumeOf, type Feature } from "../src/index.ts";

before(() => initKernel());
const close = (a: number, b: number, tol = 1e-6, what = "") => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what} ${a} against ${b}`);
const XY = { origin: [0, 0, 0], x: [1, 0, 0], normal: [0, 0, 1] } as const;
const TOP = { origin: [0, 0, 4], x: [1, 0, 0], normal: [0, 0, 1] } as const;
const plate: Feature = { op: "extrude", plane: XY, region: { outer: { rect: [-5, -5, 5, 5] } }, depth: 4, mode: "new" };
const PI = Math.PI;

test("a counterbore: the bore is cut from the face, the hole carries on below it", () => {
  const v = volumeOf(runFeatures([plate, { op: "hole", plane: TOP, x: 0, y: 0, d: 1, depth: 2, bore: { d: 2, depth: 0.5 } }]));
  close(v, 400 - PI * (0.25 * 2 + 0.75 * 0.5));
});

test("a countersink: a cone of the given angle widens the mouth", () => {
  const v = volumeOf(runFeatures([plate, { op: "hole", plane: TOP, x: 0, y: 0, d: 1, depth: 2, sink: { d: 2, angle: 90 } }]));
  close(v, 400 - PI * (0.5 + (0.5 / 3) * 1.75 - 0.125), 1e-4);
});

test("a counterbore wider than nothing, or deeper than the hole, is refused in plain words", () => {
  assert.throws(() => runFeatures([plate, { op: "hole", plane: TOP, x: 0, y: 0, d: 2, depth: 2, bore: { d: 1, depth: 0.5 } }]), /counterbore.*wider/i);
  assert.throws(() => runFeatures([plate, { op: "hole", plane: TOP, x: 0, y: 0, d: 1, depth: 1, bore: { d: 2, depth: 1.5 } }]), /counterbore.*deeper/i);
});

const list = (): Feature[] => [plate, { op: "hole", plane: TOP, x: 0, y: 0, d: 1, depth: "through" }, { op: "fillet", r: 0.5, edges: { dir: "Z" } }];

test("replay builds every step and gives the volume after each", () => {
  const r = replay(list());
  assert.deepEqual(r.steps.map((s) => s.status), ["ok", "ok", "ok"]);
  close(r.steps[0]!.volume!, 400);
  close(volumeOf(r.body!), volumeOf(runFeatures(list())));
});

test("rolling back to a step shows the part as it was then; later steps are marked rolled back, not lost", () => {
  const r = replay(list(), { upTo: 1 });
  assert.deepEqual(r.steps.map((s) => s.status), ["ok", "ok", "rolled back"]);
  close(volumeOf(r.body!), 400 - PI * 0.25 * 4);
  assert.equal(r.steps.length, 3);
});

test("a broken step says why, and the steps after it say they were not built", () => {
  const bad = replaceStep(list(), 2, { op: "fillet", r: 50, edges: { dir: "Z" } });
  const r = replay(bad);
  assert.deepEqual(r.steps.map((s) => s.status), ["ok", "ok", "broken"]);
  assert.match(r.steps[2]!.message!, /Step 3 \(fillet\)/);
  close(volumeOf(r.body!), 400 - PI * 0.25 * 4, 1e-6, "the part stays as the last good step left it");
  const more = replay([...bad, { op: "chamfer", d: 0.1, edges: "all" }]);
  assert.equal(more.steps[3]!.status, "skipped");
  assert.match(more.steps[3]!.message!, /step 3/i);
});

test("a broken first step leaves no part and every later step skipped", () => {
  const r = replay([{ ...plate, region: { outer: { polygon: [[0, 0], [1, 1]] } } } as Feature, list()[1]!]);
  assert.equal(r.body, null);
  assert.deepEqual(r.steps.map((s) => s.status), ["broken", "skipped"]);
});

test("editing an early step rebuilds the rest: a wider plate, the same hole and fillet", () => {
  const wide = replaceStep(list(), 0, { ...plate, region: { outer: { rect: [-10, -10, 10, 10] } } } as Feature);
  const r = replay(wide);
  assert.deepEqual(r.steps.map((s) => s.status), ["ok", "ok", "ok"]);
  close(r.steps[0]!.volume!, 20 * 20 * 4);
});

test("insert, move and remove are list changes that leave the original alone", () => {
  const a = list();
  const chamfer: Feature = { op: "chamfer", d: 0.1, edges: { dir: "Z" } };
  const ins = insertStep(a, 1, chamfer);
  assert.equal(a.length, 3);
  assert.deepEqual(ins.map((f) => f.op), ["extrude", "chamfer", "hole", "fillet"]);
  assert.deepEqual(moveStep(a, 2, 1).map((f) => f.op), ["extrude", "fillet", "hole"]);
  assert.deepEqual(removeStep(a, 1).map((f) => f.op), ["extrude", "fillet"]);
  assert.throws(() => removeStep(a, 7), /no step 8/i);
  // Reordered so the fillet comes before the hole is still a good part: the engine builds it, whatever the order.
  assert.deepEqual(replay(moveStep(a, 2, 1)).steps.map((s) => s.status), ["ok", "ok", "ok"]);
});

test("a roll-back marker past the end, or before the first step, is refused", () => {
  assert.throws(() => replay(list(), { upTo: 9 }), /no step 10/i);
  assert.throws(() => replay(list(), { upTo: -1 }), /no step 0/i);
});

test("STEP out of a feature-built body: named, in inches, and it reads back the same (v1 item 4, exact STEP out)", async () => {
  const { stepOfBodies, stepIn } = await import("../src/index.ts");
  const body = runFeatures([plate, { op: "hole", plane: TOP, x: 0, y: 0, d: 1, depth: "through" }]);
  const text = await stepOfBodies([{ name: "Test plate", shape: body }]).text();
  assert.match(text, /Test plate/);
  const [back] = await stepIn(new Blob([text]));
  close(back!.volume, volumeOf(body), 1e-6);
  assert.deepEqual(back!.box.map((v) => Math.round(v * 1e6) / 1e6), [-5, 5, -5, 5, 0, 4]);
  assert.throws(() => stepOfBodies([]), /nothing to export/i);
});
