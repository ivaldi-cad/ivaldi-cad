// Step AI3: what goes wrong with settings, files and versions elsewhere, tried on a shop's rule files (docs/errors E22, E23,
// E37, E38, E40, E50, E58, E59). A made-up shop, never a real one.
import { test, beforeEach, afterEach, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { GERARDEN, loadRuleSet } from "@gerarden-cad/core";
import { addDraft, approveDraft, historyOf, loadShop, openDrafts, readSet, rulesOn } from "@gerarden-cad/core/rules/store";
import { run as runs } from "../src/index.ts";
import gerarden from "../../core/src/rules/gerarden.json" with { type: "json" };

type J = Record<string, any>;
const WHO = { by: "Pat", why: "a test" }, IVALDI = path.resolve(import.meta.dirname, "../src/ivaldi.ts");
const run = (argv: string[]) => runs(argv, { oneAnswer: true });
let dir = "", data = "";
const was = process.env.IVALDI_DATA;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-rule-files-")); data = path.join(dir, "data"); process.env.IVALDI_DATA = data; });
afterEach(() => { if (was === undefined) delete process.env.IVALDI_DATA; else process.env.IVALDI_DATA = was; fs.rmSync(dir, { recursive: true, force: true }); });

const shop = (change: (s: J) => void = () => {}): J => {
  const s: J = structuredClone(gerarden);
  Object.assign(s, { id: "test-shop", version: 1, name: "Test Shop" }); s.numbers.TOE.value = 3; change(s);
  return s;
};
const file = (x: unknown, name = "shop.json") => { const f = path.join(dir, name); fs.writeFileSync(f, typeof x === "string" ? x : JSON.stringify(x, null, 2)); return f; };
const on = (s = shop()) => loadShop(data, file(s), WHO, loadRuleSet(s).key);
const everything = () => fs.readdirSync(data, { recursive: true, encoding: "utf8" }).filter((f) => fs.statSync(path.join(data, f)).isFile()).sort().map((f) => [f, fs.readFileSync(path.join(data, f), "utf8")]);
/** The line of a text a word is first on, counted the way an editor does. */
const lineOf = (text: string, word: string) => text.slice(0, text.indexOf(word)).split("\n").length;

test("a refusal says which line of the file is wrong", async () => {
  const wrong: [(s: J) => void, string, RegExp][] = [
    [(s) => { s.numbers.TOE.value = -1; }, '"TOE"', /numbers\.TOE/],
    [(s) => { s.numbers.TOEE = { value: 1, unit: "in", rule: "" }; }, '"TOEE"', /numbers\.TOEE is not a number the engine reads/],
    [(s) => { s.machines.saw.SAW_KERF.unit = "mm"; }, '"SAW_KERF"', /SAW_KERF/],
    [(s) => { s.rules.find((r: J) => r.check === "door.catch").code = ""; }, '"door.catch"', /door\.catch/],
    [(s) => { s.rules.push({ check: "door.latch", code: "R1", name: "A latch", on: true }); }, '"door.latch"', /door\.latch/],
  ];
  for (const [change, word, words] of wrong) {
    const f = file(shop(change)), text = fs.readFileSync(f, "utf8"), r = await run(["rules", "check", f]);
    assert.equal(r.exit, 2, r.text); assert.match(r.text, words);
    const said = Number(/That is line (\d+) of /.exec(r.text)?.[1]);
    assert.ok(Math.abs(said - lineOf(text, word)) <= 1, `${r.text}: ${word} is on line ${lineOf(text, word)}`); // a rule's own line is its bracket, one above its first word
  }
  for (const [change, line, words] of [[(s: J) => { s.rules.splice(2, 0, "bad"); }, '"bad"', /rules entry 3 must be an object/], [(s: J) => { s.rules.splice(1, 0, 7); }, "\n    7", /rules entry 2 must be an object/], [(s: J) => { s.id = "gerarden"; }, '"id"', /id of the built-in rules/]] as const) {
    const f = file(shop(change)), text = fs.readFileSync(f, "utf8"), r = await run(["rules", "check", f]);
    assert.equal(r.exit, 2); assert.match(r.text, words); assert.match(r.text, new RegExp(`That is line ${lineOf(text, line) + (line[0] === "\n" ? 1 : 0)} of `));
  }
  const good = fs.readFileSync(file(shop()), "utf8"), at = lineOf(good, '"TOE"');
  const comma = await run(["rules", "check", file(good.replace(/("TOE": \{[^}]*\}),/, "$1"))]);
  assert.equal(comma.exit, 2); assert.match(comma.text, /not written as JSON\. Look at line \d+\./);
  assert.ok(Math.abs(Number(/line (\d+)/.exec(comma.text)![1]) - (at + 4)) <= 2, comma.text);
  const twice = await run(["rules", "check", file(good.replace('"TOE"', '"TOE": { "value": 9, "unit": "in", "rule": "" },\n    "TOE"'))]);
  assert.equal(twice.exit, 2); assert.match(twice.text, new RegExp(`numbers\\.TOE is written twice, on lines ${at} and ${at + 1}`));
});

