// Shelves (Dave, 8 Dec 2026): the panel is drawn and checked by R42, and its
// ledgers since 10 Dec (Dave: copy the earlier builds): a 1x1x1/8 angle under
// each end, the depth ID less 2, centred, top at the shelf's underside, against
// the divider or side; since 11 Dec (Dave) one along its front and one along its back too, wall to wall. A door with a shelf behind it closes on
// the shelf (R59). Each check is proven to fail when its rule is broken.
import { test } from "node:test";
import assert from "node:assert/strict";
import { caseGoods, type Part } from "@gerarden-cad/core";
import { failed, runChecks, type Check } from "../src/index.ts";

const T = "case.console@1";
const P = { W: 57, D: 20, H: 30, side_panels: "wood", back: "closed", dividers: true,
  bays: [{ w: 14.5, door: { hinge: "L" }, shelves: [16] }, { w: 14, shelves: [12, 16] }, { w: 14.5, door: { hinge: "R" } }] };
const find = (cs: Check[], rule: string, name?: RegExp) => { const c = cs.find((x) => x.rule === rule && (!name || name.test(x.name))); assert.ok(c, `${rule} ${name ?? ""}`); return c; };
const part = (ps: Part[], r: string) => { const p = ps.find((x) => x.role === r); assert.ok(p, r); return p; };
const move = (ps: Part[], r: string, d: [number, number, number]) => { const p = part(ps, r); if (p.shape === "item") throw new Error(r); const o = p.place.o; p.place = { ...p.place, o: [o[0] + d[0], o[1] + d[1], o[2] + d[2]] }; };
const broken = (mut: (ps: Part[]) => void) => { const ps = caseGoods.build(P).parts; mut(ps); return runChecks(ps, { template: T }); };
const SHELVES = /^Shelves fit the case/, LEDGERS = /^Shelf ledgers/;

test("a console with shelves passes every check, its ledgers included (Dave, 10 Dec)", () => {
  const cs = runChecks(caseGoods.build(P).parts, { template: T });
  assert.deepEqual(failed(cs).map((c) => `${c.state} ${c.rule} ${c.name}`), []);
  assert.equal(find(cs, "R42", SHELVES).measured, "3 shelves in a 14 depth ID; every one fits");
  assert.equal(find(cs, "R42", LEDGERS).state, "PASS");
  assert.equal(find(cs, "R42", LEDGERS).measured, "3 shelves, each on 4 ledgers: one under each end, 12 long, against a divider or side, and one along its front and back, 2 short of the space");
  assert.equal(find(cs, "R59").measured, "2 of 2 doors with a magnet closing on a tab or a shelf");
});

test("no shelves: the shelf checks are N/A", () => {
  const cs = runChecks(caseGoods.build({ ...P, bays: P.bays.map(({ shelves: _s, ...b }) => b) }).parts, { template: T });
  assert.equal(find(cs, "R42", SHELVES).state, "N/A");
  assert.equal(find(cs, "R42", LEDGERS).state, "N/A");
});

test("caught R42 shelves: one too deep, one tight to the side, one tight to a divider with nothing beyond; caught R59: the shelf moved off the magnet", () => {
  const deep = broken((ps) => { const p = part(ps, "shelf.2.1"); if (p.shape === "sheet") p.h += 0.125; });
  assert.equal(find(deep, "R42", SHELVES).state, "FAIL");
  assert.match(find(deep, "R42", SHELVES).parts![0]!, /^16ga Shelf C [\d.]+x13\.875: 14 deep in a 14 depth ID, wanted 13-7\/8 inside it$/);
  const side = broken((ps) => move(ps, "shelf.1.1", [-0.25, 0, 0]));
  assert.ok(find(side, "R42", SHELVES).parts!.some((x) => /^16ga Shelf L [\d.]+x13\.875: 0\.000 off the left side, wanted 0\.250$/.test(x)), find(side, "R42", SHELVES).parts!.join("\n"));
  const divider = broken((ps) => move(ps, "shelf.2.1", [-0.2, 0, 0]));
  assert.ok(find(divider, "R42", SHELVES).parts!.some((x) => /^16ga Shelf C [\d.]+x13\.875: 0\.050 off the divider at 20\.500, wanted 0\.250/.test(x)), find(divider, "R42", SHELVES).parts!.join("\n"));
  const off = broken((ps) => move(ps, "shelf.1.1", [0, 0, -1]));
  assert.equal(find(off, "R59").state, "FAIL");
  // The magnet is run out to where the shelf was: nothing there, and not on the door either.
  assert.deepEqual(find(off, "R59").parts, ["Door L: magnet not on the back of the door", "Door L: nothing for the magnet to close on"]);
});

