// Step L2c: the job records on Windows, where a file another program has open cannot be read, added to or renamed over.
// In the first part a real second program holds the files on Windows. Elsewhere no program can do that to another, so there
// the test itself gives the answers Windows gives. In the second part the test gives them on every computer. Every test has its own temp folders and its own home folders, never the real ones.
import { after, test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import crypto from "node:crypto";
import type { AddressInfo } from "node:net";
import { SCHEMA } from "@gerarden-cad/core";
import { backupAll, backupJob, history, journalFile, oneAtATime, readJournal, record, recording, verify } from "../src/journal.ts";
import { addFolder } from "../src/library.ts";

const WINDOWS = process.platform === "win32";
const root = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-windows-"));
const running = new Set<ChildProcess>();
after(async () => {
  await Promise.all([...running].map((p) => new Promise((ok) => { p.on("exit", ok); p.kill(); })));
  fs.rmSync(root, { recursive: true, force: true, maxRetries: 20 });
});
const JOB = "QA Room", SRC = new URL("../src/journal.ts", import.meta.url).href;
const temp = () => fs.mkdtempSync(path.join(root, "t-"));
const wait = (ms: number) => { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); };

interface Computer { home: string; dir: string }
const computer = (dir = temp()): Computer => ({ home: temp(), dir });
function on<T>(pc: Computer, fn: () => T): T {
  const was = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };
  Object.assign(process.env, { HOME: pc.home, USERPROFILE: pc.home });
  try { return fn(); } finally { for (const [k, v] of Object.entries(was)) if (v === undefined) delete process.env[k]; else process.env[k] = v; }
}
const add = (pc: Computer, why: string, backup: string | false = false, job = JOB) => on(pc, () =>
  record({ kind: "correction", job, item: "Shelf", version: "v1", by: "Test", why, data: {} }, pc.dir, backup));
const whys = (pc: Computer, job = JOB) => on(pc, () => history(job, pc.dir)).map((e) => e.why);
const own = (pc: Computer, job = JOB) => on(pc, () => journalFile(job, pc.dir));
const records = (pc: Computer) => path.join(pc.dir, "journal");
const sound = (pc: Computer, job = JOB) => on(pc, () => { const r = readJournal(job, pc.dir), v = verify(job, pc.dir); assert.ok(v.ok, v.message); assert.deepEqual(r.bad, []); });
/** Said to a person: what is wrong and what to do, with the system's own words after it. */
const PLAIN = /could not be (written|read)(, so nothing was added)?: .*(another program|not let you).*Try again/;
/** The same for an entry that did not go in: that is said too. */
const NOT_IN = /could not be (written|read), so nothing was added: .*(another program|not let you).*Try again/;

type Call = (...a: unknown[]) => unknown;
const no = (code: string, at: unknown): never => { throw Object.assign(new Error(`${code}: put in by the test, '${String(at)}'`), { code }); };
/** Where no program can hold a file for another: the files held now, and the calls Windows refuses on them, with its answers. */
const held = new Set<{ file: string; alone: boolean; until: number }>();
if (!WINDOWS) for (const [name, code] of [["readFileSync", "EBUSY"], ["openSync", "EBUSY"], ["writeFileSync", "EBUSY"], ["appendFileSync", "EBUSY"], ["unlinkSync", "EBUSY"], ["rmSync", "EPERM"], ["renameSync", "EPERM"]] as const) {
  const real = fs[name] as Call;
  (fs as unknown as Record<string, Call>)[name] = (...a) => {
    if (name === "openSync" && a[1] === "wx") return real(...a); // it is there, and that is what Windows says too
    const reads = name === "readFileSync" || (name === "openSync" && (a[1] ?? "r") === "r");
    for (const h of held) if ((h.alone || !reads) && performance.now() < h.until && (String(a[0]) === h.file || (name === "renameSync" && String(a[1]) === h.file))) no(code, a[0]);
    return real(...a);
  };
}

/**
 * Another program that has a file open, as a sync program or a virus scanner has: from now until free(), or for ms.
 * alone: nobody else may even read it. Else others may read it, not write, rename or delete it.
 */
function hold(t: TestContext, file: string, { alone = false, ms = 0 } = {}): { free: () => void } {
  if (!WINDOWS) {
    const h = { file, alone, until: ms ? performance.now() + ms : Infinity }, free = () => { held.delete(h); };
    held.add(h);
    t.after(free);
    return { free };
  }
  const said = path.join(temp(), "held"), done = path.join(path.dirname(said), "free"), q = (s: string) => `'${s.replaceAll("'", "''")}'`;
  const p = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
    `$f = [IO.File]::Open(${q(file)}, 'Open', 'Read', '${alone ? "None" : "Read"}'); [IO.File]::WriteAllText(${q(said)}, 'x'); ` +
    (ms ? `Start-Sleep -Milliseconds ${ms}` : `while (-not [IO.File]::Exists(${q(done)})) { Start-Sleep -Milliseconds 10 }`) + `; $f.Close(); [IO.File]::WriteAllText(${q(said + ".over")}, 'x')`], { stdio: "inherit", windowsHide: true });
  running.add(p);
  p.on("exit", () => running.delete(p));
  const until = (f: string) => { const t0 = performance.now(); while (!fs.existsSync(f)) { assert.ok(performance.now() - t0 < 30000, "the other program did not start"); wait(5); } };
  until(said);
  return { free: () => { fs.writeFileSync(done, ""); until(said + ".over"); } };
}
/** Runs then() right after the first call of a file command on a file that fits: the moment a scanner looks at what was just written. */
function justAfter(t: TestContext, name: "appendFileSync" | "writeFileSync", fits: (file: string) => boolean, then: (file: string) => void) {
  const real = fs[name] as (...a: unknown[]) => void;
  let once = false;
  const m = t.mock.method(fs, name, ((...a: unknown[]) => { real(...a); if (!once && fits(String(a[0]))) { once = true; then(String(a[0])); } }) as never);
  return () => { m.mock.restore(); assert.ok(once, "the moment never came"); };
}

