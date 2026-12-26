// A shop's own rules by command (step AI3): load, draft, approve, history. A draft does nothing until a person approves it,
// a file that cannot be read never changes what is on, and nothing without a person at a terminal can put a rule on.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildDesign, GERARDEN, intentOf, Refusal, v, type Design } from "@gerarden-cad/core";
import { withRules } from "@gerarden-cad/core/rules/scope";
import { rulesOn } from "@gerarden-cad/core/rules/store";
import { runChecks } from "@gerarden-cad/geom";
import { TOOLS } from "../../mcp/src/tools.ts";
import { atTerminal, rulesCommand, type Person, type RulesArgs, type RulesOptions } from "../src/rules-commands.ts";
import gerarden from "../../core/src/rules/gerarden.json" with { type: "json" };

type J = Record<string, any>;
const ROOT = path.resolve(import.meta.dirname, "../../..");
let dir = "", data = "";
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-rules-")); data = path.join(dir, "data"); });
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

/** A made-up shop, never a real one: the built-in numbers with a kick 3 high. */
const shop = (change: (s: J) => void = () => {}): J => {
  const s: J = structuredClone(gerarden);
  Object.assign(s, { id: "test-shop", version: 1, name: "Test Shop" });
  s.numbers.TOE.value = 3;
  change(s);
  return s;
};
const file = (x: unknown, name = "shop.json") => { const f = path.join(dir, name); fs.writeFileSync(f, typeof x === "string" || Buffer.isBuffer(x) ? x : JSON.stringify(x)); return f; };
const WHO = { "--by": "Pat", "--why": "our kick is higher" };
/** One rules command as run() answers it: 0 done, 2 refused in words. Anything else thrown is a fault and fails the test. */
const ask = async (a: RulesArgs, o: RulesOptions): Promise<{ exit: number; json: J; text: string }> => {
  try { const r = await rulesCommand(a, o); return { ...r, exit: r.exit ?? 0 }; } catch (e) { if (!(e instanceof Refusal)) throw e; return { exit: 2, json: {}, text: e.message }; }
};
/** Someone at a terminal who types this, and what they were shown. */
let shown = "";
const types = (text: string): Person => async (q) => { shown = q; return text; };
const rules = (words: string, opt: Record<string, string> = {}, person?: Person) => ask({ pos: words.split(" ").filter(Boolean), opt }, { data, person });
const loadIt = async (f: string, id = "test-shop") => { const a = await ask({ pos: ["load", f], opt: WHO }, { data, person: types(id) }); assert.equal(a.exit, 0, a.text); return a; };
const refused = async (a: Promise<{ exit: number; text: string }>, words: RegExp) => { const r = await a; assert.equal(r.exit, 2, r.text); assert.match(r.text, words); return r.text; };
const entries = async (what = "") => ((await rules(`history ${what}`)).json as { entries: J[] }).entries;

const CASE = { schema: "gerarden-cad/design@1", id: "t", customer: "TEST", job: "TEST", item: "Case", version: "v1", qty: 1, template: "case.console@1", overrides: [],
  params: { W: 48, D: 16, H: 34, back: "closed", bays: [{ w: 18 }, { w: 18 }], dividers: false, finish: "raw-permalac" } } as unknown as Design;
/** The kick of the case built by one set and checked by another. */
const kick = (built = rulesOn(data), checked = rulesOn(data)) => {
  const parts = withRules(built, () => buildDesign(CASE).parts);
  return withRules(checked, () => runChecks(parts, intentOf(CASE))).find((c) => /^Toe 2/.test(c.name))!.state;
};

test("with nothing loaded the built-in rules are on, and asking writes nothing", async () => {
  const a = await rules("");
  assert.match(a.text, /^Gerarden Fabrication \(gerarden, version \d+, 2026-\d\d-\d\d\)\.\n\d+ rules on, 0 off\. 0 numbers waiting\.\nNo change is waiting to be approved\.$/);
  assert.equal(rulesOn(data), GERARDEN);
  assert.equal(fs.existsSync(data), false);
});

