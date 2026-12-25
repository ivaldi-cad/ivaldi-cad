// The hardening pass after the 9 Dec 2026 QA (docs/qa/2026-12-09-qa-report.md):
// each fault the report found on the way from a design to the shop gets a test
// here before its fix. C1 and C2 (shop), H1 to H4 (names, paths, versions), M6
// (shop options). Each test runs the real command in its own temp data folder,
// with the Drive backup off.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const BIN = path.join(ROOT, "packages/cli/src/ivaldi.ts");
const KING = path.join(ROOT, "fixtures/beds/king.design.json");
const CLIENT_D = JSON.parse(fs.readFileSync(path.join(ROOT, "fixtures/consoles/console.case.json"), "utf8")).params as Record<string, unknown>;
const EM = String.fromCharCode(0x2014);
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-harden-"));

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
const refused = (r: Run, words: RegExp, what: string) => {
  assert.equal(r.code, 2, `${what}: exit ${r.code}\n${r.out}\n${r.err}`);
  assert.match(r.out + r.err, words, what);
  assert.ok(!/\n\s+at |Error:|TypeError/.test(r.out + r.err), `${what}: a stack trace or error name leaked:\n${r.out}${r.err}`);
};
/** Every file under a folder, relative, with its bytes. */
function tree(dir: string): Map<string, Buffer> {
  const m = new Map<string, Buffer>();
  if (!fs.existsSync(dir)) return m;
  for (const f of fs.readdirSync(dir, { recursive: true }) as string[]) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isFile()) m.set(f, fs.readFileSync(p));
  }
  return m;
}
const design = (over: Record<string, unknown> = {}) => ({
  schema: "gerarden-cad/design@1", customer: "QA", job: "Hardening", item: "Console 60", version: "v1", qty: 1,
  template: "case.console@1", params: { ...CLIENT_D }, overrides: [], ...over,
});
const write = (dir: string, name: string, d: unknown) => { const f = path.join(dir, name); fs.writeFileSync(f, JSON.stringify(d, null, 2)); return f; };

test("C2: shop refuses a design whose checks FAIL or SKIP, names the rules, and writes nothing", { timeout: 360000 }, () => {
  const dir = temp();
  // Since the shelf ledgers came (10 Dec) no design the templates take skips a check; a SKIP fails a release through the same
  // failed() as a FAIL (geom checks.test.ts proves SKIP counts). Here: a shelf whose ledger an override drops 1/2 below it, an R42 FAIL.
  const skip = write(dir, "skip.json", design({ params: { ...CLIENT_D, bays: (CLIENT_D.bays as Body[]).map((b, i) => (i === 0 ? { ...b, shelves: [14] } : b)) },
    overrides: [{ part: "ledger.1.1.L", move: [0, 0, -0.5], why: "QA: the ledger dropped off its shelf" }] }));
  const r = ivaldi(["shop", skip, "--drawn", "QA", "--out", path.join(dir, "out")], dir);
  refused(r, /R42/, "shop on a design whose shelf ledger fails R42");
  assert.match(r.out + r.err, /No shop files were made/);
  assert.equal(tree(path.join(dir, "out")).size, 0, "nothing written");
  // A forced override that breaks a check: a FAIL.
  const king = JSON.parse(fs.readFileSync(KING, "utf8"));
  const fail = write(dir, "fail.json", { ...king, overrides: [{ part: "headboard.post.L", move: [0, 0, 3], why: "QA: off the floor" }] });
  const pre = ivaldi(["check", fail], dir);
  assert.equal(pre.code, 1, `the forced design fails its checks\n${pre.out}`);
  refused(ivaldi(["shop", fail, "--drawn", "QA", "--out", path.join(dir, "out")], dir), /FAIL|fail/, "shop on a design with a FAIL");
  assert.equal(tree(path.join(dir, "out")).size, 0, "nothing written");
});

test("C1: a second shop run never changes a byte of the first, and its folder holds only its own laser files", { timeout: 600000 }, () => {
  const dir = temp();
  const out = path.join(dir, "out");
  const v1 = write(dir, "Console 60 v1.json", design());
  const first = json(["shop", v1, "--drawn", "QA", "--out", out], dir);
  assert.equal(first.code, 0, first.out + first.err);
  const before = tree(first.body.dir);
  assert.ok(before.size > 10, "the first set was written");
  const v2 = write(dir, "Console 60 v2.json", design({ version: "v2", params: { ...CLIENT_D, D: (CLIENT_D.D as number) + 2 } }));
  const second = json(["shop", v2, "--drawn", "QA", "--out", out], dir);
  assert.equal(second.code, 0, second.out + second.err);
  assert.notEqual(second.body.dir, first.body.dir, "each run gets a folder of its own");
  assert.match(path.basename(first.body.dir), / - Run 1$/);
  assert.match(path.basename(second.body.dir), / - Run 2$/);
  const after = tree(first.body.dir);
  assert.deepEqual([...after.keys()].sort(), [...before.keys()].sort(), "the first set has the same files");
  for (const [f, b] of before) assert.ok(after.get(f)!.equals(b), `${f} unchanged`);
  // The v2 folder's laser files are exactly the ones its ProNest list names.
  const laser = path.join(second.body.dir, "Laser");
  const dxfs = fs.readdirSync(laser).filter((f) => f.endsWith(".dxf")).sort();
  const listed = fs.readFileSync(path.join(laser, "ProNest_Part_List.csv"), "utf8");
  for (const f of dxfs) assert.ok(listed.includes(f.replace(/\.dxf$/, "")), `${f} is on the ProNest list`);
  assert.ok(!fs.readdirSync(out).some((f) => /partial|\.tmp/i.test(f)), "no half-made folder is left");
});