for (const alone of [true, false]) {
  const how = alone ? "that lets nobody read it" : "that lets others read it";
  test(`E22: the record is held for a moment by another program ${how}: the entry waits and is kept once`, (t) => {
    const a = computer();
    add(a, "one");
    hold(t, own(a), { alone, ms: 400 });
    add(a, "two");
    assert.deepEqual(whys(a), ["one", "two"]);
    assert.equal(fs.readdirSync(records(a)).length, 1);
    sound(a);
  });

  test(`E22: the record stays held by another program ${how}: the save says so in plain words, and works when tried again`, (t) => {
    const a = computer();
    add(a, "one");
    const file = own(a), before = fs.readFileSync(file), other = hold(t, file, { alone });
    assert.throws(() => add(a, "two"), NOT_IN);
    other.free();
    assert.deepEqual(fs.readFileSync(file), before);
    add(a, "two");
    assert.deepEqual(whys(a), ["one", "two"]);
    assert.equal(fs.readdirSync(records(a)).length, 1);
    sound(a);
  });
}

test("E22: a record that just came in for another job, and is held, is waited for; one that stays held is said in plain words", (t) => {
  const a = computer(), b = computer();
  add(a, "one"); add(b, "theirs", false, "Other Job");
  const theirs = path.join(records(a), path.basename(own(b, "Other Job")));
  fs.copyFileSync(own(b, "Other Job"), theirs);
  const other = hold(t, theirs, { alone: true });
  assert.throws(() => add(a, "two"), NOT_IN);
  assert.throws(() => whys(a), PLAIN);
  other.free();
  add(a, "two");
  assert.deepEqual(whys(a), ["one", "two"]);
  assert.deepEqual(whys(a, "Other Job"), ["theirs"]);
});

test("E22: an entry that is in is never said not to be, when a scanner takes the record before the backup is made", (t) => {
  const a = computer(), backup = temp(), warned = t.mock.method(console, "warn", () => {});
  let other: { free: () => void } | undefined;
  const came = justAfter(t, "appendFileSync", () => true, (f) => { other = hold(t, f, { alone: true }); });
  add(a, "one", backup);
  came();
  assert.match(String(warned.mock.calls[0]?.arguments[0]), /The entry is kept on this PC, but the Drive backup missed/);
  other!.free();
  assert.deepEqual(whys(a), ["one"]);
  assert.ok(on(a, () => backupJob(JOB, a.dir, backup)).ok);
  assert.deepEqual(fs.readdirSync(backup), [path.basename(own(a))]);
});

test("E22: an entry that is in is never said not to be, when the lock is held as it is let go, and the next save goes ahead", (t) => {
  const a = computer();
  let other: { free: () => void } | undefined;
  const came = justAfter(t, "appendFileSync", () => true, () => {
    const lock = fs.readdirSync(records(a)).find((n) => n.endsWith(".lock"))!;
    other = hold(t, path.join(records(a), lock), { alone: true });
  });
  add(a, "one");
  came();
  other!.free();
  const t0 = performance.now();
  add(a, "two");
  assert.ok(performance.now() - t0 < 5000, "it waited for its own lock");
  assert.deepEqual(whys(a), ["one", "two"]);
  assert.deepEqual(fs.readdirSync(records(a)), [path.basename(own(a))]);
});

test("E22: the backup copy is held: for a moment it is waited for, else it says so, and the next backup is whole", (t) => {
  const a = computer(), backup = temp();
  add(a, "one", backup);
  const copy = path.join(backup, path.basename(own(a)));
  hold(t, copy, { ms: 400 });
  const made = on(a, () => recording(() => add(a, "two", backup)));
  assert.ok(made.backup.ok, made.backup.message);
  const other = hold(t, copy), missed = on(a, () => recording(() => add(a, "three", backup)));
  assert.equal(missed.backup.ok, false);
  assert.match(missed.backup.message, /another program/);
  other.free();
  assert.deepEqual(fs.readdirSync(backup), [path.basename(copy)], "nothing half done is left");
  assert.ok(on(a, () => backupJob(JOB, a.dir, backup)).ok);
  assert.deepEqual(fs.readFileSync(copy), fs.readFileSync(own(a)));
});

test("E22: the new backup copy is held before it has its name: the entry is kept, and the miss is in the answer", (t) => {
  const a = computer(), backup = temp();
  let other: { free: () => void } | undefined;
  const came = justAfter(t, "writeFileSync", (f) => f.startsWith(backup), (f) => { other = hold(t, f); });
  const made = on(a, () => recording(() => add(a, "one", backup)));
  came();
  assert.equal(made.backup.ok, false);
  assert.match(made.backup.message, /another program/);
  other!.free();
  assert.deepEqual(whys(a), ["one"]);
  assert.ok(on(a, () => backupJob(JOB, a.dir, backup)).ok);
});

