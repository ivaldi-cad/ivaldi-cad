// Step AI3: a command holds the shop's rules from its start to its end. Another set put on while it waits (a person approves
// a rule, another request comes in) never reaches it, and what it starts gets the same set or refuses. Through the real run().
// The shop files draw a picture of the piece in the test browser, so this file does not run beside the quiet ones.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildDesign, GERARDEN, intentOf, loadRuleSet, SCHEMA, sketchTools as T } from "@gerarden-cad/core";
import { useRules } from "@gerarden-cad/core/rules/active";
import { withRules } from "@gerarden-cad/core/rules/scope";
import { stickWords } from "@gerarden-cad/core/rules/words";
import { loadShop, rulesOn, toTell, useBuiltIn } from "@gerarden-cad/core/rules/store";
import { runChecks } from "@gerarden-cad/geom";
import { priceDesign } from "@gerarden-cad/pricing";
import { run as runs, type Result } from "../src/index.ts";
import gerarden from "../../core/src/rules/gerarden.json" with { type: "json" };

type J = Record<string, any>;
const ROOT = path.resolve(import.meta.dirname, "../../.."), WHO = { by: "Pat", why: "a test" };
/** As the ivaldi command runs: a program that ends after this one answer. */
const run = (argv: string[]): Promise<Result> => runs(argv, { oneAnswer: true });
let dir = "", data = "", design = "";
const was = process.env.IVALDI_DATA;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-held-")); data = path.join(dir, "data"); design = path.join(dir, "case.json");
  process.env.IVALDI_DATA = data;
  // A 48 x 16 x 34 console with a solid drawn against its leg, so the command waits for the solid modeller part way.
  const sketch = T.rectangle(T.newSketch("S1", "front", [47, 2.5, 0]), [0, 0], [2, 3]).sketch;
  Object.assign(sketch.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 2 }, k7: { size: "l2", value: 3 } });
  fs.writeFileSync(design, JSON.stringify({ schema: SCHEMA, customer: "TEST", job: "TEST", item: "Case", version: "v1", qty: 1, template: "case.console@1", overrides: [],
    params: { W: 48, D: 16, H: 34, back: "closed", bays: [{ w: 18 }, { w: 18 }], dividers: false, finish: "raw-permalac" }, drawn: [sketch, { kind: "extrude", name: "Foot", sketch: "S1", distance: 1.5 }] }));
});
afterEach(() => { useRules(GERARDEN); if (was === undefined) delete process.env.IVALDI_DATA; else process.env.IVALDI_DATA = was; fs.rmSync(dir, { recursive: true, force: true }); });

/** A made-up shop: a kick 3 high and tube walls a quarter thicker. */
function shopOn(change: (s: J) => void = () => {}): void {
  const s: J = structuredClone(gerarden);
  Object.assign(s, { id: "test-shop", version: 1, name: "Test Shop" });
  s.numbers.TOE.value = 3; s.numbers.WALL_16GA.value *= 1.25; change(s);
  const f = path.join(dir, "shop.json");
  fs.writeFileSync(f, JSON.stringify(s));
  loadShop(data, f, WHO, loadRuleSet(s).key);
}
const answer = (r: { exit: number; json: J; text: string }) => ({ exit: r.exit, result: r.json.result, weight: r.json.weightLb, failed: r.json.failed, text: r.text });

test("a set put on while a command waits does not reach it, either way round", async () => {
  const mine = answer(await run(["check", design]));
  shopOn();
  const theirs = answer(await run(["check", design]));
  assert.equal(mine.result, "pass", mine.text); assert.equal(theirs.result, "pass", theirs.text);
  assert.ok(Math.abs(mine.weight - theirs.weight) > 5, `${mine.weight} and ${theirs.weight} lb: the two shops make different pieces`);
  assert.match(theirs.text, /\nRules on: Test Shop \(test-shop@1\)\.$/); assert.doesNotMatch(mine.text, /Rules on/);

  const waiting = run(["check", design]); // it comes back here at its first real wait
  const set = rulesOn(data);
  useBuiltIn(data, WHO); useRules(GERARDEN);
  assert.deepEqual(answer(await waiting), theirs, "begun under the shop's rules, it ends under them");

  const again = run(["check", design]);
  useRules(set); // the other way round: the program is told of another set as this one waits
  assert.deepEqual(answer(await again), mine);
});

