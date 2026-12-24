// E5 (docs/history/WORKLIST.md): a part written as words builds the same solid as the feature list it stands for.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { initKernel, measure, partFromWords, runFeatures } from "../src/index.ts";

before(() => initKernel());
const close = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b)), `${what}: ${a} against ${b}`);
const vol = (t: string) => measure(runFeatures(partFromWords(t))).volume;

test("a box and a cylinder, sizes as decimals, fractions or mixed numbers", () => {
  close(vol("box 2 x 3 x 4"), 24, "box");
  close(vol("box 1 1/2 x 2 x 1/2"), 1.5, "fractions");
  close(vol("cylinder 2 x 4"), Math.PI * 4, "cylinder");
});

test("a hole goes down from the top face, through or to a depth", () => {
  close(vol("box 4 x 4 x 2; hole 1 through at 2, 2"), 32 - Math.PI * 0.25 * 2, "through");
  close(vol("box 4 x 4 x 2\nhole 1 deep 1 at 2, 2"), 32 - Math.PI * 0.25, "deep");
});

test("fillet and chamfer on named edges, shell open at the top", () => {
  close(vol("box 4 x 4 x 2; fillet 1 on vertical edges"), 32 - 2 * (1 - Math.PI / 4) * 4, "vertical fillet");
  close(vol("box 4 x 4 x 2; chamfer 1/2 on top edges"), 32 - (8 - 37 / 6), "top chamfer");
  close(vol("box 4 x 4 x 2; shell 1/4 open top"), 32 - 3.5 * 3.5 * 1.75, "shell");
});

test("words that are not understood are refused naming the line", () => {
  assert.throws(() => partFromWords("box 2 x 3 x 4\nspin it 5"), /Line 2.*spin it 5/);
  assert.throws(() => partFromWords("fillet 1 on all edges"), /Line 1.*start with a box or a cylinder/);
  assert.throws(() => partFromWords("box 2 x 3"), /Line 1.*box/);
  assert.throws(() => partFromWords(""), /nothing/i);
});
