// Speed (UI step 5, 12 Dec 2026): the interference check remembers each pair of parts it has worked out, by the two parts'
// whole descriptions, so a rebuild after one setting changes works out only the pairs it changed. A pair whose parts differ in
// anything at all is worked out again: the answer is always the one a fresh check gives.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { buildDesign, type ItemPart, type Part } from "@gerarden-cad/core";
import { analyse, forgetPairs, pairsUsed } from "../src/interference.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const king = buildDesign(JSON.parse(fs.readFileSync(path.join(ROOT, "goldens/beds/codey-king-v1r2.design.json"), "utf8"))).parts;

test("a second check of the same parts reuses every pair and gives the same report", () => {
  forgetPairs();
  const first = analyse(king);
  const fresh = pairsUsed();
  assert.ok(fresh.workedOut > 0 && fresh.reused === 0, JSON.stringify(fresh));
  const again = analyse(king);
  assert.deepEqual(again, first);
  const used = pairsUsed();
  assert.equal(used.workedOut, 0, "nothing worked out again");
  assert.equal(used.reused, fresh.workedOut);
});

test("a part that moved is checked again, so a new clash is found exactly as a fresh check finds it", () => {
  forgetPairs();
  analyse(king);
  // Move one solid part onto another: the same part, its place changed.
  const solids = king.filter((p): p is Exclude<Part, ItemPart> => p.shape !== "item");
  const a = solids[0]!, b = solids.find((p) => p.assembly !== a.assembly)!;
  const moved: Part[] = king.map((p) => (p.id === a.id ? { ...a, place: { ...a.place, o: [...b.place.o] } } as Part : p));
  const reused = analyse(moved);
  const used = pairsUsed();
  assert.ok(used.workedOut > 0, "the moved part's pairs are worked out again");
  assert.ok(used.reused > 0, "the rest are reused");
  forgetPairs();
  assert.deepEqual(reused, analyse(moved), "the same report as a fresh check");
  assert.ok(reused.clashes.some((c) => c.a === a.id || c.b === a.id), "the moved part clashes");
});

test("a part that only changed its finish or name reuses every pair: only shape and place count", () => {
  forgetPairs();
  const first = analyse(king);
  const refinished: Part[] = king.map((p) => ({ ...p, finish: "gold-satin", name: `${p.name} (gold)` }) as Part);
  assert.deepEqual(analyse(refinished), first);
  assert.equal(pairsUsed().workedOut, 0);
});