test("two commands at once each keep their own set", async () => {
  const mine = answer(await run(["check", design]));
  const first = run(["check", design]);
  shopOn();
  const second = run(["check", design]);
  assert.deepEqual(answer(await first), mine);
  assert.match((await second).text, /test-shop@1/);
});

test("rules that cannot be read stop every command that builds, in words; the built-in ones never step in", async () => {
  shopOn();
  fs.writeFileSync(path.join(data, "rules", "sets", "test-shop@1.json"), "{");
  for (const words of [["check", design], ["cutlist", design], ["parts", design], ["templates"]]) {
    const r = await run(words);
    assert.equal(r.exit, 2, r.text); assert.match(r.text, /The rules that are on, test-shop@1, cannot be used, so nothing is checked/);
  }
  assert.equal((await run(["help"])).exit, 0);
});

test("a program that goes on running builds nothing while a shop's own rules are on, and is never given the built-in answer instead", async () => {
  const mine = answer(await runs(["check", design]));
  assert.equal(mine.result, "pass", mine.text);
  shopOn();
  for (const words of [["check", design], ["cutlist", design], ["parts", design], ["price", design], ["templates"], ["shop", design, "--drawn", "Pat"], ["new", "case.console@1"]]) {
    const r = await runs(words);
    assert.equal(r.exit, 2, r.text); assert.match(r.text, new RegExp(`^Test Shop's own rules are on \\(test-shop@1\\), and this program cannot hold them yet, so nothing was built or checked\\. Run ivaldi ${words[0]} in a terminal window`));
  }
  assert.deepEqual([(await runs(["help"])).exit, (await runs(["rules"])).exit, (await runs(["record", "backup"])).exit], [0, 0, 0]);
  useBuiltIn(data, WHO);
  assert.deepEqual(answer(await runs(["check", design])), mine);
});

test("only the ivaldi command says it ends after one answer, and only it holds a set (the server, the page and the connector cannot)", () => {
  const holds = /\b(withRules|useRules|holdRulesWith|rulesOn|loadShop|useBuiltIn|approveDraft|toTell|oneAnswer|atTerminal)\b|rules\/(store|scope|told)\b/, found: string[] = [];
  const look = (folder: string) => { if (fs.existsSync(folder)) for (const name of fs.readdirSync(folder, { recursive: true, encoding: "utf8" })) if (/\.(tsx?|mjs|js)$/.test(name) && !name.includes("node_modules") && holds.test(fs.readFileSync(path.join(folder, name), "utf8"))) found.push(path.relative(ROOT, path.join(folder, name)).replaceAll("\\", "/")); };
  for (const at of fs.readdirSync(path.join(ROOT, "packages"))) look(path.join(ROOT, "packages", at, "src"));
  look(path.join(ROOT, "packages/desktop")); look(path.join(ROOT, "tools"));
  assert.deepEqual([...new Set(found)].filter((f) => !f.startsWith("packages/core/src/rules/")).sort(), [
    "packages/cli/src/index.ts", "packages/cli/src/rules-commands.ts",
    "packages/server/src/modeller-worker.ts"]); // one solid at a time, by the set that came with the question
  const command = fs.readFileSync(path.join(ROOT, "packages/cli/src/index.ts"), "utf8");
  assert.equal(command.match(/oneAnswer: true/g)?.length, 1); // main()'s own
  assert.match(command, /export async function main[^]{0,120}oneAnswer: true/);
});