test("E50 a shop's rules that do not load are said to, by every command, and the built-in ones never step in; put right, they work with no restart", async () => {
  on();
  const set = path.join(data, "rules/sets/test-shop@1.json"), good = fs.readFileSync(set, "utf8");
  for (const [bad, words] of [[null, /There is no file/], ["", /is empty/], [good.replace(/"value": 3\b/, '"value": 4'), /is not as it was/]] as const) {
    if (bad === null) fs.rmSync(set); else fs.writeFileSync(set, bad);
    for (const argv of [["templates"], ["rules"], ["rules", "draft", "TOE=4", "--by", "Pat", "--why", "x"]]) {
      const r = await run(argv);
      assert.equal(r.exit, 2, r.text); assert.match(r.text, /test-shop@1, cannot be used, so nothing is checked/); assert.match(r.text, words);
    }
  }
  fs.writeFileSync(set, good);
  assert.match((await run(["templates"])).text, /Rules on: Test Shop \(test-shop@1\)\.$/);
});

test("E50 a rules folder this program may not open is not taken for one that is not there", async (t) => {
  on();
  const real = { statSync: fs.statSync, existsSync: fs.existsSync }, shut = (p: unknown) => String(p).includes(`${path.sep}rules${path.sep}`);
  t.mock.method(fs, "existsSync", (p: fs.PathLike) => !shut(p) && real.existsSync(p)); // as Node answers for a folder it may not open
  t.mock.method(fs, "statSync", (p: fs.PathLike, o?: object) => { if (shut(p)) throw Object.assign(new Error("EACCES: permission denied"), { code: "EACCES" }); return real.statSync(p, o as never); });
  for (const argv of [["templates"], ["rules"]]) {
    const r = await run(argv);
    assert.equal(r.exit, 2, r.text.slice(0, 200)); assert.match(r.text, /which says whose rules are on, cannot be read \(EACCES\), so nothing is checked/);
  }
});

