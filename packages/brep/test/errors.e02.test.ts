// Step 2.18, row E02: a round or bevel that comes out as a bad solid must be refused by name, with the solid as it was.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { initKernel, replay, volumeOf, type Feature } from "../src/index.ts";

before(() => initKernel());

const plane = { origin: [0, 0, 0], x: [1, 0, 0], normal: [0, 0, 1] } as const;
function refused(...list: Feature[]) {
  const was = volumeOf(replay(list.slice(0, -1)).body!), r = replay(list), last = r.steps.at(-1)!;
  assert.equal(last.status, "broken", `the step says it is done: ${was} cu in became ${last.volume}`);
  assert.ok(Math.abs(volumeOf(r.body!) - was) < 1e-6, "the solid before it stays");
}
// A 4 x 3 x 2 in block hollowed to a 1/4 in wall: 8.6875 cu in. Its rim has an edge each side, 1/4 in apart.
const hollow: Feature[] = [{ op: "extrude", plane, region: { outer: { rect: [0, 0, 4, 3] } }, depth: 2, mode: "new" }, { op: "shell", thickness: 0.25, open: { plane: "XY", at: 2 } }];
const rim = { plane: "XY", at: 2 } as const;

test("E02: a 0.2 in bevel on both edges of a 1/4 in rim cannot fit, so it is refused", () => refused(...hollow, { op: "chamfer", d: 0.2, edges: rim }));
test("E02: a 0.24 in round on both edges of a 1/4 in rim cannot fit, so it is refused", () => refused(...hollow, { op: "fillet", r: 0.24, edges: rim }));
test("E02: a 1.2 in bevel on the ends of a bar of 1 in radius cannot fit, so it is refused", () =>
  refused({ op: "extrude", plane, region: { outer: { circle: { x: 0, y: 0, r: 1 } } }, depth: 4, mode: "new" }, { op: "chamfer", d: 1.2, edges: "all" }));
