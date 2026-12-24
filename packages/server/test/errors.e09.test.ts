// Row E09 of docs/errors, the clash check's part of it: the box that says which parts may meet holds every point of a leaned or
// round part, is hardly larger, and so no part that touches is passed over.
import { before, test } from "node:test";
import assert from "node:assert/strict";
import * as brep from "@gerarden-cad/brep";
import type { Shape3D } from "replicad";
import { checkSolids } from "../src/solid-checks.ts";

before(() => brep.initKernel());
type Vec = [number, number, number];
const S = Math.SQRT1_2;
const LEANED = { origin: [0, 0, 0] as Vec, x: [S, 0, -S] as Vec, normal: [S, 0, S] as Vec }; // 45 degrees towards +X
const extruded = (plane: typeof LEANED, outer: unknown, depth: number) => brep.runFeatures([{ op: "extrude", plane, region: { outer }, depth, mode: "new" } as brep.Feature]);
const FLAT = { origin: [0, 0, 0] as Vec, x: [1, 0, 0] as Vec, normal: [0, 0, 1] as Vec };
const line = (a: number[], b: number[]) => ({ kind: "line", a, b }), arc = (a: number[], b: number[], c: number[], ccw: boolean) => ({ kind: "arc", a, b, c, ccw });
const bar = () => extruded(LEANED, { circle: { x: 0, y: 0, r: 1 } }, 4);
const half = () => extruded(LEANED, { loop: [arc([1, 0], [-1, 0], [0, 0], true), line([-1, 0], [1, 0])] }, 4);
const ball = () => brep.runFeatures([{ op: "revolve", plane: FLAT, region: { outer: { loop: [arc([0, -2], [0, 2], [0, 0], true), line([0, 2], [0, -2])] } }, axis: { origin: [0, 0], dir: [0, 1] }, angle: 360, mode: "new" } as unknown as brep.Feature]);
/** 6 x 2 x 1/4, three 1 in radius scallops standing out of its far edge. */
const scalloped = () => extruded(FLAT, { loop: [line([0, 0], [6, 0]), line([6, 0], [6, 2]), ...[5, 3, 1].map((x) => arc([x + 1, 2], [x - 1, 2], [x, 2], true)), line([0, 2], [0, 0])] }, 0.25);

for (const [what, make, size] of [
  ["4.2426 x 2 x 4.2426 in, a 2 in bar 4 long leaned 45 degrees", bar, [3 * Math.SQRT2, 2, 3 * Math.SQRT2]],
  ["4.2426 x 1 x 4.2426 in, half of that bar", half, [3 * Math.SQRT2, 1, 3 * Math.SQRT2]],
  ["4 x 4 x 4 in, a 4 in ball", ball, [4, 4, 4]],
  ["6 x 3 x 0.25 in, a plate with a scalloped edge", scalloped, [6, 3, 0.25]],
] as const) {
  test(`E09: ${what}: the clash check's box holds every point, at most 0.001 larger`, () => {
    const s = make(), box = brep.boxOf(s), { vertices } = s.mesh({ tolerance: 0.001, angularTolerance: 0.05 });
    assert.ok(vertices.length > 0);
    for (let i = 0; i < vertices.length; i++) assert.ok(vertices[i]! >= box[2 * (i % 3)]! - 1e-6 && vertices[i]! <= box[2 * (i % 3) + 1]! + 1e-6, `a point at ${vertices[i]} is outside ${box}`);
    size.forEach((want, k) => { const got = box[2 * k + 1]! - box[2 * k]!; assert.ok(got > want - 1e-6 && got - want <= 0.001, `side ${"XYZ"[k]}: ${got}, worked by hand ${want}`); });
  });
}

test("E09: 3.5355 in up, a block on the leaned bar's highest point touches it; 0.01 lower they clash, 0.01 higher they do not meet", () => {
  const top = 5 * S, x = 3 * S;
  const on = (z: number): Shape3D => extruded({ ...FLAT, origin: [x - 1, -1, z] }, { rect: [0, 0, 2, 2] }, 1);
  const meets = (z: number) => checkSolids([{ name: "Bar", key: "bar", shape: bar() }, { name: "Block", key: `block ${z}`, shape: on(z) }], []).get("Bar")!;
  assert.deepEqual(meets(top).meets.map((m) => [m.b, m.touch]), [["solid:Block", true]]);
  assert.ok(meets(top).meets[0]!.volume < 1e-6 && meets(top).meets[0]!.depth <= 0.002);
  assert.ok(meets(top - 0.01).meets[0]!.depth > 0.002);
  assert.deepEqual([meets(top + 0.01).meets, meets(top + 0.01).why], [[], undefined]);
});
