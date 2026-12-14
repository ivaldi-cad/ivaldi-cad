// A piece on the shop-files command line is file[:qty[:tag]]. On Windows a
// file path starts with a drive letter and a colon, which must not be read
// as the start of the quantity (fault found 8 Dec 2026 by the CLI helper).
import { test } from "node:test";
import assert from "node:assert/strict";
import { pieceSpec } from "../src/index.ts";

test("a Windows path with a drive letter keeps its colon", () => {
  assert.deepEqual(pieceSpec("C:\\Users\\dave\\jobs\\king.design.json"), { file: "C:\\Users\\dave\\jobs\\king.design.json" });
  assert.deepEqual(pieceSpec("C:\\jobs\\queen.design.json:2:Queens"), { file: "C:\\jobs\\queen.design.json", qty: 2, tag: "Queens" });
  assert.deepEqual(pieceSpec("C:/jobs/queen.design.json:2"), { file: "C:/jobs/queen.design.json", qty: 2 });
});

test("relative paths, quantity and tag read as before", () => {
  assert.deepEqual(pieceSpec("goldens/beds/codey-king-v1r2.design.json:1:King"), { file: "goldens/beds/codey-king-v1r2.design.json", qty: 1, tag: "King" });
  assert.deepEqual(pieceSpec("a.json"), { file: "a.json" });
  assert.deepEqual(pieceSpec("a.json::Tag"), { file: "a.json", tag: "Tag" });
});

test("a quantity that is not a whole number of 1 or more is refused in plain words", () => {
  assert.throws(() => pieceSpec("a.json:two"), /quantity/i);
  assert.throws(() => pieceSpec("a.json:0"), /quantity/i);
});
