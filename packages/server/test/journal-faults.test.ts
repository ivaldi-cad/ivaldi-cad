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
import { safeName } from "@gerarden-cad/core";
import { backupAll, backupJob, history, journalFile, readJournal, record, recording, verify, versions } from "../src/journal.ts";

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-journal-"));
const base = { job: "Fault job", item: "Bed King", version: "v1", by: "Dave", why: "testing", data: {} };
const entry = (why: string) => ({ ...base, kind: "correction" as const, why });
const sha = (s: string) => crypto.createHash("sha256").update(s).digest("hex");
const lines = (dir: string, job = base.job) => fs.readFileSync(journalFile(job, dir), "utf8").split("\n").filter(Boolean);

const design = (job: string, version: string) => ({ ...base, kind: "design" as const, job, version, by: "Test" });
const prefix = "A".repeat(120);
const mark = (job: string, length = 16) => crypto.hash("sha512", JSON.stringify(job)).slice(0, length);
for (const [what, a, b] of [
  ["120 letters in common", prefix + "a", prefix + "b"],
  ["short Japanese names", "机", "棚"],
  ["long Japanese names", "棚".repeat(200) + "東", "棚".repeat(200) + "西"],
  ["one mark", "Bed 1/2", "Bed 1:2"],
  ["an accent", "Test Room", "Test Róom"],
  ["a device name and its old spelling", "CON", "_CON"],
  ["a dot and a space", "Bed.", "Bed "],
] as const) test(`E37, E23: two records for two jobs with ${what}, even on a disk that ignores case`, (t) => {
  const dir = temp();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  record(design(a, "v1"), dir, false);
  const first = journalFile(a, dir), before = fs.readFileSync(first);
  record(design(b, "v1"), dir, false);
  const second = journalFile(b, dir);
  assert.notEqual(first.toLowerCase(), second.toLowerCase());
  assert.deepEqual(fs.readFileSync(first), before);
  record(design(a, "v2"), dir, false);
  assert.deepEqual(fs.readdirSync(path.join(dir, "journal")).sort(), [path.basename(first), path.basename(second)].sort());
  for (const [job, expected] of [[a, ["v1", "v2"]], [b, ["v1"]]] as const) {
    const name = path.basename(journalFile(job, dir));
    const start = name.replace(/~[0-9a-f]{16}[.]jsonl$/, ""); // who writes
    assert.notEqual(start, name);
    if (job === "Test Room" || job === "_CON") assert.equal(start, job);
    else if (job.startsWith("棚")) assert.match(start, new RegExp(`^棚+ ${mark(job)}$`));
    else assert.equal(start, `${safeName(job)} ${mark(job)}`);
    assert.deepEqual(versions(job, base.item, dir).map((e) => e.version), expected);
    assert.ok(lines(dir, job).every((l) => JSON.parse(l).job === job));
    assert.ok(verify(job, dir).ok);
  }
});

test("E37: a plain name stays byte for byte and a new record and its lock fit on Windows", (t) => {
  const dir = temp();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  assert.match(path.basename(journalFile("Test Room 12-A", dir)), /^Test Room 12-A~[0-9a-f]{16}[.]jsonl$/);
  for (const job of ["con .x", "NUl.log", "COM1", "LPT²", "CONIN$", "Room .", "机".repeat(300), "A".repeat(300)]) {
    const name = path.basename(journalFile(job, dir));
    assert.doesNotMatch(name, /^(con|prn|aux|nul|conin\$|conout\$|(com|lpt)[\d¹²³]) *(\.|$)|[ .]\.jsonl$/i);
    assert.ok(Buffer.byteLength(name + ".new.lock." + crypto.randomUUID()) <= 255);
    assert.ok(Buffer.byteLength(name + ".4294967295.12345678.tmp") <= 255);
  }
});

// The old writer chained the physical lines, even when two jobs landed in the same file.
function oldRecord(dir: string, stem: string, ...entries: ReturnType<typeof design>[]) {
  const file = path.join(dir, "journal", stem + ".jsonl");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  let last = "";
  for (const e of entries) {
    last = JSON.stringify({ at: "2026-12-24T00:00:00.000Z", ...e, prev: sha(last) });
    fs.appendFileSync(file, last + "\n");
  }
  return file;
}

