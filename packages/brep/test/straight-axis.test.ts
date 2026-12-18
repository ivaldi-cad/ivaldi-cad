import { test, before } from "node:test";
import assert from "node:assert/strict";
import { Solid } from "replicad";
import { initKernel, replay, runFeatures, volumeOf, type EdgeSel, type Feature, type PlaneSpec } from "../src/index.ts";

before(() => initKernel());

const XY: PlaneSpec = { origin: [0, 0, 0], x: [1, 0, 0], normal: [0, 0, 1] };
const box = (w = 2, d = 3, h = 4, plane = XY): Feature => ({
  op: "extrude", region: { outer: { rect: [0, 0, w, d] } }, plane, depth: h, mode: "new",
});
const close = (actual: number, expected: number) =>
  assert.ok(Math.abs(actual - expected) < 1e-6, `expected ${expected}, got ${actual}`);

for (const op of ["fillet", "chamfer"] as const) {
  const dress = (edges: EdgeSel, size = 0.5): Feature =>
    op === "fillet" ? { op, edges, r: size } : { op, edges, d: size };
  const removedPerInch = op === "fillet" ? 1 - Math.PI / 4 : 0.5;

  test(`${op} selects all four straight edges on each world axis and follows a moved, resized box`, () => {
    const group = (axis: "X" | "Y" | "Z") => dress({ straightAxis: axis });
    close(volumeOf(runFeatures([box(), group("Z")])), op === "fillet" ? 23.1415926536 : 22);
    for (const [axis, length] of [["X", 2], ["Y", 3], ["Z", 4]] as const) {
      close(volumeOf(runFeatures([box(), group(axis)])), 24 - removedPerInch * length);
    }
    const moved = box(3, 4, 6, { ...XY, origin: [-8, 5, 11], x: [0, 1, 0] });
    close(volumeOf(runFeatures([moved, group("X")])), 72 - removedPerInch * 4);
  });

  test(`${op} keeps the last good body and skips downstream after an empty, unsupported or oversized group`, () => {
    const rotated = box(2, 3, 4, { ...XY, x: [Math.SQRT1_2, Math.SQRT1_2, 0] });
    const cylinder: Feature = { op: "extrude", region: { outer: { circle: { x: 0, y: 0, r: 2 } } }, plane: XY, depth: 4, mode: "new" };
    const skew: Feature = { op: "extrude", region: { outer: { polygon: [[0, 0], [2, 0], [3, 3], [0, 3]] } }, plane: XY, depth: 4, mode: "new" };
    const cases: [Feature, Feature, RegExp, number][] = [
      [rotated, dress({ straightAxis: "X" }), /no eligible straight edges parallel to X/i, 24],
      [cylinder, dress({ straightAxis: "Z" }), /rectangular box/i, 16 * Math.PI],
      [skew, dress({ straightAxis: "Z" }), /rectangular box/i, 30],
      [box(), dress({ straightAxis: "Z" }, 1.01), /smaller size/i, 24],
    ];
    for (const [base, failing, reason, volume] of cases) {
      const result = replay([base, failing, dress({ dir: "Z" })]);
      assert.deepEqual(result.steps.map(({ status }) => status), ["ok", "broken", "skipped"]);
      assert.match(result.steps[1]!.message!, reason);
      assert.match(result.steps[2]!.message!, /step 2 failed/i);
      assert.ok(result.body);
      close(volumeOf(result.body), volume);
    }
  });

  test(`${op} keeps existing all, dir, and plane selectors`, () => {
    close(volumeOf(runFeatures([box(), dress({ dir: "Z" })])), 24 - removedPerInch * 4);
    const all = volumeOf(runFeatures([box(), dress("all")]));
    const top = volumeOf(runFeatures([box(), dress({ plane: "XY", at: 4 })]));
    assert.ok(0 < all && all < top && top < 24);
  });

  test(`${op} rejects an unchanged kernel result even when the box topology was recreated`, (t) => {
    const unchanged = runFeatures([box()]);
    t.mock.method(Solid.prototype, op, () => unchanged);
    const result = replay([box(), dress({ straightAxis: "Z" }), dress("all")]);
    assert.deepEqual(result.steps.map(({ status }) => status), ["ok", "broken", "skipped"]);
    assert.match(result.steps[1]!.message!, /did not replace every edge/i);
    assert.ok(result.body && !result.body.isSame(unchanged));
    close(volumeOf(result.body), 24);
  });
}
