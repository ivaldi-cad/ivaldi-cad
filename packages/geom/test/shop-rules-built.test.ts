// A piece built by a shop's own number never fails the check of that number (step AI3): the builder and the check read one
// number, the words beside it say it too, and a number no stock or no other number of the shop can go with is refused by name.
import { test } from "node:test";
import assert from "node:assert/strict";
import gerarden from "../../core/src/rules/gerarden.json" with { type: "json" };
import { buildDesign, GERARDEN, intentOf, loadRuleSet, type Design, type RuleSet } from "@gerarden-cad/core";
import { withRules } from "@gerarden-cad/core/rules/scope";
import { runChecks, type Check } from "../src/checks.ts";

type J = Record<string, any>;
/** A made-up shop: the built-in numbers with these of its own. */
const shop = (own: Record<string, number>): RuleSet => {
  const s: J = structuredClone(gerarden);
  Object.assign(s, { id: "test-shop", version: 1, name: "Test Shop" });
  for (const [k, x] of Object.entries(own)) (s.numbers[k] ?? s.machines.saw[k]).value = x;
  return loadRuleSet(s);
};
const rows = (template: string, params: J, own?: Record<string, number>): Check[] => withRules(own ? shop(own) : GERARDEN, () => {
  const d = { schema: "gerarden-cad/design@1", customer: "TEST", job: "TEST", item: "Piece", version: "v1", qty: 1, template, params, overrides: [] } as unknown as Design;
  return runChecks(buildDesign(d).parts, intentOf(d));
});
const failing = (cs: Check[]) => cs.filter((c) => c.state === "FAIL").map((c) => `${c.name}: ${(c.parts ?? []).slice(0, 2).join("; ")}`);
const row = (cs: Check[], name: RegExp) => { const c = cs.filter((x) => name.test(x.name)); assert.equal(c.length, 1, String(name)); return c[0]!; };

const TABLE: [string, J] = ["table.leg@1", { kind: "coffee", lower: "shelf" }];
const LIT: [string, J] = ["case.console@1", { W: 48, D: 20, H: 34, back: "closed", dividers: false, bays: [{ w: 18 }, { w: 18 }], shelves: [16],
  lights: { runs: ["top"], driver: { x: 40, y: 12, z: 5 }, switch: { x: 40, y: 6, z: 30 }, grommets: [{ part: "shelf.1.1", at: { x: 40, y: 12, z: 15.97 } }, { part: "face.stile.R", at: { x: 44, y: 2, z: 10 } }] } }];
const CASTERS: [string, J] = ["case.console@1", { W: 48, D: 24, H: 34, casters: "weibida", back: "open", dividers: false, bays: [{ w: 18 }, { w: 18 }] }];

test("a table and a bed built a step to each side of the shop's number pass every check", () => {
  const each: [[string, J], string[]][] = [
    [TABLE, ["LEDGER_LONG_SHORT", "FLOOR_END_PLAY", "FLOOR_DEPTH_UNDER", "TOP_OVERHANG", "SHEET_OFF_FLOOR"]],
    [["bed.platform@1", { size: "queen", finish: "black-matte" }], ["BED_PLATE_SIDE_W", "BED_PLATE_SIDE_H", "BED_PLATE_SPINE_W", "BED_PLATE_SPINE_H", "BED_PLATE_HOLE_D"]],
    [["bed.picket@1", { size: "queen", finish: "black-matte" }], ["BED_PLATE_SIDE_W", "BED_PLATE_SPINE_H"]]];
  for (const [piece, keys] of each) for (const k of keys) for (const by of [1 / 16, -1 / 16]) {
    assert.deepEqual(failing(rows(...piece, { [k]: GERARDEN.num(k) + by })), [], `${k} ${by}`);
  }
});

test("the ledgers stand where the shop's numbers put them, and the words say so", () => {
  const low = row(rows(...TABLE, { LEDGER_UNDER: 2.5, LEDGER_LONG_SHORT: 3 }), /^Lower shelf ledgers$/);
  assert.deepEqual([low.state, low.parts], ["PASS", []]);
  assert.match(low.expected, /front and back 3 short .* the depth less 2-1\/2,/);
  const shelf = row(rows(...LIT, { LEDGER_UNDER: 2.5, LEDGER_LONG_SHORT: 3 }), /^Shelf ledgers$/);
  assert.deepEqual([shelf.state, shelf.parts], ["PASS", []]);
  assert.match(shelf.measured, /3 short of the space$/);
});

