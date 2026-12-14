// QA 2026-12-09, M4: a Drive backup that misses is said in every answer that
// records (new, set, override, record), in plain words and in --json as
// backup: { ok, message }, and the command exits 1 (done, but something failed).
// The backup folder here is a temp folder, or a path that cannot be written
// (under a file); never the company Drive.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { run } from "../src/index.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const BIN = path.join(ROOT, "packages/cli/src/ivaldi.ts");
const KING = path.join(ROOT, "goldens/beds/codey-king-v1r2.design.json");
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-backup-"));
/** A backup folder that cannot be made: it sits under a file. */
function unwritable(): string {
  const blocker = path.join(temp(), "a file, not a folder");
  fs.writeFileSync(blocker, "x");
  return path.join(blocker, "Job record");
}

type Body = any;
function ivaldi(args: string[], data: string, backup: string): { code: number | null; body: Body; out: string; err: string } {
  const r = spawnSync(process.execPath, [BIN, ...args, "--json"], {
    cwd: data, env: { ...process.env, IVALDI_DATA: data, IVALDI_BACKUP: backup }, encoding: "utf8", maxBuffer: 64 * 2 ** 20,
  });
  let body: Body;
  try { body = JSON.parse(r.stdout); } catch { assert.fail(`not JSON (exit ${r.status}): ${r.stdout}\n${r.stderr}`); }
  return { code: r.status, body, out: r.stdout, err: r.stderr };
}
function words(args: string[], data: string, backup: string) {
  const r = spawnSync(process.execPath, [BIN, ...args], { cwd: data, env: { ...process.env, IVALDI_DATA: data, IVALDI_BACKUP: backup }, encoding: "utf8", maxBuffer: 64 * 2 ** 20 });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
const newArgs = (out: string) => ["new", "bed.platform@1", "--param", "size=queen", "--param", "finish=black-matte", "--customer", "T", "--job", "J", "--item", "Bed Queen", "--by", "Claude", "--why", "test", "--out", out];

test("a failed backup shows backup.ok false and exits 1 in new, set, override and record, in --json and in plain words", { timeout: 360000 }, () => {
  const dir = temp(), bad = unwritable();
  const v1 = path.join(dir, "v1.json");
  const made = ivaldi(newArgs(v1), dir, bad);
  assert.equal(made.code, 1, made.out + made.err);
  assert.equal(made.body.ok, true, "the design was made and recorded");
  assert.equal(made.body.check.result, "pass");
  assert.equal(made.body.backup.ok, false);
  assert.match(made.body.backup.message, /backup/i);
  assert.ok(fs.existsSync(v1));

  const set = ivaldi(["set", v1, "slats=16", "--by", "Claude", "--why", "test", "--out", path.join(dir, "v2.json")], dir, bad);
  assert.equal(set.code, 1, set.out + set.err);
  assert.equal(set.body.backup.ok, false);

  const over = ivaldi(["override", path.join(dir, "v2.json"), "add", "slat.2", "--move", "0,0.01,0", "--force", "--by", "Claude", "--why", "test", "--out", path.join(dir, "v3.json")], dir, bad);
  assert.equal(over.code, 1, over.out + over.err);
  assert.equal(over.body.backup.ok, false, JSON.stringify(over.body));

  const rec = ivaldi(["record", "correction", KING, "--by", "Brandon", "--why", "test"], dir, bad);
  assert.equal(rec.code, 1, rec.out + rec.err);
  assert.equal(rec.body.backup.ok, false);

  const said = words(["record", "approval", KING, "--by", "Dave", "--why", "test"], dir, bad);
  assert.equal(said.code, 1);
  assert.match(said.out + said.err, /backup/i);
  assert.match(said.out + said.err, /kept on this PC/i);
  assert.match(said.out + said.err, /ivaldi record backup/);
});

test("a backup that works shows backup.ok true, exits 0, and the copy matches the record", { timeout: 360000 }, () => {
  const dir = temp(), b = temp();
  const made = ivaldi(newArgs(path.join(dir, "v1.json")), dir, b);
  assert.equal(made.code, 0, made.out + made.err);
  assert.equal(made.body.backup.ok, true, made.body.backup.message);
  const [copy] = fs.readdirSync(b);
  assert.equal(fs.readFileSync(path.join(b, copy!), "utf8"), fs.readFileSync(path.join(dir, "journal", copy!), "utf8"));
  const rec = ivaldi(["record", "correction", KING, "--by", "Brandon", "--why", "test"], dir, "off");
  assert.equal(rec.code, 0);
  assert.equal(rec.body.backup.ok, true, "no backup folder is not a miss");
});

test("the connector sees the same: run() gives backup.ok false and exit 1 when the backup cannot be written", async () => {
  const dir = temp();
  const was = { data: process.env.IVALDI_DATA, backup: process.env.IVALDI_BACKUP };
  process.env.IVALDI_DATA = dir;
  process.env.IVALDI_BACKUP = unwritable();
  const warn = console.warn;
  console.warn = () => {};
  try {
    const r = await run(["record", "correction", KING, "--by", "Brandon", "--why", "test"]);
    assert.equal(r.exit, 1, r.text);
    assert.equal(r.json.ok, true);
    assert.equal((r.json.backup as { ok: boolean }).ok, false);
    assert.match(r.text, /backup/i);
  } finally {
    console.warn = warn;
    for (const [k, v] of [["IVALDI_DATA", was.data], ["IVALDI_BACKUP", was.backup]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
});
