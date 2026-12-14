// The rest of Phase 6's command line: precedents (the design agent's
// precedent lookup, ported), compare (what changed between two versions and
// what it did to the piece), override (named edits that still go through every
// check) and the short guide kept in step with "ivaldi help". Each test runs
// the real command in its own temp data folder with the Drive backup off.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { COMMANDS, markdownGuide } from "../src/guide.ts";
import { agentMissing, agentRoot, loadPrecedents } from "../src/precedents.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const BIN = path.join(ROOT, "packages/cli/src/ivaldi.ts");
const KING = path.join(ROOT, "goldens/beds/codey-king-v1r2.design.json");
const AGENT = agentRoot();
// Not in a cloud session (no copy of the folder): these tests skip and say why, and npm test fails on the skip.
const NO_AGENT = agentMissing(AGENT);
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-p6-"));
const EM_DASH = String.fromCharCode(0x2014);

interface Run { code: number | null; out: string; err: string }
function ivaldi(args: string[], data: string, env: Record<string, string> = {}): Run {
  const r = spawnSync(process.execPath, [BIN, ...args], {
    cwd: data, env: { ...process.env, IVALDI_DATA: data, IVALDI_BACKUP: "off", ...env }, encoding: "utf8", maxBuffer: 64 * 2 ** 20,
  });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
type Body = any;
function json(args: string[], data: string, env: Record<string, string> = {}): Run & { body: Body } {
  const r = ivaldi([...args, "--json"], data, env);
  let body: Body;
  try { body = JSON.parse(r.out); } catch { assert.fail(`not JSON (exit ${r.code}): ${r.out}\n${r.err}`); }
  return { ...r, body };
}
const refused = (r: Run, words: RegExp, what: string) => {
  assert.equal(r.code, 2, `${what}: exit ${r.code}\n${r.out}\n${r.err}`);
  assert.match(r.out + r.err, words, what);
  assert.ok(!/\n\s+at |Error:|TypeError/.test(r.out + r.err), `${what}: a stack trace leaked:\n${r.out}${r.err}`);
};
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
const clean = (r: Run, what: string) => {
  assert.ok(!DOLLARS.test(r.out + r.err), `${what} printed money`);
  assert.ok(!(r.out + r.err).includes(EM_DASH), `${what} printed an em dash`);
  try { assert.deepEqual(moneyKeys(JSON.parse(r.out)), [], `${what} has a money key`); } catch (e) { if (!(e instanceof SyntaxError)) throw e; }
};

// ---- precedents

test("precedents: reads the design agent's index where it lives, every built piece, with its library entry and geometry", (t) => {
  if (NO_AGENT) return t.skip(NO_AGENT);
  const index = path.join(AGENT, "reference", "precedent-index.md");
  assert.ok(fs.existsSync(index), `the precedent index is at ${index}`);
  const header = Number(fs.readFileSync(index, "utf8").match(/Builds indexed[\s\S]*?\|\s*(\d+)\s*\|/)![1]);
  const all = loadPrecedents(AGENT);
  assert.equal(all.length, header, "every piece the index says it holds");
  assert.ok(header >= 200, `the index holds ${header} pieces`);
  // Nothing from the design agent is copied into this repo: it is read at run time only.
  const src = path.join(ROOT, "packages/cli/src");
  for (const f of fs.readdirSync(src)) assert.ok(!fs.readFileSync(path.join(src, f), "utf8").includes("Custom Diagonal Ebony King Bed"), `${f} holds index data`);
  for (const p of all) {
    assert.ok(p.name && p.type && p.status && p.date, `${p.name}: name, type, status and date`);
    assert.ok(fs.existsSync(p.files.entry), `${p.name}: its library entry ${p.files.entry}`);
    assert.ok(!JSON.stringify(p).includes(EM_DASH), `${p.name} carries an em dash`);
  }
  const clientH = all.find((p) => p.piece === "Custom Diagonal Ebony King Bed v8")!;
  assert.equal(clientH.customer, "Client H");
  assert.equal(clientH.type, "Beds");
  assert.equal(clientH.files.print, "Client_H_ Custom King Bed v8 (1).pdf");
  assert.equal(clientH.date, "not on the print");
  assert.equal(clientH.status, "client piece");
  const baker = all.find((p) => p.piece === "Custom King Sigfrid Bed v5")!;
  assert.ok(baker.files.geometry, "a piece with a SolidWorks model links its geometry digest entry");
  assert.match(baker.files.geometry!.file, /geometry-digest[\\/]part-1-tables-beds\.md$/);
  assert.equal(baker.overall!.from, "geometry digest");
  assert.ok(all.filter((p) => p.files.geometry).length >= 20, "most modelled pieces link their geometry");
  assert.equal(all.find((p) => p.customer === "Standard" && p.piece === "Queen Bed")!.status, "house standard");
});

test("precedents keeps precedent.py's behaviour: the same pieces in the same order, and exit 1 when nothing is found", { timeout: 120000 }, (t) => {
  if (NO_AGENT) return t.skip(NO_AGENT);
  if (!fs.existsSync(path.join(AGENT, "tools", "precedent.py"))) return t.skip("The design agent folder has no tools/precedent.py here (the private copy in design-agent-data holds the data only)");
  const dir = temp();
  const py = spawnSync("python", ["--version"], { encoding: "utf8" });
  assert.equal(py.status, 0, "Python runs (the drawing tests need it too)");
  const names = (out: string) => [...out.matchAll(/^ {2}(\S.*)$/gm)].map((m) => m[1]!).filter((l) => !l.startsWith("... "));
  for (const q of [["console", "--size", "82", "--all"], ["bed", "--all"], ["fireplace", "console"], ["dresser", "--size", "60"]]) {
    const ref = spawnSync("python", [path.join(AGENT, "tools", "precedent.py"), ...q], { encoding: "utf8", cwd: dir });
    assert.equal(ref.status, 0, ref.stderr);
    const ours = json(["precedents", ...q], dir);
    assert.equal(ours.code, 0, ours.out + ours.err);
    assert.deepEqual(ours.body.precedents.map((p: Body) => p.name), names(ref.stdout), `ivaldi precedents ${q.join(" ")}`);
    assert.equal(ours.body.found, Number(ref.stdout.match(/^(\d+) precedent/)![1]), "the same count");
  }
  const none = ivaldi(["precedents", "hammock"], dir);
  assert.equal(none.code, 1, "nothing found is exit 1, as precedent.py");
  assert.match(none.out, /No precedent found for: hammock/);
  assert.match(none.out, /checked and found none/);
  const ref = spawnSync("python", [path.join(AGENT, "tools", "precedent.py"), "hammock"], { encoding: "utf8", cwd: dir });
  assert.equal(ref.status, 1);
  const j = json(["precedents", "hammock"], dir);
  assert.equal(j.code, 1);
  assert.equal(j.body.ok, true, "nothing found is an answer, not a refusal");
  assert.equal(j.body.found, 0);
  assert.deepEqual(j.body.precedents, []);
});

test("precedents --type --text finds a known built piece, in plain words and JSON, with where its files are", (t) => {
  if (NO_AGENT) return t.skip(NO_AGENT);
  const dir = temp();
  const r = json(["precedents", "--type", "bed", "--text", "Ebony King Bed v8"], dir);
  assert.equal(r.code, 0, r.out + r.err);
  assert.equal(r.body.found, 1);
  const p = r.body.precedents[0];
  for (const k of ["name", "customer", "piece", "type", "size", "date", "status", "features", "files", "score"]) assert.ok(k in p, `a precedent has ${k}`);
  assert.equal(p.name, "Client H - Custom Diagonal Ebony King Bed v8");
  assert.equal(p.type, "Beds");
  assert.match(p.size, /81\.50 W x 61\.00 H/);
  assert.equal(r.body.index.pieces, loadPrecedents(AGENT).length);
  assert.equal(r.body.index.path, path.join(AGENT, "reference", "precedent-index.md"));
  const words = ivaldi(["precedents", "--type", "bed", "--text", "Ebony King Bed v8"], dir);
  assert.equal(words.code, 0);
  for (const w of [/Client H - Custom Diagonal Ebony King Bed v8/, /type: Beds/, /size: headboard 81\.50 W/, /date: not on the print/, /status: client piece/,
    /entry: .*part-2-cabinets-kitchens-dressers-beds\.md/, /print: Client_H_ Custom King Bed v8 \(1\)\.pdf/, /index is a pointer, not the spec/]) {
    assert.match(words.out, w);
  }
  clean(words, "precedents");
  clean(ivaldi(["precedents", "console", "--all", "--json"], dir), "precedents console --all --json");
});

test("precedents --near ranks built beds by type, then by how close their overall size is to the design", (t) => {
  if (NO_AGENT) return t.skip(NO_AGENT);
  const dir = temp();
  const r = json(["precedents", "--near", KING], dir);
  assert.equal(r.code, 0, r.out + r.err);
  assert.deepEqual(r.body.query.near.overall, { x: 80, y: 85, z: 44, text: "80 x 85 x 44" });
  assert.deepEqual(r.body.query.type, ["bed"], "the type comes from the design's template");
  const top = r.body.precedents[0];
  assert.match(top.name, /bed/i);
  assert.doesNotMatch(top.name, /bedside|bench/i);
  assert.ok(top.distance <= 6, `the nearest built bed is within 6 inches on average: ${top.name} ${top.distance}`);
  const tier = r.body.precedents.filter((p: Body) => p.score === top.score);
  const d = tier.map((p: Body) => p.distance ?? Infinity);
  assert.deepEqual(d, [...d].sort((a, b) => a - b), "inside a type tier, nearest first; pieces with no size last");
  const words = ivaldi(["precedents", "--near", KING], dir);
  assert.match(words.out, /nearest to Codey Gerarden - Bed King 80x85 v1 r2 \(80 x 85 x 44\)/);
  assert.match(words.out, /off by \d+(\.\d+)?" on average/);
});

test("precedents refusals exit 2 in plain words", () => {
  const dir = temp();
  const cases: [string[], RegExp, string, Record<string, string>?][] = [
    [["precedents"], /Say what to look for/, "nothing asked"],
    [["precedents", "--near", path.join(dir, "nope.json")], /There is no file called/, "missing design"],
    [["precedents", "bed", "--size", "big"], /--size must be a length in inches/, "bad size"],
    [["precedents", "--near", KING, "--size", "80"], /either --size or --near, not both/, "size and near"],
    [["precedents", "bed"], /no precedent index at .*IVALDI_PRECEDENTS/s, "no index", { IVALDI_PRECEDENTS: dir }],
  ];
  for (const [args, words, what, env] of cases) {
    refused(ivaldi(args, dir, env), words, what);
    const j = json(args, dir, env);
    assert.equal(j.code, 2, what);
    assert.equal(j.body.ok, false);
    assert.match(j.body.refusal, words, what);
  }
});

// ---- compare

test("compare: Codey's king v1 r2 against the same with a taller footboard: the change, and what it did to the bed", { timeout: 120000 }, () => {
  const dir = temp();
  const tall = JSON.parse(fs.readFileSync(KING, "utf8"));
  tall.version = "v1 r3";
  tall.params.foot_h = 26;
  const b = path.join(dir, "Bed King 80x85 v1 r3.json");
  fs.writeFileSync(b, JSON.stringify(tall, null, 2));
  const r = json(["compare", KING, b], dir);
  assert.equal(r.code, 0, r.out + r.err);
  assert.deepEqual(r.body.a, { customer: "Codey Gerarden", job: "Airbnb beds", item: "Bed King 80x85", version: "v1 r2", template: "bed.picket@1", qty: 1 });
  assert.equal(r.body.b.version, "v1 r3");
  assert.deepEqual(r.body.changes, [{ path: "params.foot_h", from: 24, to: 26 }, { path: "version", from: "v1 r2", to: "v1 r3" }]);
  const e = r.body.effect;
  assert.deepEqual(e.parts, { before: 68, after: 68 });
  assert.ok(e.weightLb.after > e.weightLb.before && e.weightLb.after - e.weightLb.before < 3, `weight ${JSON.stringify(e.weightLb)}`);
  assert.deepEqual(e.overall.before, { x: 80, y: 85, z: 44, text: "80 x 85 x 44" });
  assert.deepEqual(e.overall.after, e.overall.before, "a taller footboard under the headboard height leaves the overall size alone");
  assert.deepEqual(e.cutList.added, []);
  assert.deepEqual(e.cutList.removed, []);
  const changed = e.cutList.changed.map((c: Body) => [c.section, c.where, c.from.lengthText, c.to.lengthText, c.from.qty, c.to.qty]);
  assert.deepEqual(changed, [
    ["steel", "Footboard post (45 at the top, square at the floor)", "24", "26", 2, 2],
    ["steel", "Footboard picket", "8", "10", 16, 16],
  ]);
  assert.deepEqual(r.body.check, { before: "pass", after: "pass" });
  const words = ivaldi(["compare", KING, b], dir);
  assert.equal(words.code, 0);
  for (const w of [/Bed King 80x85 v1 r2 -> v1 r3/, /params\.foot_h: 24 -> 26/, /Parts: 68 -> 68/, /Weight \(steel and wood only\): 185\.\d lb -> 18\d\.\d lb/, /Overall: 80 x 85 x 44 -> 80 x 85 x 44 \(same\)/,
    /changed: 2 x 2x2 tube 24 -> 26, 45\/90, Footboard post/, /changed: 16 x 1x1 tube 8 -> 10, 90\/90, Footboard picket/]) {
    assert.match(words.out, w);
  }
  clean(words, "compare");
  clean(r, "compare --json");
  const same = json(["compare", KING, KING], dir);
  assert.equal(same.code, 0);
  assert.deepEqual(same.body.changes, []);
  assert.match(ivaldi(["compare", KING, KING], dir).out, /No difference/);
  refused(ivaldi(["compare", KING], dir), /Usage: ivaldi compare <a\.json> <b\.json>/, "compare one file");
  refused(ivaldi(["compare", KING, path.join(dir, "nope.json")], dir), /There is no file called/, "compare a missing file");
});

// ---- override

test("override: add, list and remove as named edits, each a new version with who and why; a broken check is refused unless --force, and then recorded", { timeout: 240000 }, () => {
  const dir = temp();
  const v = path.join(dir, "Bed King 80x85 v1 r2.json");
  fs.copyFileSync(KING, v);

  const empty = json(["override", v, "list"], dir);
  assert.equal(empty.code, 0);
  assert.deepEqual(empty.body.overrides, []);
  assert.match(ivaldi(["override", v, "list"], dir).out, /No overrides: every part is where the template puts it/);

  // A slat moved 1" toward the foot still sits on both ledgers: every check passes.
  const add = json(["override", v, "add", "slat.2", "--move", "0,1,0", "--why", "Clear the headboard bolt", "--by", "Brandon"], dir);
  assert.equal(add.code, 0, add.out + add.err);
  const v3 = path.join(dir, "Bed King 80x85 v1 r3.json");
  assert.equal(add.body.file, v3);
  assert.equal(add.body.version, "v1 r3");
  assert.equal(add.body.action, "add");
  assert.deepEqual(add.body.override, { part: "slat.2", move: [0, 1, 0], why: "Clear the headboard bolt" });
  assert.equal(add.body.check.result, "pass");
  assert.deepEqual(JSON.parse(fs.readFileSync(v3, "utf8")).overrides, [{ part: "slat.2", move: [0, 1, 0], why: "Clear the headboard bolt" }]);
  assert.deepEqual(JSON.parse(fs.readFileSync(v, "utf8")), JSON.parse(fs.readFileSync(KING, "utf8")), "the old version is never written over");

  const list = json(["override", v3, "list"], dir);
  assert.deepEqual(list.body.overrides, [{ part: "slat.2", move: [0, 1, 0], why: "Clear the headboard bolt", name: "Pine Slat 3x1 x 75.75" }]);
  assert.match(ivaldi(["override", v3, "list"], dir).out, /slat\.2 \(Pine Slat 3x1 x 75\.75\): moved 0, 1, 0 \(X, Y, Z\)\. Why: Clear the headboard bolt/);

  // A post lifted off the floor breaks R32: refused, nothing written.
  const v4 = path.join(dir, "Bed King 80x85 v1 r4.json");
  const lift = ["override", v3, "add", "footboard.post.L", "--move", "0,0,1/2", "--why", "test", "--by", "Claude"];
  refused(ivaldi(lift, dir), /breaks (a|\d) house-rule checks?: R32 Legs to the floor.*Nothing was written.*--force/s, "override that breaks a check");
  assert.ok(!fs.existsSync(v4), "a refused override writes nothing");
  // With --force it is written, exits 1 (a check failed) and the failed check is in the job record.
  const forced = json([...lift, "--force"], dir);
  assert.equal(forced.code, 1, forced.out + forced.err);
  assert.equal(forced.body.ok, true);
  assert.equal(forced.body.check.result, "fail");
  assert.ok(forced.body.check.failed.some((c: Body) => c.rule === "R32"));
  assert.ok(fs.existsSync(v4));
  const h1 = json(["history", "Codey Gerarden Airbnb beds"], dir).body.entries;
  const lastCheck = h1.filter((e: Body) => e.kind === "check").at(-1);
  assert.equal(lastCheck.version, "v1 r4");
  assert.equal(lastCheck.result, "fail");

  // Remove takes it back out: a new version again, with the change in the record.
  const rm = json(["override", v4, "remove", "footboard.post.L", "--why", "Back on the floor", "--by", "Dave"], dir);
  assert.equal(rm.code, 0, rm.out + rm.err);
  assert.equal(rm.body.version, "v1 r5");
  assert.deepEqual(JSON.parse(fs.readFileSync(rm.body.file, "utf8")).overrides, [{ part: "slat.2", move: [0, 1, 0], why: "Clear the headboard bolt" }]);
  const h = json(["history", "Codey Gerarden Airbnb beds"], dir).body.entries.filter((e: Body) => e.kind === "design");
  assert.deepEqual(h.map((e: Body) => [e.version, e.by]), [["v1 r2", "Brandon"], ["v1 r3", "Brandon"], ["v1 r4", "Claude"], ["v1 r5", "Dave"]]);
  assert.equal(h[0].why, "The version before v1 r3, recorded when it was changed");
  assert.equal(h[1].why, "Clear the headboard bolt");
  assert.match(h[2].why, /^test \(forced past (a )?failed checks?: R32 Legs to the floor.*\)$/, "a forced version says so in its why");
  assert.equal(h[3].why, "Back on the floor");
  assert.ok(h[1].changes.some((c: Body) => c.path.startsWith("overrides")), JSON.stringify(h[1].changes));

  // Refusals, in plain words.
  const cases: [string[], RegExp, string][] = [
    [["override", v3, "add", "slat.2", "--move", "0,2,0", "--why", "x", "--by", "Dave"], /slat\.2 already has an override.*remove it first/s, "twice on one part"],
    [["override", v3, "remove", "slat.5", "--why", "x", "--by", "Dave"], /slat\.5 has no override/, "remove what is not there"],
    [["override", v3, "add", "slat.99", "--move", "0,1,0", "--why", "x", "--by", "Dave"], /no part has that name/, "unknown part"],
    [["override", v3, "add", "slat.3", "--move", "0,1", "--why", "x", "--by", "Dave"], /--move takes three lengths, x,y,z/, "two numbers"],
    [["override", v3, "add", "slat.3", "--move", "0,0,0", "--why", "x", "--by", "Dave"], /moves nothing/, "zero move"],
    [["override", v3, "add", "slat.3", "--move", "0,1,0"], /Say who and why/, "no who"],
    [["override", v3, "add", "slat.3", "--why", "x", "--by", "Dave"], /Say where to move it: --move x,y,z/, "no move"],
    [["override", v3, "twist", "slat.3"], /"twist" is not something override does.*add, remove, list/s, "unknown action"],
    [["override", v3], /Usage: ivaldi override/, "no action"],
  ];
  for (const [args, words, what] of cases) {
    refused(ivaldi(args, dir), words, what);
    assert.equal(json(args, dir).code, 2, `${what} (JSON)`);
  }
});

// ---- the guide

test("the short guide: docs/phase6/agent-guide.md is generated from guide.ts and stays in step with it", () => {
  const file = path.join(ROOT, "docs/phase6/agent-guide.md");
  assert.ok(fs.existsSync(file), "run: node packages/cli/src/write-guide.ts");
  // Git may check the file out with CRLF line ends on Windows; the words are what must match.
  assert.equal(fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n"), markdownGuide(), "the guide is out of date: run node packages/cli/src/write-guide.ts");
  const md = markdownGuide();
  for (const c of Object.keys(COMMANDS)) assert.match(md, new RegExp(`^## ivaldi ${c}$`, "m"), c);
  for (const c of ["precedents", "compare", "override"]) assert.ok(c in COMMANDS, c);
  assert.ok(!md.includes(EM_DASH));
  assert.ok(!DOLLARS.test(md));
});

test("the MCP plan names one tool per command, with its inputs, and marks price internal", () => {
  const plan = fs.readFileSync(path.join(ROOT, "docs/phase6/mcp-plan.md"), "utf8");
  for (const c of Object.keys(COMMANDS)) assert.match(plan, new RegExp(`\\bivaldi_${c}\\b`), `a tool for ${c}`);
  assert.match(plan, /@modelcontextprotocol\/sdk/);
  assert.match(plan, /ivaldi_price[^\n]*internal/i);
  assert.ok(!plan.includes(EM_DASH));
});