test("E22: a case variant written while waiting for the first lock is the same job", (t) => {
  const dir = temp(), open = fs.openSync;
  const who = /~[0-9a-f]{16}(?=[.]jsonl$)/.exec(journalFile("Room", dir))![0];
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  let waiting = true;
  t.mock.method(fs, "openSync", (...args: Parameters<typeof open>) => {
    if (waiting && String(args[0]).endsWith(".lock")) {
      waiting = false;
      oldRecord(dir, "Room" + who, design("Room", "v1")); // the same writer, by another program
    }
    return open(...args);
  });
  record(design("room", "v2"), dir, false);
  assert.equal(journalFile("room", dir), journalFile("Room", dir));
  assert.deepEqual(lines(dir, "Room").map((l) => JSON.parse(l).job), ["Room", "room"]);
  assert.deepEqual(history("Room", dir).map((e) => e.job), ["Room", "room"]);
});

test("E18: restore a backup under another name when a different job owns its old name", (t) => {
  const dir = temp(), old = path.join(dir, "old"), backup = path.join(dir, "backup");
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const job = "QA Café", other = "QA Caf_";
  oldRecord(old, other, design(job, "v1"));
  assert.ok(backupJob(job, old, backup).ok);
  record(design(other, "v4"), dir, false);
  const occupied = journalFile(other, dir), before = fs.readFileSync(occupied);
  const restored = path.join(dir, "journal", "Restored (1).jsonl");
  fs.copyFileSync(path.join(backup, "QA Caf_.jsonl"), restored, fs.constants.COPYFILE_EXCL);
  assert.deepEqual(history(job, dir).map(e => e.version), ["v1"]);
  record(design(job, "v2"), dir, false);
  assert.deepEqual(fs.readFileSync(restored), fs.readFileSync(path.join(backup, "QA Caf_.jsonl")));
  assert.deepEqual(fs.readFileSync(occupied), before);
  const second = oldRecord(dir, "Second", design(job, "v3"), design(job, "v4"));
  assert.ok(verify(job, dir).ok);
  fs.writeFileSync(second, fs.readFileSync(second, "utf8").replace("v3", "v5"));
  assert.equal(verify(job, dir).ok, false);
  assert.match(verify(job, dir).message, /Second.jsonl/);
  assert.ok(backupJob(job, dir, backup).ok);
  assert.deepEqual(fs.readdirSync(backup).sort(), ["QA Caf_.jsonl", "Restored (1).jsonl", "Second.jsonl", path.basename(journalFile(job, dir))].sort());
});

test("E22: a cut first line in a plain file is still reported when the save is retried", (t) => {
  const dir = temp(), job = "Test Room";
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = oldRecord(dir, job);
  fs.writeFileSync(file, '{"at":"2026-12');
  record(design(job, "v1"), dir, false);
  assert.equal(fs.readFileSync(file, "utf8"), '{"at":"2026-12');
  assert.deepEqual(readJournal(job, dir).bad.map((b) => b.line), [1]);
  assert.deepEqual(versions(job, base.item, dir).map((e) => e.version), ["v1"]);
});

test("E18: a long job keeps its old file even when a new job is named exactly like the file", (t) => {
  const dir = temp(), job = prefix + " East";
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = oldRecord(dir, prefix, design(job, "v1"));
  const before = fs.readFileSync(file);
  record(design(prefix, "v3"), dir, false);
  assert.deepEqual(fs.readFileSync(file), before);
  record(design(job, "v2"), dir, false);
  assert.deepEqual(fs.readFileSync(file), before);
  assert.deepEqual(versions(job, base.item, dir).map((e) => e.version), ["v1", "v2"]);
  assert.ok(verify(job, dir).ok);
});

test("E18, E23: an already mixed record stays as it was, and each job goes on in a file of its own", (t) => {
  const dir = temp(), a = "Bed 1/2", b = "Bed 1:2";
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = oldRecord(dir, "Bed 1_2", design(a, "v1"), design(b, "v3"));
  const before = fs.readFileSync(file);
  record(design(b, "v4"), dir, false);
  record(design(a, "v2"), dir, false);
  assert.deepEqual(fs.readFileSync(file), before);
  assert.deepEqual(history(a, dir).map((e) => e.version), ["v1", "v2"]);
  assert.deepEqual(history(b, dir).map((e) => e.version), ["v3", "v4"]);
  assert.notEqual(journalFile(a, dir), journalFile(b, dir));
  assert.ok(verify(b, dir).ok);
  record(design("Bed 1_2", "v5"), dir, false);
  assert.deepEqual(fs.readFileSync(file), before);
  assert.equal(fs.readdirSync(path.dirname(file)).length, 4);
});