test("E22: this computer's own notes are held for a moment: it goes on in the same file, as the same writer", (t) => {
  const a = computer();
  add(a, "one");
  const last = path.join(a.home, ".ivaldi", "last"), [note] = fs.readdirSync(last), file = own(a);
  hold(t, path.join(last, note!), { alone: true, ms: 400 });
  add(a, "two");
  assert.equal(own(a), file);
  assert.deepEqual(whys(a), ["one", "two"]);
  assert.equal(fs.readdirSync(records(a)).length, 1);
  sound(a);
});

test("E22: the folder goes away as the entry is written: it is never said to be kept", (t) => {
  const a = computer();
  add(a, "one");
  const m = t.mock.method(fs, "appendFileSync", () => { throw Object.assign(new Error("ENOENT: put in by the test"), { code: "ENOENT" }); });
  assert.throws(() => add(a, "two"), /could not be written, so nothing was added: it is not there[.] Try again/);
  m.mock.restore();
  add(a, "two");
  assert.deepEqual(whys(a), ["one", "two"]);
});

/** A program that adds 50 entries to one job, and says which ones it was told are kept. */
const FIFTY = `import { record } from ${JSON.stringify(SRC)}; const [dir, backup, who, job] = process.argv.slice(1), kept = [];
for (let i = 0; i < 50; i++) { try { record({ kind: "correction", job, item: "Shelf", version: "v1", by: "t", why: who + i, data: {} }, dir, backup); kept.push(who + i); } catch (e) { console.error(e.message); } }
process.stdout.write(JSON.stringify(kept));`;
/** A program that keeps opening every file of two folders, as a scanner does, until it is stopped. */
const SCANNER = `import fs from "node:fs"; import path from "node:path"; process.stdout.write("ready");
for (;;) for (const dir of process.argv.slice(1)) for (const n of fs.readdirSync(dir)) { try { fs.readFileSync(path.join(dir, n)); } catch {} }`;
const node = (code: string, home: string, ...args: string[]) => {
  const p = spawn(process.execPath, ["--input-type=module", "-e", code, ...args], { stdio: ["ignore", "pipe", "inherit"], windowsHide: true, env: { ...process.env, HOME: home, USERPROFILE: home } });
  running.add(p);
  let out = "", first = () => {};
  const ready = new Promise<void>((ok) => { first = ok; });
  p.stdout!.on("data", (d) => { out += d; first(); });
  return { p, ready, done: new Promise<string>((ok) => p.on("close", () => { running.delete(p); ok(out); })) };
};
for (const people of [1, 2]) {
  test(`E22: two programs of ${people === 1 ? "one person" : "two people"} add 50 entries each to one job while a third reads every file: all 100 are kept and backed up`, { timeout: 120000 }, async () => {
    const a = computer(), backup = temp(), homes = [a.home, people === 1 ? a.home : temp()];
    fs.mkdirSync(records(a));
    const scanner = node(SCANNER, temp(), records(a), backup);
    await scanner.ready;
    // One spells the job with other capitals: it is the same job.
    const said = await Promise.all(["a", "b"].map((who, i) => node(FIFTY, homes[i]!, a.dir, backup, who, i ? JOB.toUpperCase() : JOB).done));
    scanner.p.kill();
    await scanner.done;
    const all = ["a", "b"].flatMap((who) => Array.from({ length: 50 }, (_, i) => who + i)).sort();
    assert.deepEqual(said.flatMap((s) => JSON.parse(s) as string[]).sort(), all, "each was told it is kept");
    assert.deepEqual(whys(a).sort(), all);
    assert.equal(fs.readdirSync(records(a)).length, people, "a file for each person and no lock left");
    sound(a);
    const fresh = computer();
    fs.cpSync(backup, records(fresh), { recursive: true });
    assert.deepEqual(whys(fresh).sort(), all);
  });
}

test("E22: names that differ only in capitals are one job, whoever writes and whatever the letters", () => {
  const a = computer(), b = computer(a.dir), backup = temp();
  for (const [one, two] of [["QA Room", "qa ROOM"], ["\u00c9t\u00e9 Room", "\u00c9T\u00c9 room"]] as const) {
    add(a, "one", backup, one); add(b, "two", backup, two); add(a, "three", backup, two); add(b, "four", backup, one);
    for (const job of [one, two]) { assert.deepEqual(whys(a, job), ["one", "two", "three", "four"]); sound(a, job); }
  }
  assert.equal(fs.readdirSync(records(a)).length, 4, "a file for each person and job");
  const fresh = computer();
  fs.cpSync(backup, records(fresh), { recursive: true });
  assert.deepEqual(whys(fresh), ["one", "two", "three", "four"]);
});

test("E22: a job name that ends in a dot or a space, or is a word Windows keeps for itself, is a job like another", () => {
  const a = computer(), backup = temp();
  const jobs = ["Room", "Room.", "Room ", "Room...", "CON", "con.", "NUL", "nul ", "AUX", "PRN", "COM1", "LPT9", "CON.jsonl", "NUL.txt", "COM\u00b9", "CONIN$", "A:B", "Room?"];
  for (const [i, job] of jobs.entries()) add(a, `for ${i}`, backup, job);
  for (const [i, job] of jobs.entries()) add(a, `again ${i}`, backup, job);
  const fresh = computer();
  fs.cpSync(backup, records(fresh), { recursive: true });
  for (const pc of [a, fresh]) {
    assert.equal(fs.readdirSync(records(pc)).length, jobs.length);
    for (const [i, job] of jobs.entries()) { assert.deepEqual(whys(pc, job), [`for ${i}`, `again ${i}`]); sound(pc, job); }
  }
  assert.deepEqual(on(a, () => backupAll(a.dir, backup)), { copied: jobs.length, files: 0, failed: [] });
});

