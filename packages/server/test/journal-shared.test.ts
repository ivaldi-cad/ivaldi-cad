// Step L2a: two computers that share the job records keep every entry, whichever file of a name the sync program keeps
// last, and after a restore. Every test has its own temp folders and its own home folders, never the real ones.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { backupAll, backupJob, history, journalFile, readJournal, record, recordDesign, recording, verify, versions } from "../src/journal.ts";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-shared-"));
after(() => fs.rmSync(root, { recursive: true, force: true }));
const JOB = "QA Room", temp = () => fs.mkdtempSync(path.join(root, "t-"));
const sha = (s: string) => crypto.createHash("sha256").update(s).digest("hex");
const records = (dir: string) => path.join(dir, "journal");
const names = (dir: string) => fs.readdirSync(dir).filter((n) => n.endsWith(".jsonl")).sort();
const whys = (dir: string) => history(JOB, dir).map((e) => e.why);

/** A computer: its own home folder, and its own data folder unless it is given one. */
interface Computer { home: string; dir: string }
const computer = (dir = temp()): Computer => ({ home: temp(), dir });
function on<T>(pc: Computer, fn: () => T): T {
  const was = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };
  Object.assign(process.env, { HOME: pc.home, USERPROFILE: pc.home });
  try { return fn(); } finally { for (const [k, v] of Object.entries(was)) if (v === undefined) delete process.env[k]; else process.env[k] = v; }
}
const add = (pc: Computer, why: string, version = "v1", backup: string | false = false, job = JOB) => on(pc, () =>
  record({ kind: "correction", job, item: "Shelf", version, by: "Test", why, data: {} }, pc.dir, backup));

/**
 * What a sync program does with two folders: a file that one side added or added to goes to the other. Of one that both
 * sides changed it keeps a single one, the last computer's, and the other is gone.
 */
function sync(one: string, last: string) {
  const at = [one, last].map(records), read = (dir: string, n: string) => fs.existsSync(path.join(dir, n)) ? fs.readFileSync(path.join(dir, n)) : Buffer.alloc(0);
  for (const dir of at) fs.mkdirSync(dir, { recursive: true });
  for (const n of new Set(at.flatMap(names))) {
    const [a, b] = at.map((dir) => read(dir, n)) as [Buffer, Buffer];
    const keep = a.length > b.length && a.subarray(0, b.length).equals(b) ? a : b;
    for (const dir of at) fs.writeFileSync(path.join(dir, n), keep);
  }
}
/** The record as Ivaldi wrote it before this step: one file for the job, one chain. */
function older(dir: string, ...entries: string[]): string {
  const file = path.join(records(dir), `${JOB}.jsonl`);
  fs.mkdirSync(records(dir), { recursive: true });
  let last = fs.existsSync(file) ? fs.readFileSync(file, "utf8").trim().split("\n").at(-1)! : "";
  for (const why of entries) {
    last = JSON.stringify({ at: `2026-12-20T00:00:0${why.length % 10}.000Z`, kind: "correction", job: JOB, item: "Shelf", version: "v1", by: "Test", why, data: {}, prev: sha(last) });
    fs.appendFileSync(file, last + "\n");
  }
  return file;
}
const sound = (dir: string) => { const r = readJournal(JOB, dir), v = verify(JOB, dir); assert.ok(v.ok, v.message); assert.ok(r.chain.ok, r.chain.message); assert.deepEqual(r.bad, []); };

/** Two computers with the same start, then one entry each while they are apart. */
function apart(backups: [string, string] | [false, false] = [false, false]): [Computer, Computer] {
  const a = computer(), b = computer();
  older(a.dir, "start");
  sync(a.dir, b.dir);
  add(a, "from A", "v1", backups[0]);
  add(b, "from B", "v1", backups[1]);
  return [a, b];
}

for (const kept of ["A", "B"]) test(`E22: two computers add one entry each while apart, the sync keeps ${kept}'s files last: the start once and both entries, in one order`, () => {
  const [a, b] = apart();
  const meet = () => kept === "A" ? sync(b.dir, a.dir) : sync(a.dir, b.dir);
  meet();
  for (const dir of [a.dir, b.dir]) { assert.deepEqual(whys(dir), ["start", "from A", "from B"]); sound(dir); }
  // Each goes on after it has seen the other.
  add(a, "A again"); add(b, "B again");
  meet();
  assert.deepEqual(whys(a.dir), ["start", "from A", "from B", "A again", "B again"]);
  assert.deepEqual(history(JOB, a.dir), history(JOB, b.dir));
  sound(a.dir);
});

