// Step 2.18, row E03: a round bar swept round a bend tighter than half its own width would cross itself, so it is refused.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { initKernel, replay } from "../src/index.ts";

before(() => initKernel());

test("E03: a 1 in round swept round a 1/4 in bend is refused in words", () => {
  const r = 0.25, s = r * Math.SQRT1_2;
  const { steps: [step] } = replay([{ op: "sweep", plane: { origin: [0, 0, 0], x: [1, 0, 0], normal: [0, 0, 1] }, from: [0, 0], mode: "new",
    path: [{ line: [10, 0] }, { arc: { via: [10 + s, r - s], to: [10 + r, r] } }, { line: [10 + r, 10 + r] }], profile: { outer: { circle: { x: 0, y: 0, r: 0.5 } } } }]);
  assert.equal(step!.status, "broken", `the step says it is done, at ${step!.volume} cu in`);
  assert.doesNotMatch(step!.message!, /\[object/, "a code word from the modeller is not a reason");
});