test("E22: folders longer than Windows' old limit of 260 letters: kept, backed up and read, by one writer", () => {
  const long = (at: string) => path.join(at, ...Array.from({ length: 6 }, (_, i) => `${i} ${"a long folder name ".repeat(3)}end`));
  const a = computer(long(temp())), backup = long(temp()), job = "A long job name ".repeat(12).trim();
  assert.ok(a.dir.length > 300);
  for (const j of [JOB, job]) {
    add(a, "one", backup, j); add(a, "two", backup, j);
    assert.deepEqual(whys(a, j), ["one", "two"]);
    sound(a, j);
  }
  assert.equal(fs.readdirSync(records(a)).length, 2);
  assert.deepEqual(fs.readdirSync(backup).sort(), fs.readdirSync(records(a)).sort());
});

test("E18: a data folder this computer does not let you write in: plain words, nothing changed, and it works again after", (t) => {
  const a = computer();
  add(a, "one");
  const before = fs.readFileSync(own(a));
  // Windows takes the read only mark of a folder for nothing. What counts is who may write in it.
  let open = () => {};
  if (WINDOWS) {
    execFileSync("icacls", [records(a), "/deny", "*S-1-1-0:(OI)(CI)(WD,AD)"], { stdio: "ignore", windowsHide: true });
    open = () => { execFileSync("icacls", [records(a), "/remove:d", "*S-1-1-0"], { stdio: "ignore", windowsHide: true }); };
  } else {
    const m = t.mock.method(fs, "openSync", () => { throw Object.assign(new Error("EACCES: put in by the test"), { code: "EACCES" }); });
    open = () => m.mock.restore();
  }
  try {
    assert.throws(() => add(a, "two"), NOT_IN);
    assert.throws(() => on(a, () => oneAtATime(JOB, () => assert.fail("the work was begun"), a.dir)), PLAIN);
    assert.throws(() => on(a, () => addFolder(temp(), a.dir)), /not let you/);
    assert.deepEqual(whys(a), ["one"]);
  } finally { open(); }
  assert.deepEqual(fs.readFileSync(own(a)), before);
  add(a, "two");
  assert.deepEqual(whys(a), ["one", "two"]);
  sound(a);
});

test("E18: a record marked read only: plain words, and the entry can be tried again", (t) => {
  const a = computer();
  add(a, "one");
  const file = own(a);
  fs.chmodSync(file, 0o444);
  // The one who may do anything on Linux (root) writes in it all the same, so there the test gives the answer.
  const m = WINDOWS ? undefined : t.mock.method(fs, "appendFileSync", () => { throw Object.assign(new Error("EACCES: put in by the test"), { code: "EACCES" }); });
  assert.throws(() => add(a, "two"), NOT_IN);
  m?.mock.restore();
  fs.chmodSync(file, 0o666);
  add(a, "two");
  assert.deepEqual(whys(a), ["one", "two"]);
  assert.equal(fs.readdirSync(records(a)).length, 1);
});

test("E18: an older copy put back with its old time is seen at once, by a program that is running, also among a hundred records", async () => {
  for (const others of [0, 120]) {
    const a = computer(), kept = path.join(temp(), "older"), backup = temp();
    for (let i = 0; i < others; i++) { fs.mkdirSync(records(a), { recursive: true }); fs.writeFileSync(path.join(records(a), `Other ${i}.jsonl`), JSON.stringify({ job: `Other ${i}` }) + "\n"); }
    add(a, "one", backup);
    const file = own(a);
    fs.cpSync(file, kept, { preserveTimestamps: true });
    const time = fs.statSync(kept).mtimeMs;
    add(a, "two", backup);
    assert.deepEqual(whys(a), ["one", "two"]);
    fs.cpSync(kept, file, { preserveTimestamps: true });
    assert.ok(Math.abs(fs.statSync(file).mtimeMs - time) < 2, "it has its old time");
    assert.deepEqual(whys(a), ["one"]);
    const made = on(a, () => recording(() => add(a, "three", backup)));
    assert.ok(made.backup.ok, made.backup.message);
    assert.deepEqual(whys(a), ["one", "three"]);
    // What was taken away by the older copy is still in the backup, and comes back from there.
    const fresh = computer();
    fs.cpSync(backup, records(fresh), { recursive: true });
    assert.deepEqual(whys(fresh), ["one", "two", "three"]);
    sound(fresh);
  }
});

// ---- from here on the test itself refuses the calls, on every computer: each one, with each of Windows' answers and a full disk