test("H1: new, set and override write only a .json inside the data folder or the folder it runs in", () => {
  const dir = temp();
  const base = ["new", "bed.platform@1", "--param", "size=queen", "--param", "finish=black-matte", "--customer", "T", "--job", "J", "--item", "Bed Queen", "--by", "QA", "--why", "test"];
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-elsewhere-"));
  for (const [out, what] of [
    [path.join(outside, "x.json"), "a folder outside"],
    [path.join("..", "..", "x.json"), "up out of the folder"],
    ["x.cmd", "a .cmd file"],
    [path.join(os.homedir(), "AppData", "Roaming", "Microsoft", "Windows", "Start Menu", "Programs", "Startup", "x.json"), "the Startup folder"],
  ] as const) {
    refused(ivaldi([...base, "--out", out], dir), /\.json|inside|folder/, `new --out ${what}`);
  }
  assert.equal(fs.readdirSync(outside).length, 0, "nothing written outside");
  const ok = json([...base, "--out", "Bed Queen v1.json"], dir);
  assert.equal(ok.code, 0, ok.out + ok.err);
  refused(ivaldi(["set", ok.body.file, "slats=16", "--by", "QA", "--why", "t", "--out", path.join(outside, "y.json")], dir), /inside|folder/, "set --out outside");
  refused(ivaldi(["set", ok.body.file, "slats=16", "--by", "QA", "--why", "t", "--out", "y.bat"], dir), /\.json/, "set --out .bat");
  assert.equal(fs.readdirSync(outside).length, 0, "nothing written outside");
});

test("H2, H3: customer, job, item and version refuse path characters, control characters, line breaks and em dashes", () => {
  const dir = temp();
  const base = (k: string, v: string) => {
    const o: Record<string, string> = { customer: "T", job: "J", item: "Bed Queen", version: "v1", [k]: v };
    return ["new", "bed.platform@1", "--param", "size=queen", "--param", "finish=black-matte", "--customer", o.customer!, "--job", o.job!, "--item", o.item!, "--version", o.version!, "--by", "QA", "--why", "test"];
  };
  for (const k of ["customer", "job", "item", "version"]) {
    for (const bad of ["../../ESCAPED", "a/b", "a\\b", 'say "hi"', "a|b", "Mallory\r\n0\r\nSECTION", "tab\there", ".hidden", "trailing.", `a${EM}b`, "a:b", "a*b", "a?b", "a<b>"]) {
      refused(ivaldi(base(k, bad), dir), new RegExp(k), `${k} ${JSON.stringify(bad)}`);
    }
  }
  // A plain name with an apostrophe, an ampersand, a comma or an emoji is fine.
  const ok = json(["new", "bed.platform@1", "--param", "size=queen", "--param", "finish=black-matte", "--customer", "O'Brien & Sons, Ltd 🙂", "--job", "Guest room", "--item", "Bed Queen", "--by", "QA", "--why", "test"], dir);
  assert.equal(ok.code, 0, ok.out + ok.err);
  // A hand-edited design file with a path in it is refused by every command that reads it.
  const king = JSON.parse(fs.readFileSync(KING, "utf8"));
  const bad = write(dir, "bad.json", { ...king, item: "../../../../ESCAPED-ITEM" });
  for (const cmd of [["check", bad], ["cutlist", bad], ["shop", bad, "--drawn", "QA", "--out", path.join(dir, "out")]]) {
    refused(ivaldi(cmd, dir), /item/, `${cmd[0]} on a hand-edited path`);
  }
  assert.ok(!fs.existsSync(path.join(dir, "ESCAPED-ITEM")) && !fs.existsSync(path.join(dir, "out")), "nothing written");
});

