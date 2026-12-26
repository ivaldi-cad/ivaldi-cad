// A shop's own bend table (step AI3c; docs/rule-sets.md section 13): its rows are checked when the file loads, and a bent part
// under its rules is worked out from those rows only. Every shop, name and number here is made up. Error rows: E15, E16, E33, E37, E40, E50.
import { test } from "node:test";
import assert from "node:assert/strict";
import bends from "../src/bends.json" with { type: "json" };
import gerarden from "../src/rules/gerarden.json" with { type: "json" };
import sources from "../src/rules/gerarden.sources.json" with { type: "json" };
import { bendDeduction, buildDesign, fittingRow, checkDesign, GERARDEN, loadRuleSet, Refusal, SCHEMA, stepList, type Design, type RuleSet, type SheetPart } from "../src/index.ts";
import { withRules } from "../src/rules/scope.ts";
import { Waiting } from "../src/rules/load.ts";

type J = Record<string, any>;
const OURS = 0.1196; // 11 gauge, as our own row and the built-in rules have it
/** A made-up shop's own row for 11 gauge. */
const ROW = { material: "steel", t: 0.1196, inside_r: 0.25, k: 0.45, by: "Pat, press brake", date: "2026-12-20" };
const file = (rows: unknown, change: (s: J) => void = () => {}): J => {
  const s: J = structuredClone(gerarden);
  Object.assign(s, { id: "test-shop", version: 1, name: "Test Shop" });
  if (rows !== undefined) s.tables = { BENDS: { rule: "", rows } };
  change(s);
  return s;
};
const shop = (rows?: unknown, change?: (s: J) => void): RuleSet => loadRuleSet(file(rows, change));
const bent = (stock = "sheet 11ga", height = 2, angle = 90): Design => ({ schema: SCHEMA, customer: "TEST", job: "TEST", item: "Bend", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [
  { kind: "plate", name: "Base", stock, plane: "front", at: [0, 0, 0], w: 12, h: 6 },
  { kind: "flange", name: "Lip", plate: "Base", edge: "bottom", height, angle, way: "up" },
] }) as unknown as Design;
const metal = (set: RuleSet, d = bent()) => withRules(set, () => (buildDesign(d).parts[0] as SheetPart).sheetMetal!);
const near = (got: number, want: number) => assert.ok(Math.abs(got - want) < 1e-6, `${got}, not ${want}`);
const refused = (f: () => unknown, ...words: RegExp[]) => assert.throws(f, (e: unknown) => { assert.ok(e instanceof Refusal, String(e)); for (const w of words) assert.match(e.message, w); return true; });

test("a made-up shop's own row for 11 gauge gives the flat worked out by hand from that row, and says whose it is", () => {
  // By hand, a 12 x 6 plate of 11 gauge with a 2 in flange bent square, both outside sizes. The shop's row: T 0.1196, R 0.25, K 0.45.
  //   setback    R + T                 = 0.25 + 0.1196                       = 0.3696, twice = 0.7392
  //   allowance  pi/2 x (R + K x T)    = 1.5707963 x (0.25 + 0.05382)        = 1.5707963 x 0.30382 = 0.4772393
  //   deduction  0.7392 - 0.4772393    = 0.2619607
  //   flat       6 + 2 - 0.2619607     = 7.7380393 by 12
  // Our own row (R 0.1196, K 0.4) takes 0.4784 - 1.5707963 x 0.16744 = 0.2153859, so its flat is 7.7846141.
  const theirs = metal(shop([ROW]));
  near(theirs.flat.h, 7.7380393); assert.equal(theirs.flat.w, 12);
  assert.equal(theirs.bendNote, "Bend row of Test Shop (test-shop@1), steel 0.1196 in thick: inside radius 0.25 in, K 0.45, given 2026-12-20 by Pat, press brake.");
  near(metal(GERARDEN).flat.h, 7.7846141);
  // The longest note a row can make names the tool and not the shortest flange, which no flat is worked out from.
  assert.match(metal(shop([{ ...ROW, tool: "T".repeat(40), min_flange: 1, by: "P".repeat(40) }])).bendNote, /K 0\.45, tool T{40}, given 2026-12-20 by P{40}\.$/);
});