const HELD = ["EPERM", "EACCES", "EBUSY"];
const WRITES = ["writeFileSync", "appendFileSync", "openSync", "writeSync", "mkdirSync", "renameSync"];
const CALLS = [...WRITES, "readFileSync", "closeSync", "readdirSync", "lstatSync", "unlinkSync", "rmSync"] as ("openSync" | "closeSync")[];
type Fault = "before" | "after" | undefined;
/** While fn runs, bad says of each call on a file whether it fails: before it did anything, or after it did all of it. Gives how many there were. */
function refuse(t: TestContext, code: string, bad: (n: number, name: string, a: unknown[]) => Fault, fn: () => void): number {
  let n = 0, deep = false;
  const mocks = CALLS.map((name) => {
    const real = fs[name] as Call;
    return t.mock.method(fs, name, ((...a: unknown[]) => {
      if (deep) return real(...a); // Node's own, inside another
      const what = bad(n++, name, a);
      if (what === "before" && name !== "closeSync") no(code, a[0]); // a close that fails has let go of the file all the same
      deep = true;
      let out: unknown;
      try { out = real(...a); } finally { deep = false; }
      return what ? no(code, a[0]) : out;
    }) as never);
  });
  try { fn(); } finally { for (const m of mocks) m.mock.restore(); }
  return n;
}
/** No wait takes any time, and each is counted. */
function quick(t: TestContext) {
  const m = t.mock.method(Atomics, "wait", (() => "timed-out") as never);
  return { count: () => m.mock.callCount(), stop: () => m.mock.restore() };
}
const isRecord = (at: unknown) => String(at).endsWith(".jsonl");
const lockOf = (pc: Computer) => (fs.existsSync(records(pc)) ? fs.readdirSync(records(pc)) : []).filter((n) => n.includes(".lock")).map((n) => path.join(records(pc), n));
const jsonl = (pc: Computer) => fs.readdirSync(records(pc)).filter(isRecord);
/** Another program starts: it reads the number of who writes again. */
const restart = () => { own(computer()); };
/** The words of a failed save, checked against what is in the record. Gives whether the entry is in. */
function trueWords(a: Computer, e: unknown, why: string): boolean {
  const { message } = e as Error, isIn = whys(a).includes(why);
  assert.match(message, /^"[^"]+" could not be .*(gain in a moment|save again)[.] [(]/);
  if (/may or may not/.test(message)) return isIn;
  assert.match(message, /nothing was added|the entry is not kept/);
  assert.equal(isIn, false, `it is in, and it said: ${message}`);
  return false;
}

for (const code of [...HELD, "ENOSPC"]) for (const how of ["once", "once, after it was done", "from then on"]) {
  test(`E22: each call on a file that a save makes fails in turn, ${how}, with ${code}: what the save says is what is in the record`, (t) => {
    const waits = quick(t);
    for (const first of [true, false]) for (let at = 0; ; at++) {
      const a = computer(), backup = temp(), was = first ? [] : ["one"], from = waits.count();
      if (!first) add(a, "one", backup);
      restart();
      let kept = false, failed: unknown, saved: { backup: { ok: boolean; message: string } } | undefined, which = "";
      const all = refuse(t, code, (n, name, x) => {
        // A full disk stops only what writes. An open that fails has made no file.
        if ((how === "from then on" ? n < at : n !== at) || (code === "ENOSPC" && !WRITES.includes(name)) || (name === "openSync" && how.includes("after"))) return undefined;
        which ||= `${name} ${String(x[0])}`;
        return how.includes("after") ? "after" : "before";
      }, () => { try { saved = on(a, () => recording(() => add(a, "two", backup))); kept = true; } catch (e) { failed = e; } });
      if (all <= at) { assert.ok(at > 20, `only ${at} calls were tried`); break; }
      const told = `call ${at} of ${all}, ${which}: ${kept ? saved!.backup.message : (failed as Error).message}`;
      assert.ok(waits.count() - from <= 200, `${waits.count() - from} waits in one save, ${told}`);
      if (kept) assert.deepEqual(whys(a), [...was, "two"], told); else kept = trueWords(a, failed, "two");
      if (how === "once" && code !== "ENOSPC") {
        assert.ok(kept, `one short hold failed the save, ${told}`);
        assert.ok(saved!.backup.ok, told);
        assert.deepEqual(fs.readdirSync(records(a)), jsonl(a), `nothing else is left, ${told}`);
        assert.equal(jsonl(a).length, 1, told);
      }
      // A lock with nothing in it, that could not be taken away either, may be anyone's: it is waited for until it is 10 seconds old.
      for (const f of lockOf(a)) if (!fs.statSync(f).size) fs.utimesSync(f, 0, 0);
      const t0 = performance.now();
      add(a, "three", backup);
      assert.ok(performance.now() - t0 < 5000, `the next save waited, ${told}`);
      assert.deepEqual(whys(a), [...was, ...(kept ? ["two"] : []), "three"], told);
      assert.ok(jsonl(a).length <= 3, told); // CAD: the record, the passing writer's, and one after a note that names no line
      assert.ok(on(a, () => verify(JOB, a.dir)).ok, told);
      const fresh = computer();
      assert.deepEqual(on(a, () => backupAll(a.dir, backup)).failed, [], told);
      fs.cpSync(backup, records(fresh), { recursive: true });
      assert.deepEqual(whys(fresh), whys(a), told);
    }
  });
}