test("E18, E37: back up both jobs, restore to an empty folder and go on beside each record", (t) => {
  const dir = temp(), backup = path.join(dir, "copy"), restored = path.join(dir, "restored");
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const a = prefix + " East", b = prefix + " West";
  oldRecord(dir, prefix, design(a, "v1"));
  const who = /~[0-9a-f]{16}(?=[.]jsonl$)/.exec(journalFile(b, dir))![0];
  const occupied = oldRecord(dir, `${b} ${mark(b)}${who}`, design("Other job", "v7"));
  const before = fs.readFileSync(occupied);
  record(design(b, "v2"), dir, false);
  assert.deepEqual(fs.readFileSync(occupied), before);
  assert.equal(path.basename(journalFile(b, dir)), `${b} ${mark(b, 32)}${who}.jsonl`);
  assert.ok(backupJob(b, dir, backup).ok);
  fs.unlinkSync(occupied); // The shorter spelling is now free. The job must still find its longer mark.
  assert.equal(path.basename(journalFile(b, dir)), `${b} ${mark(b, 32)}${who}.jsonl`);
  assert.deepEqual(backupAll(dir, backup), { copied: 2, files: 0, failed: [] });
  fs.cpSync(backup, path.join(restored, "journal"), { recursive: true });
  for (const [job, version] of [[a, "v1"], [b, "v2"]] as const) {
    assert.deepEqual(history(job, restored), history(job, dir));
    record(design(job, "v3"), restored, backup);
    assert.deepEqual(history(job, restored).map((e) => e.version), [version, "v3"]);
    assert.ok(verify(job, restored).ok);
    const file = journalFile(job, restored);
    assert.deepEqual(fs.readFileSync(path.join(backup, path.basename(file))), fs.readFileSync(file));
  }
  assert.equal(fs.readdirSync(path.join(restored, "journal")).length, 4);
  record(design(b, "v3"), dir, false);
  assert.equal(path.basename(journalFile(b, dir)), `${b} ${mark(b, 32)}${who}.jsonl`);
  assert.deepEqual(lines(dir, b).map((l) => JSON.parse(l).version), ["v2", "v3"]);
});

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
  const file = path.join(dir, "journal", base.job + ".jsonl");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const old = [1, 2].map((i) => JSON.stringify({ at: `2026-12-0${i}T00:00:00.000Z`, kind: "correction", job: base.job, item: base.item, version: "v1", by: "Dave", why: `old ${i}`, data: {} }));
  fs.writeFileSync(file, old.join("\n") + "\n");
  record(entry("new"), dir, false);
  assert.deepEqual(history(base.job, dir).map((x) => x.why), ["old 1", "old 2", "new"]);
  assert.equal(JSON.parse(lines(dir)[0]!).prev, sha(""));
  // The older Ivaldi went on in that same file: its chain starts at its first entry that has one, after the last that has none.
  const chained = JSON.stringify({ at: "2026-12-10T00:00:00.000Z", kind: "correction", job: base.job, item: base.item, version: "v1", by: "Dave", why: "chained", data: {}, prev: sha(old[1]!) });
  fs.appendFileSync(file, chained + "\n");
  assert.deepEqual(history(base.job, dir).map((x) => x.why), ["old 1", "old 2", "chained", "new"]);
  assert.equal(verify(base.job, dir).ok, true);
  fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace("old 2", "OLD 2"));
  assert.equal(verify(base.job, dir).line, 2, "the last one before the chain is held by it");
  fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace("OLD 2", "old 2"));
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
  const src = new URL("../src/journal.ts", import.meta.url).href;
  const code = `import { record } from ${JSON.stringify(src)}; for (let i = 0; i < 25; i++) record({ kind: "design", job: "Race", item: "Bed", version: "v1", by: "t", why: "race " + i, data: {} }, ${JSON.stringify(dir)}, false);`;
  await Promise.all([1, 2, 3, 4].map((n) => new Promise<void>((ok, no) => {
    const p = spawn(process.execPath, ["--input-type=module", "-e", code], { stdio: "inherit" });
    p.on("exit", (c) => (c === 0 ? ok() : no(new Error(`writer ${n} exited ${c}`))));
  })));
  const v = verify("Race", dir);
  assert.equal(v.ok, true, `chain broken at line ${v.line}`);
  assert.equal(readJournal("Race", dir).entries.length, 100);
});
