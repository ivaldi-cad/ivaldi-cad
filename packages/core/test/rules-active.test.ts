// One place says which rules are on (rules/active.ts, step AI3). A second set must decide everything a build reads,
// leave nothing of itself behind, and never reach a build that is already under way.
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { setImmediate as turn } from "node:timers/promises";
import gerarden from "../src/rules/gerarden.json" with { type: "json" };
import { buildDesign, caseGoods, checkDesign, GAUGE_T, GERARDEN, loadRuleSet, SLIDE_BLANKS, SOLID_MATERIALS, stepList, STOCK, tableLeg, v, wallPanel, weight, type Design, type RuleSet } from "../src/index.ts";
import { activeRules, useRules } from "../src/rules/active.ts";
import { withRules } from "../src/rules/scope.ts";

type J = Record<string, any>;
/** A made-up shop: no number here is a real one, nor a claim about how to build. */
const testShop = (): RuleSet => {
  const s: J = structuredClone(gerarden);
  Object.assign(s, { id: "test-shop", version: 1, name: "Test Shop" });
  s.numbers.TOE.value = 3; s.numbers.WALL_16GA.value = 0.07; s.numbers.STRAP_BLANK.value = 40; s.numbers.SLIDE_BLANK_12.value = 19; s.numbers.LT_MAX_SPAN.value = 50;
  return loadRuleSet(s);
};
const CASE: Design = {
  schema: "gerarden-cad/design@1", id: "t", customer: "TEST", job: "TEST", item: "Case", version: "v1", qty: 1, template: "case.console@1",
  params: { W: 48, D: 16, H: 34, back: "closed", bays: [{ w: 18 }, { w: 18 }], dividers: false, finish: "raw-permalac" }, overrides: [],
} as unknown as Design;
/** What a build says that the changed numbers reach: where the bottom rail is, and what it all weighs. */
const answer = () => {
  const { parts } = buildDesign(CASE);
  const rail = parts.find((p) => p.role === "face.rail.bottom")!;
  return { toe: (rail as unknown as { place: { o: number[] } }).place.o[2], lb: parts.reduce((n, p) => n + weight(p), 0) };
};
afterEach(() => useRules(GERARDEN));

test("with nothing loaded the built-in rules are on", () => {
  assert.equal(activeRules(), GERARDEN);
  assert.equal(v("TOE"), 2);
});

test("a second set reaches every number, the stock, the limits and their words, and leaves nothing behind", () => {
  const read = () => ({ build: answer(), toe: v("TOE"), gauge: GAUGE_T["16ga"], tube: (STOCK.get("tube 2x2 16ga") as { wall: number }).wall,
    slide: SLIDE_BLANKS[12], bay: caseGoods.maxDrawerBay(), wide: wallPanel.maxW(), words: wallPanel.LIMITS.W, span: tableLeg.LIMITS.L });
  const before = read();
  useRules(testShop());
  const other = read();
  for (const k of Object.keys(before) as (keyof typeof before)[]) assert.notDeepEqual(other[k], before[k], k);
  assert.deepEqual([other.toe, other.gauge, other.tube, other.slide], [3, 0.07, 0.07, 19]);
  assert.equal(other.build.toe! - before.build.toe!, 1);
  assert.match(other.words!, /40" strap blank/);
  useRules(GERARDEN);
  assert.deepEqual(read(), before);
});

test("the tables that follow the rules read as plain tables, and cannot be written to", () => {
  assert.deepEqual(Object.keys(SLIDE_BLANKS), ["12", "15", "18", "21"]);
  assert.deepEqual({ ...GAUGE_T }, { "16ga": 0.0598, "14ga": 0.0747, "11ga": 0.1196, "7ga": 0.1793 });
  assert.equal([...STOCK.values()].length, STOCK.size);
  assert.ok("W" in wallPanel.LIMITS && !("nope" in wallPanel.LIMITS));
  assert.throws(() => { (GAUGE_T as Record<string, number>)["16ga"] = 1; }, TypeError);
});

test("a build under way when the set changes answers for one set, not two", async () => {
  const shop = testShop(), gerardens = answer(), shops = withRules(shop, answer);
  assert.notDeepEqual(shops, gerardens);
  /** Work that waits, as a command does on the solid modeller, and reads the rules on both sides of the wait. */
  const slow = async () => { const first = answer(); for (let i = 0; i < 3; i++) await turn(); return [first, answer(), activeRules().id]; };
  const mine = withRules(GERARDEN, slow), theirs = withRules(shop, slow);
  useRules(shop); // the shop's file is loaded while both are waiting
  assert.deepEqual(await mine, [gerardens, gerardens, "gerarden"]);
  assert.deepEqual(await theirs, [shops, shops, "test-shop"]);
  assert.equal(activeRules().id, "test-shop");
});

test("a drawn plate is held to the laser sheet of the shop whose rules are on, whole and step by step, and a solid weighs what its steel does", () => {
  const plate = { ...CASE, template: "blank@1", params: {}, sizes: [{ name: "wide", value: 50 }], drawn: [{ kind: "plate", name: "Plate", stock: "sheet 11ga", plane: "front", w: "wide", h: 100, r: 0, at: [0, 0, 0] }] } as unknown as Design;
  const own = (change: (s: J) => void): RuleSet => { const s: J = structuredClone(gerarden); Object.assign(s, { id: "test-shop", name: "Test Shop" }); change(s); return loadRuleSet(s); };
  const small = own((s) => { s.machines.laser.LASER_SHEET_W.value = 48; s.numbers.STEEL_DENSITY.value *= 2; });
  assert.equal(checkDesign(plate), plate);
  assert.equal(stepList(plate)[0]!.state, "built");
  withRules(small, () => {
    assert.throws(() => checkDesign(plate), /largest sheet the laser takes, 48 x 120/);
    assert.match(stepList(plate)[0]!.why!, /largest sheet the laser takes, 48 x 120/);
    assert.equal(SOLID_MATERIALS.get("steel"), 2 * GERARDEN.num("STEEL_DENSITY"));
  });
  assert.equal(SOLID_MATERIALS.get("steel"), GERARDEN.num("STEEL_DENSITY"));
  // A refusal said again with the named sizes keeps its words.
  const waits = own((s) => { delete s.machines.laser.LASER_SHEET_W.value; s.machines.laser.LASER_SHEET_W.status = "waiting"; });
  withRules(waits, () => assert.throws(() => checkDesign(plate), /^Refusal: Test Shop has not given LASER_SHEET_W yet \(it is marked waiting\), and this needs it\. \(Named sizes in use: wide = 50\.\)$/));
});

test("a set's key tells it from any other: by its name, its version and its values", () => {
  const change = (f: (s: J) => void) => { const s: J = structuredClone(gerarden); f(s); return loadRuleSet(s).key; };
  assert.equal(change(() => undefined), GERARDEN.key);
  const others = [change((s) => { s.version = 99; }), change((s) => { s.id = "other"; }), change((s) => { s.numbers.TOE.value = 2.5; }), // same name and version, one value changed
    change((s) => { s.rules.find((r: J) => r.check === "door.max_width").on = false; })];
  assert.equal(new Set([GERARDEN.key, ...others]).size, 5);
});