test("E22: after a restore from either computer's own backup, both entries are there", () => {
  const backups: [string, string] = [temp(), temp()], [a, b] = apart(backups);
  sync(a.dir, b.dir);
  for (const [pc, backup] of [[a, backups[0]], [b, backups[1]]] as const) {
    assert.ok(on(pc, () => backupJob(JOB, pc.dir, backup)).ok);
    const fresh = computer();
    fs.cpSync(backup, records(fresh.dir), { recursive: true });
    assert.deepEqual(whys(fresh.dir), ["start", "from A", "from B"]);
    sound(fresh.dir);
    // The sync brings the other's file in again, under its own name: still once. And the backup goes on without a false alarm.
    sync(pc.dir, fresh.dir);
    add(fresh, "after the loss");
    assert.deepEqual(whys(fresh.dir), ["start", "from A", "from B", "after the loss"]);
    assert.deepEqual(on(fresh, () => backupAll(fresh.dir, backup)).failed, []);
    assert.deepEqual(on(fresh, () => backupAll(fresh.dir, backup)).failed, []);
    sound(fresh.dir);
  }
});

test("E22: two computers with one backup folder never write over each other's, and it holds both", () => {
  const backup = temp(), [a, b] = apart([backup, backup]);
  sync(a.dir, b.dir);
  add(b, "B later", "v1", backup); // A has not seen this one when it backs up next
  const kept = path.join(backup, path.basename(on(b, () => journalFile(JOB, b.dir)))), before = fs.readFileSync(kept);
  const r = on(a, () => recording(() => add(a, "A later", "v1", backup)));
  assert.ok(r.backup.ok, r.backup.message);
  assert.deepEqual(fs.readFileSync(kept), before, "B's own copy is as B wrote it");
  assert.ok(on(a, () => backupAll(a.dir, backup)).failed.length === 0);
  const fresh = computer();
  fs.cpSync(backup, records(fresh.dir), { recursive: true });
  assert.deepEqual(whys(fresh.dir), ["start", "from A", "from B", "B later", "A later"]);
  sound(fresh.dir);
});

test("E22: a data folder copied whole to a second computer, at the same place, is another writer", () => {
  const a = computer();
  add(a, "start"); add(a, "before the copy");
  const away = temp();
  fs.cpSync(a.dir, away, { recursive: true });
  add(a, "from A");
  const aFiles = temp();
  fs.cpSync(a.dir, aFiles, { recursive: true });
  // The second computer: the same place, the copied folder, a home of its own.
  fs.rmSync(a.dir, { recursive: true });
  fs.cpSync(away, a.dir, { recursive: true });
  const b = computer(a.dir);
  add(b, "from B");
  assert.notEqual(on(a, () => journalFile(JOB, a.dir)), on(b, () => journalFile(JOB, a.dir)));
  sync(aFiles, b.dir);
  assert.deepEqual(whys(b.dir).sort(), ["before the copy", "from A", "from B", "start"]);
  sound(b.dir);
  assert.ok(!(fs.readdirSync(b.dir, { recursive: true }) as string[]).some((n) => /writer/.test(n)), "who writes is not kept in the data folder");
});

test("E22: a new computer that takes over after a loss adds beside what the lost one wrote", () => {
  const a = computer(), backup = temp();
  add(a, "one", "v1", backup); add(a, "two", "v1", backup);
  const lost = path.basename(on(a, () => journalFile(JOB, a.dir))), was = fs.readFileSync(path.join(backup, lost));
  const b = computer();
  fs.cpSync(backup, records(b.dir), { recursive: true });
  const r = on(b, () => recording(() => add(b, "three", "v1", backup)));
  assert.ok(r.backup.ok, r.backup.message);
  assert.deepEqual(whys(b.dir), ["one", "two", "three"]);
  assert.deepEqual(fs.readFileSync(path.join(records(b.dir), lost)), was);
  assert.deepEqual(fs.readFileSync(path.join(backup, lost)), was);
  sound(b.dir);
});

