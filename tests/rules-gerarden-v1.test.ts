// The v1 tool (tools/rules-gerarden-v1.ts) made Gerarden's rule set once, from the shop table at 070426e. After v1
// the two files are the record: a dated edit makes version 2, and a re-run of the tool must then refuse and write
// nothing, never quietly put version 1 back (RS2 final review). RULES_V1_OUT points the tool at a scratch folder.
// Version 2 (14 Dec 2026, RS3 D-10: CASTER_PLATE_T) is live, so version 1's bytes are kept in tests/fixtures/rules-gerarden-v1.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const TOOL = path.join(ROOT, "tools", "rules-gerarden-v1.ts");
const RULES = path.join(ROOT, "packages", "core", "src", "rules");
const FILES = ["gerarden.json", "gerarden.sources.json"];
const read = (dir: string) => FILES.map((f) => fs.readFileSync(path.join(dir, f), "utf8"));
const V1 = path.join(ROOT, "tests", "fixtures", "rules-gerarden-v1");
const scratch = (from: string, change?: (set: string) => string) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rules-v1-"));
  for (const f of FILES) fs.copyFileSync(path.join(from, f), path.join(dir, f));
  if (change) fs.writeFileSync(path.join(dir, FILES[0]!), change(fs.readFileSync(path.join(dir, FILES[0]!), "utf8")));
  return dir;
};
const run = (out: string) => spawnSync(process.execPath, [TOOL], { cwd: ROOT, env: { ...process.env, RULES_V1_OUT: out }, encoding: "utf8" });

// Found on Dave's PC, 13 Dec 2026: on Windows git checks text files out with CRLF line ends (core.autocrlf), but the tool
// writes LF, so the re-run below failed there on line ends alone. The rule set is a record kept byte for byte, so git
// must hand it out exactly as committed, on any computer.
test("the rule set files are checked out byte for byte as the tool writes them, LF line ends, on any computer", () => {
  for (const f of FILES) {
    const attr = spawnSync("git", ["check-attr", "text", "--", `packages/core/src/rules/${f}`], { cwd: ROOT, encoding: "utf8" });
    assert.equal(attr.status, 0, attr.stderr);
    assert.match(attr.stdout, /: text: unset\s*$/, `${f} is kept as committed (.gitattributes -text), not given this computer's line ends`);
    assert.ok(!fs.readFileSync(path.join(RULES, f), "utf8").includes("\r"), `${f} has no CR in it`);
  }
});
test("a re-run over version 1 writes the same bytes into the folder it is pointed at", () => {
  const dir = scratch(V1, (s) => s.replace('"name": "Gerarden Fabrication"', '"name": "Gerarden Fabrication, to be rewritten"'));
  const r = run(dir);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(read(dir), read(V1));
});
test("a re-run over a later version refuses, says why, and writes nothing", () => {
  const dir = scratch(RULES); // the live set, version 2
  assert.match(read(dir)[0]!, /"version": 2,/);
  const before = read(dir);
  const r = run(dir);
  assert.equal(r.status, 2, r.stdout + r.stderr);
  assert.match(r.stderr, /version 2/);
  assert.match(r.stderr, /never re-run/);
  assert.deepEqual(read(dir), before);
});
