// The rule set loader (docs/rule-sets.md sections 5, 8 and 12): Gerarden's set loads, and a set
// the engine cannot read is refused in plain words naming the entry. Each case changes one thing
// in a clone of Gerarden's two files.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import gerarden from "../src/rules/gerarden.json" with { type: "json" };
import sources from "../src/rules/gerarden.sources.json" with { type: "json" };
import { ALWAYS_RUN, CHECK_IDS, GERARDEN, loadRuleSet, NUMBER_SCHEMA, Refusal, shortened, STOCK } from "../src/index.ts";
import { useRules } from "../src/rules/active.ts";
import { Waiting } from "../src/rules/load.ts";
import { STOCK_NUMBERS } from "../src/rules/schema.ts";
import { readSet } from "../src/rules/store.ts";

const EM = String.fromCharCode(0x2014);
type J = Record<string, any>;
const set = (): J => structuredClone(gerarden), src = (): J => structuredClone(sources);
const refused = (fn: () => unknown, where: string, words: RegExp) =>
  assert.throws(fn, (e: unknown) => e instanceof Refusal && e.message.includes(where) && words.test(e.message), `${where} ${words}`);
const bad = (change: (s: J) => void, where: string, words: RegExp) => { const s = set(); change(s); refused(() => loadRuleSet(s, src()), where, words); };
const badSrc = (change: (s: J) => void, where: string, words: RegExp) => { const s = src(); change(s); refused(() => loadRuleSet(set(), s), where, words); };
const ruleOf = (s: J, check: string): J => s.rules.find((r: J) => r.check === check);
const loads = (change: (s: J) => void) => { const s = set(); change(s); return loadRuleSet(s, src()); };

test("Gerarden's set loads, with R32 on two checks (legs.floor and carcass.toe)", () => {
  const g = loadRuleSet(gerarden, sources);
  assert.deepEqual([g.id, g.version, g.date, g.name, g.keys().length], ["gerarden", 4, "2026-12-24", "Gerarden Fabrication", 148]);
  assert.equal(g.key, "gerarden@4 1cxhvbasq2mam"); // what is kept from a build is found by it: it changes with the rules and with nothing else
  assert.deepEqual(g.rule("legs.floor"), { check: "legs.floor", code: "R32", name: "Legs to the floor", on: true });
  assert.equal(g.rule("carcass.toe")!.code, "R32");
  assert.deepEqual([g.num("TOE"), g.num("SAW_KERF"), g.machine("saw").STICK_LENGTH!.value, g.entry("CASTER_H").status], [2, 0.125, 288, "to-confirm"]);
  assert.equal(loadRuleSet(gerarden).num("TOE"), 2);   // the browser loads it with no sources
  assert.deepEqual(g.keys(), [...Object.keys(gerarden.numbers), ...Object.keys(gerarden.machines.laser), ...Object.keys(gerarden.machines.saw)]);
});
test("num() refuses a number the set does not have, by name, including names every object has", () => {
  const g = loadRuleSet(gerarden);
  for (const k of ["TOEE", "constructor", "toString", "__proto__"]) refused(() => g.num(k), k, /there is no number called/);
  refused(() => g.entry("TOEE"), "TOEE", /there is no number called/);
  refused(() => g.rule("nope"), "nope", /is not a check the engine has/);
  refused(() => g.on("nope"), "nope", /is not a check the engine has/);
});