test("H4: two changes from v1 become v2 and v3, each recorded against the version it came from", () => {
  const dir = temp();
  const made = json(["new", "bed.platform@1", "--param", "size=queen", "--param", "finish=black-matte", "--customer", "T", "--job", "J", "--item", "Bed Queen", "--by", "QA", "--why", "test", "--out", "Bed Queen v1.json"], dir);
  assert.equal(made.code, 0, made.out + made.err);
  const a = json(["set", made.body.file, "slats=16", "--by", "QA", "--why", "first change"], dir);
  assert.equal(a.code, 0, a.out + a.err);
  const b = json(["set", made.body.file, "slats=14", "--by", "QA", "--why", "second change, from v1 again"], dir);
  assert.equal(b.code, 0, b.out + b.err);
  assert.deepEqual([a.body.version, b.body.version], ["v2", "v3"]);
  assert.notEqual(a.body.file, b.body.file);
  const h = json(["history", "T J"], dir);
  const designs = h.body.entries.filter((e: Body) => e.kind === "design");
  const seen = new Map<string, string>();
  for (const e of designs) {
    const had = seen.get(e.version);
    assert.ok(had === undefined || had === e.sha256, `${e.version} recorded twice with different content`);
    seen.set(e.version, e.sha256);
  }
  const v3 = designs.find((e: Body) => e.version === "v3");
  assert.equal(v3.from?.version, "v1", "v3 says it came from v1");
  assert.deepEqual(v3.changes.map((c: Body) => c.path).filter((p: string) => p !== "version"), ["params.slats"], "v3's change is against v1, not v2");
  const slats = v3.changes.find((c: Body) => c.path === "params.slats");
  assert.equal(slats.to, 14);
  assert.ok(!("from" in slats), "from v1's default, not from v2's 16");
  // An override from v1 takes the next free version too.
  const o = json(["override", made.body.file, "list"], dir);
  assert.equal(o.code, 0);
  // A version given by hand that is already recorded with other content is refused.
  refused(ivaldi(["set", made.body.file, "slats=12", "--version", "v2", "--by", "QA", "--why", "t", "--out", "other v2.json"], dir), /v2/, "a used version");
  assert.ok(!fs.existsSync(path.join(dir, "other v2.json")), "nothing was written");
});

test("QA 12 Dec BUG-10, step L2b: a change from a different v1 of the same item is recorded with its file, and the answer names both", () => {
  const dir = temp();
  const made = json(["new", "bed.platform@1", "--param", "size=queen", "--param", "finish=black-matte", "--customer", "T", "--job", "J", "--item", "Bed Queen", "--by", "QA", "--why", "test", "--out", "Bed Queen v1.json"], dir);
  assert.equal(made.code, 0, made.out + made.err);
  const a = json(["set", made.body.file, "slats=16", "--by", "QA", "--why", "first change"], dir);
  assert.equal(a.code, 0, a.out + a.err);
  // Another v1 of the same customer, job and item, with other content (as New from scratch made with the same names).
  const other = JSON.parse(fs.readFileSync(made.body.file, "utf8"));
  other.params.slats = 12;
  const otherFile = path.join(dir, "other", "Bed Queen v1.json");
  fs.mkdirSync(path.dirname(otherFile));
  fs.writeFileSync(otherFile, JSON.stringify(other, null, 2) + "\n");
  const b = json(["set", otherFile, "slats=14", "--by", "QA", "--why", "from the other v1"], dir);
  assert.equal(b.code, 0, b.out + b.err);
  assert.equal(b.body.version, "v3");
  assert.match(b.body.sameVersion, /^The job record has 2 different designs called Bed Queen v1: /);
  const designs = json(["history", made.body.file], dir).body.entries.filter((e: Body) => e.kind === "design");
  assert.deepEqual(designs.map((e: Body) => e.version), ["v1", "v2", "v1", "v3"], "the file that was written is in the record");
  assert.equal(designs[3].from.sha256, designs[2].sha256, "v3 comes from the other v1");
});

test("M6: shop checks every option before writing anything: no em dash, and --date is a date", { timeout: 120000 }, () => {
  const dir = temp();
  const out = path.join(dir, "out");
  for (const [extra, words, what] of [
    [["--name", `Job ${EM} one`], /em dash/, "--name"],
    [["--subtitle", `a ${EM} b`], /em dash/, "--subtitle"],
    [["--saw", `Dennis ${EM}`], /em dash/, "--saw"],
    [["--date", "tomorrow"], /date/, "--date not a date"],
    [["--date", "13/45/2026"], /date/, "--date out of range"],
    [["--name", "../../up"], /name/, "--name with a path"],
  ] as const) {
    refused(ivaldi(["shop", KING, "--drawn", "QA", "--out", out, ...extra], dir), words, what);
  }
  refused(ivaldi(["shop", KING, "--drawn", `QA ${EM} x`, "--out", out], dir), /em dash/, "--drawn");
  assert.equal(tree(out).size, 0, "nothing written");
});
