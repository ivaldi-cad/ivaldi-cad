// Another shop's rules in the checks (step AI3): they decide what passes both ways, and a rule that is off, left out or
// waiting for its number is "not covered" with why, never a pass and never missing from the list.
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import gerarden from "../../core/src/rules/gerarden.json" with { type: "json" };
import { buildAround, buildDesign, GERARDEN, intentOf, loadRuleSet, NUMBER_SCHEMA, wallPanel, type Design, type Part, type RuleSet } from "@gerarden-cad/core";
import { useRules } from "@gerarden-cad/core/rules/active";
import { STOCK_NUMBERS } from "@gerarden-cad/core/rules/schema";
import { checkOf, failed, runChecks, verdict, type Check, type Subject } from "../src/checks.ts";

type J = Record<string, any>;
/** A made-up shop: the built-in numbers with a few of its own, so no number here is a real shop's. */
const shop = (change: (s: J) => void = () => {}): RuleSet => {
  const s: J = structuredClone(gerarden);
  Object.assign(s, { id: "test-shop", version: 1, name: "Test Shop" });
  change(s);
  return loadRuleSet(s);
};
const rule = (s: J, check: string): J => s.rules.find((r: J) => r.check === check);
const entry = (s: J, k: string): J => s.numbers[k] ?? s.machines.laser[k] ?? s.machines.saw[k];
const wait = (s: J, k: string) => { const e = entry(s, k); delete e.value; e.status = "waiting"; };
const design = (template: string, params: J, extra: J = {}): Design => ({ schema: "gerarden-cad/design@1", id: "t", customer: "TEST", job: "TEST", item: "Piece", version: "v1", qty: 1, template, params, overrides: [], ...extra }) as unknown as Design;
const DOORS = design("case.console@1", { W: 57, D: 20, H: 30, bays: [{ w: 14.5, door: { hinge: "L" } }, { w: 14 }, { w: 14.5, door: { hinge: "R" } }], side_panels: "wood", back: "closed", dividers: true });
const CASE = design("case.console@1", { ...DOORS.params, bays: [{ w: 14.5, door: { hinge: "L" } }, { w: 14, drawers: { faces: [6.5, 7, 9.5] } }, { w: 14.5, door: { hinge: "R" }, shelves: [11] }] });
const PLATE = design("blank@1", {}, { drawn: [{ kind: "plate", name: "Plate", stock: "sheet 11ga", plane: "front", w: 12, h: 8, r: 0, at: [0, 0, 0] }] });
const made = (d: Design, set: RuleSet): [Part[], Subject] => { useRules(set); return [buildDesign(d).parts, intentOf(d)]; };
const under = (set: RuleSet, [parts, piece]: [Part[], Subject]): Check[] => { useRules(set); return runChecks(parts, piece); };
const row = (cs: Check[], name: RegExp) => { const c = cs.filter((x) => name.test(x.name)); assert.equal(c.length, 1, String(name)); return c[0]!; };
afterEach(() => useRules(GERARDEN));

test("Test Shop's file changes what passes, both ways, and each answer shows the shop's own number", () => {
  const test3 = shop((s) => { s.numbers.TOE.value = 3; Object.assign(rule(s, "carcass.toe"), { code: "T-1", name: "Kick {TOE:frac} high" }); });
  const ours = made(DOORS, GERARDEN), theirs = made(DOORS, test3);
  const see = (set: RuleSet, p: [Part[], Subject]) => { const c = row(under(set, p), /^Toe 2|^Kick/); return [c.rule, c.name, c.state, c.expected]; };
  assert.deepEqual(see(GERARDEN, ours), ["R32", "Toe 2: bottom face-frame rail 2 off the floor", "PASS", "2.000"]);
  assert.deepEqual(see(test3, ours), ["T-1", "Kick 3 high", "FAIL", "3.000"]);
  assert.deepEqual(see(test3, theirs), ["T-1", "Kick 3 high", "PASS", "3.000"]);
  assert.equal(see(GERARDEN, theirs)[2], "FAIL");
});

test("every row is one of the shop's checks, by its id: a case, a leg table, a bed, a wall panel", () => {
  const table = design("table.leg@1", { kind: "coffee", L: 48, H: 19 });
  const king = JSON.parse(fs.readFileSync(new URL("../../../fixtures/beds/king.design.json", import.meta.url), "utf8")) as Design;
  const old = new URL("../../core/test/old-files/", import.meta.url), kept = fs.readdirSync(old).filter((f) => /^\d/.test(f)).map((f) => JSON.parse(fs.readFileSync(new URL(f, old), "utf8")) as Design);
  for (const d of kept) for (const c of runChecks(buildAround(d).parts, intentOf(d))) assert.ok(checkOf(c, intentOf(d)), `${d.item}: ${c.rule} ${c.name}`);
  const ids = [...[CASE, table, king].map((d) => made(d, GERARDEN)), [wallPanel.build({ W: 36, H: 36 }).parts, { template: wallPanel.ID, wallHung: true }] as [Part[], Subject]].map((p) => runChecks(...p).map((c) => checkOf(c, p[1]) ?? assert.fail(`${c.rule} ${c.name}`)));
  assert.ok(ids[0]!.includes("top.gussets") && ids[1]!.includes("legtable.gussets") && !ids[1]!.includes("top.gussets"));
});