test("E18: a record from before this step opens the same, keeps its bytes, and an older Ivaldi still finds every entry", () => {
  const a = computer(), file = older(a.dir, "one", "three", "two"); // the second and third were written with the clock put back
  const was = fs.readFileSync(file);
  assert.deepEqual(whys(a.dir), ["one", "three", "two"]);
  add(a, "new"); add(a, "newer");
  assert.deepEqual(whys(a.dir), ["one", "three", "two", "new", "newer"]);
  assert.deepEqual(fs.readFileSync(file), was);
  sound(a.dir);
  // The older Ivaldi reads each .jsonl file of the folder that names the job, and adds to the first name in letter order.
  assert.equal(names(records(a.dir))[0], `${JOB}.jsonl`);
  const read = names(records(a.dir)).flatMap((n) => fs.readFileSync(path.join(records(a.dir), n), "utf8").trim().split("\n")).map((l) => JSON.parse(l) as { job: string; why: string });
  assert.deepEqual(read.filter((e) => e.job === JOB).map((e) => e.why), ["one", "three", "two", "new", "newer"]);
  older(a.dir, "by the older one");
  assert.ok(whys(a.dir).includes("by the older one"));
  sound(a.dir);
});

test("E22: a sync program's conflict copy of a file: no entry twice, none lost, and nobody adds to it", () => {
  const a = computer();
  add(a, "one"); add(a, "two");
  const own = on(a, () => journalFile(JOB, a.dir)), whole = fs.readFileSync(own, "utf8"), stem = own.slice(0, -".jsonl".length);
  // The sync put the shorter file back under the real name, and what was longer beside it.
  const copies = [" (1)", "-PC2", " (PC2's conflicted copy 2026-12-25)"].map((n) => `${stem}${n}.jsonl`);
  for (const c of copies) fs.writeFileSync(c, whole);
  fs.writeFileSync(own, whole.split("\n")[0] + "\n");
  assert.deepEqual(whys(a.dir), ["one", "two"]);
  add(a, "three");
  assert.deepEqual(whys(a.dir), ["one", "two", "three"]);
  for (const c of copies) assert.equal(fs.readFileSync(c, "utf8"), whole);
  sound(a.dir);
});

test("E22: the newest is the last one written by one who saw the rest, also with a clock that is behind", (t) => {
  const a = computer(), b = computer();
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-25T12:00:00Z") });
  add(a, "A makes v2", "v2");
  sync(a.dir, b.dir);
  t.mock.timers.setTime(Date.parse("2026-12-25T09:00:00Z")); // B's clock is three hours behind
  add(b, "B makes v3 from it", "v3"); add(b, "B makes v4", "v4");
  sync(b.dir, a.dir);
  for (const dir of [a.dir, b.dir]) assert.deepEqual(whys(dir), ["A makes v2", "B makes v3 from it", "B makes v4"]);
  assert.equal(history(JOB, a.dir)[1]!.at, "2026-12-25T09:00:00.000Z", "the time is what the clock said");
  add(a, "A makes v5", "v5");
  assert.equal(history(JOB, a.dir).at(-1)!.version, "v5");
  sound(a.dir);
});

const table = (version: string, L: number) => ({ schema: "gerarden-cad/design@1", customer: "QA", job: "Room", item: "Coffee", version, qty: 1, template: "table.leg@1", params: { kind: "coffee", L, H: 19 }, overrides: [] });

test("E23: a version taken on the other computer is taken here, and two designs of one version are both shown with the warning", () => {
  const a = computer(), b = computer(), who = (by: string) => ({ by, why: "test" });
  on(a, () => recordDesign(table("v1", 48), who("Red"), a.dir));
  sync(a.dir, b.dir);
  on(a, () => recordDesign(table("v2", 50), who("Red"), a.dir));
  on(b, () => recordDesign(table("v2", 52), who("Blue"), b.dir));
  sync(b.dir, a.dir);
  for (const pc of [a, b]) {
    assert.deepEqual(versions(JOB, "Coffee", pc.dir).map((e) => `${e.version} ${e.by}`), ["v1 Red", "v2 Red", "v2 Blue"]);
    assert.match(readJournal(JOB, pc.dir).chain.message, /Coffee v2 has different designs[.] Both are listed/);
    assert.throws(() => on(pc, () => recordDesign(table("v2", 54), who("Green"), pc.dir)), /already in the job record/);
  }
});

test("E22: a damaged file is named, each one that is, and the others are still read", () => {
  const [a, b] = apart();
  sync(b.dir, a.dir);
  add(a, "A again"); add(b, "B again");
  sync(b.dir, a.dir);
  const files = [a, b].map((pc) => path.join(records(a.dir), path.basename(on(pc, () => journalFile(JOB, pc.dir)))));
  for (const f of files) fs.writeFileSync(f, fs.readFileSync(f, "utf8").replace("from", "FROM"));
  for (const said of [verify(JOB, a.dir), readJournal(JOB, a.dir).chain]) {
    assert.equal(said.ok, false);
    for (const f of files) assert.ok(said.message.includes(path.basename(f)), said.message);
  }
  assert.deepEqual(whys(a.dir), ["start", "FROM A", "FROM B", "A again", "B again"]);
});