test("the 90 degree deduction in place of K gives that deduction back, at 90 and by the same K at 45", () => {
  const { k: _, ...rest } = ROW, geom = metal(shop([{ ...rest, deduction: 0.26 }])).geom;
  near(bendDeduction(geom.row, 90), 0.26);
  // K by hand: ((0.7392 - 0.26) / (pi/2) - 0.25) / 0.1196 = (0.3050682 - 0.25) / 0.1196 = 0.4604363
  near(geom.row.k, 0.4604363);
  const at = (angle: number) => metal(shop([{ ...rest, deduction: 0.26 }]), bent("sheet 11ga", 2, angle)).flat.h;
  near(at(90), 7.74);
  // At 45 by hand, R + K x T = 0.25 + 0.0550682 = 0.3050682:
  //   setback    0.3696 x tan 22.5     = 0.3696 x 0.4142136       = 0.1530933, twice = 0.3061866
  //   allowance  pi/4 x 0.3050682      = 0.7853982 x 0.3050682    = 0.2396000
  //   deduction  0.3061866 - 0.2396000 = 0.0665866, flat 8 - 0.0665866 = 7.9334134 (half of 0.26 would give 7.87)
  near(at(45), 7.9334134);
  // At 120: twice 0.3696 x 1.7320508 = 1.2803320, less 2.0943951 x 0.3050682 = 0.6389333, is 0.6413987 off.
  near(at(120), 7.3586013);
});

test("two sheets exactly 0.001 apart are two sheets and any closer pair is one, for every thickness of four decimals from 0.0010 to 2.0000", () => {
  const at = (n: number) => n / 10_000, row = (t: number) => ({ material: "steel", t, inside_r: t, k: 0.4 }), wrong: string[] = [];
  for (let n = 10; n <= 20_000; n++) for (const [apart, same] of [[9, true], [10, false], [11, false]] as const) for (const other of [n - apart, n + apart]) {
    if (other < 10 || other > 20_000) continue;
    if ((fittingRow([row(at(other))], "steel", at(n)) !== undefined) !== same) wrong.push(`${at(n)} and ${at(other)}`);
  }
  assert.deepEqual(wrong.slice(0, 5), [], `${wrong.length} pairs`);
  // The file and the part agree, at pairs whose difference comes out under 0.001 in the computer's own sums.
  for (const [a, b] of [[0.05, 0.051], [0.07, 0.071], [0.14, 0.141], [0.1196, 0.1206]] as const) {
    assert.equal(shop([{ ...ROW, t: a, inside_r: a }, { ...ROW, t: b, inside_r: b }]).bends.rows.length, 2);
    refused(() => metal(shop([{ ...ROW, t: b }], (s) => { s.numbers.WALL_11GA.value = a; })), /has not given BENDS\.steel/);
  }
});

test("a sheet the shop has no row for is refused by its thickness, also one that is ours to the letter or within 0.001 of ours; ours never steps in", () => {
  const words = /"Base 12 x 6": Test Shop has not given BENDS\.steel\.(\S+) yet \(its own bend row for steel \1 in thick\), and this needs it\. Ask for it with: ivaldi rules draft "BENDS\.steel\.\1=inside radius <inches>, K <factor>, given <YYYY-MM-DD> by <who gave it>" --by "<you>" --why "<why>"\. In place of K <factor> it may say 90 degree deduction <inches>\.$/;
  for (const [rows, wall] of [[undefined, OURS], [[], OURS], [[ROW], 0.0598], [[{ ...ROW, t: 0.0598 }], OURS], [[{ ...ROW, t: 0.0598 }], 0.1200], [[{ ...ROW, material: "stainless" }], OURS], [[{ ...ROW, t: 0.1206 }], OURS - 0.0002]] as const) {
    const set = shop(rows, (s) => { s.numbers.WALL_11GA.value = wall; });
    refused(() => metal(set), words, new RegExp(`steel ${String(wall).replace(".", "\\.")} in thick`));
  }
  const waits = shop(undefined, (s) => { s.tables = { BENDS: { rule: "", status: "waiting", rows: [] } }; });
  refused(() => metal(waits), words);
  assert.throws(() => withRules(waits, () => checkDesign(bent())), Waiting);
  const steps = withRules(waits, () => stepList(bent()));
  assert.deepEqual(steps.map((s) => s.state), ["built", "broken"]);
  // The shop's own row, within the same thousandth as before, is that sheet's.
  // The flat is worked out for the thickness the row was given for: 2 x 0.37 - 1.5707963 x (0.25 + 0.45 x 0.12) = 0.74 - 0.4775221 = 0.2624779.
  near(metal(shop([{ ...ROW, t: 0.12 }])).flat.h, 7.7375221);
});

