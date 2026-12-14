// QA 2026-12-09, M2, M3 and M4: the job record survives a half-written line,
// shows where it was edited after the fact, never copies an edit over the
// Drive backup, reads the backup back, and says whether the backup was made.
// Every test writes to its own temp folders, never data/ or the Drive.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { backupJob, history, journalFile, readJournal, record, recording, verify } from "../src/journal.ts";

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-journal-"));
const base = { job: "Fault job", item: "Bed King", version: "v1", by: "Dave", why: "testing", data: {} };
const entry = (why: string) => ({ ...base, kind: "correction" as const, why });
const sha = (s: string) => crypto.createHash("sha256").update(s).digest("hex");
const lines = (dir: string) => fs.readFileSync(journalFile(base.job, dir), "utf8").split("\n").filter(Boolean);

test("M2: a half-written last line does not lock the record: the next entry is still taken, and history reads every good entry and names the bad line", () => {
  const dir = temp();
  record(entry("first"), dir, false);
  const file = journalFile(base.job, dir);
  fs.appendFileSync(file, '{"at":"2026-12-09T10:00:00.000Z","kind":"corr'); // the PC lost power mid-write
  const e = record(entry("after the cut"), dir, false);
  assert.equal(e.why, "after the cut");
  const all = fs.readFileSync(file, "utf8").split("\n").filter(Boolean);
  assert.equal(all.length, 3, "the new entry went on a line of its own");
  assert.deepEqual(JSON.parse(all[2]!).why, "after the cut");
  assert.deepEqual(history(base.job, dir).map((x) => x.why), ["first", "after the cut"]);
  const r = readJournal(base.job, dir);
  assert.deepEqual(r.entries.map((x) => x.why), ["first", "after the cut"]);
  assert.equal(r.bad.length, 1);
  assert.equal(r.bad[0]!.line, 2);
  assert.match(r.bad[0]!.message, /line 2/i);
});

test("M2: a bad line in the middle is skipped and named, never thrown", () => {
  const dir = temp();
  record(entry("one"), dir, false);
  fs.appendFileSync(journalFile(base.job, dir), "not json at all\n");
  record(entry("two"), dir, false);
  assert.doesNotThrow(() => history(base.job, dir));
  const r = readJournal(base.job, dir);
  assert.deepEqual(r.entries.map((x) => x.why), ["one", "two"]);
  assert.deepEqual(r.bad.map((b) => b.line), [2]);
});

test("M3: each entry carries the sha256 of the line before it, and an untouched record verifies", () => {
  const dir = temp();
  record(entry("one"), dir, false);
  record(entry("two"), dir, false);
  record(entry("three"), dir, false);
  const l = lines(dir);
  assert.equal(JSON.parse(l[0]!).prev, sha(""));
  assert.equal(JSON.parse(l[1]!).prev, sha(l[0]!));
  assert.equal(JSON.parse(l[2]!).prev, sha(l[1]!));
  const v = verify(base.job, dir);
  assert.equal(v.ok, true, v.message);
});

test("M3: a line edited after the fact is reported with its line number", () => {
  const dir = temp();
  record(entry("one"), dir, false);
  record(entry("two"), dir, false);
  record(entry("three"), dir, false);
  const file = journalFile(base.job, dir);
  fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace('"why":"two"', '"why":"TWO"'));
  const v = verify(base.job, dir);
  assert.equal(v.ok, false);
  assert.equal(v.line, 2);
  assert.match(v.message, /^Line 2 /);
  assert.equal(readJournal(base.job, dir).chain.line, 2, "history carries the same finding");
  // A line taken out is caught too.
  const kept = lines(dir);
  fs.writeFileSync(file, [kept[0], kept[2]].join("\n") + "\n");
  const gone = verify(base.job, dir);
  assert.equal(gone.ok, false);
  assert.equal(gone.line, 1);
});