test("a grommet hole of the shop's own size is found, counted and named by that size", () => {
  for (const [own, size] of [[undefined, "1/2"], [{ GROMMET_HOLE_D: 0.75 }, "3/4"], [{ GROMMET_HOLE_D: 0.4 }, "0.4"]] as const) {
    const c = row(rows(...LIT, own), /^Lights/);
    assert.deepEqual([c.state, c.parts], ["PASS", []], size);
    assert.match(c.measured, /2 grommets, 2 grommet holes$/); assert.ok(c.expected.includes(`a ${size} hole for each grommet`), c.expected);
  }
});

test("a caster stands under a plate of the shop's own thickness, and one its stock has not got is refused by name", () => {
  for (const [t, size] of [[0.25, "1/4"], [0.1875, "3/16"], [0.125, "1/8"]] as const) {
    const cs = rows(...CASTERS, { CASTER_PLATE_T: t }), c = row(cs, /^Casters/);
    assert.deepEqual([c.state, c.parts, failing(cs)], ["PASS", [], []], size);
    assert.ok(c.measured.includes(`under a ${size} plate`), c.measured); assert.ok(row(cs, /^Legs to the floor$/).measured.includes(`on a ${size} caster plate`));
  }
  assert.throws(() => rows(...CASTERS, { CASTER_PLATE_T: 0.5 }), { name: "Refusal", message: /no 1\/2 plate in the shop's stock .*CASTER_PLATE_T/ });
});

test("a number no stock has, or that the shop's other numbers do not go with, is refused by its name", () => {
  const door = (more: J = {}): [string, J] => ["case.console@1", { W: 48, D: 20, H: 34, back: "closed", dividers: false, bays: [{ w: 18, door: { hinge: "L" } }, { w: 18 }], ...more }];
  const none: [[string, J], string][] = [[TABLE, "LEG"], [door(), "LEG"], [door(), "STILE_W"], [door(), "DOOR_FRAME"], [door({ side_split: true, H: 60 }), "SIDE_MID_RAIL"],
    [door({ bays: [{ w: 18, drawers: { faces: [6.5, 7, 14.5] } }, { w: 18 }] }), "DRAWER_RAIL_H"], [door({ drawer_row: { face: 6.5, drawers: 2 } }), "DRAWER_ROW_RAIL_H"]];
  for (const [piece, k] of none) assert.throws(() => rows(...piece, { [k]: GERARDEN.num(k) + 1 / 16 }), { name: "Refusal", message: new RegExp(`^${k} is .* in the shop's rules, but that part is cut from `) }, k);
  for (const [piece, own, says] of [[door(), { DOOR_REVEAL: 1.5 }, /STILE_W, DOOR_OVERLAP, DOOR_REVEAL/], [door(), { DOOR_OVERLAP: 0.375 }, /STILE_W, DOOR_OVERLAP, DOOR_REVEAL/],
    [door(), { FACE_RECESS: 1.125 }, /FACE_RECESS/], [door({ hang: true }), { BACK_RECESS: 0.5 }, /BACK_RECESS, HANG_RAIL/],
    [["table.conference@1", { finish: "black-matte" }], { SHEET_OFF_FLOOR: 0.625 }, /SHEET_OFF_FLOOR/]] as [[string, J], Record<string, number>, RegExp][]) {
    assert.throws(() => rows(...piece, own), { name: "Refusal", message: says }, String(says));
  }
  // The two that go together build, and pass their check.
  assert.equal(row(rows(...door(), { DOOR_OVERLAP: 0.375, DOOR_REVEAL: 1.625 }), /^Reveal/).state, "PASS");
});

test("a door is turned to the shop's full swing and never past it, also when its step does not divide the swing", () => {
  const travel = (at: number, step: number) => withRules(shop({ SWING_STEP: step }), () => {
    const d = { schema: "gerarden-cad/design@1", customer: "TEST", job: "TEST", item: "Piece", version: "v1", qty: 1, template: "case.console@1", overrides: [],
      params: { W: 48, D: 20, H: 34, back: "closed", dividers: false, bays: [{ w: 18, door: { hinge: "L" } }, { w: 18 }] }, // CAD:
      drawn: [{ kind: "plate", name: "Post", stock: "sheet 16ga", at: [at, -18, 8], w: 6, h: 12, plane: "side" }] } as unknown as Design; // CAD: beside the open door
    return row(runChecks(buildDesign(d).parts, intentOf(d)), /clear their travel$/).parts!.map((p) => p.replace(/ \(.*/, ""));
  });
  assert.deepEqual(travel(2.5, 8), ["Door at 90 degrees: handle into Post 6 x 12"]); // clear at 88
  assert.deepEqual(travel(2, 25), []); // in the way at 100 only
});