test("two rows that both fit one sheet are never picked between: too close is refused as the file loads, and in between as the part is made", () => {
  refused(() => shop([ROW, { ...ROW, inside_r: 0.1 }]), /tables\.BENDS row 2 \(steel 0\.1196\) is for the same sheet as row 1 \(steel 0\.1196\)/);
  refused(() => shop([ROW, { ...ROW, t: 0.1201 }]), /row 2 \(steel 0\.1201\) is for the same sheet as row 1/);
  const both = shop([{ ...ROW, t: 0.1189 }, { ...ROW, t: 0.1203, inside_r: 0.1 }]);
  refused(() => metal(both), /two rows that fit steel 0\.1196 in thick.*0\.1189.*0\.1203/);
});

test("E40: a row with a missing, zero, minus or silly number is refused by its place in the file and in words, and so is one that does not say who and when", () => {
  const bad = (change: Partial<Record<string, unknown>>, ...words: RegExp[]) => {
    const row = Object.fromEntries(Object.entries({ ...ROW, t: 0.0598, ...change }).filter(([, x]) => x !== undefined));
    refused(() => shop([ROW, row]), /^Rule set test-shop: tables\.BENDS row 2/, ...words);
  };
  for (const key of ["t", "inside_r"]) for (const x of [undefined, 0, -0, -0.1, 0.0000001, 100000, 1 / 0, NaN, null, "0.12", true, [0.12]]) bad({ [key]: x }, new RegExp(` ${key} `), /in inches, 0\.001 to 2/);
  for (const x of [0, -0.4, 0.0000001, 0.04, 0.51, 44, 1 / 0, NaN, "0.4", null]) bad({ k: x }, / k /, /0\.1 to 0\.5/);
  for (const x of [1.5, 0.6]) bad({ inside_r: x }, / inside_r is /, /more than 10 times the thickness.*millimetres/);
  for (const x of [0, -0.2, 0.05, 0.5, 100000, NaN, "0.26"]) bad({ k: undefined, deduction: x }, / deduction /);
  bad({ k: undefined, deduction: 0.5 }, /deduction is 0\.5; .*0\.18 to 0\.2175 in/);
  bad({ k: undefined }, /needs k, or deduction for the 90 degree bend deduction/);
  bad({ deduction: 0.26 }, /has both k and deduction; give one of them/);
  for (const x of [0, -1, 13, "1"]) bad({ min_flange: x }, / min_flange /, /0\.001 to 12/);
  for (const x of [undefined, "", "  ", 7, "x".repeat(41)]) bad({ by: x }, / by /, /who gave/);
  for (const x of [undefined, "", "2026-02-30", "12/20/2026", 20261220]) bad({ date: x }, / date /, /a real day written YYYY-MM-DD/);
  for (const x of ["", "V 1, wide", "x".repeat(41), 4]) bad({ tool: x }, / tool /);
  for (const x of [undefined, "", "Steel", "mild steel", "constructor"]) bad({ material: x }, / material /, /steel, stainless or aluminum/);
  bad({ width: 2 }, /has a field "width" the engine does not read/);
  for (const row of [null, 7, "steel", []]) refused(() => shop([ROW, row]), /tables\.BENDS row 2 must be an object/);
});

test("a row refused for a letter that does not print, a long dash or a money word is named by its number from 1, as any other is", () => {
  for (const [by, words] of [["Pat\nSmith", /does not print/], [`Pat${String.fromCharCode(0x2014)}Smith`, /em dash/], ["Bob Price", /reads as money/]] as const) refused(() => shop([ROW, { ...ROW, t: 0.0598, by }]), /^Rule set test-shop: tables\.BENDS row 2 by /, words);
  refused(() => shop([{ ...ROW, price: 1 }]), /: tables\.BENDS row 1 price reads as money/);
});