test("a shop's file, once on, decides what passes both ways; the built-in rules come back as they were", async () => {
  await loadIt(file(shop()));
  assert.match(shown, /TOE  2 in to 3 in\n[^]*Type test-shop to put them on/);
  const now = (await rules("")).text;
  assert.match(now, /^Test Shop \(test-shop, version 1/); assert.match(now, /The screen still uses the built-in rules, and the AI connector builds nothing/);
  assert.deepEqual([kick(), kick(GERARDEN), kick(rulesOn(data), GERARDEN), kick(GERARDEN, GERARDEN)], ["PASS", "FAIL", "FAIL", "PASS"]);
  await refused(rules("built-in", WHO, types("yes")), /Nothing changed/);
  assert.equal((await rules("built-in", WHO, types("built-in"))).exit, 0);
  assert.equal(rulesOn(data), GERARDEN);
});

test("two shops loaded one after the other do not leak into each other", async () => {
  await loadIt(file(shop()));
  const one = rulesOn(data);
  await loadIt(file(shop((s) => { Object.assign(s, { id: "other-shop", name: "Other Shop" }); s.numbers.TOE.value = 4; s.rules.find((r: J) => r.check === "door.catch").on = false; })), "other-shop");
  const two = rulesOn(data);
  const see = (set: typeof one) => withRules(set, () => [v("TOE"), set.on("door.catch"), kick(set, set)]);
  assert.deepEqual([see(one), see(two), see(one), v("TOE")], [[3, true, "PASS"], [4, false, "PASS"], [3, true, "PASS"], 2]);
});

test("each kind of bad file is refused in words by its key, and the rules that were on stay on", async () => {
  await loadIt(file(shop()));
  const good = JSON.stringify(shop((s) => { s.version = 2; })), before = fs.readFileSync(path.join(data, "rules/rules.json"), "utf8");
  const cases: [string | Buffer | J, RegExp][] = [
    [good.slice(0, good.length >> 1), /cut short/], ["", /is empty/], ["not json", /not a rule file/], ["[1, 2]", /not a rule set/], [Buffer.from([0x89, 0x50, 0x4e, 0x47, 0xff, 0xfe]), /not a text file/],
    [`${good}${" ".repeat(1_100_000)}`, /under 1 MB/], ["[".repeat(900_000), /not a rule file|cut short/],
    [shop((s) => { s.numbers.TOEE = s.numbers.TOE; }), /numbers\.TOEE is not a number the engine reads/],
    [shop((s) => { delete s.numbers.TOE; }), /numbers\.TOE is missing/],
    [shop((s) => { s.numbers.TOE.value = "3"; }), /numbers\.TOE must be a number/],
    [good.replace('"TOE":{"value":3', `"TOE":{"value":${"9".repeat(400)}`), /numbers\.TOE must be a number/],
    [shop((s) => { s.numbers.STEEL_PRICE = { value: 1, unit: "in", rule: "" }; }), /reads as money/],
    [shop((s) => { s.rules[1].name = "Legs\u001b[2K to the floor"; }), /does not print/],
    [shop((s) => { s.id = "gerarden"; }), /id of the built-in rules/],
    [shop((s) => { s.numbers.TOE.value = 5; }), /has been on here before with other rules in it/],
  ];
  for (const [bad, words] of cases) {
    const f = file(bad, "bad.json");
    if (!words.source.startsWith("has been on")) await refused(ask({ pos: ["check", f], opt: {} }, { data }), words);
    const said = await refused(ask({ pos: ["load", f], opt: WHO }, { data, person: types("test-shop") }), words);
    assert.doesNotMatch(said, /\u001b/);
    assert.equal(fs.readFileSync(path.join(data, "rules/rules.json"), "utf8"), before, String(words));
  }
  await refused(rules("check nowhere.json"), /There is no file/);
  await refused(ask({ pos: ["check", dir], opt: {} }, { data }), /not a file/);
  assert.equal(rulesOn(data).id, "test-shop");
});

test("a shop's file cut short at 100 places or with 100 letters swapped is refused or read, never a crash (E38)", async () => {
  const good = JSON.stringify(shop());
  for (let i = 0; i < 100; i++) {
    const at = Math.floor((i + 0.5) * good.length / 100);
    await refused(ask({ pos: ["check", file(good.slice(0, at))], opt: {} }, { data }), /cut short|not a rule file/);
    assert.ok([0, 2].includes((await ask({ pos: ["check", file(`${good.slice(0, at)}~${good.slice(at + 1)}`)], opt: {} }, { data })).exit));
  }
  assert.equal((await ask({ pos: ["check", file(good)], opt: {} }, { data })).exit, 0);
  assert.equal(fs.existsSync(data), false);
});

test("when the shop's rules cannot be found or were changed by hand, the run stops and says so; it never goes back to the built-in ones", async () => {
  await loadIt(file(shop()));
  const set = path.join(data, "rules/sets/test-shop@1.json"), on = path.join(data, "rules/rules.json"), text = fs.readFileSync(set, "utf8"), state = fs.readFileSync(on, "utf8");
  fs.writeFileSync(set, text.replace('"value": 3', '"value": 4'));
  await refused(rules(""), /test-shop@1, cannot be used, so nothing is checked: .*is not as it was/);
  fs.rmSync(set);
  await refused(rules(""), /test-shop@1, cannot be used, so nothing is checked: There is no file/);
  assert.throws(() => rulesOn(data), /cannot be used/);
  fs.writeFileSync(set, text);
  fs.writeFileSync(on, state.slice(0, 40));
  await refused(rules(""), /cut short/);
  fs.rmSync(on);
  await refused(rules(""), /is missing, but a shop's rules have been on here/);
  fs.writeFileSync(on, state);
  assert.equal(rulesOn(data).id, "test-shop");
});

test("a draft does nothing until a person types the rule's code; then it is on, and the history says who, when and why", async () => {
  await loadIt(file(shop()));
  const d = await rules("draft TOE=3-1/2", { "--by": "an AI", "--why": "the floor is not level" });
  assert.match(d.text, /^Draft 1 is written down\. Nothing has changed/);
  assert.deepEqual([rulesOn(data).num("TOE"), kick()], [3, "PASS"]);
  assert.match((await rules("drafts")).text, /^1  TOE  3 in to 3\.5 in  asked for by an AI/);
  assert.match((await rules("show 1")).text, /On now:  3 in  \(Test Shop\)\n  Draft:   3\.5 in\n  Why:     the floor is not level/);
  await refused(rules("approve 1", { "--by": "Pat" }), /takes a person typing at a terminal/);
  await refused(rules("approve 1", { "--by": "Pat" }, types("yes")), /That is not R32\. Nothing was approved/);
  assert.equal(rulesOn(data).num("TOE"), 3);
  const old = rulesOn(data);
  assert.match((await rules("approve 1", { "--by": "Pat" }, types("R32"))).text, /^Approved by Pat, 20\d\d-\d\d-\d\d \d\d:\d\d: TOE  3 in to 3\.5 in\. The rules on are now test-shop@2\./);
  assert.match(shown, /On now:  3 in .*\n  Draft:   3\.5 in[^]*Type R32 to approve it/);
  assert.deepEqual([rulesOn(data).num("TOE"), rulesOn(data).version, kick(old)], [3.5, 2, "FAIL"]);
  const [, e] = await entries("TOE");
  assert.deepEqual([e!.from, e!.to, e!.by, e!.why, e!.draft, e!.changes], ["test-shop@1", "test-shop@2", "Pat", "the floor is not level", { n: 1, by: "an AI" }, [{ what: "TOE", from: 3, to: 3.5 }]]);
  assert.ok(Math.abs(Date.parse(e!.at) - Date.now()) < 60_000);
  assert.deepEqual(await entries("LEG"), []);
  assert.equal((await rules("drafts")).text, "No change is waiting to be approved.");
  await refused(rules("approve 1", { "--by": "Pat" }, types("R32")), /already approved/);
});

test("a draft changed while it is read, or made before the rule changed, is not approved", async () => {
  await loadIt(file(shop()));
  for (const to of ["4", "5"]) await rules(`draft TOE=${to}`, WHO);
  const one = path.join(data, "rules/drafts/1.json");
  await refused(rules("approve 1", { "--by": "Pat" }, async () => { fs.writeFileSync(one, fs.readFileSync(one, "utf8").replace('"to": 4', '"to": 40')); return "R32"; }), /changed while you were reading it/);
  assert.equal((await rules("approve 2", { "--by": "Pat" }, types("R32"))).exit, 0);
  await refused(rules("approve 1", { "--by": "Pat" }, types("R32")), /but it is 5 now/);
  fs.writeFileSync(one, "{");
  assert.match((await rules("drafts")).text, /^1  cannot be read/);
  assert.equal(rulesOn(data).num("TOE"), 5);
});

test("a rule turned off by an approved draft reads not covered, and so does a number marked waiting; the built-in set changed here is the shop's own", async () => {
  await rules("draft legs.floor=off", WHO);
  assert.equal((await rules("approve 1", { "--by": "Pat" }, types("R32"))).exit, 0);
  await rules("draft FACE_RECESS=waiting", WHO);
  assert.equal((await rules("approve 2", { "--by": "Pat" }, types(GERARDEN.entry("FACE_RECESS").rule || "FACE_RECESS"))).exit, 0);
  const set = rulesOn(data), parts = buildDesign(CASE).parts, rows = withRules(set, () => runChecks(parts, intentOf(CASE)));
  assert.deepEqual([set.id, set.version, GERARDEN.num("FACE_RECESS")], ["gerarden-own", 2, 1]);
  assert.match((await rules("")).text, /\d rules on, 1 off \(legs\.floor\)\. 1 number waiting \(FACE_RECESS\)/);
  assert.match(rows.find((c) => c.name === "Legs to the floor")!.measured, /^not covered: .* has this rule turned off$/);
  const recess = rows.find((c) => /^Face frame recessed/.test(c.name))!;
  assert.deepEqual([recess.state, /^not covered: .* has not given FACE_RECESS yet$/.test(recess.measured)], ["SKIP", true]);
  await refused(rules("draft base.z0=off", WHO), /cannot be switched off/);
  await refused(rules("draft R32=off", WHO), /code of 2 rules\. Say which: legs\.floor, carcass\.toe/);
  for (const [bad, words] of [["TOE=0", /above 0/], ["TOE=on", /takes a value/], ["TOE=$4", /not a value/], ["TOE=2", /already 2/], ["WALL_16GA=waiting", /stock list/], ["NOPE=1", /no number or rule/]] as const) await refused(rules(`draft ${bad}`, WHO), words);
});

test("only a person at a terminal puts rules on: no other caller has one, and the AI connector has no approve and no load", async () => {
  const f = file(shop());
  for (const words of [["load", f], ["built-in"], ["approve", "1"]]) await refused(ask({ pos: words, opt: words[0] === "approve" ? { "--by": "Pat" } : WHO }, { data }), /takes a person typing at a terminal/);
  // A program at the other end of the pipe is not a terminal, whatever it types.
  const child = spawnSync(process.execPath, ["--input-type=module", "-e", `const { atTerminal } = await import(${JSON.stringify(new URL("../src/rules-commands.ts", import.meta.url).href)}); console.log(typeof atTerminal());`], { input: "R32\n", encoding: "utf8" });
  assert.equal(child.stdout.trim(), "undefined", child.stderr);
  if (!process.stdin.isTTY) assert.equal(atTerminal(), undefined);
  const tool = TOOLS.filter((t) => t.command === "rules"); // each action it may ask for, held here by name
  assert.deepEqual(tool.map((t) => [t.name, (t.inputSchema as J).properties.action.enum]), [["ivaldi_rules", ["on", "check", "draft", "drafts", "show", "history"]]]);
  assert.deepEqual(TOOLS.filter((t) => /approve|rules?_load|built.?in/i.test(t.name)).map((t) => t.name), []);
  const holds = /atTerminal|approveDraft|loadShop|useBuiltIn/, found: string[] = [];
  for (const at of fs.readdirSync(path.join(ROOT, "packages"))) {
    const src = path.join(ROOT, "packages", at, "src");
    if (fs.existsSync(src)) for (const name of fs.readdirSync(src, { recursive: true, encoding: "utf8" })) if (/\.tsx?$/.test(name) && holds.test(fs.readFileSync(path.join(src, name), "utf8"))) found.push(`${at}/${name.replaceAll("\\", "/")}`);
  }
  assert.deepEqual(found.filter((x) => x !== "cli/index.ts").sort(), ["cli/rules-commands.ts", "core/rules/store.ts"]);
});

test("a word it does not know, or one left out, is answered with how it is typed", async () => {
  await refused(rules("aprove 1"), /^"aprove" is not something ivaldi rules does\.\nivaldi rules /);
  await refused(rules("draft TOE=3"), /is typed like this:\nivaldi rules draft <NUMBER>=<value> --by --why/);
  await refused(rules("toString"), /is not something ivaldi rules does/);
  await refused(rules("drafts", { "--by": "Pat" }), /does not take --by/);
});

test("a draft made for one shop is never approved on another, though the number was the same", async () => {
  await loadIt(file(shop()));
  await rules("draft TOE=4", WHO);
  await loadIt(file(shop((s) => { Object.assign(s, { id: "other-shop", name: "Other Shop" }); })), "other-shop");
  await refused(rules("approve 1", { "--by": "Pat" }, types("R32")), /a change of test-shop@1, and other-shop@1 is on now\. Nothing was approved/);
  assert.equal(rulesOn(data).num("TOE"), 3);
});

test("a draft of the built-in rules goes on their copy made here, never on a file from elsewhere with the same id; the copy taken elsewhere loads there", async () => {
  await rules("draft TOE=3", WHO); await rules("draft LEG=1.75", WHO);
  const elsewhere = file(shop((s) => { Object.assign(s, { id: "gerarden-own", name: "Someone else" }); s.numbers.TOE.value = 2; s.machines.saw.STICK_LENGTH.value = 180; }));
  await loadIt(elsewhere, "gerarden-own");
  await refused(rules("approve 1", { "--by": "Pat" }, types("R32")), /a change of gerarden@\d+, and gerarden-own@1 is on now\. Nothing was approved/);
  assert.equal(rulesOn(data).num("TOE"), 2);
  await rules("built-in", WHO, types("built-in"));
  assert.equal((await rules("approve 1", { "--by": "Pat" }, types("R32"))).exit, 0);
  assert.equal((await rules("approve 2", { "--by": "Pat" }, types("R1"))).exit, 0, "two drafts of the built-in rules, one after the other");
  assert.deepEqual([rulesOn(data).id, rulesOn(data).num("TOE"), rulesOn(data).num("LEG"), rulesOn(data).num("STICK_LENGTH")], ["gerarden-own", 3, 1.75, 288]);
  const copy = path.join(dir, "copy.json"), other = path.join(dir, "other");
  fs.copyFileSync(path.join(data, "rules/sets", `gerarden-own@${rulesOn(data).version}.json`), copy);
  const there = await ask({ pos: ["load", copy], opt: WHO }, { data: other, person: types("gerarden-own") });
  assert.equal(there.exit, 0, there.text); assert.equal(rulesOn(other).key, rulesOn(data).key);
});

test("the history says when the set that is on was changed by hand, and going back to the built-in rules writes that it could not be read", async () => {
  await loadIt(file(shop()));
  assert.equal((await rules("history")).exit, 0);
  const set = path.join(data, "rules/sets/test-shop@1.json");
  fs.writeFileSync(set, fs.readFileSync(set, "utf8").replace('"value": 3,', '"value": 9.9,'));
  const h = await rules("history");
  assert.equal(h.exit, 1); assert.match(h.text, /gerarden@\d+ to test-shop@1  by Pat[^]*\nThe rules that are on, test-shop@1, cannot be used, .*is not as it was when it was put on/); assert.match(h.json.cannotUse, /is not as it was/);
  await rules("built-in", WHO, types("built-in"));
  const last = (await entries()).at(-1)!;
  assert.deepEqual([last.from, last.changes], ["rules that could not be read", []]);
});

test("what goes on is the file the person was shown, its name and date too", async () => {
  for (const change of [(s: J) => { s.name = "Another Shop"; }, (s: J) => { s.date = "2026-01-02"; }, (s: J) => { s.version = 7; }]) {
    const f = file(shop());
    await refused(ask({ pos: ["load", f], opt: WHO }, { data, person: async () => { file(shop(change)); return "test-shop"; } }), /was changed while you were reading what it does\. Nothing was put on/);
  }
  assert.equal(rulesOn(data), GERARDEN);
});
