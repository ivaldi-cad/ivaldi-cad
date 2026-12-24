// A wood floor and wood shelves (the client's choice, R42, R57; Client A 9 and 12; Dave 2026-12-11 "As Client A's, on ledgers"):
// the checks measure them as boards of the panel wood: the floor 1/16 and a shelf 5/16 under the depth ID (R42), 1/4 off the
// sides, grain along their length (R48), each on four ledgers; a door's magnet catches only on steel, so it keeps its tab (R59).
import { test } from "node:test";
import assert from "node:assert/strict";
import { consoleCase, intentOf, type Part } from "@gerarden-cad/core";
import { runChecks, type Check } from "../src/index.ts";

const D = { W: 84, D: 12, H: 36, hang: true, side_panels: "wood", panel_wood: "ebony oak 3/4", back: "closed", dividers: false,
  floor: "plank", shelf: "wood", shelves: [13.25, 23.75],
  bays: [17, 17, 17, 17].map((w, i) => ({ w, door: { hinge: i % 2 ? "R" : "L", boxes: [{ fill: "glass", h: 30 }] } })) };
const check = (ps: Part[]) => runChecks(ps, intentOf({ template: consoleCase.ID, params: D }));
const find = (cs: Check[], name: string) => { const c = cs.find((x) => x.name === name); assert.ok(c, name); return c; };
const part = (ps: Part[], r: string) => { const p = ps.find((x) => x.role === r); assert.ok(p, r); return p; };

test("a wood floor and wood shelves: every check passes or does not apply, nothing skips, each measured as a board", () => {
  const cs = check(consoleCase.build(D).parts);
  assert.deepEqual(cs.filter((c) => c.state === "FAIL" || c.state === "SKIP").map((c) => `${c.state} ${c.rule} ${c.name}: ${c.measured} ${(c.parts ?? []).join("; ")}`), []);
  assert.match(find(cs, "Floor and dividers fit the case").measured, /1 floor panel/);
  assert.equal(find(cs, "Shelves fit the case").measured, "2 shelves in a 7 depth ID; every one fits");
  assert.match(find(cs, "Shelf ledgers").measured, /^2 shelves and 1 plank floor, each on 4 ledgers/);
  assert.equal(find(cs, "A catch on every door").state, "PASS");
});

test("caught: a wood shelf cut as deep as a steel one, a plank floor 1/16 too deep, a floor ledger taken away, a shelf's grain across", () => {
  const ps = consoleCase.build(D).parts;
  const sh = part(ps, "shelf.1.1"); if (sh.shape === "panel") sh.h = 6.875;
  const fl = part(ps, "floor.1"); if (fl.shape === "panel") fl.h = 7;
  ps.splice(ps.findIndex((x) => x.role === "ledger.1.floor.F"), 1);
  const s2 = part(ps, "shelf.1.2"); if (s2.shape === "panel") s2.grain = "vertical";
  const cs = check(ps);
  assert.ok(find(cs, "Shelves fit the case").parts!.some((x) => /^Ebony Oak Shelf 3\/4 Shelf 1 77\.5x6\.6875: 6-7\/8 deep in a 7 depth ID, wanted 6-11\/16 inside it \(a wood shelf, 5\/16 under\)$/.test(x)), find(cs, "Shelves fit the case").parts!.join("\n"));
  assert.ok(find(cs, "Floor and dividers fit the case").parts!.some((x) => /^Ebony Oak Shelf 3\/4 Floor 77\.5x6\.9375: 7 deep in a 7 depth ID, wanted 6-15\/16 inside it \(a plank floor, 1\/16 under\)$/.test(x)), find(cs, "Floor and dividers fit the case").parts!.join("\n"));
  assert.deepEqual(find(cs, "Shelf ledgers").parts, ["Ebony Oak Shelf 3/4 Floor 77.5x6.9375: no ledger along its front edge"]);
  assert.deepEqual(find(cs, "Grain on every wood panel").parts, ["Ebony Oak Shelf 3/4 Shelf 2 77.5x6.6875"]);
});

test("E16: a divider starts above the plank, even when the board runs front to back (2.42)", () => {
  const p = { W: 57.1875, D: 30.9375, H: 45.875, bays: [{ w: 23.0625 }, { w: 22.125, shelves: [18] }],
    back: "closed", side_panels: "mesh", dividers: true, floor: "plank", shelf: "wood" };
  const ps = consoleCase.build(p).parts;
  const cs = runChecks(ps, intentOf({ template: consoleCase.ID, params: p }));
  assert.deepEqual(cs.filter((c) => c.state === "FAIL" || c.state === "SKIP").map((c) => c.parts), []);
  const board = part(ps, "floor.2");
  assert.ok(board.shape === "panel" && board.w === 24.875 && board.place.x[1] === 1);
});
