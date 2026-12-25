// Step 2.9g, row E36, the part this piece can have: a name stands for one thing, so what lights up and what a click takes can be
// the same one, and "all upright edges except those on the back" can be counted. Lighting and clicking are step 2.9b's.
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { initKernel } from "../src/index.ts";
import { block, circles, near, pick, skin } from "./skin.ts";

before(() => initKernel());

test("E36: on a block with a 1 in hole every face, edge and corner has a name of its own", () => {
  const s = skin([...block(), circles("Dot", [0, 0, 1], [3, 2, 1]), { kind: "hole", name: "Drill", sketch: "Dot", into: "Block", depth: "through" }]);
  for (const [k, n] of [["faces", 7], ["edges", 14], ["corners", 8]] as const) {
    assert.equal(s[k].length, n);
    assert.equal(new Set(s[k].map((x) => x.name)).size, n, k);
  }
  near(pick(s.edges, "Block > near + Drill > o1").round!.centre, [3, 2, 1], "the hole's edge");
});

test("E36: all upright edges except those on the back are 2 of 4", () => {
  const s = skin(block()), upright = s.edges.filter((e) => !e.round && e.a[0] === e.b[0] && e.a[1] === e.b[1]);
  assert.equal(upright.length, 4);
  assert.deepEqual(upright.filter((e) => !e.faces.includes("Block > l3")).map((e) => e.name).sort(), ["Block > l1 + Block > l2", "Block > l1 + Block > l4"]);
});
