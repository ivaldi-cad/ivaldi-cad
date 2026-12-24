// Step 2.18, row E07: a hollow that cannot be made must be refused by name, never a change of nothing or a bigger block.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { initKernel, replay, volumeOf, type Feature } from "../src/index.ts";

before(() => initKernel());

const block: Feature = { op: "extrude", plane: { origin: [0, 0, 0], x: [1, 0, 0], normal: [0, 0, 1] }, region: { outer: { rect: [0, 0, 6, 4] } }, depth: 2, mode: "new" };
function refused(thickness: number, at: number) {
  const r = replay([block, { op: "shell", thickness, open: { plane: "XY", at } }]), last = r.steps[1]!;
  assert.equal(last.status, "broken", `the step says it is done, and the 48 cu in block is ${last.volume} cu in`);
  assert.ok(Math.abs(volumeOf(r.body!) - 48) < 1e-6, "the block stays");
}

test("E07: a 2-1/2 in wall in a block 2 in tall leaves no hollow, so it is refused", () => refused(2.5, 2));
test("E07: a hollow with no face at the height to open is refused", () => refused(0.25, 1));
test("E07: a wall of less than nothing is refused", () => refused(-0.25, 2));