test("E38 a rule file cut short, with letters swapped, with a 400 digit number or nested without end is read or refused in words, and what was on stays on", async () => {
  on();
  const good = JSON.stringify(shop((s) => { s.version = 2; })), before = everything(), bad: string[] = ["", "[".repeat(900_000), good.replace('"value":3', `"value":${"9".repeat(400)}`), `{"numbers":${'{"a":'.repeat(20_000)}1${"}".repeat(20_000)}}`];
  for (let i = 0, seed = 7; i < 100; i++) {
    bad.push(good.slice(0, Math.floor((i + 0.5) * good.length / 100)));
    seed = (seed * 48271) % 2147483647; // the same letters every run
    bad.push(`${good.slice(0, seed % good.length)}~${good.slice(seed % good.length + 1)}`);
  }
  let read = 0;
  for (const text of bad) {
    const r = await run(["rules", "check", file(text, "bad.json")]);
    assert.ok(r.exit === 2 || (r.exit === 0 && text.includes("~")), `${r.exit}: ${r.text}`);
    assert.doesNotMatch(r.text, /Something went wrong|undefined|\[object/);
    if (r.exit === 0) read++;
  }
  assert.ok(read < 60, `${read} of 100 with a letter swapped were read: a swap inside a name is still a name`);
  assert.deepEqual(everything(), before);
  assert.equal((await run(["rules", "check", file(good)])).exit, 0);
});

test("E40 a draft of 0, minus 1, nothing, 0.0000001, 100000, 1/0 or abc is refused in words that name the number", async () => {
  on();
  for (const to of ["0", "-1", "", "0.0000001", "100000", "1/0", "abc", "NaN", "Infinity", "1e999"]) {
    const r = await run(["rules", "draft", `TOE=${to}`, "--by", "Pat", "--why", "x"]);
    assert.equal(r.exit, 2, `${to}: ${r.text}`); assert.match(r.text, /TOE/, to);
  }
  assert.deepEqual(openDrafts(data), []);
});

/** A disk that fills part way through the file whose name ends so: some of it is written, then no more. */
const fullAt = (t: TestContext, end: string) => { const real = fs.writeFileSync; t.mock.method(fs, "writeFileSync", (f: string, text: string, o?: fs.WriteFileOptions) => { if (!String(f).endsWith(end)) return real(f, text, o); real(f, text.slice(0, 40), o); throw Object.assign(new Error("ENOSPC: no space left on device"), { code: "ENOSPC" }); }); };

test("E22 a disk that fills at any file of an approval or a draft leaves nothing half written, the rules that were on stay on, and doing it again gives the next version", async (t) => {
  on();
  const said = /could not be written .*no space left.*the rules that were on are still on/;
  fullAt(t, "1.json");
  assert.throws(() => addDraft(data, "TOE", 4, WHO), said); t.mock.restoreAll();
  assert.deepEqual(openDrafts(data), [], "half a draft is not a draft");
  const d = addDraft(data, "TOE", 4, WHO), before = everything();
  for (const end of ["sets/test-shop@2.json.new", "rules.json.new"]) {
    fullAt(t, path.normalize(end));
    assert.throws(() => approveDraft(data, d, "Pat", "R32"), said); t.mock.restoreAll();
    assert.equal(rulesOn(data).num("TOE"), 3); assert.deepEqual(openDrafts(data).map((x) => x.n), [1]);
    assert.deepEqual(everything().filter(([f]) => f !== path.normalize("rules/sets/test-shop@2.json")), before, end); // a whole set that was never on is written again the next time
  }
  assert.equal(approveDraft(data, d, "Pat", "R32").to, "test-shop@2");
  assert.deepEqual([rulesOn(data).num("TOE"), historyOf(data).filter((e) => e.draft).length], [4, 1]);
});

test("E22 what a program stopped part way left behind never stops a draft or an approval", async () => {
  on();
  const sets = path.join(data, "rules/sets"), d = addDraft(data, "TOE", 4, WHO);
  for (const name of ["test-shop@2.json.new", "test-shop@9.json", "test-shop@x.json", "notes.txt"]) fs.writeFileSync(path.join(sets, name), "{");
  assert.equal(addDraft(data, "TOE", 5, WHO).n, 2);
  assert.equal(approveDraft(data, d, "Pat", "R32").to, "test-shop@2");
  assert.equal(rulesOn(data).num("TOE"), 4);
});

test("E23 a set once on is never written over: a change makes a new one, and the shop's own file is not touched", () => {
  on();
  const mine = fs.readFileSync(path.join(dir, "shop.json"), "utf8"), kept = fs.readFileSync(path.join(data, "rules/sets/test-shop@1.json"), "utf8");
  approveDraft(data, addDraft(data, "TOE", 4, WHO), "Pat", "R32");
  assert.equal(fs.readFileSync(path.join(dir, "shop.json"), "utf8"), mine);
  assert.equal(fs.readFileSync(path.join(data, "rules/sets/test-shop@1.json"), "utf8"), kept);
  assert.deepEqual([rulesOn(data).version, readSet(path.join(data, "rules/sets/test-shop@2.json")).set.num("TOE"), GERARDEN.num("TOE")], [2, 4, 2]);
});

test("E37 odd names come back letter for letter; one that does not print, or that is a path, is refused before anything is written", async () => {
  for (const name of ["Ébénisterie Zoë", "家具店", 'A & B < "C" / D', "x".repeat(60)]) {
    const s = shop((x) => { x.name = name; }), r = await run(["rules", "check", file(s, "odd é 店.json")]);
    assert.equal(r.exit, 0, r.text); assert.ok(r.text.includes(name));
  }
  for (const change of [(s: J) => { s.name = "Test\u202eShop"; }, (s: J) => { s.id = "../../out"; }, (s: J) => { s.id = "Test Shop"; }]) {
    const r = await run(["rules", "check", file(shop(change))]);
    assert.equal(r.exit, 2, r.text); assert.doesNotMatch(r.text, /\u202e/);
  }
  on(shop((s) => { s.name = 'Zoë & "店"'; }));
  assert.match((await run(["templates"])).text, /Rules on: Zoë & "店" \(test-shop@1\)\.$/);
  const d = await run(["rules", "draft", "TOE=4", "--by", "Zoë 店", "--why", 'level & "true"']);
  assert.equal(d.exit, 0, d.text); assert.match((await run(["rules", "drafts"])).text, /asked for by Zoë 店, .*: level & "true"/);
  assert.equal((await run(["rules", "draft", "TOE=5", "--by", "Pat\nBob", "--why", "x"])).exit, 2);
  assert.equal(fs.existsSync(path.join(dir, "out")), false);
});

test("E58 E59 a shop's rules are still on in a new program, and each clock shows its own day and time", async () => {
  on();
  const entry = { ...historyOf(data)[0]!, at: "2026-12-25T04:55:00.000Z" }, state = path.join(data, "rules/rules.json"); // CAD: a time, 11:55 pm on the 24th in New York
  fs.writeFileSync(state, JSON.stringify({ ...JSON.parse(fs.readFileSync(state, "utf8")), history: [entry] }));
  const ask = (TZ: string, ...words: string[]) => { const r = spawnSync(process.execPath, [IVALDI, ...words], { encoding: "utf8", env: { ...process.env, TZ } }); assert.equal(r.status, 0, r.stderr); return r.stdout; };
  assert.match(ask("America/New_York", "rules"), /^Test Shop \(test-shop, version 1/);
  assert.match(ask("America/New_York", "templates"), /Rules on: Test Shop \(test-shop@1\)\.\n$/); // the command itself holds the shop's rules
  for (const [TZ, says] of [["America/New_York", "2026-12-24 23:55"], ["Europe/London", "2026-12-25 04:55"], ["Australia/Sydney", "2026-12-25 15:55"]] as const) assert.ok(ask(TZ, "rules", "history").includes(says), TZ);
  assert.match(ask("Not/AZone", "rules", "history"), /2026-12-2\d/);
});