test("caught R42 ledgers: one taken away, one dropped 1/8 below its shelf, one pulled 1/4 off its divider, one cut short", () => {
  const gone = broken((ps) => ps.splice(ps.findIndex((x) => x.role === "ledger.2.1.R"), 1));
  assert.equal(find(gone, "R42", LEDGERS).state, "FAIL");
  assert.deepEqual(find(gone, "R42", LEDGERS).parts, [`${part(caseGoods.build(P).parts, "shelf.2.1").name}: no ledger under its right end`]);
  const low = broken((ps) => move(ps, "ledger.1.1.L", [0, 0, -0.125]));
  assert.ok(find(low, "R42", LEDGERS).parts!.some((x) => /^1x1x1\/8 Angle Shelf Ledger L Left 12: its top 0\.125 below the shelf$/.test(x)), find(low, "R42", LEDGERS).parts!.join("\n"));
  const off = broken((ps) => move(ps, "ledger.2.1.L", [0.25, 0, 0]));
  assert.ok(find(off, "R42", LEDGERS).parts!.some((x) => /^1x1x1\/8 Angle Shelf Ledger C 1 Left 12: 0\.250 off the divider or side it welds to$/.test(x)), find(off, "R42", LEDGERS).parts!.join("\n"));
  const short = broken((ps) => { const p = part(ps, "ledger.2.2.R"); if (p.shape === "linear") p.length = 11; });
  assert.ok(find(short, "R42", LEDGERS).parts!.some((x) => /^1x1x1\/8 Angle Shelf Ledger C 2 Right 12: 11 long, wanted 12 \(the depth ID less 2\)$/.test(x)), find(short, "R42", LEDGERS).parts!.join("\n"));
});

test("caught R42 front and back ledgers (Dave, 11 Dec): one taken away, one dropped 1/8, one cut short, one moved off the depth ID's edge", () => {
  const ps0 = caseGoods.build(P).parts;
  const gone = broken((ps) => ps.splice(ps.findIndex((x) => x.role === "ledger.2.1.F"), 1));
  assert.deepEqual(find(gone, "R42", LEDGERS).parts, [`${part(ps0, "shelf.2.1").name}: no ledger along its front edge`]);
  const low = broken((ps) => move(ps, "ledger.2.2.B", [0, 0, -0.125]));
  assert.ok(find(low, "R42", LEDGERS).parts!.some((x) => /^1x1x1\/8 Angle Shelf Ledger C 2 Back 13\.9402: its top 0\.125 below the shelf$/.test(x)), find(low, "R42", LEDGERS).parts!.join("\n"));
  const short = broken((ps) => { const p = part(ps, "ledger.1.1.B"); if (p.shape === "linear") p.length = 13; });
  assert.ok(find(short, "R42", LEDGERS).parts!.some((x) => /^1x1x1\/8 Angle Shelf Ledger L Back 15\.4701: 13 long, wanted 15-1\/2 \(2 short of the space, R42\)$/.test(x)), find(short, "R42", LEDGERS).parts!.join("\n"));
  const fwd = broken((ps) => move(ps, "ledger.1.1.F", [0, -0.25, 0]));
  assert.ok(find(fwd, "R42", LEDGERS).parts!.some((x) => /^1x1x1\/8 Angle Shelf Ledger L Front 15\.4701: 0\.250 off the depth ID's front$/.test(x)), find(fwd, "R42", LEDGERS).parts!.join("\n"));
});

// R42's MUST (Dave 2026-12-11, "2 short, as R42"): a front or back ledger run wall to wall, as built before, is caught.
test("caught R42: a back ledger run wall to wall, 2 long, as before 11 Dec's \"2 short\"", () => {
  const full = broken((ps) => { const p = part(ps, "ledger.1.1.B"); if (p.shape === "linear") { p.length += 2; p.place = { ...p.place, o: [p.place.o[0] - 1, p.place.o[1], p.place.o[2]] }; } });
  assert.ok(find(full, "R42", LEDGERS).parts!.some((x) => /^1x1x1\/8 Angle Shelf Ledger L Back 15\.4701: 17-1\/2 long, wanted 15-1\/2 \(2 short of the space, R42\)$/.test(x)), find(full, "R42", LEDGERS).parts!.join("\n"));
  const slid = broken((ps) => move(ps, "ledger.1.1.F", [-1, 0, 0]));
  assert.ok(find(slid, "R42", LEDGERS).parts!.some((x) => /^1x1x1\/8 Angle Shelf Ledger L Front 15\.4701: 0\.000 off its left wall, wanted 1 short at each end$/.test(x)), find(slid, "R42", LEDGERS).parts!.join("\n"));
});