test("a check under a shop's own rules says pass, fail or not covered for every rule, why, and which parts", async () => {
  shopOn((s) => { s.rules.find((r: J) => r.check === "legs.floor").on = false; delete s.numbers.SHEET_OFF_FLOOR.value; s.numbers.SHEET_OFF_FLOOR.status = "waiting"; });
  const r = await run(["check", design]), rows = r.json.checks as J[];
  assert.ok(rows.length > 10); assert.ok(rows.every((c) => ["pass", "fail", "not covered"].includes(c.verdict) && c.measured));
  const lines = r.text.split("\n").slice(1, -1);
  assert.ok(lines.every((l) => /^  (PASS|FAIL|NOT COVERED) +\S/.test(l)), r.text);
  assert.match(r.text, /NOT COVERED +R32 +Legs to the floor: Test Shop has this rule turned off/);
  assert.match(r.text, /NOT COVERED +R67 +Sheet parts .*: Test Shop has not given SHEET_OFF_FLOOR yet/);
  assert.match(r.text, /NOT ALL CHECKED: NOT COVERED: R67 Sheet parts/); // a number that is waiting is never a pass
  assert.deepEqual([r.exit, r.json.result, r.json.rules, (r.json.notCovered as J[]).every((c) => /has not given/.test(c.measured))], [1, "incomplete", "test-shop@1", true]);
  const d = JSON.parse(fs.readFileSync(design, "utf8"));
  d.drawn.push({ kind: "plate", name: "Through", stock: "plate 1/8", at: [20, 8, 20], w: 6, h: 6, plane: "side" }, { kind: "plate", name: "Across", stock: "plate 1/8", at: [17, 11, 20], w: 6, h: 6, plane: "front" }); // CAD: two plates that cross
  fs.writeFileSync(design, JSON.stringify(d));
  const crossed = await run(["check", design]);
  assert.match(crossed.text, /^  FAIL +4\.3 +No two parts overlap: measured .*; expected .*; parts: Through 6 x 6 x Across 6 x 6$/m);
  assert.equal(crossed.json.result, "fail");
});

