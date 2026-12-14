// A shop run makes each design's exact solids once (architecture review 13 Dec 2026, weak spot 4). The STEP, the shop
// drawing set and the customer approval set each asked the kernel for the same solids of the same design, about half a
// second each. solids() now keeps what it made: the same parts, whichever output asks, are made once.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { buildDesign } from "@gerarden-cad/core";
import { initKernel, solids, solidsMade } from "../src/index.ts";

const KING = path.resolve(import.meta.dirname, "../../../goldens/beds/codey-king-v1r2.design.json");
const parts = (over: (d: Record<string, any>) => void = () => {}) => {
  const d = JSON.parse(fs.readFileSync(KING, "utf8"));
  over(d);
  return buildDesign(d).parts;
};
before(() => initKernel());

test("the same design built twice, as two outputs do, is made into solids once", () => {
  const before = solidsMade();
  const a = solids(parts()), b = solids(parts());
  assert.equal(solidsMade() - before, a.length, "each solid made once");
  assert.equal(b.length, a.length);
  a.forEach((x, i) => assert.equal(b[i]!.shape, x.shape, `solid ${i} is the one already made`));
});

test("a design that differs by one dimension is made afresh, and the first design's solids are not changed", () => {
  const first = solids(parts());
  const n = first.length, volumes = first.map((x) => x.shape.boundingBox.bounds);
  const before = solidsMade();
  const other = solids(parts((d) => { d.params.foot_h = 26; }));
  assert.ok(solidsMade() - before > 0, "the changed design is made");
  assert.notEqual(other[0]!.shape, first[0]!.shape);
  assert.equal(first.length, n);
  assert.deepEqual(solids(parts()).map((x) => x.shape.boundingBox.bounds), volumes, "the first design reads back as it was");
});

test("a part list with the same parts in another order is a different design, made as given", () => {
  const p = parts();
  const rev = [...p].reverse();
  assert.deepEqual(solids(rev).map((x) => x.part.id), solids(rev).map((x) => x.part.id));
  assert.notDeepEqual(solids(p).map((x) => x.part.id), solids(rev).map((x) => x.part.id));
});