test("the table itself: another table, a status that is not waiting, waiting with rows, rows that are no list, no rule", () => {
  const bad = (tables: unknown, words: RegExp) => refused(() => shop(undefined, (s) => { s.tables = tables; }), words);
  bad([], /tables must be an object/); bad({ SLIDE_BLANKS: {} }, /tables\.SLIDE_BLANKS is a table this version of Ivaldi CAD does not read yet/); bad({ BENDS: [] }, /tables\.BENDS must be an object/);
  bad({ BENDS: { rule: "", rows: {} } }, /tables\.BENDS\.rows must be a list/); bad({ BENDS: { rows: [] } }, /tables\.BENDS needs its rule/);
  bad({ BENDS: { rule: "", rows: [], status: "estimate" } }, /status "estimate".*waiting/); bad({ BENDS: { rule: "", rows: [ROW], status: "waiting" } }, /is waiting and has rows/);
  for (const rule of ["   ", " B9", "B9 "]) bad({ BENDS: { rule, rows: [ROW] } }, new RegExp(`tables\\.BENDS\\.rule is "${rule}"; .*no spaces round it, or "" for none`));
  bad({ BENDS: { rule: "", rows: [], unit: "in" } }, /field "unit"/);
  assert.deepEqual(shop(undefined, (s) => { s.tables = {}; }).bends.rows, []);
});

test("a shop's shortest flange is kept: a lip under it is refused by the number, one at it is made", () => {
  const set = shop([{ ...ROW, min_flange: 1.25 }]);
  refused(() => metal(set, bent("sheet 11ga", 1.2)), /"Base 12 x 6": the bottom flange is 1\.2 in high, and Test Shop's shortest for steel 0\.1196 in thick is 1\.25/);
  near(metal(set, bent("sheet 11ga", 1.25)).flat.h, 6 + 1.25 - 0.2619607);
});

test("E15, E16: two shops with one changed row each keep their own flat, whichever is asked first, and the set's key tells them apart", () => {
  const one = shop([ROW]), two = shop([{ ...ROW, k: 0.3 }]);
  assert.notEqual(one.key, two.key);
  // K 0.3: allowance 1.5707963 x (0.25 + 0.03588) = 0.4490593, deduction 0.2901407
  for (const [set, h] of [[one, 7.7380393], [two, 7.7098593], [GERARDEN, 7.7846141], [one, 7.7380393]] as const) near(metal(set).flat.h, h);
  // No rule and no row says nothing new, so the key is as it was before there were rows; a code alone does.
  const none = shop(), empty = shop([]);
  assert.equal(empty.key, none.key); assert.notEqual(shop(undefined, (s) => { s.tables = { BENDS: { rule: "B9", rows: [] } }; }).key, none.key);
  assert.throws(() => { (one.bends.rows[0] as J).k = 0.1; }, TypeError);
});

test("two hundred rows load at once and the right one is used", () => {
  const rows = Array.from({ length: 200 }, (_, i) => ({ ...ROW, t: +(0.0106 + i * 0.005).toFixed(4), inside_r: +(0.01 + i * 0.001).toFixed(4) })).filter((r) => Math.abs(r.t - ROW.t) >= 0.002);
  const from = performance.now(), set = shop([...rows, ROW]);
  near(metal(set).flat.h, 7.7380393);
  assert.ok(performance.now() - from < 1000);
});

test("with our own rules on the published rows are used as they were, note and all, and our file has no rows of its own", () => {
  const ours = loadRuleSet(gerarden, sources);
  assert.deepEqual(ours.bends.rows, []);
  for (const [stock, t] of [["sheet 16ga", 0.0598], ["sheet 14ga", 0.0747], ["sheet 11ga", 0.1196], ["sheet 7ga", 0.1793]] as const) {
    const { geom, bendNote } = metal(GERARDEN, bent(stock));
    assert.deepEqual(geom.row, bends.rows.find((r) => r.material === "steel" && r.t === t));
    assert.equal(bendNote, 'Bend table "Published bend defaults", 2026-12-14: published-default, published numbers, not calibrated. Check the first part against a test bend.');
  }
  // Once our own file has a row, the published ones are done with, for every sheet: never a mix of the two.
  const given = structuredClone(gerarden) as J; given.tables = { BENDS: { rule: "", rows: [ROW] } };
  near(metal(loadRuleSet(given)).flat.h, 7.7380393);
  refused(() => metal(loadRuleSet(given), bent("sheet 16ga")), /has not given BENDS\.steel\.0\.0598 yet/);
});