/** The add puts only a part of its text in the file, or all of it, and then gives an error: times times. */
function cutAdd(t: TestContext, code: string, part: (text: string) => string, times = 1) {
  const real = fs.appendFileSync as Call;
  const m = t.mock.method(fs, "appendFileSync", ((file: string, text: string, o: unknown) => { if (times-- <= 0) return real(file, text, o); real(file, part(text), o); return no(code, file); }) as never);
  return () => m.mock.restore();
}
const PARTS: [string, (text: string) => string, bad: number][] = [
  ["half of it", (s) => s.slice(0, s.length >> 1), 1], ["one letter", (s) => s.slice(0, 1), 1],
  ["all but the line's end", (s) => s.slice(0, -1), 0], ["all of it", (s) => s, 0],
];
for (const code of HELD) for (const [what, part, bad] of PARTS) test(`E22: an add wrote ${what} and then gave ${code}: the entry is kept once, on a line of its own`, (t) => {
  for (const was of [["one"], []]) {
    const a = computer(), backup = temp();
    for (const why of was) add(a, why, backup);
    const over = cutAdd(t, code, part);
    add(a, "two", backup);
    over();
    add(a, "three", backup);
    assert.deepEqual(whys(a), [...was, "two", "three"]);
    const r = on(a, () => readJournal(JOB, a.dir));
    assert.ok(r.chain.ok, r.chain.message);
    assert.equal(r.bad.length, bad);
    assert.equal(jsonl(a).length, 1);
    assert.deepEqual(on(a, () => backupAll(a.dir, backup)).failed, []);
  }
});

test("E22: a disk that fills up as the entry is written: true words, what to do, and saving again after works, with no file more", (t) => {
  for (const was of [["one"], []]) for (const [what, part, bad] of [["nothing", () => "", 0], ...PARTS] as typeof PARTS) {
    const a = computer();
    for (const why of was) add(a, why);
    const over = cutAdd(t, "ENOSPC", part, 3), isIn = bad === 0 && what !== "nothing";
    if (isIn) { add(a, "two"); over(); } else {
      for (let i = 0; i < 3; i++) assert.throws(() => add(a, "two"), (e: Error) => {
        // The first letter of a second try is only the end of the line that was cut.
        assert.match(e.message, what === "nothing" || (what === "one letter" && i === 1) ? /could not be written, so nothing was added: the disk is full[.] Make room on the disk, then save again/ : /could not be written whole, so the entry is not kept: the disk is full[.] .*Make room on the disk, then save again/);
        return true;
      });
      over();
      assert.deepEqual(whys(a), was);
      add(a, "two");
    }
    add(a, "three");
    assert.deepEqual(whys(a), [...was, "two", "three"], what);
    assert.equal(jsonl(a).length, 1, what);
    assert.ok(on(a, () => verify(JOB, a.dir)).ok);
  }
});

test("E22: a sync puts an older record back just as the add fails: the entry is not in it, that is said, and the next one goes in a new file", (t) => {
  const a = computer(), backup = temp();
  add(a, "one", backup);
  const file = own(a), older = fs.readFileSync(file);
  add(a, "two", backup);
  const m = t.mock.method(fs, "appendFileSync", ((f: string) => { m.mock.restore(); fs.writeFileSync(f, older); no("EBUSY", f); }) as never);
  assert.throws(() => add(a, "three", backup), /could not be written, so nothing was added/);
  assert.deepEqual(fs.readFileSync(file), older);
  add(a, "three", backup);
  assert.deepEqual(fs.readFileSync(file), older, "nothing is added to the older one");
  assert.deepEqual(whys(a), ["one", "three"]);
  const fresh = computer();
  fs.cpSync(backup, records(fresh), { recursive: true });
  assert.deepEqual(whys(fresh), ["one", "two", "three"]);
});

// ---- which file an entry goes in

const sha = (s: string) => crypto.createHash("sha256").update(s).digest("hex");
const lineOf = (file: string, n = -1) => fs.readFileSync(file, "utf8").trim().split("\n").at(n)!;
const noteAt = (pc: Computer) => { const last = path.join(pc.home, ".ivaldi", "last"), all = fs.readdirSync(last); assert.equal(all.length, 1, all.join()); return path.join(last, all[0]!); };
/** To the next millisecond: an entry whose file is put back or gone cannot be seen here, so only its time puts it before the next one. */
const tick = () => { for (const t = Date.now(); Date.now() === t;); };
/** Two turns of one writer, as after a record was put back: [one] in the first, whose last line was "two", and [three] in the second. */
function twoTurns() {
  const a = computer(), backup = temp();
  add(a, "one", backup);
  const first = own(a), older = fs.readFileSync(first);
  add(a, "two", backup);
  const two = lineOf(first);
  fs.writeFileSync(first, older); tick();
  add(a, "three", backup);
  const second = own(a);
  assert.notEqual(second, first);
  return { a, backup, first, second, one: lineOf(first), two };
}
for (const what of ["a line that is in the first file", "a line that is in no file", "nothing that reads"]) test(`E22: this writer's note is an older one, and names ${what}: the entry goes in a new file, never in the first or over one that is there`, () => {
  const { a, backup, first, second, one, two } = twoTurns(), was = [first, second].map((f) => fs.readFileSync(f));
  fs.writeFileSync(noteAt(a), what === "nothing that reads" ? "" : `1 ${sha(what.includes("first") ? one : two)}`);
  add(a, "four", backup); add(a, "five", backup);
  assert.deepEqual([first, second].map((f) => fs.readFileSync(f)), was);
  assert.equal(path.basename(own(a)), path.basename(first).replace(".jsonl", ".3.jsonl"));
  assert.equal(jsonl(a).length, 3);
  assert.deepEqual(on(a, () => backupAll(a.dir, backup)).failed, []);
  const fresh = computer();
  fs.cpSync(backup, records(fresh), { recursive: true });
  assert.deepEqual(whys(fresh), ["one", "two", "three", "four", "five"]);
});

