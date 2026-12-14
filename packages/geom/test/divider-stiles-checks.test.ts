// The house checks on dividers chosen stile by stile (Dave, 10 Dec 2026, DECISIONS "Client A 4"): Client A's china base has
// dividers only beside its centre drawer stack, so bays 1 and 2 and bays 4 and 5 each share one floor and one shelf (R42).
// The checks lay the floors, shelves and ledgers out between the dividers that stand, and a divider taken away is caught.
import { test } from "node:test";
import assert from "node:assert/strict";
import { consoleCase, intentOf, type Part } from "@gerarden-cad/core";
import { runChecks, type Check } from "../src/index.ts";

const H = 15.5 + 0.0598;
const BASE = { W: 96, D: 25, H: 37.5, side_panels: "wood", back: "closed", dividers: [3, 4],
  bays: [
    { w: 14, door: { hinge: "L" }, shelves: [H] }, { w: 14, door: { hinge: "R" }, shelves: [H] },
    { w: 22, drawers: { faces: [7, 10.5, 13] } },
    { w: 14, door: { hinge: "L" }, shelves: [H] }, { w: 14, door: { hinge: "R" }, shelves: [H] },
  ] };
const run = (mut: (ps: Part[]) => void = () => {}) => {
  const ps = consoleCase.build(BASE).parts;
  mut(ps);
  return runChecks(ps, intentOf({ template: consoleCase.ID, params: BASE }));
};
const at = (cs: Check[], name: string) => { const c = cs.find((x) => x.rule === "R42" && x.name === name); assert.ok(c, name); return c; };

test("Client A's base with dividers [3, 4]: every check passes or does not apply; nothing skips", () => {
  const cs = run();
  assert.deepEqual(cs.filter((c) => c.state === "FAIL" || c.state === "SKIP").map((c) => `${c.state} ${c.rule} ${c.name}: ${c.measured} ${(c.parts ?? []).join("; ")}`), []);
  assert.equal(at(cs, "Floor and dividers fit the case").measured, "2 floor panels, 2 dividers in a 19 depth ID; every one fits; none under the 3 drawers");
  assert.equal(at(cs, "Shelves fit the case").measured, "2 shelves in a 19 depth ID; every one fits");
  assert.equal(at(cs, "Shelf ledgers").state, "PASS");
  assert.equal(cs.find((c) => c.rule === "R59")!.measured, "4 of 4 doors with a magnet closing on a tab or a shelf");
});

test("a divider taken away is caught: the floors and shelves no longer lie between the dividers that stand", () => {
  const cs = run((ps) => ps.splice(ps.findIndex((p) => p.role === "divider.2"), 1));
  assert.equal(at(cs, "Floor and dividers fit the case").state, "FAIL");
  assert.equal(at(cs, "Shelves fit the case").state, "FAIL");
});

const move = (ps: Part[], r: string, dx: number) => {
  const p = ps.find((x) => x.role === r)!;
  if (p.shape === "item") throw new Error(r);
  p.place = { ...p.place, o: [p.place.o[0] + dx, p.place.o[1], p.place.o[2]] };
};

test("a shared shelf pushed tight to its divider is caught, and its ledger pulled off the divider", () => {
  const cs = run((ps) => move(ps, "shelf.1.1", 0.2));
  assert.equal(at(cs, "Shelves fit the case").state, "FAIL");
  assert.ok(at(cs, "Shelves fit the case").parts!.some((x) => / 0\.050 off the divider at 36\.000, wanted 0\.250 \(nothing beyond it\)$/.test(x)), at(cs, "Shelves fit the case").parts!.join("\n"));
  const lg = run((ps) => move(ps, "ledger.1.1.R", -0.25));
  assert.ok(at(lg, "Shelf ledgers").parts!.includes("1x1x1/8 Angle Shelf Ledger L Right 17: 0.250 off the divider or side it welds to"), at(lg, "Shelf ledgers").parts!.join("\n"));
});

// Found writing the test above (10 Dec 2026): a shelf pushed past the side has no wall to its left, and the ledger check
// measured its front and back ledgers against no wall at all and overflowed while printing the length it wanted.
test("a shelf pushed past the side fails its checks in words; the ledger check does not break", () => {
  const cs = run((ps) => move(ps, "shelf.1.1", -0.5));
  assert.equal(at(cs, "Shelves fit the case").state, "FAIL");
  assert.equal(at(cs, "Shelf ledgers").state, "FAIL");
  assert.ok(at(cs, "Shelf ledgers").parts!.some((x) => /^16ga Shelf L [\d.]+x18\.875: its left end past the side, with no wall to weld to$/.test(x)), at(cs, "Shelf ledgers").parts!.join("\n"));
});