test("M3: entries written before the chain existed still read, and the chain starts with the first entry that has one", () => {
  const dir = temp();
  const file = journalFile(base.job, dir);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const old = [1, 2].map((i) => JSON.stringify({ at: `2026-12-0${i}T00:00:00.000Z`, kind: "correction", job: base.job, item: base.item, version: "v1", by: "Dave", why: `old ${i}`, data: {} }));
  fs.writeFileSync(file, old.join("\n") + "\n");
  record(entry("new"), dir, false);
  assert.deepEqual(history(base.job, dir).map((x) => x.why), ["old 1", "old 2", "new"]);
  assert.equal(JSON.parse(lines(dir)[2]!).prev, sha(old[1]!));
  assert.equal(verify(base.job, dir).ok, true);
});

test("M3: a backup that differs from the start of this PC's record is never overwritten, and the miss is said", () => {
  const dir = temp(), b = temp();
  record(entry("one"), dir, b);
  const copy = path.join(b, path.basename(journalFile(base.job, dir)));
  const backedUp = fs.readFileSync(copy, "utf8");
  // Someone edits this PC's first line after it was backed up.
  const file = journalFile(base.job, dir);
  fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace('"why":"one"', '"why":"ONE"'));
  const r = recording(() => record(entry("two"), dir, b));
  assert.equal(r.backup.ok, false);
  assert.match(r.backup.message, /does not match|differs/i);
  assert.equal(fs.readFileSync(copy, "utf8"), backedUp, "the backup is unchanged");
  assert.equal(backupJob(base.job, dir, b).ok, false);
  assert.equal(fs.readFileSync(copy, "utf8"), backedUp);
});

test("M3: a normal backup is written under a new name, renamed, read back and matches byte for byte", () => {
  const dir = temp(), b = temp();
  const r1 = recording(() => record(entry("one"), dir, b));
  assert.equal(r1.backup.ok, true, r1.backup.message);
  const r2 = recording(() => record(entry("two"), dir, b));
  assert.equal(r2.backup.ok, true, r2.backup.message);
  assert.match(r2.backup.message, /read back/i);
  const copy = path.join(b, path.basename(journalFile(base.job, dir)));
  assert.equal(fs.readFileSync(copy, "utf8"), fs.readFileSync(journalFile(base.job, dir), "utf8"));
  assert.deepEqual(fs.readdirSync(b), [path.basename(copy)], "no temp file left behind");
});

test("M4: recording returns the backup status; a backup folder that cannot be written gives ok false in plain words, and the entry is kept", () => {
  const dir = temp(), blocker = path.join(temp(), "a file, not a folder");
  fs.writeFileSync(blocker, "x");
  const warned: string[] = [];
  const warn = console.warn;
  console.warn = (m: unknown) => { warned.push(String(m)); };
  let r;
  try { r = recording(() => record(entry("one"), dir, path.join(blocker, "Job record"))); } finally { console.warn = warn; }
  assert.equal(r.value.why, "one");
  assert.equal(r.backup.ok, false);
  assert.match(r.backup.message, /backup/i);
  assert.equal(lines(dir).length, 1, "the entry is kept on this PC");
  assert.deepEqual(warned, [], "the caller reports the miss, not a stray warning");
  // Nothing written: nothing to back up, and that is not a miss.
  const none = recording(() => 1);
  assert.equal(none.backup.ok, true);
});

test("two processes recording at the same moment keep one unbroken chain (audit 2026-12-14, finding 2)", async () => {
  const { spawn } = await import("node:child_process");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-journal-race-"));
  const src = path.resolve(import.meta.dirname, "../src/journal.ts");
  const code = `import { record } from ${JSON.stringify(src)}; for (let i = 0; i < 25; i++) record({ kind: "design", job: "Race", item: "Bed", version: "v1", by: "t", why: "race " + i, data: {} }, ${JSON.stringify(dir)}, false);`;
  await Promise.all([1, 2, 3, 4].map((n) => new Promise<void>((ok, no) => {
    const p = spawn(process.execPath, ["--input-type=module", "-e", code], { stdio: "inherit" });
    p.on("exit", (c) => (c === 0 ? ok() : no(new Error(`writer ${n} exited ${c}`))));
  })));
  const v = verify("Race", dir);
  assert.equal(v.ok, true, `chain broken at line ${v.line}`);
  assert.equal(readJournal("Race", dir).entries.length, 100);
});
