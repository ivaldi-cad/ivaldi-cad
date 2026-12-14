// An island on casters with a framed back (DECISIONS 2026-12-10, Client B kitchen 8 and 9; design-standards R56: "Casters: locking on
// all four, plate mount, on 1/4" steel mount plates (R57)"). R32 takes a leg on its caster plate with a caster under it to the floor;
// the toe is the casters' lift, not 2; R56 is its own check, on a piece with casters only, and catches a caster or a plate taken
// away or the wrong plate; the framed back's panels are R43 panels and there is no backer for R57.
import { test } from "node:test";
import assert from "node:assert/strict";
import { consoleCase, intentOf, type Part, type SheetPart } from "@gerarden-cad/core";
import { runChecks, type Check } from "../src/index.ts";

const door = (hinge: string) => ({ hinge, boxes: [{ fill: "hrpo", h: 25.795 }] });
const ISLAND = { W: 72, D: 30, H: 36, casters: "weibida", kitchen: "base", side_panels: "hrpo", back: "framed", dividers: true,
  bays: [{ w: 18, door: door("L"), shelves: [20.0598] }, { w: 22, door: door("L"), shelves: [20.0598] }, { w: 18, door: door("R"), shelves: [20.0598] }] };
const check = (ps: Part[], params: Record<string, unknown> = ISLAND) => runChecks(ps, intentOf({ template: consoleCase.ID, params }));
const find = (cs: Check[], rule: string, name: RegExp) => { const c = cs.find((x) => x.rule === rule && name.test(x.name)); assert.ok(c, `${rule} ${name}`); return c; };

test("the island on casters with a framed back: every check passes or does not apply, nothing skips", () => {
  const cs = check(consoleCase.build(ISLAND).parts);
  assert.deepEqual(cs.filter((c) => c.state === "FAIL" || c.state === "SKIP").map((c) => `${c.state} ${c.rule} ${c.name}: ${c.measured} ${(c.parts ?? []).join("; ")}`), []);
  // The casters reach the floor: the base is at z 0 though the legs start 4.205 up.
  assert.match(find(cs, "R83", /Z up/).measured, /^base at z 0\.000;/);
  assert.equal(find(cs, "R32", /Legs to the floor/).measured, "4 of 4 legs reach the floor, 4 on a 1/4 caster plate on a caster (R56)");
  assert.equal(find(cs, "R32", /Toe/).measured, "bottom rail at z 4.205 (on casters: no toe, the casters lift it, Client B kitchen 9)");
  const r56 = find(cs, "R56", /Casters/);
  assert.equal(r56.state, "PASS");
  assert.equal(r56.measured, "4 casters, each a locking plate caster (WBD WEIBIDA 3in) under a 1/4 plate welded on a leg's foot, to the floor");
  // The three doors, two sides and three back panels are framed panels of R43, with R36's straps.
  assert.match(find(cs, "R43", /Panel/).measured, /^8 panels;/);
  assert.equal(find(cs, "R57", /Backer/).state, "N/A");
  assert.equal(find(cs, "R57", /Backer/).measured, "no backer: the back is framed panels like the sides (Client B kitchen 8)");
});

test("R56 runs only on a piece with casters: a case on its legs has no R56 line", () => {
  // On its legs the toe is 2 again, so the doors are 30 tall and their boxes 28.
  const P = { ...ISLAND, casters: undefined, back: "closed", bays: ISLAND.bays.map((b) => ({ ...b, door: { ...b.door, boxes: [{ fill: "hrpo", h: 28 }] } })) };
  assert.equal(check(consoleCase.build(P).parts, P).some((c) => c.rule === "R56"), false);
});

test("caught: a caster taken away (R56 and R32 both fail, naming the leg)", () => {
  const ps = consoleCase.build(ISLAND).parts;
  ps.splice(ps.findIndex((p) => p.role === "caster.FR"), 1);
  const cs = check(ps);
  const r56 = find(cs, "R56", /Casters/);
  assert.equal(r56.state, "FAIL");
  assert.deepEqual(r56.parts, ["2x2 Leg FR 30.295: no caster under its plate"]);
  const r32 = find(cs, "R32", /Legs to the floor/);
  assert.equal(r32.state, "FAIL");
  assert.deepEqual(r32.parts, ["2x2 Leg FR 30.295: 4.205 off the floor with no caster under it"]);
});

test("caught: a mount plate taken away, and a plate cut from 1/8 instead of 1/4", () => {
  const gone = consoleCase.build(ISLAND).parts;
  gone.splice(gone.findIndex((p) => p.role === "caster.plate.BL"), 1);
  assert.deepEqual(find(check(gone), "R56", /Casters/).parts, ["2x2 Leg BL 30.295: no 1/4 mount plate on its foot"]);
  // Cut from 1/8 and still welded on the leg's foot: 1/8 thinner, its underside 1/8 higher.
  const thin = consoleCase.build(ISLAND).parts.map((p) => p.role !== "caster.plate.BR" ? p
    : ((s: SheetPart) => ({ ...s, stock: "plate 1/8", place: { ...s.place, o: [s.place.o[0], s.place.o[1], s.place.o[2] + 0.125] as [number, number, number] } }))(p as SheetPart));
  const c = find(check(thin), "R56", /Casters/);
  assert.equal(c.state, "FAIL");
  assert.deepEqual(c.parts, ["1/4 Caster Mount Plate 3x3 BR: 1/8 plate, R56 wants 1/4"]);
});

test("caught: a back panel with a strap taken away fails R43 by name", () => {
  const ps = consoleCase.build(ISLAND).parts;
  ps.splice(ps.findIndex((p) => p.role === "backpanel.C.strap.top"), 1);
  const c = find(check(ps), "R43", /Panel/);
  assert.equal(c.state, "FAIL");
  assert.ok(c.parts!.includes("backpanel.C: 1 straps, expected 2"), c.parts!.join("\n"));
});
