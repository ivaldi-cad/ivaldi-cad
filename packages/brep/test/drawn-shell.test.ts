import { before, test } from "node:test";
import assert from "node:assert/strict";
import { checkDrawn, checkSavedShells, sketchTools as T, type DrawnShell } from "@gerarden-cad/core";
import { extrudeFeatures, initKernel, replay, volumeOf } from "../src/index.ts";

before(() => initKernel());

const profile = T.rectangle(T.newSketch("Profile", "top", [2, -7, 11]), [0, 0], [8, 6]).sketch;
const box = { kind: "extrude", name: "Box", sketch: profile.name, distance: 4, way: "toward" } as const;
const shell: DrawnShell = { kind: "shell", name: "Open", into: box.name, open: { axis: "Z", side: "max" }, thickness: 0.5 };
const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} against ${b}`);

test("Shell follows each world side and preserves the outer box and five half-inch walls", () => {
  for (const axis of ["X", "Y", "Z"] as const) for (const side of ["min", "max"] as const) {
    const drawn = checkDrawn([profile, box, { ...shell, open: { axis, side } }]);
    checkSavedShells(drawn);
    const r = replay(extrudeFeatures(drawn).Box!);
    assert.equal(r.steps[1]!.status, "ok", r.steps[1]!.message);
    const body = r.body!;
    assert.equal(body.solids.length, 1);
    assert.equal(body.faces.length, 11);
    close(volumeOf(body), 192 - { X: 7.5 * 5 * 3, Y: 7 * 5.5 * 3, Z: 7 * 5 * 3.5 }[axis]);
    for (const [i, lo, hi] of [[0, 2, 10], [1, -7, -1], [2, 11, 15]] as const) {
      const planes = body.faces.filter(f => Math.abs(f.normalAt().toTuple()[i]) > 0.999999)
        .map(f => f.center.toTuple()[i]).sort((a, b) => a - b);
      const expected = [lo, lo + 0.5, hi - 0.5, hi];
      if ("XYZ"[i] === axis) expected.splice(side === "min" ? 1 : 2, 1);
      assert.equal(planes.length, expected.length);
      expected.forEach((x, j) => close(planes[j]!, x));
    }
  }
});

test("Shell opening follows a resized extrusion and a broken wall skips subsequent changes", () => {
  for (const distance of [4, 0.25, 5]) {
    const drawn = checkDrawn([profile, { ...box, distance }, shell]);
    const features = extrudeFeatures(drawn).Box!;
    if (distance < shell.thickness) {
      const r = replay([...features, features[1]!]);
      assert.deepEqual(r.steps.map(s => s.status), ["ok", "broken", "skipped"]);
      close(volumeOf(r.body!), 48 * distance);
    } else {
      const r = replay(features);
      assert.equal(r.steps[1]!.status, "ok");
      close(volumeOf(r.body!), 48 * distance - 35 * (distance - 0.5));
      const rim = r.body!.faces.find(f => f.wires.length === 2);
      close(rim!.center.toTuple()[2], 11 + distance);
    }
  }
});

test("Shell refuses malformed selectors, modified targets and non-boxes", () => {
  assert.throws(() => checkDrawn([profile, box, { ...shell, kind: "shel" }]), /"shel"/);
  for (const open of [null, [], { axis: "X" }, { axis: "x", side: "min" }, { ...shell.open, at: 15 }]) {
    assert.throws(() => checkDrawn([profile, box, { ...shell, open }]), /open|at/);
  }
  for (const thickness of [NaN, Infinity, "1", undefined]) {
    assert.throws(() => checkDrawn([profile, box, { ...shell, thickness }]), /thickness/);
  }
  assert.throws(() => checkDrawn([profile, shell, box]), /earlier/);
  assert.throws(() => checkDrawn([profile, { ...box, off: true }, shell]), /earlier/);
  assert.throws(() => checkDrawn([profile, box, shell, { ...shell, name: "Second" }]), /unmodified/);
  const circle = T.circle(T.newSketch("Profile", "top", [0, 0, 0]), [0, 0], [1, 0]).sketch;
  const drawn = checkDrawn([circle, box, shell]);
  assert.throws(() => checkSavedShells(drawn), /rectangular box/);
  const r = replay(extrudeFeatures(drawn).Box!);
  assert.equal(r.steps[1]!.status, "broken");
  assert.match(r.steps[1]!.message!, /rectangular box/);
  close(volumeOf(r.body!), 4 * Math.PI);
});

test("Shell uses the same clearance in saved and replayed boxes across sketch planes", () => {
  for (const [plane, axis] of [["top", "Z"], ["front", "Y"], ["side", "X"]] as const) {
    for (const [distance, thickness] of [[4, 3 - 5e-8], [0.5000001, 0.5], [4, 1e-7]] as const) {
      const drawn = checkDrawn([{ ...profile, plane }, { ...box, distance }, { ...shell, thickness, open: { axis, side: "min" } }]);
      assert.throws(() => checkSavedShells(drawn), /thickness/);
      const r = replay(extrudeFeatures(drawn).Box!);
      assert.equal(r.steps[1]!.status, "broken");
      close(volumeOf(r.body!), 48 * distance);
    }
  }
});
