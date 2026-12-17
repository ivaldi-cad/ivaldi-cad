// WORKLIST C2: a revolve step of the drawn list turns its sketch about the sketch's own x or y axis; volumes worked by hand
// (Pappus: area x the path of the centre, or the washer formula for a rectangle).
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { checkDrawn, Refusal, sketchTools as T } from "@gerarden-cad/core";
import { boxOf, extrudeFeatures, initKernel, runFeatures, volumeOf } from "../src/index.ts";

before(() => initKernel());

const rect = (a: [number, number], b: [number, number], plane: "front" | "top" | "side" = "front") => T.rectangle(T.newSketch("S1", plane, [0, 0, 0]), a, b).sketch;
const rev = (o: object) => ({ kind: "revolve", name: "Ring", sketch: "S1", axis: "y", ...o });
const solidOf = (...list: unknown[]) => runFeatures(Object.values(extrudeFeatures(checkDrawn(list)))[0]!);
const r6 = (b: readonly number[]) => b.map((v) => Math.round(v * 1e6) / 1e6);

test("a 2 x 3 rectangle 1 in from the y axis, turned all the way round, is a ring: pi x (3^2 - 1^2) x 3", () => {
  const s = solidOf(rect([1, 0], [3, 3]), rev({}));
  assert.ok(Math.abs(volumeOf(s) - 24 * Math.PI) < 1e-3);
  assert.deepEqual(r6(boxOf(s)), [-3, 3, -3, 3, 0, 3]); // the sketch's y is up (Z) on the front plane
});

test("half a turn is half the volume; about the x axis it is pi x (3^2 - 1^2) x 2", () => {
  assert.ok(Math.abs(volumeOf(solidOf(rect([1, 0], [3, 3]), rev({ angle: 180 }))) - 12 * Math.PI) < 1e-3);
  assert.ok(Math.abs(volumeOf(solidOf(rect([0, 1], [2, 3]), rev({ axis: "x" }))) - 16 * Math.PI) < 1e-3);
});

test("a cut by turning goes to the part it names", () => {
  const cutter = { ...rect([1.5, 0.5], [2.5, 1.5]), name: "S2" };
  const parts = extrudeFeatures(checkDrawn([rect([1, 0], [3, 3]), cutter, rev({}), rev({ name: "Groove", sketch: "S2", op: "cut", into: "Ring" })]));
  assert.deepEqual(Object.keys(parts), ["Ring"]);
  assert.ok(Math.abs(volumeOf(runFeatures(parts.Ring!)) - (24 - 4) * Math.PI) < 1e-3); // the groove is 1 in^2 with its centre 2 in out: 2 x pi x 2 x 1 = 4pi
});

test("checkDrawn refuses a revolve with no axis, a bad angle or a cut with nothing to cut", () => {
  const no = (list: unknown[], why: RegExp) => assert.throws(() => checkDrawn(list), (e: unknown) => e instanceof Refusal && why.test((e as Error).message), String(why));
  no([rect([1, 0], [3, 3]), rev({ axis: "z" })], /"x" or "y"/);
  no([rect([1, 0], [3, 3]), rev({ angle: 0 })], /more than 0 and at most 360/);
  no([rect([1, 0], [3, 3]), rev({ angle: 400 })], /at most 360/);
  no([rect([1, 0], [3, 3]), rev({ op: "cut" })], /changes a new extrude or revolve/);
  no([rect([1, 0], [3, 3]), rev({ degrees: 90 })], /"angle"/);
});