test("E22: the newest file is put back by a sync, or is gone, or came back cut: the next entry goes in one more, and nothing is lost", () => {
  for (const back of ["older", "gone", "cut"]) {
    const { a, backup, second } = twoTurns(), older = fs.readFileSync(second);
    add(a, "four", backup);
    if (back === "gone") fs.rmSync(second); else fs.writeFileSync(second, back === "older" ? older : older.subarray(0, 20));
    const was = back === "gone" ? undefined : fs.readFileSync(second);
    tick();
    add(a, "five", backup);
    if (was) assert.deepEqual(fs.readFileSync(second), was); else assert.ok(!fs.existsSync(second), "its name is not used again: the sync may bring it back");
    assert.match(own(a), /[.]3[.]jsonl$/);
    const fresh = computer();
    fs.cpSync(backup, records(fresh), { recursive: true });
    assert.deepEqual(whys(fresh), ["one", "two", "three", "four", "five"]);
  }
});

test("E22: this writer's note stays held: the entries go in one file beside the record, and in the record again once it can be read", (t) => {
  quick(t);
  const a = computer(), backup = temp();
  add(a, "one", backup);
  const file = own(a), before = fs.readFileSync(file), note = noteAt(a);
  refuse(t, "EBUSY", (_, name, x) => (name === "readFileSync" && x[0] === note ? "before" : undefined), () => { add(a, "two", backup); add(a, "three", backup); });
  assert.deepEqual(fs.readFileSync(file), before);
  add(a, "four", backup);
  assert.equal(own(a), file);
  assert.deepEqual(jsonl(a).length, 2);
  assert.deepEqual(whys(a), ["one", "two", "three", "four"]);
  sound(a);
  const fresh = computer();
  fs.cpSync(backup, records(fresh), { recursive: true });
  assert.deepEqual(whys(fresh), ["one", "two", "three", "four"]);
  assert.equal(jsonl(fresh).length, 2, "each is backed up once");
});

test("E22: the disk of this computer's own notes is full: the entry is kept, the note is never left empty, and the record goes on after", (t) => {
  const a = computer();
  add(a, "one");
  const file = own(a), last = path.dirname(noteAt(a)), note = fs.readFileSync(noteAt(a), "utf8"), real = fs.writeFileSync as Call;
  const m = t.mock.method(fs, "writeFileSync", ((at: string, ...x: unknown[]) => { if (!String(at).startsWith(last)) return real(at, ...x); real(at, ""); return no("ENOSPC", at); }) as never);
  add(a, "two");
  m.mock.restore();
  assert.equal(fs.readFileSync(noteAt(a), "utf8"), note, "one note, as it was");
  restart();
  add(a, "three");
  assert.equal(own(a), file);
  assert.equal(jsonl(a).length, 2);
  assert.deepEqual(whys(a), ["one", "two", "three"]);
  sound(a);
});

test("E22: this computer's number is held as the program starts: the same program goes on in the real record once it can be read", (t) => {
  quick(t);
  const a = computer();
  add(a, "one"); add(a, "b1", false, "Job B");
  const number = path.join(a.home, ".ivaldi", "writer"), was = fs.readFileSync(number, "utf8"), files = [own(a), own(a, "Job B")];
  restart();
  refuse(t, "EBUSY", (_, name, x) => (name === "readFileSync" && x[0] === number ? "before" : undefined), () => { add(a, "two"); add(a, "three"); });
  assert.equal(fs.readFileSync(number, "utf8"), was, "never taken for a damaged one and made new");
  add(a, "four"); add(a, "b2", false, "Job B");
  assert.deepEqual([own(a), own(a, "Job B")], files);
  assert.deepEqual(whys(a), ["one", "two", "three", "four"]);
  assert.deepEqual(whys(a, "Job B"), ["b1", "b2"]);
  assert.equal(jsonl(a).length, 3, "one file more, for the two entries of that moment");
  sound(a);
});

// ---- the locks

test("E22: closing the lock fails and it cannot be taken away: the save says nothing was added, and the next one does not wait for it", (t) => {
  const a = computer();
  add(a, "one");
  const waits = quick(t);
  refuse(t, "EIO", (_, name, x) => (name === "closeSync" ? "after" : name === "unlinkSync" && String(x[0]).endsWith(".lock") ? "before" : undefined), () => assert.throws(() => add(a, "two"), /nothing was added/));
  waits.stop();
  assert.equal(lockOf(a).length, 1);
  const t0 = performance.now();
  add(a, "two");
  assert.ok(performance.now() - t0 < 5000, "it waited for its own lock");
  assert.deepEqual(whys(a), ["one", "two"]);
  assert.deepEqual(lockOf(a), []);
});