test("not a set, or an unknown format", () => {
  refused(() => loadRuleSet("text"), "Rule set", /parsed JSON object/);
  refused(() => loadRuleSet(null), "Rule set", /parsed JSON object/);
  refused(() => loadRuleSet([]), "Rule set", /parsed JSON object/);
  bad((s) => { s.format = "ivaldi-rules@2"; }, "format", /Ivaldi CAD reads ivaldi-rules@1/);
});
test("a section this version does not read yet: extends, a table that is not the bend rows, stock, members, words, machines.brake", () => {
  bad((s) => { s.extends = "gerarden@1"; }, '"extends"', /does not read/);
  bad((s) => { s.tables = { SLIDE_BLANKS: {} }; }, "tables.SLIDE_BLANKS", /does not read/);
  bad((s) => { s.stock = []; }, '"stock"', /does not read/);
  bad((s) => { s.members = {}; }, '"members"', /does not read/);
  bad((s) => { s.words = {}; }, '"words"', /does not read/);
  bad((s) => { s.machines.brake = {}; }, "machines.brake", /does not read/);
});
test("header: id, version, date, name", () => {
  bad((s) => { s.id = "Gerarden"; }, "id", /lower case letters, digits and hyphens/);
  for (const v of [1.5, "1", 0]) bad((s) => { s.version = v; }, "version", /whole number 1 or more/);
  bad((s) => { delete s.date; }, "date", /a real day written YYYY-MM-DD/);
  for (const d of ["2026-13-01", "2026-02-30", "12/13/2026"]) bad((s) => { s.date = d; }, "date", /a real day written YYYY-MM-DD/);
  bad((s) => { s.name = ""; }, "name", /say whose rules these are/);
});
test("unknown keys, misplaced machine keys, unknown fields", () => {
  bad((s) => { s.numbers.TOEE = { value: 2, unit: "in", rule: "" }; }, "numbers.TOEE", /not a number the engine reads/);
  bad((s) => { s.numbers.constructor = { value: 2, unit: "in", rule: "" }; }, "numbers.constructor", /not a number the engine reads/);
  bad((s) => { s.numbers.SAW_KERF = s.machines.saw.SAW_KERF; delete s.machines.saw.SAW_KERF; }, "numbers.SAW_KERF", /belongs under machines\.saw/);
  bad((s) => { s.machines.saw.TOE = s.numbers.TOE; delete s.numbers.TOE; }, "machines.saw.TOE", /belongs under numbers/);
  bad((s) => { s.numbers.TOE.expected = "2"; }, "numbers.TOE", /field "expected" the engine does not read/);
});
test("a missing number the engine reads", () => {
  bad((s) => { delete s.numbers.TOE; }, "numbers.TOE", /is missing; the engine reads it/);
  bad((s) => { delete s.machines.saw.STICK_LENGTH; }, "machines.saw.STICK_LENGTH", /is missing; the engine reads it/);
});
test("units", () => {
  bad((s) => { s.numbers.TOE.unit = "mm"; }, "numbers.TOE", /unit "mm", which the engine does not know/);
  bad((s) => { s.machines.saw.STICK_LENGTH.unit = "deg"; }, "machines.saw.STICK_LENGTH", /is in deg; the engine reads it in in/);
});
test("values out of range or not numbers", () => {
  for (const v of [0, 1001]) bad((s) => { s.numbers.TOE.value = v; }, "numbers.TOE", /above 0 and at most 1000/);
  for (const v of ["2", null]) bad((s) => { s.numbers.TOE.value = v; }, "numbers.TOE", /must be a number/);
  bad((s) => { delete s.numbers.TOE.value; }, "numbers.TOE", /must be a number/);
  bad((s) => { s.numbers.DOOR_SWING.value = 180; }, "numbers.DOOR_SWING", /above 0 and under 180/);
  for (const v of [2.5, 0]) bad((s) => { s.numbers.GUSSET_PER_RAIL.value = v; }, "numbers.GUSSET_PER_RAIL", /a whole number 1 or more/);
  bad((s) => { s.numbers.STEEL_DENSITY.value = 0; }, "numbers.STEEL_DENSITY", /above 0/);
  const g = loads((s) => { s.numbers.TOE.value = 1000; s.numbers.DOOR_SWING.value = 179.9; });
  assert.deepEqual([g.num("TOE"), g.num("DOOR_SWING")], [1000, 179.9]);
});
test("status", () => {
  bad((s) => { s.numbers.TOE.status = "maybe"; }, "numbers.TOE", /estimate, stand-in, to-confirm or waiting/);
  bad((s) => { s.numbers.TOE.status = "waiting"; }, "numbers.TOE", /is waiting and has a value/);
  bad((s) => { s.numbers.TOE.rule = 3; }, "numbers.TOE", /rule code or ""/);
});
test("a number still waiting loads, and asking for it says so and names it (step AI3)", () => {
  const wait = (k: string) => (s: J) => { const e = s.numbers[k] ?? s.machines.saw[k]; delete e.value; e.status = "waiting"; };
  const g = loads(wait("TOE"));
  assert.equal(g.entry("TOE").status, "waiting");
  for (const ask of [() => g.num("TOE"), () => g.entry("TOE").value]) assert.throws(ask, (e: unknown) => e instanceof Waiting && e instanceof Refusal && e.key === "TOE" && /Gerarden Fabrication has not given TOE yet/.test(e.message));
  assert.notEqual(g.key, loadRuleSet(gerarden).key);
});
test("the numbers the stock list and the weights are worked out from cannot wait, and the engine's list of them is the true one", () => {
  const seen = new Set(["STEEL_DENSITY"]), g = loadRuleSet(gerarden); // steel is weighed when a part is, not in the list
  useRules({ ...g, num: (k) => { seen.add(k); return g.num(k); } });
  try { assert.ok(STOCK.size); } finally { useRules(GERARDEN); }
  assert.deepEqual([...STOCK_NUMBERS].sort(), [...seen].sort());
  bad((s) => { delete s.numbers.WALL_16GA.value; s.numbers.WALL_16GA.status = "waiting"; }, "numbers.WALL_16GA", /every part is made from the stock list/);
});
test("money in a key, a unit, a name or a code; not inside a word", () => {
  bad((s) => { s.numbers.STEEL_PRICE = { value: 1, unit: "in", rule: "" }; }, "STEEL_PRICE", /reads as money/);
  bad((s) => { s.numbers.TOE.unit = "$/in"; }, "numbers.TOE", /reads as money/);
  bad((s) => { ruleOf(s, "carcass.toe").name = "Labour 2 hours"; }, "carcass.toe", /reads as money/);
  bad((s) => { s.name = "Gerarden rates"; }, "name", /reads as money/);
  assert.equal(loads((s) => { ruleOf(s, "carcass.toe").name = "Separate the accurate parts"; }).rule("carcass.toe")!.name, "Separate the accurate parts");
});
test("money in a check's code; machines.laser missing; a rules entry that is not an entry (RS2 final review)", () => {
  bad((s) => { ruleOf(s, "carcass.toe").code = "R32 cost"; }, "carcass.toe", /reads as money/);
  bad((s) => { delete s.machines.laser; }, "machines.laser", /must be an object/);
  bad((s) => { s.rules.push("R32"); }, "rules entry 52", /must be an object with its check, code, name and on/);
  badSrc((s) => { delete s.id; }, "sources", /do not say which set they are for/);
});
test("own keys a parsed file can hold but an assignment cannot (__proto__, toString) are refused by name", () => {
  const text = JSON.stringify(gerarden), stext = JSON.stringify(sources);
  const entry = '{"value":2,"unit":"in","rule":""}';
  const parsed = (from: string, to: string) => { assert.ok(text.includes(from)); return JSON.parse(text.replace(from, to)); };
  for (const k of ["__proto__", "toString"]) {
    refused(() => loadRuleSet(parsed('"numbers":{', `"numbers":{"${k}":${entry},`), sources), `numbers.${k}`, /not a number the engine reads/);
    refused(() => loadRuleSet(parsed('"machines":{', `"machines":{"${k}":{},`), sources), `machines.${k}`, /not a machine the engine knows/);
    refused(() => loadRuleSet(parsed('{"format"', `{"${k}":{},"format"`), sources), `"${k}"`, /not a section of a rule set/);
    const s = JSON.parse(stext.replace('"numbers":{', `"numbers":{"${k}":{"source":"a source of more than ten characters","date":"2026-12-13","dated":"entered"},`));
    refused(() => loadRuleSet(gerarden, s), `numbers.${k}`, /which the set does not have/);
  }
});
test("a set or its sources nested deeper than 8 levels is refused in plain words, never a crash (RS2 final review)", () => {
  const deep = (n: number): J => { let x: J = {}; for (let i = 0; i < n; i++) x = { a: x }; return x; };
  bad((s) => { s.numbers.TOE.value = deep(20_000); }, "numbers.TOE.value.a", /nested more than 8 levels/);
  badSrc((s) => { s.numbers.TOE.note = deep(20_000); }, "numbers.TOE.note.a", /nested more than 8 levels/);
  // Within the limit the entry's own check answers, as before.
  bad((s) => { s.numbers.TOE.value = deep(3); }, "numbers.TOE", /must be a number/);
});
test("an em dash anywhere, found by its code point, and never repeated in the refusal", () => {
  const noDash = (fn: () => unknown) => assert.throws(fn, (e: unknown) => e instanceof Error && !e.message.includes(EM));
  bad((s) => { ruleOf(s, "carcass.toe").name = `Toe ${EM} 2 off the floor`; }, "carcass.toe", /em dash/);
  bad((s) => { s.numbers["TOE" + EM] = s.numbers.TOE; }, "numbers.TOE", /em dash/);
  badSrc((s) => { s.numbers.TOE.source += ` ${EM} and more`; }, "numbers.TOE", /em dash/);
  badSrc((s) => { s.numbers.CASTER_H.note += EM; }, "numbers.CASTER_H", /em dash/);
  noDash(() => { const s = set(); s.numbers["TOE" + EM] = s.numbers.TOE; loadRuleSet(s); });
});
test("rules: unknown check, duplicate, fields, always-run off", () => {
  bad((s) => { ruleOf(s, "legs.floor").check = "legs.flor"; }, "legs.flor", /is not a check the engine has/);
  bad((s) => { s.rules.push({ ...ruleOf(s, "carcass.toe") }); }, "carcass.toe", /is listed twice/);
  bad((s) => { ruleOf(s, "carcass.toe").on = "yes"; }, "carcass.toe", /on \(true\) or off \(false\)/);
  bad((s) => { ruleOf(s, "carcass.toe").code = ""; }, "carcass.toe", /needs its code/);
  bad((s) => { ruleOf(s, "carcass.toe").name = ""; }, "carcass.toe", /needs its name/);
  bad((s) => { ruleOf(s, "carcass.toe").expected = "2"; }, "carcass.toe", /field "expected"/);
  bad((s) => { ruleOf(s, "base.z0").on = false; }, "base.z0", /runs on every set; it cannot be switched off/);
  bad((s) => { s.rules = {}; }, "rules", /must be a list/);
});
// Step AI3e. What a person types to approve a change is trimmed, so a code with spaces round it was one nobody could type.
const ROUND = ["   ", " R16", "R16 ", "\u00a0R16"], ENDS = ["\tR16", "R16\n", "R16\r\n", "\t"];
/** The change is refused by the loader, and as a shop's file on the line of the code itself. */
const badCode = (put: (s: J, code: string) => void, where: string, tail: string) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-rule-code-")), file = path.join(dir, "shop.json");
  try {
    for (const code of [...ROUND, ...ENDS]) {
      const s = set(); put(s, code);
      const text = JSON.stringify(s, null, 2), line = text.slice(0, text.indexOf(`: ${JSON.stringify(code)}`)).split("\n").length;
      const said = ROUND.includes(code) ? `Rule set gerarden: ${where} is "${code}"; write the rule code with no spaces round it${tail}.` : `Rule set gerarden: ${where} has a character that does not print; write it in plain letters.`;
      fs.writeFileSync(file, text);
      assert.throws(() => loadRuleSet(s), (e: unknown) => e instanceof Refusal && e.message === said, said);
      assert.throws(() => readSet(file), { message: `${said} That is line ${line} of "${file}".` });
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
};
test("a number's code that is blank or has spaces round it is refused with its line; none, and spaces inside, are not", () => {
  badCode((s, code) => { s.numbers.TOE.rule = code; }, "numbers.TOE.rule", ', or "" for none');
  badCode((s, code) => { const e = s.numbers.TOE; delete e.value; e.status = "waiting"; e.rule = code; }, "numbers.TOE.rule", ', or "" for none');
  for (const code of ["", "R1, R2", "CG wall"]) assert.equal(loads((s) => { s.numbers.TOE.rule = code; }).entry("TOE").rule, code);
});
test("a machine's code that is blank or has spaces round it is refused with its line", () => {
  badCode((s, code) => { s.machines.saw.SAW_KERF.rule = code; }, "machines.saw.SAW_KERF.rule", ', or "" for none');
  badCode((s, code) => { s.machines.laser.LASER_SHEET_W.rule = code; }, "machines.laser.LASER_SHEET_W.rule", ', or "" for none');
});
test("a check's code that is blank or has spaces round it is refused with its line, on, off or always run", () => {
  badCode((s, code) => { ruleOf(s, "door.catch").code = code; }, 'rule "door.catch" code', "");
  badCode((s, code) => { Object.assign(ruleOf(s, "door.catch"), { code, on: false }); }, 'rule "door.catch" code', "");
  badCode((s, code) => { ruleOf(s, "base.z0").code = code; }, 'rule "base.z0" code', "");
});
// Step AI3f. A space that is not the plain one, or a mark nobody sees, looks right on the screen and never matches what is typed.
test("a code with a space or a mark in it that nobody can type is refused with its line, wherever a file has one; a plain space is fine", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-rule-code-")), file = path.join(dir, "shop.json");
  const places: [string, string, (s: J, code: string) => void][] = [
    ["numbers.TOE.rule", ', or "" for none', (s, code) => { s.numbers.TOE.rule = code; }],
    ["machines.saw.SAW_KERF.rule", ', or "" for none', (s, code) => { s.machines.saw.SAW_KERF.rule = code; }],
    ["tables.BENDS.rule", ', or "" for none', (s, code) => { s.tables = { BENDS: { rule: code, rows: [] } }; }],
    ['rule "door.catch" code', "", (s, code) => { ruleOf(s, "door.catch").code = code; }],
  ];
  const SPACES = [0xa0, 0x1680, 0x2002, 0x2009, 0x202f, 0x205f, 0x3000], BLANKS = [0x34f, 0x115f, 0x2800, 0x3164, 0xfe0f, 0xffa0, 0xe0100]; // no-break, thin and wide spaces; marks and letters that are drawn as nothing
  const ZERO = [0xad, 0x61c, 0x200b, 0x200c, 0x200d, 0x200e, 0x202e, 0x2060, 0xfeff]; // a soft hyphen, direction marks, zero width: no file could hold these before either
  try {
    for (const [where, tail, put] of places) {
      for (const point of [...SPACES, ...BLANKS, ...ZERO]) {
        const s = set(), code = `CG${String.fromCodePoint(point)}1`; put(s, code);
        const text = JSON.stringify(s, null, 2), line = text.slice(0, text.indexOf(`: ${JSON.stringify(code)}`)).split("\n").length;
        const said = ZERO.includes(point) ? `Rule set gerarden: ${where} has a character that does not print; write it in plain letters.`
          : `Rule set gerarden: ${where} is "CG?1", where ? is a space or a mark nobody can type; write the rule code in plain letters and plain spaces${tail}.`;
        fs.writeFileSync(file, text);
        assert.throws(() => readSet(file), { message: `${said} That is line ${line} of "${file}".` }, point.toString(16));
      }
      for (const code of ["CG 1", "R1, R2", "Règle 4"]) loads((s) => put(s, code));
      const s = set(); put(s, ` ${"R".repeat(5000)}`);
      refused(() => loadRuleSet(s), `is " ${"R".repeat(59)}..."; write`, /no spaces round it/);
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
// The review of 292: an emoji is typed as one key, so the marks inside it are no odd marks; the same marks by themselves are.
const HEART = "\u2764\ufe0f", KEYCAP = "1\ufe0f\u20e3", STAR = "\u2b50\ufe0f", FAMILY = "\u{1f468}\u200d\u{1f469}\u200d\u{1f467}", FIRE = "\u2764\ufe0f\u200d\u{1f525}", ENGLAND = "\u{1f3f4}\u{e0067}\u{e0062}\u{e0065}\u{e006e}\u{e0067}\u{e007f}";
test("a code may hold a whole emoji; a hidden mark that belongs to no emoji is refused beside one too", () => {
  const code = (c: string) => (s: J) => { s.numbers.TOE.rule = c; };
  for (const emoji of [HEART, KEYCAP, STAR, FAMILY, FIRE, ENGLAND]) {
    assert.equal(loads(code(`CG${emoji}1`)).entry("TOE").rule, `CG${emoji}1`);
    refused(() => { const s = set(); code(`CG${emoji}1\ufe0f`)(s); loadRuleSet(s); }, `numbers.TOE.rule is "CG${emoji}1?", where ?`, /nobody can type/);
    refused(() => { const s = set(); code(`CG${emoji}\u3000 1`)(s); loadRuleSet(s); }, `is "CG${emoji}? 1", where ?`, /nobody can type/);
    for (const loose of ["1\u200d", "\u200d1", "\u200b1", "1\u{e0067}"]) refused(() => { const s = set(); code(`CG${emoji}${loose}`)(s); loadRuleSet(s); }, "numbers.TOE.rule", /does not print/);
  }
  refused(() => { const s = set(); code(`CG${HEART}\ufe0f1`)(s); loadRuleSet(s); }, `is "CG${HEART}?1", where ?`, /nobody can type/);
});
test("the odd mark is in what is shown of a long code", () => {
  const says = (code: string, shown: string) => refused(() => { const s = set(); s.numbers.TOE.rule = code; loadRuleSet(s); }, `numbers.TOE.rule is "${shown}", where ? is`, /nobody can type/);
  const R = (n: number) => "R".repeat(n), NB = "\u00a0";
  says(`${R(59)}${NB}1`, `${R(59)}?...`);
  says(`${R(60)}${NB}1`, `...${R(20)}?1`);
  says(`${R(5000)}${NB}${"S".repeat(5000)}`, `...${R(20)}?${"S".repeat(39)}...`);
  says(`${R(60)}${FAMILY}${R(19)}${NB}1`, `...${FAMILY}${R(19)}?1`);
});
test("a long word is counted and cut in what a reader sees as one character, and dots say something was left out", () => {
  const E = "e\u0301", GRIN = "\u{1f600}";
  for (const one of ["x", E, GRIN, HEART, FAMILY]) {
    for (const n of [0, 1, 31, 60]) assert.equal(shortened(one.repeat(n)), one.repeat(n), `${one} ${n}`);
    for (const n of [61, 5000]) assert.equal(shortened(one.repeat(n)), `${one.repeat(60)}...`, `${one} ${n}`);
  }
  assert.equal(shortened(`${"x".repeat(59)}${E}`), `${"x".repeat(59)}${E}`);
  assert.equal(shortened(`${"x".repeat(59)}${E}y`), `${"x".repeat(59)}${E}...`);
  assert.ok(shortened(`e${"\u0301".repeat(100_000)}`).length < 1100, "one letter under endless accents is cut too");
});
test("a check with no code, or one that is not text, is refused on the line of the code, or of the check when it has none", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-rule-code-")), file = path.join(dir, "shop.json");
  try {
    for (const code of ["", 7, undefined]) {
      const s = set(); ruleOf(s, "door.catch").code = code;
      const text = JSON.stringify(s, null, 2), lines = text.split("\n"), check = lines.findIndex((l) => l.includes('"check": "door.catch"'));
      const line = code === undefined ? lines.lastIndexOf("    {", check) + 1 : lines.findIndex((l, i) => i > check && l.includes('"code":')) + 1;
      fs.writeFileSync(file, text);
      assert.throws(() => readSet(file), (e: unknown) => e instanceof Refusal && /needs its code/.test(e.message) && e.message.endsWith(`That is line ${line} of "${file}".`), String(code));
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
test("name places", () => {
  const named = (name: string) => (s: J) => { ruleOf(s, "carcass.toe").name = name; };
  bad(named("Toe {TOE}"), "{TOE}", /no format/);
  bad(named("Toe {TOE:mm}"), "{TOE:mm}", /format the engine does not know/);
  bad(named("Toe {TOES:frac}"), "{TOES:frac}", /a number the set does not have/);
  bad(named("Toe {TOE:frac"), "carcass.toe", /brace that is not a place/);
  const name = "Toe {TOE:frac}: bottom face-frame rail {TOE:frac} off the floor";
  assert.equal(loads(named(name)).rule("carcass.toe")!.name, name);
});
test("the sources: keys, source, date, dated, id", () => {
  refused(() => loadRuleSet(set(), "text"), "sources", /parsed JSON object/);
  badSrc((s) => { delete s.numbers.TOE; }, "numbers.TOE", /no entry for/);
  badSrc((s) => { s.numbers.FOO = { source: "a source of more than ten characters", date: "2026-12-13", dated: "entered" }; }, "numbers.FOO", /which the set does not have/);
  badSrc((s) => { delete s.machines.saw.SAW_KERF; }, "machines.saw.SAW_KERF", /no entry for/);
  badSrc((s) => { s.numbers.TOE.source = "HANDOFF 4."; }, "numbers.TOE", /more than 10 characters/);
  badSrc((s) => { s.numbers.TOE.date = "2026-02-30"; }, "numbers.TOE", /a real day written YYYY-MM-DD/);
  badSrc((s) => { s.numbers.TOE.dated = "guessed"; }, "numbers.TOE", /sourced or entered/);
  badSrc((s) => { s.numbers.TOE.by = "Dave"; }, "numbers.TOE", /field "by"/);
  badSrc((s) => { s.id = "acme"; }, "acme", /are for "acme"/);
  badSrc((s) => { s.tables = {}; }, '"tables"', /does not read/);
  badSrc((s) => { s.machines.brake = {}; }, "machines.brake", /does not read/);
  const s = src(); s.numbers.TOE.source = "HANDOFF 4.3";
  assert.equal(loadRuleSet(set(), s).num("TOE"), 2);
});
test("a house check a set leaves out is off; an always-run check left out keeps the engine's code and name", () => {
  const s = set(); s.rules = s.rules.filter((r: J) => r.check !== "sheet.off_floor" && r.check !== "base.z0");
  const g = loadRuleSet(s);
  assert.equal(g.on("sheet.off_floor"), false); assert.equal(g.rule("sheet.off_floor"), undefined);
  assert.deepEqual(g.rule("base.z0"), { check: "base.z0", code: "R83", name: "Z up, base at Z = 0", on: true });
  assert.equal(g.on("base.z0"), true);
});
test("the loaded set is frozen and does not follow later changes to what it was read from", () => {
  const s = set(), g = loadRuleSet(s);
  s.numbers.TOE.value = 9;
  ruleOf(s, "carcass.toe").name = "changed";
  assert.equal(g.num("TOE"), 2);
  assert.equal(g.rule("carcass.toe")!.name, "Toe 2: bottom face-frame rail 2 off the floor");
  assert.ok(Object.isFrozen(g) && Object.isFrozen(g.entry("TOE")) && Object.isFrozen(g.machine("saw")));
  assert.ok(Object.isFrozen(g.keys()) && Object.isFrozen(g.rule("carcass.toe")) && Object.isFrozen(g.rule("base.z0")));
  assert.throws(() => { (g.entry("TOE") as { value: number }).value = 9; }, TypeError);
});
test("the engine's schema: 148 numbers, all required; 128 sizes, 7 limits, 3 counts, 7 densities, 2 steps, 1 angle; 51 checks, 5 always run", () => {
  const keys = Object.keys(NUMBER_SCHEMA);
  const ofKind = (kind: string) => keys.filter((k) => NUMBER_SCHEMA[k]!.kind === kind).sort();
  assert.equal(keys.length, 148);
  assert.deepEqual(["size", "limit", "count", "density", "step", "angle"].map((k) => ofKind(k).length), [128, 7, 3, 7, 2, 1]);
  assert.deepEqual(ofKind("limit"), ["CONF_TOP_MAX_L", "CONF_TOP_MAX_W", "DOOR_MAX_W", "DRAWER_TOP_MAX", "DRAWER_TOP_MIN", "LASER_SHEET_L", "LASER_SHEET_W"]);
  assert.deepEqual(ofKind("count"), ["GUSSET_PER_RAIL", "GUSSET_SCREWS", "VENT_ROWS"]);
  assert.deepEqual(ofKind("step"), ["SWING_STEP", "TRAVEL_STEP"]);
  assert.deepEqual(ofKind("angle"), ["DOOR_SWING"]);
  assert.ok(keys.every((k) => NUMBER_SCHEMA[k]!.required), "every number required");
  assert.equal(CHECK_IDS.length, 51);
  assert.deepEqual(CHECK_IDS, gerarden.rules.map((r) => r.check));
  assert.deepEqual(Object.keys(ALWAYS_RUN).sort(), ["base.z0", "parts.finish", "parts.float", "parts.overlap", "stock.length"]);
  for (const [check, { code, name }] of Object.entries(ALWAYS_RUN)) assert.deepEqual([code, name], [ruleOf(gerarden, check).code, ruleOf(gerarden, check).name], check);
});