test("a rule turned off, or left out of the shop's file, is on the list as not covered, with why", () => {
  const off = shop((s) => { rule(s, "door.catch").on = false; s.rules = s.rules.filter((r: J) => r.check !== "door.handle"); });
  const p = made(CASE, GERARDEN), rows = under(off, p);
  assert.equal(rows.length, under(GERARDEN, p).length);
  const a = row(rows, /^A catch on every door/), b = row(rows, /^Handle on the latch tube/);
  assert.deepEqual([verdict(a), a.state, a.measured], ["not covered", "N/A", "not covered: Test Shop has this rule turned off"]);
  assert.deepEqual([verdict(b), b.rule, b.measured], ["not covered", "door.handle", "not covered: this is not one of Test Shop's rules"]);
  assert.deepEqual(failed(rows), []);
});

/** The numbers that decide a row of CASE, in the order of the schema. */
const DECIDE = `STRAP_BLANK SHEET_OFF_FLOOR PANEL_UNDER STRAP_UNDER TOP_OVERHANG TOE FACE_RECESS BACK_RECESS GUSSET_PER_RAIL GUSSET_BASE_W GUSSET_STEP_W DOOR_OVERLAP
  DOOR_REVEAL DOOR_MAX_W SIDE_RECESS LEDGER_UNDER LEDGER_LONG_SHORT HINGE_FROM_END HINGE_THIRD_OVER PLANK_SHELF_UNDER FLOOR_DEPTH_UNDER FLOOR_END_PLAY
  FLOOR_SPLIT_GAP DIVIDER_DEPTH_UNDER DIVIDER_UP BACKER_LAP BACKER_R BACKER_HOLE_D BACKER_HOLE_EDGE BACKER_HOLE_MAX SLIDE_PLATE_SHORT SLIDE_BLANK_12
  SLIDE_BLANK_15 SLIDE_BLANK_18 SLIDE_BLANK_21 BOX_W_UNDER BOX_H_UNDER BOX_UP DRAWER_TOP_MIN DRAWER_TOP_MAX DOOR_SWING SWING_STEP TRAVEL_STEP
  STICK_LENGTH`.split(/\s+/);
test("a number still waiting: every row it decides is not covered and holds up a release; no other answer changes with it", () => {
  const p = made(CASE, GERARDEN), before = under(shop(), p);
  const decide = new Set<string>();
  for (const k of Object.keys(NUMBER_SCHEMA).filter((x) => !STOCK_NUMBERS.includes(x))) {
    const waiting = under(shop((s) => wait(s, k)), p);
    assert.deepEqual(waiting.map((c) => c.name), before.map((c) => c.name), k);
    if (!waiting.some((c) => c.state === "SKIP")) continue; // the list below says which these may be
    const changed = under(shop((s) => { entry(s, k).value *= NUMBER_SCHEMA[k]!.unit === "each" ? 2 : 1.5; }), p);
    waiting.forEach((c, i) => {
      if (changed[i]!.state === before[i]!.state && changed[i]!.expected === before[i]!.expected) return;
      decide.add(k);
      assert.deepEqual([c.state, verdict(c), c.measured], ["SKIP", "not covered", `not covered: Test Shop has not given ${k} yet`], `${k}: ${c.name}`);
    });
  }
  // Each by name: a check that stops asking for its number (or writes our own in its place) drops out of this list.
  assert.deepEqual([...decide], DECIDE);
});

test("the length in brackets in R16 is the shop's own stick, as the limit is, and goes back with the rules (AI3a)", () => {
  const king = made(JSON.parse(fs.readFileSync(new URL("../../../fixtures/beds/king.design.json", import.meta.url), "utf8")) as Design, GERARDEN);
  const stick = (set: RuleSet) => /^steel within \S+ \([^)]*\)/.exec(row(under(set, king), /^No part longer than its stock$/).expected)![0];
  assert.equal(stick(GERARDEN), "steel within 288 (24 ft)");
  assert.equal(stick(shop((s) => { s.machines.saw.STICK_LENGTH.value = 240; })), "steel within 240 (20 ft)");
  assert.equal(stick(GERARDEN), "steel within 288 (24 ft)");
});

test("a plate drawn from scratch waits only for the stick and blank lengths its one stock row reads out", () => {
  const p = made(PLATE, GERARDEN);
  const rows = under(shop((s) => { for (const k of Object.keys(NUMBER_SCHEMA)) if (!STOCK_NUMBERS.includes(k)) wait(s, k); }), p);
  assert.deepEqual(failed(rows).map((c) => c.name), ["No part longer than its stock"]);
});