test("E22: another program holds the lock of a save that is over: that is said, not that another save is running, and the next save of any job takes it away", (t) => {
  const a = computer();
  let other: { free: () => void } | undefined;
  const came = justAfter(t, "appendFileSync", () => true, () => { other = hold(t, lockOf(a).find((f) => !f.includes(".jsonl"))!); });
  add(a, "one");
  came();
  const t0 = performance.now();
  assert.throws(() => add(a, "two"), (e: Error) => { assert.match(e.message, /[.]lock" could not be removed, so nothing was added: .*another program.*Try again/); return true; });
  assert.ok(performance.now() - t0 < 8000, "it waited as for another save");
  assert.deepEqual(whys(a), ["one"]);
  other!.free();
  add(a, "b1", false, "Job B");
  assert.deepEqual(lockOf(a), [], "so no other program waits two minutes for it");
  add(a, "two");
  assert.deepEqual(whys(a), ["one", "two"]);
});

test("E22: a save that loses its place just before it writes adds nothing, and says so", (t) => {
  const a = computer();
  add(a, "one");
  const file = own(a), before = fs.readFileSync(file);
  const came = justAfter(t, "writeFileSync", (f) => f.includes(`${path.sep}last${path.sep}`), () => fs.writeFileSync(lockOf(a).find((f) => !f.includes(".jsonl"))!, `${os.hostname()}\n${process.pid}\nanother one's`));
  assert.throws(() => add(a, "two"), /took over the job record.*nothing was added[.] Save again/);
  came();
  assert.deepEqual(fs.readFileSync(file), before);
  for (const f of lockOf(a)) fs.rmSync(f);
  add(a, "two");
  assert.deepEqual(whys(a), ["one", "two"]);
});

// ---- what a held file costs, and what the person at the app is told

test("E22: a backup of 30 records that are all held waits once, not once for each, and names every one", (t) => {
  const a = computer(), backup = temp();
  for (let i = 0; i < 30; i++) add(a, "one", false, `Job ${i}`);
  const waits = quick(t);
  let r = { failed: [] as string[] };
  refuse(t, "EBUSY", (_, name, x) => (name === "readFileSync" && isRecord(x[0]) ? "before" : undefined), () => { r = on(a, () => backupAll(a.dir, backup)); });
  assert.ok(waits.count() <= 200, `${waits.count()} waits`);
  assert.equal(new Set(r.failed).size, 30);
  for (const said of r.failed) { assert.match(said, /because of a file on this computer.*another program has it open/); assert.doesNotMatch(said, /Could not reach/); }
  assert.equal(on(a, () => backupAll(a.dir, backup)).copied, 30);
});

test("E22: the app is told what to do first, which file and why, with no folder and none of the system's words", async (t) => {
  const pc = computer(), was = { ...process.env };
  Object.assign(process.env, { HOME: pc.home, USERPROFILE: pc.home, IVALDI_DATA: pc.dir, IVALDI_BACKUP: "off" });
  const { start } = await import("../src/server.ts"), server = await start(0), base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  t.after(() => { server.close(); for (const k of ["HOME", "USERPROFILE", "IVALDI_DATA", "IVALDI_BACKUP"]) if (was[k] === undefined) delete process.env[k]; else process.env[k] = was[k]; });
  t.mock.method(console, "error", () => {});
  quick(t);
  const plate = (w: number) => ({ kind: "plate", name: "Top", stock: "sheet 11ga", plane: "top", at: [0, 0, 0], w, h: 10 });
  const design = (item: string) => ({ schema: SCHEMA, customer: "Shop", job: "Stock", item, version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [] });
  const save = async (o: object) => { const r = await fetch(`${base}/save`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ params: {}, by: "Test", why: "words", ...o }) }); return await r.json() as { ok: boolean; refusal: string; design: object; version: string }; };
  const failing = async <T>(name: "appendFileSync" | "readFileSync", code: string, fn: () => Promise<T>) => {
    const real = fs[name] as Call, m = t.mock.method(fs, name, ((...a: unknown[]) => (isRecord(a[0]) ? no(code, a[0]) : real(...a))) as never);
    try { return await fn(); } finally { m.mock.restore(); }
  };
  const clean = (words: string) => { assert.ok(words.length <= 300, `${words.length} letters`); assert.doesNotMatch(words, /EBUSY|EACCES|ENOSPC|put in by the test/); assert.ok(!words.includes(pc.dir) && !words.includes(pc.home), words); };
  const one = await save({ from: design("Shelf"), first: true, drawn: [plate(20)] });
  assert.ok(one.ok, one.refusal);
  const next = { from: one.design, drawn: [plate(24)] };
  const FILE = '"Shop Stock~[0-9a-f]{16}[.]jsonl"';
  for (const [code, words] of [["EBUSY", `^Shelf v2 was written, but the job record was not[.] Try again in a moment: that finishes the record and makes no second copy[.] ${FILE} could not be written, so nothing was added: another program has it open[.]`],
    ["ENOSPC", `^Shelf v2 was written, but the job record was not[.] Make room on the disk, then save again: .* ${FILE} could not be written, so nothing was added: the disk is full[.]`]] as const) {
    const { refusal } = await failing("appendFileSync", code, () => save(next));
    assert.match(refusal, new RegExp(words));
    clean(refusal);
  }
  assert.equal((await save(next)).version, "v2");
  const early = await failing("readFileSync", "EACCES", () => save({ from: design("Table"), first: true, drawn: [plate(20)] }));
  assert.match(early.refusal, new RegExp(`^The save failed on this computer; nothing was written[.] Try again in a moment[.] ${FILE} could not be read.*: this computer does not let you read it, or another program holds it[.]`));
  clean(early.refusal);
  const ask = () => fetch(`${base}/versions?customer=Shop&job=Stock&item=Shelf`), r = await failing("readFileSync", "EBUSY", ask), words = await r.text();
  assert.equal(r.status, 500);
  assert.match(words, new RegExp(`^Try again in a moment[.] ${FILE} could not be read: another program has it open[.]`));
  clean(words);
  assert.deepEqual((await (await ask()).json() as { versions: string[] }).versions, ["v1", "v2"]);
});
