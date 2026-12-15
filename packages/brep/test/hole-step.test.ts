// WORKLIST C3: a hole step drills each circle of its sketch into the part it names; volumes worked by hand.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { checkDrawn, Refusal, sketchTools as T, type DrawnSketch } from "@gerarden-cad/core";
import { extrudeFeatures, initKernel, runFeatures, volumeOf } from "../src/index.ts";

before(() => initKernel());

// A 4 x 4 plate 1 in thick (front plane: it goes from Y = 0 to 1) and a sketch of two 1 in circles on its front face.
const plate = T.rectangle(T.newSketch("S1", "front", [0, 0, 0]), [0, 0], [4, 4]).sketch;
const circles = (...at: [number, number][]) => at.reduce<DrawnSketch>((s, c) => T.circle(s, c, [c[0] + 0.5, c[1]]).sketch, { ...T.newSketch("S2", "front", [0, 0, 0]) });
const foot = { kind: "extrude", name: "Plate", sketch: "S1", distance: 1 };
const drill = (o: object) => ({ kind: "hole", name: "Holes", sketch: "S2", into: "Plate", depth: "through", ...o });
const volume = (...list: unknown[]) => volumeOf(runFeatures(extrudeFeatures(checkDrawn(list)).Plate!));

test("two 1 in holes through a 4 x 4 x 1 plate leave 16 - 2 x pi x 0.25 = 16 - pi/2", () => {
  assert.ok(Math.abs(volume(plate, circles([1, 1], [3, 3]), foot, drill({})) - (16 - Math.PI / 2)) < 1e-6);
});

test("a blind hole takes pi x 0.25 x depth, and a hole deeper than the part takes the same as through", () => {
  assert.ok(Math.abs(volume(plate, circles([1, 1]), foot, drill({ depth: 0.4 })) - (16 - Math.PI * 0.25 * 0.4)) < 1e-6);
  assert.ok(Math.abs(volume(plate, circles([1, 1]), foot, drill({ depth: 5 })) - (16 - Math.PI * 0.25)) < 1e-6);
});

test("checkDrawn refuses a hole step with no circle, a bad depth, or no part to drill", () => {
  const no = (list: unknown[], why: RegExp) => assert.throws(() => checkDrawn(list), (e: unknown) => e instanceof Refusal && why.test((e as Error).message), String(why));
  no([plate, { ...plate, name: "S2" }, foot, drill({})], /has no circle/);
  no([plate, circles([1, 1]), foot, drill({ depth: 0 })], /more than 0, or "through"/);
  no([plate, circles([1, 1]), foot, drill({ into: undefined })], /into" is missing/);
  no([plate, circles([1, 1]), drill({})], /"into" is "Plate"/);
});
