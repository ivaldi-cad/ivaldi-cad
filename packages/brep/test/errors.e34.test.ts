// Step 2.18, row E34: a round or bevel that cannot fit is refused in words that name the edge or give the largest size.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { initKernel, replay, type EdgeSel, type Feature } from "../src/index.ts";

before(() => initKernel());

const plane = { origin: [0, 0, 0], x: [1, 0, 0], normal: [0, 0, 1] } as const;
const block: Feature = { op: "extrude", plane, region: { outer: { rect: [0, 0, 4, 3] } }, depth: 2, mode: "new" };
const said = (...list: Feature[]) => {
  const last = replay(list).steps.at(-1)!;
  assert.equal(last.status, "broken");
  assert.doesNotMatch(last.message!, /\[object/, "a code word from the modeller is not a reason");
};
const dressed = (size: number, edges: EdgeSel): Feature[] => [{ op: "fillet", r: size, edges }, { op: "chamfer", d: size, edges }];

test("E34: a 1 in round or bevel on every edge of a block with a 1/4 in wall is refused in words", () => {
  for (const step of dressed(1, "all")) said(block, { op: "shell", thickness: 0.25, open: { plane: "XY", at: 2 } }, step);
});
test("E34: a round or bevel on edges that are already smooth is refused in words", () => {
  for (const step of dressed(0.25, { dir: "Z" })) said(block, { op: "fillet", r: 0.5, edges: { dir: "Z" } }, step);
});