test("E22: a program stopped halfway through its first or last line: the line is named, and the next entry stands on its own", () => {
  const a = computer();
  older(a.dir, "start");
  add(a, "one");
  const own = on(a, () => journalFile(JOB, a.dir));
  fs.appendFileSync(own, '{"at":"2026-12');
  add(a, "two");
  assert.deepEqual(whys(a.dir), ["start", "one", "two"]);
  assert.deepEqual(readJournal(JOB, a.dir).bad.map((x) => x.line), [2]);
  // Cut in its very first line, the file names no job inside.
  fs.writeFileSync(own, '{"at":"2026-12');
  assert.equal(readJournal(JOB, a.dir).bad.length, 1);
  add(a, "three");
  assert.equal(on(a, () => journalFile(JOB, a.dir)), own);
  assert.deepEqual(whys(a.dir), ["start", "three"]);
  assert.equal(readJournal(JOB, a.dir).bad.length, 1);
});

test("E22: programs of two people that write in one folder at the same moment lose nothing", { timeout: 60000 }, async () => {
  const dir = temp(), src = new URL("../src/journal.ts", import.meta.url).href;
  const code = `import { record } from ${JSON.stringify(src)}; for (let i = 0; i < 10; i++) record({ kind: "correction", job: ${JSON.stringify(JOB)}, item: "Shelf", version: "v1", by: "t", why: process.argv[1] + i, data: {} }, ${JSON.stringify(dir)}, false);`;
  const homes = [temp(), temp()];
  await Promise.all(["a", "b", "c", "d"].map((n, i) => new Promise<void>((ok, no) => {
    spawn(process.execPath, ["--input-type=module", "-e", code, n], { stdio: "inherit", env: { ...process.env, HOME: homes[i % 2], USERPROFILE: homes[i % 2] } })
      .on("exit", (c) => (c === 0 ? ok() : no(new Error(`${n} exited ${c}`))));
  })));
  assert.equal(new Set(whys(dir)).size, 40);
  assert.equal(history(JOB, dir).length, 40);
  assert.equal(names(records(dir)).length, 2, "a file for each person, not for each program");
  assert.deepEqual(fs.readdirSync(records(dir)).filter((n) => n.includes(".lock")), []);
  sound(dir);
});

test("E22: a home folder that takes no file does not stop a save", () => {
  const dir = temp(), home = path.join(temp(), "a file"), src = new URL("../src/journal.ts", import.meta.url).href;
  fs.writeFileSync(home, "x");
  const code = `import { record } from ${JSON.stringify(src)}; record({ kind: "correction", job: ${JSON.stringify(JOB)}, item: "Shelf", version: "v1", by: "t", why: "kept", data: {} }, ${JSON.stringify(dir)}, false);`;
  for (let i = 0; i < 2; i++) {
    const r = spawnSync(process.execPath, ["--input-type=module", "-e", code], { encoding: "utf8", env: { ...process.env, HOME: home, USERPROFILE: home } });
    assert.equal(r.status, 0, r.stderr);
  }
  assert.deepEqual(whys(dir), ["kept", "kept"]);
  sound(dir);
});

test("E18: a record folder that is read only or gone: the save says so, and what was there stays", (t) => {
  const a = computer();
  add(a, "one");
  const before = fs.readFileSync(on(a, () => journalFile(JOB, a.dir)));
  const said = t.mock.method(fs, "openSync", () => { throw Object.assign(new Error("EACCES: permission denied"), { code: "EACCES" }); });
  assert.throws(() => add(a, "two"), /permission denied/);
  said.mock.restore();
  assert.deepEqual(fs.readFileSync(on(a, () => journalFile(JOB, a.dir))), before);
  assert.deepEqual(whys(a.dir), ["one"]);
  fs.rmSync(a.dir, { recursive: true });
  fs.writeFileSync(a.dir, "x"); // the drive is away: nothing can be made there
  assert.throws(() => add(a, "two"), /EEXIST|ENOTDIR|ENOENT/);
  assert.deepEqual(whys(a.dir), []);
});
