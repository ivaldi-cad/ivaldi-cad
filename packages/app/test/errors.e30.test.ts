// Step 2.18, row E30: a damaged recovery record is said to be damaged, not taken for no unsaved work.
import { test } from "node:test";
import assert from "node:assert/strict";
import { findWork, keepWork } from "../src/rescue.ts";

test("E30: unsaved work that comes back damaged is told apart from no unsaved work", () => {
  const kept = new Map<string, string>();
  const store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) } as unknown as Storage;
  const nothing = JSON.stringify(findWork(store, "Side table v1|a"));
  keepWork(store, "Side table v1|a", { draft: { width: 48 }, drawn: null });
  for (const [k, v] of kept) kept.set(k, v.slice(0, v.length / 2)); // the power went half way through the write
  assert.notEqual(JSON.stringify(findWork(store, "Side table v1|a")), nothing, "half a record of unsaved work reads the same as none, so nobody is told the work was lost");
});
