// The ivaldi command (HANDOFF 4.6, Phase 6): everything the Design Agent does
// without a screen. Every answer is plain words, or JSON with --json; every
// refusal is plain words with exit code 2; no command but price ever prints
// money. Each test runs the real command in its own temp data folder, with the
// Drive backup off, so nothing here touches data/ or the company Drive.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { bedPicket, bedPlatform, buildDesign, TEMPLATES, tableLeg, weight } from "@gerarden-cad/core";
import { describeTemplate, describeTemplates } from "../src/templates.ts";
import { COMMANDS } from "../src/guide.ts";
import { nextVersion, run } from "../src/index.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const BIN = path.join(ROOT, "packages/cli/src/ivaldi.ts");
const KING = path.join(ROOT, "goldens/beds/codey-king-v1r2.design.json");
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-cli-"));

interface Run { code: number | null; out: string; err: string }
function ivaldi(args: string[], data: string, cwd = data): Run {
  const r = spawnSync(process.execPath, [BIN, ...args], {
    cwd, env: { ...process.env, IVALDI_DATA: data, IVALDI_BACKUP: "off" }, encoding: "utf8", maxBuffer: 64 * 2 ** 20,
  });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
type Body = any;
function json(args: string[], data: string, cwd = data): Run & { body: Body } {
  const r = ivaldi([...args, "--json"], data, cwd);
  let body: Body;
  try { body = JSON.parse(r.out); } catch { assert.fail(`not JSON (exit ${r.code}): ${r.out}\n${r.err}`); }
  return { ...r, body };
}

// Money: a dollar figure in the words, or a money key anywhere in the JSON.
const DOLLARS = /\$\s?\d|\d\s?(USD|dollars)\b/i;
const MONEY_KEY = /^(cost|pric|markup|margin|labou?r)|^rates?$/i;
function moneyKeys(v: unknown, at = "$"): string[] {
  if (Array.isArray(v)) return v.flatMap((x, i) => moneyKeys(x, `${at}[${i}]`));
  if (v && typeof v === "object") {
    return Object.entries(v).flatMap(([k, x]) => {
      const words = k.replace(/([a-z0-9])([A-Z])/g, "$1 $2").split(/[^A-Za-z0-9]+/).filter(Boolean);
      return [...(words.some((w) => MONEY_KEY.test(w)) ? [`${at}.${k}`] : []), ...moneyKeys(x, `${at}.${k}`)];
    });
  }
  return [];
}
const noMoney = (r: Run, what: string) => {
  assert.ok(!DOLLARS.test(r.out + r.err), `${what} printed money: ${(r.out + r.err).match(DOLLARS)?.[0]}`);
  try { assert.deepEqual(moneyKeys(JSON.parse(r.out)), [], `${what} has a money key`); } catch (e) { if (!(e instanceof SyntaxError)) throw e; }
};
// A refusal: exit 2, plain words, no stack trace.
const refused = (r: Run, words: RegExp, what: string) => {
  assert.equal(r.code, 2, `${what}: exit ${r.code}\n${r.out}\n${r.err}`);
  assert.match(r.out + r.err, words, what);
  assert.ok(!/\n\s+at |Error:|TypeError/.test(r.out + r.err), `${what}: a stack trace or error name leaked:\n${r.out}${r.err}`);
};

test("templates: every setting of every template has a plain label (UX-05)", () => {
  for (const t of describeTemplates()) {
    const labels = t.params.map((p) => p.label);
    for (const p of t.params) {
      assert.ok(typeof p.label === "string" && p.label.length > 0, `${t.id} ${p.name} has a label`);
      assert.ok(!p.label.includes("_"), `${t.id} ${p.name}: "${p.label}" has an underscore`);
      assert.ok(/^[A-Z]/.test(p.label), `${t.id} ${p.name}: "${p.label}" starts with a capital`);
    }
    assert.equal(new Set(labels).size, labels.length, `${t.id}: two settings share a label`);
  }
  const leg = describeTemplate(tableLeg.ID).params;
  for (const n of ["L", "D", "H", "lower"]) assert.equal(leg.find((p) => p.name === n)!.sizeBy, "kind", `${n} is keyed by the kind`);
});

test("templates: every template is described from its own module, with names, kinds, defaults and allowed values", () => {
  const all = describeTemplates();
  assert.deepEqual(all.map((t) => t.id).sort(), Object.keys(TEMPLATES).sort(), "every template in core is described, and no other");
  for (const mod of [bedPicket, bedPlatform]) {
    const t = describeTemplate(mod.ID);
    for (const size of Object.keys(mod.SIZES) as (keyof typeof mod.SIZES)[]) {
      const d = mod.defaults(size) as unknown as Record<string, unknown>;
      // The parameter list is the template's own: every default plus the finish, nothing else.
      assert.deepEqual(t.params.map((p) => p.name).sort(), [...Object.keys(d), "finish"].sort(), `${mod.ID} parameter names`);
      for (const p of t.params) {
        if (p.name === "size" || p.name === "finish") { assert.equal(p.required, true, `${p.name} is required`); continue; }
        const def = p.defaultBySize ? p.defaultBySize[size] : p.default;
        assert.deepEqual(def, d[p.name], `${mod.ID} ${p.name} default for ${size}`);
      }
      // Building with every default written out gives the same bed as leaving them all out.
      const full = buildDesign(design(mod.ID, { ...d, size, finish: "black-matte" }));
      const bare = buildDesign(design(mod.ID, { size, finish: "black-matte" }));
      assert.equal(full.parts.length, bare.parts.length);
      assert.equal(full.parts.reduce((n, x) => n + weight(x), 0), bare.parts.reduce((n, x) => n + weight(x), 0));
    }
    for (const p of t.params) assert.ok(p.about.trim().length > 5 && ["inches", "count", "choice"].includes(p.kind), `${mod.ID} ${p.name} has a kind and words`);
    assert.deepEqual(t.params.find((p) => p.name === "size")!.allowed, Object.keys(mod.SIZES));
    assert.deepEqual(t.params.find((p) => p.name === "finish")!.allowed, bedPicket.FINISHES);
  }
  const plat = describeTemplate(bedPlatform.ID);
  assert.deepEqual(plat.params.find((p) => p.name === "grain")!.allowed, bedPlatform.GRAINS);
  assert.deepEqual(plat.params.find((p) => p.name === "panel_wood")!.allowed, bedPlatform.PANEL_WOODS);
});

function design(template: string, params: Record<string, unknown>) {
  return { schema: "gerarden-cad/design@1", customer: "Test", job: "Bed", item: "Bed", version: "v1", qty: 1, template, params, overrides: [] };
}

test("ivaldi templates --json lists each template's parameters; the words say the same", () => {
  const dir = temp();
  const r = json(["templates"], dir);
  assert.equal(r.code, 0, r.err);
  assert.equal(r.body.ok, true);
  assert.equal(r.body.command, "templates");
  const picket = r.body.templates.find((t: Body) => t.id === "bed.picket@1");
  assert.ok(picket.title && picket.sizes.king.mattress, "title and sizes");
  const foot = picket.params.find((p: Body) => p.name === "foot_h");
  assert.deepEqual(foot, { name: "foot_h", label: "Footboard height", kind: "inches", required: false, default: 22, about: foot.about });
  // Each setting's house range is in its words (QA 2026-12-09, M16).
  assert.match(foot.about, /at most 288" \(the posts are cut whole from a 24 ft stick, R16\)/);
  assert.match(picket.params.find((p: Body) => p.name === "rail_z").about, /at least 1-3\/4".*R67/);
  const cons = r.body.templates.find((t: Body) => t.id === "case.console@1");
  assert.match(cons.params.find((p: Body) => p.name === "D").about, /at most 294".*at most 64-3\/8" with wood or HRPO side panels.*with drawers, 17" to 30-1\/2"/);
  assert.match(cons.params.find((p: Body) => p.name === "bays").about, /a drawer bay at most 57-7\/8" wide/);
  assert.deepEqual(picket.params.find((p: Body) => p.name === "pickets").defaultBySize,
    Object.fromEntries(Object.keys(bedPicket.SIZES).map((s) => [s, bedPicket.defaults(s as bedPicket.Size).pickets])));
  const words = ivaldi(["templates"], dir);
  assert.equal(words.code, 0);
  for (const id of Object.keys(TEMPLATES)) assert.ok(words.out.includes(id), id);
  assert.match(words.out, /foot_h\s+inches\s+default 22/);
});

test("the whole loop with no screen: new king picket bed, taller footboard, check, cut list, history with who and why", { timeout: 360000 }, () => {
  const dir = temp();
  const v1 = path.join(dir, "Bed King v1.json");
  const made = json(["new", "bed.picket@1", "--param", "size=king", "--param", "finish=gold-satin", "--customer", "Test Customer", "--job", "King bed",
    "--item", "Bed King", "--source", "Dave, test 12/8/2026", "--by", "Claude", "--why", "First version from the customer's sketch", "--out", v1], dir);
  assert.equal(made.code, 0, made.out + made.err);
  assert.equal(made.body.file, v1);
  assert.equal(made.body.design.version, "v1");
  assert.deepEqual(made.body.design.params, { size: "king", finish: "gold-satin" });
  assert.equal(made.body.design.source.dimensions, "Dave, test 12/8/2026");
  assert.equal(made.body.parts, 68);
  assert.equal(made.body.check.result, "pass");
  const onDisk = JSON.parse(fs.readFileSync(v1, "utf8"));
  assert.deepEqual(onDisk, made.body.design, "the file is the design");

  const set = json(["set", v1, "foot_h=26", "--by", "Dave", "--why", "Customer wants a taller footboard"], dir);
  assert.equal(set.code, 0, set.out + set.err);
  const v2 = path.join(dir, "Bed King v2.json");
  assert.equal(set.body.file, v2, "the next version gets its own file beside the first");
  assert.equal(set.body.from, "v1");
  assert.equal(set.body.version, "v2");
  assert.deepEqual(set.body.changes, [{ param: "foot_h", to: 26 }]);
  assert.equal(set.body.check.result, "pass");
  assert.deepEqual(JSON.parse(fs.readFileSync(v1, "utf8")), onDisk, "v1 is never written over");
  assert.equal(JSON.parse(fs.readFileSync(v2, "utf8")).params.foot_h, 26);

  const check = json(["check", v2], dir);
  assert.equal(check.code, 0, check.out);
  assert.equal(check.body.result, "pass");
  assert.equal(check.body.design.version, "v2");
  assert.ok(check.body.checks.length >= 15, "every house-rule check is listed");
  for (const c of check.body.checks) {
    assert.ok(["PASS", "N/A"].includes(c.state), `${c.rule} ${c.state}`);
    assert.ok(typeof c.rule === "string" && typeof c.measured === "string" && typeof c.expected === "string");
  }
  const checkWords = ivaldi(["check", v2], dir);
  assert.match(checkWords.out, /PASS\s+R83\s+Z up/);
  assert.match(checkWords.out, /measured .* expected /);

  const cut = json(["cutlist", v2], dir);
  assert.equal(cut.code, 0);
  for (const k of ["steel", "laser", "straps", "wood", "hardware"]) assert.ok(Array.isArray(cut.body.cutList[k]), k);
  assert.ok(cut.body.cutList.weightLb > 150);
  const posts = cut.body.cutList.steel.filter((l: Body) => /Footboard/i.test(l.where) && /post/i.test(l.where));
  assert.ok(posts.some((l: Body) => l.length === 26), `a 26" footboard post line: ${JSON.stringify(cut.body.cutList.steel.map((l: Body) => [l.where, l.length]))}`);
  const cutWords = ivaldi(["cutlist", v2], dir);
  assert.match(cutWords.out, /Steel \(saw\)/);
  // Bought items have no sourced weight, so every weight says what it covers (QA 2026-12-09, M17).
  assert.match(cutWords.out, /Weight: \d+\.\d lb, steel and wood only \(bought items are not weighed\)/);
  assert.match(cut.body.weightNote, /^steel and wood only/);

  const hist = json(["history", "Test Customer King bed"], dir);
  assert.equal(hist.code, 0);
  const versions = hist.body.entries.filter((e: Body) => e.kind === "design");
  assert.deepEqual(versions.map((e: Body) => [e.version, e.by, e.why]), [
    ["v1", "Claude", "First version from the customer's sketch"],
    ["v2", "Dave", "Customer wants a taller footboard"],
  ]);
  assert.deepEqual(versions[1].changes.find((c: Body) => c.path === "params.foot_h"), { path: "params.foot_h", to: 26 });
  assert.ok(hist.body.entries.filter((e: Body) => e.kind === "check").every((e: Body) => e.result === "pass"), "each version's check is recorded");
  assert.ok(!JSON.stringify(hist.body).includes('"design":{'), "history does not repeat whole designs");
  const histWords = ivaldi(["history", v2], dir);
  assert.match(histWords.out, /design\s+Bed King v1\s+by Claude: First version/);
  assert.match(histWords.out, /design\s+Bed King v2\s+by Dave: Customer wants a taller footboard\s+\(params\.foot_h: \(none\) -> 26, version: v1 -> v2\)/);
});

test("parts: count, weight and overall size, then every part", () => {
  const dir = temp();
  const r = json(["parts", KING], dir);
  assert.equal(r.code, 0);
  assert.equal(r.body.count, 68);
  assert.equal(r.body.parts.length, 68);
  assert.ok(Math.abs(r.body.weightLb - 185.1) < 0.1, `weight ${r.body.weightLb}`);
  assert.deepEqual([r.body.overall.x, r.body.overall.y, r.body.overall.z], [80, 85, 44]);
  assert.equal(r.body.overall.text, "80 x 85 x 44");
  const p = r.body.parts[0];
  for (const k of ["id", "name", "role", "assembly", "shape", "stock", "process", "weightLb"]) assert.ok(k in p, k);
  // Steel and wood only (QA 2026-12-09, M17): a bought item has no sourced weight, so it is null, never a guessed 0.
  assert.match(r.body.weightNote, /^steel and wood only: bought items .* are not counted/);
  const bolts = r.body.parts.find((x: Body) => x.role === "bolts");
  assert.equal(bolts.weightLb, null);
  const words = ivaldi(["parts", KING], dir);
  assert.match(words.out, /68 parts, 185\.\d lb \(steel and wood only\), overall 80 x 85 x 44 \(X x Y x Z\)/);
  assert.match(words.out, /1\/4-20 x 3\/4 bolt \+ lock washer\s+bolt 1\/4-20x3\/4 \+ lock washer, not weighed \(bought\)/);
});

test("check: a broken design reports FAIL with the numbers and exits 1 (a failed check is not a refusal)", () => {
  const dir = temp();
  const d = JSON.parse(fs.readFileSync(KING, "utf8"));
  d.overrides = [{ part: "footboard.post.L", move: [0, 0, 0.5], why: "test: post off the floor" }];
  const f = path.join(dir, "broken.json");
  fs.writeFileSync(f, JSON.stringify(d));
  const r = json(["check", f], dir);
  assert.equal(r.code, 1);
  assert.equal(r.body.ok, true);
  assert.equal(r.body.result, "fail");
  assert.ok(r.body.failed.some((c: Body) => c.rule === "R32" && c.state === "FAIL" && /off the floor 0\.500/.test(c.measured)), JSON.stringify(r.body.failed));
  const words = ivaldi(["check", f], dir);
  assert.equal(words.code, 1);
  assert.match(words.out, /FAIL\s+R32\s+Legs to the floor/);
});

test("refusals exit 2 in plain words, as words and as JSON", { timeout: 360000 }, () => {
  const dir = temp();
  const king = (extra: string[]) => ["new", ...extra, "--customer", "T", "--job", "J", "--item", "I", "--by", "Claude", "--why", "test"];
  const cases: [string[], RegExp, string][] = [
    [["frobnicate"], /"frobnicate" is not an ivaldi command.*ivaldi help/s, "unknown command"],
    [king(["bed.hammock@1", "--param", "size=king"]), /no template called "bed\.hammock@1".*bed\.picket@1/s, "unknown template"],
    [king(["bed.picket@1", "--param", "size=king", "--param", "finish=purple"]), /Pick a finish for the steel: gold-satin, black-matte, raw-permalac/, "bad choice"],
    [king(["bed.picket@1", "--param", "size=king", "--param", "finish=gold-satin", "--param", "foot_h=tall"]), /"foot_h" must be a length in inches, like 24, 24-1\/2 or 24\.5, not "tall"/, "bad number"],
    [king(["bed.picket@1", "--param", "size=king", "--param", "finish=gold-satin", "--param", "pickets=7.5"]), /"pickets" must be a whole number/, "bad count"],
    [king(["bed.picket@1", "--param", "size=king", "--param", "finish=gold-satin", "--param", "colour=red"]), /no setting called "colour".*size, head_h, foot_h/s, "unknown param"],
    [king(["bed.picket@1", "--param", "size=king", "--param", "finish=gold-satin", "--param", "foot_h=10"]), /footboard is too short/, "template refusal"],
    [["new", "bed.picket@1", "--param", "size=king", "--customer", "T", "--job", "J", "--item", "I"], /Say who and why/, "no who"],
    [["check", path.join(dir, "nope.json")], /There is no file called/, "missing file"],
    [["check"], /Usage: ivaldi check <design\.json>/, "no file given"],
    [["parts", KING, "--colour", "red"], /"--colour" is not an option of ivaldi parts/, "unknown option"],
    [["help", "frobnicate"], /"frobnicate" is not an ivaldi command/, "help on an unknown command"],
    [["set", KING, "foot_h=24", "--by", "Dave", "--why", "test", "--out", path.join(dir, "x.json")], /Nothing changes: foot_h is already 24/, "no change"],
    [["set", KING, "foot_h", "--by", "Dave", "--why", "test"], /Give each change as name=value/, "set without ="],
    [["record", "gossip", KING, "--by", "Dave", "--why", "test"], /"gossip" is not something ivaldi records/, "record kind"],
  ];
  for (const [args, words, what] of cases) {
    refused(ivaldi(args, dir), words, what);
    const j = json(args, dir);
    assert.equal(j.code, 2, `${what} (JSON)`);
    assert.equal(j.body.ok, false, what);
    assert.match(j.body.refusal, words, what);
  }
  // A version is never written over.
  const v1 = path.join(dir, "v1.json");
  assert.equal(ivaldi([...king(["bed.picket@1", "--param", "size=king", "--param", "finish=gold-satin"]), "--out", v1], dir).code, 0);
  const again = ivaldi([...king(["bed.picket@1", "--param", "size=queen", "--param", "finish=gold-satin"]), "--out", v1], dir);
  refused(again, /already exists\. A version is never written over/, "write over");
  assert.equal(JSON.parse(fs.readFileSync(v1, "utf8")).params.size, "king");
  // Nothing written on a refusal.
  const bad = path.join(dir, "bad.json");
  ivaldi([...king(["bed.picket@1", "--param", "size=king", "--param", "finish=purple"]), "--out", bad], dir);
  assert.ok(!fs.existsSync(bad), "a refused design is never written");
});

test("the next version keeps the job's own style", () => {
  assert.equal(nextVersion("v1"), "v2");
  assert.equal(nextVersion("v1 r2"), "v1 r3");
  assert.equal(nextVersion("Rev5"), "Rev6");
  assert.equal(nextVersion("v9"), "v10");
  assert.throws(() => nextVersion("final"), { name: "Refusal", message: /--version/ });
});

test("no command but price ever prints money; price says INTERNAL and gives the figures", { timeout: 360000 }, async () => {
  const dir = temp();
  const v1 = path.join(dir, "v1.json");
  const made = (out: string): string[] => ["new", "bed.platform@1", "--param", "size=queen", "--param", "finish=black-matte", "--customer", "T", "--job", "J", "--item", "Bed Queen", "--by", "Claude", "--why", "test", "--out", out];
  const runs: [string, string[], string[]][] = [
    ["templates", ["templates"], ["templates"]],
    ["new", made(path.join(dir, "w1.json")), made(path.join(dir, "j1.json"))],
    ["set", ["set", path.join(dir, "w1.json"), "slats=16", "--by", "Claude", "--why", "test", "--out", path.join(dir, "w2.json")],
      ["set", path.join(dir, "j1.json"), "slats=16", "--by", "Claude", "--why", "test", "--out", path.join(dir, "j2.json")]],
    ...["check", "cutlist", "parts"].map((c): [string, string[], string[]] => [c, [c, KING], [c, KING]]),
    ["record", ["record", "correction", KING, "--by", "Brandon", "--why", "Footboard posts 1/8 short"], ["record", "approval", KING, "--by", "Dave", "--why", "Customer said yes"]],
    ["history", ["history", "T J"], ["history", "T J"]],
    ["help", ["help"], ["help"]],
  ];
  for (const [what, words, asJson] of runs) {
    const w = ivaldi(words, dir);
    assert.equal(w.code, 0, `${what}: ${w.out}${w.err}`);
    noMoney(w, what);
    const j = ivaldi([...asJson, "--json"], dir);
    assert.equal(j.code, 0, `${what} --json: ${j.out}${j.err}`);
    noMoney(j, `${what} --json`);
  }
  for (const c of Object.keys(COMMANDS)) {
    const h = await run(["help", c]);
    noMoney({ code: h.exit, out: h.text, err: "" }, `help ${c}`);
    noMoney({ code: h.exit, out: JSON.stringify(h.json), err: "" }, `help ${c} --json`);
  }
  // The king lacks two rates (leg plug, gold powder coat): it is priced line by line, with no total, price or margin, and exits 1 (QA M11).
  const p = json(["price", KING], dir);
  assert.equal(p.code, 1, p.err);
  assert.equal(p.body.ok, true);
  assert.match(p.body.internal, /INTERNAL/);
  for (const k of ["cost", "price", "margin", "total"]) assert.equal(p.body.priced[k], null, k);
  assert.equal(p.body.priced.complete, false);
  assert.deepEqual(p.body.priced.missing.map((m: { key: string }) => m.key).sort(), ["finish gold-satin", "item leg plug 2x2"]);
  assert.ok(p.body.priced.lines.some((l: { cost: number }) => l.cost > 0));
  const words = ivaldi(["price", `${KING}:2`], dir);
  assert.equal(words.code, 1);
  assert.match(words.out, /INTERNAL: never send to a customer/);
  assert.match(words.out, /INCOMPLETE/);
  assert.doesNotMatch(words.out, /Margin|Build of 2/);
});

test("price on Client D's console, which lacks rates: exit 1, no total, no price, no margin, and every missing rate named (QA M11)", () => {
  const dir = temp();
  const file = path.join(dir, "console.json");
  const params = JSON.parse(fs.readFileSync(path.join(ROOT, "goldens/consoles/client-d-v3r7.case.json"), "utf8")).params;
  fs.writeFileSync(file, JSON.stringify({ schema: "gerarden-cad/design@1", customer: "Test", job: "Console", item: "Console", version: "v1", qty: 1, template: "case.console@1", params, overrides: [] }));
  const j = json(["price", file], dir);
  assert.equal(j.code, 1, j.out + j.err);
  for (const k of ["cost", "price", "margin", "total"]) assert.equal(j.body.priced[k], null, k);
  assert.ok(j.body.priced.missing.length > 0);
  const w = ivaldi(["price", file], dir);
  assert.equal(w.code, 1, w.out + w.err);
  assert.match(w.out, /INCOMPLETE/);
  assert.doesNotMatch(w.out, /Margin|Price \$|Cost \$/);
  for (const m of j.body.priced.missing as { what: string }[]) assert.ok(w.out.includes(m.what), `names ${m.what}`);
});

test("pricing is loaded only by the price command, and only when it runs", () => {
  const src = path.join(ROOT, "packages/cli/src");
  const hits = fs.readdirSync(src).filter((f) => /@gerarden-cad\/pricing|rates\.json/.test(fs.readFileSync(path.join(src, f), "utf8")));
  assert.deepEqual(hits, ["index.ts"]);
  const text = fs.readFileSync(path.join(src, "index.ts"), "utf8");
  assert.ok(!/^import[^\n]*@gerarden-cad\/pricing/m.test(text), "no top-level import of pricing");
  assert.equal(text.match(/@gerarden-cad\/pricing/g)!.length, 1, "one dynamic import, in the price command");
});

test("record: a shop correction with who and why; record backup does nothing with the backup off", () => {
  const dir = temp();
  const r = json(["record", "correction", KING, "--by", "Brandon", "--why", "Footboard posts 1/8 short"], dir);
  assert.equal(r.code, 0, r.err);
  assert.equal(r.body.entry.kind, "correction");
  assert.equal(r.body.entry.by, "Brandon");
  assert.equal(r.body.entry.job, "Codey Gerarden Airbnb beds");
  assert.equal(r.body.designRecorded, true);
  const again = json(["record", "design", KING, "--by", "Brandon", "--why", "again"], dir);
  assert.equal(again.body.designRecorded, false, "the same version is not recorded twice");
  const h = json(["history", "Codey Gerarden Airbnb beds"], dir);
  assert.deepEqual(h.body.entries.map((e: Body) => e.kind), ["design", "correction", "check"]);
  const b = json(["record", "backup"], dir);
  assert.equal(b.code, 0);
  assert.equal(b.body.copied, 0);
  const none = json(["history", "Nobody's job"], dir);
  assert.equal(none.code, 0);
  assert.deepEqual(none.body.entries, []);
});

test("help: a short guide for an agent, and every command has words, usage and an example", { timeout: 360000 }, () => {
  const dir = temp();
  const h = ivaldi(["help"], dir);
  assert.equal(h.code, 0);
  for (const c of Object.keys(COMMANDS)) assert.match(h.out, new RegExp(`^  ${c}\\b`, "m"), `help lists ${c}`);
  assert.match(h.out, /--json/);
  assert.match(h.out, /exit code 2/i);
  assert.equal(ivaldi([], dir).out, h.out, "no command shows the guide");
  for (const [c, info] of Object.entries(COMMANDS)) {
    assert.ok(info.usage.startsWith(`ivaldi ${c}`), `${c} usage`);
    assert.ok(info.examples.length > 0 && info.examples.every((e) => e.startsWith(`ivaldi ${c}`)), `${c} examples`);
    const one = ivaldi(["help", c], dir);
    assert.equal(one.code, 0);
    assert.ok(one.out.includes(info.usage) && one.out.includes(info.examples[0]!), `help ${c}`);
  }
  const j = json(["help"], dir);
  assert.deepEqual(j.body.commands.map((c: Body) => c.name), Object.keys(COMMANDS));
  assert.equal(j.body.guide, h.out.trimEnd());
});

test("shop: delegates to the shop files tool, refuses a bad design first, and lists what it wrote", { timeout: 360000 }, () => {
  const dir = temp();
  const d = JSON.parse(fs.readFileSync(KING, "utf8"));
  d.params.finish = "purple";
  const bad = path.join(dir, "bad.json");
  fs.writeFileSync(bad, JSON.stringify(d));
  refused(ivaldi(["shop", bad, "--drawn", "Claude", "--out", dir], dir), /Pick a finish/, "shop with a bad design");
  refused(ivaldi(["shop", KING, "--out", dir], dir), /--drawn/, "shop without --drawn");
  // A Windows path with a drive letter, as the agent would give it.
  const r = json(["shop", `${KING}:1:King`, "--drawn", "Claude", "--out", path.join(dir, "out"), "--why", "CLI test"], dir);
  assert.equal(r.code, 0, r.out + r.err);
  assert.equal(r.body.dir, path.join(dir, "out", "Codey Gerarden Airbnb beds - Run 1"));
  for (const f of ["Laser DXFs.zip", "Saw Cut List.pdf", "Shop Drawing (QTY 1).pdf", "Customer Approval.pdf", ".step", ".glb", ".stl"]) {
    assert.ok(r.body.files.some((x: string) => x.endsWith(f)), `wrote ${f}`);
  }
  for (const f of r.body.files) assert.ok(fs.existsSync(path.join(r.body.dir, f)), f);
  noMoney(r, "shop --json");
  const h = json(["history", "Codey Gerarden Airbnb beds"], dir);
  assert.ok(h.body.entries.some((e: Body) => e.kind === "output" && e.by === "Claude" && e.why === "CLI test"));
});

test("render: delegates to the Blender tool and lists the pictures; its own refusals come back as exit 2", { timeout: 360000 }, () => {
  const dir = temp();
  refused(ivaldi(["render", KING, "--view", "sideways", "--out", dir], dir), /No view "sideways"/, "bad view");
  refused(ivaldi(["render", path.join(dir, "nope.json")], dir), /There is no file called/, "missing design");
  const r = json(["render", KING, "--view", "iso-right", "--width", "64", "--samples", "1", "--out", dir], dir);
  assert.equal(r.code, 0, r.out + r.err);
  assert.equal(r.body.files.length, 1);
  assert.match(r.body.files[0], /approval - iso-right\.png$/);
  assert.ok(fs.statSync(r.body.files[0]).size > 100);
});