test("a design file is read by the shop's own limits, also to look up its history; a job by its name needs no rules", async () => {
  const d = JSON.parse(fs.readFileSync(design, "utf8"));
  d.drawn = [{ kind: "plate", name: "Big", stock: "sheet 16ga", at: [0, 0, 60], w: 130, h: 40, plane: "front" }]; // CAD: longer than the built-in 120 sheet
  fs.writeFileSync(design, JSON.stringify(d));
  assert.match((await run(["history", design])).text, /largest sheet the laser takes/);
  shopOn((s) => { s.machines.laser.LASER_SHEET_L.value = 144; });
  const own = await run(["history", design]);
  assert.match(own.text, /^Nothing recorded for "TEST/); assert.match(own.text, /Rules on: Test Shop/);
  fs.writeFileSync(path.join(data, "rules", "sets", "test-shop@1.json"), "{");
  assert.match((await run(["history", "TEST - TEST"])).text, /^Nothing recorded for "TEST - TEST"/);
  assert.equal((await run(["history", design])).exit, 2);
});

test("new, set and override end as check does when something is not covered, and the job record says not covered, never fail", async () => {
  const make = (word: string) => ["new", "case.console@1", "--param", "W=48", "--param", "D=16", "--param", "H=34", "--param", "back=closed", "--param", "dividers=no", "--param", "finish=raw-permalac", "--param", 'bays=[{"w":18},{"w":18}]', "--customer", "TEST", "--job", word, "--item", "Case", "--by", "Pat", "--why", "x"];
  const mine = await run(make("OURS"));
  assert.ok(mine.json.check, mine.text);
  assert.deepEqual([mine.exit, (mine.json.check as J).result, "notCovered" in (mine.json.check as J)], [0, "pass", false], mine.text);
  shopOn((s) => { delete s.numbers.SHEET_OFF_FLOOR.value; s.numbers.SHEET_OFF_FLOOR.status = "waiting"; });
  const made = await run(make("WAITS")), at = made.json.file as string;
  const next = await run(["set", at, "H=36", "--by", "Pat", "--why", "x"]);
  const moved = await run(["override", next.json.file as string, "add", "top.gusset.front.2", "--move", "0.0625,0,0", "--by", "Pat", "--why", "x"]);
  assert.ok(moved.json.check, moved.text);
  for (const r of [made, next, moved]) assert.deepEqual([r.exit, (r.json.check as J).result], [(await run(["check", r.json.file as string])).exit, "incomplete"], r.text);
  assert.equal(made.exit, 1);
  const rows = (await run(["history", at])).text.split("\n").filter((l) => / check /.test(l));
  assert.equal(rows.length, 3); for (const l of rows) { assert.match(l, /NOT COVERED: R67 Sheet parts/); assert.doesNotMatch(l, /FAIL/); }
});

test("a number that is waiting stops a piece that is built from it, by its name", async () => {
  shopOn((s) => { delete s.numbers.FACE_RECESS.value; s.numbers.FACE_RECESS.status = "waiting"; });
  const r = await run(["check", design]);
  assert.equal(r.exit, 2); assert.match(r.text, /^Test Shop has not given FACE_RECESS yet \(it is marked waiting\), and this needs it\.\nRules on: Test Shop \(test-shop@1\)\.$/);
  assert.equal(r.json.rules, "test-shop@1");
});

test("a stick that is no whole number of feet is written one way in a check, a price and a rule's own name", () => {
  const s: J = structuredClone(gerarden); Object.assign(s, { id: "test-shop", version: 1, name: "Test Shop" });
  s.machines.saw.STICK_LENGTH.value = 250; s.rules.find((r: J) => r.check === "stock.length").name = "None over {STICK_LENGTH:ft}";
  const feet = withRules(loadRuleSet(s), () => {
    const d = JSON.parse(fs.readFileSync(design, "utf8")); delete d.drawn;
    const b = buildDesign(d), row = runChecks(b.parts, intentOf(b.design)).find((c) => /^None over/.test(c.name))!;
    return [row.name, /within 250 \(([^)]*)\)/.exec(row.expected)?.[1], stickWords(), ...new Set(JSON.stringify(priceDesign(d, { rates: {} })).match(/[\d.]+' stick/g))];
  });
  assert.deepEqual(feet, ["None over 20.833 ft", "20.833 ft", "20.833 ft stick", "20.833' stick", "20' stick"].slice(0, feet.length));
  assert.ok(feet.length >= 4);
});

test("the shop files are made by the shop's own rules, and by none when the set changes just as the tool starts", async () => {
  shopOn();
  const out = path.join(dir, "out"), was = process.env.IVALDI_BACKUP;
  process.env.IVALDI_BACKUP = "off";
  try {
    const told = toTell(data, rulesOn(data));
    const other = spawnSync(process.execPath, ["--import", import.meta.resolve("@gerarden-cad/core/rules/told"), path.join(ROOT, "tools/shop-files.ts"), design, "--drawn", "Pat", "--out", out], { encoding: "utf8", env: { ...process.env, ...told, IVALDI_RULES_KEY: GERARDEN.key } });
    assert.notEqual(other.status, 0); assert.match(other.stderr, /^Refusal: The shop's rules were changed just as this started, so nothing was made/m);
    assert.equal(fs.existsSync(out), false);
    const made = await run(["shop", design, "--drawn", "Pat", "--out", out]);
    assert.equal(made.exit, 0, made.text); assert.match(made.text, /\nRules on: Test Shop \(test-shop@1\)\.$/);
    const journal = path.join(data, "journal");
    assert.match(fs.readFileSync(path.join(journal, fs.readdirSync(journal)[0]!), "utf8"), /\(5 to 31-1\/2 off the floor\)/, "the floor is an inch higher, over the shop's 3 inch kick");
  } finally { if (was === undefined) delete process.env.IVALDI_BACKUP; else process.env.IVALDI_BACKUP = was; }
});
