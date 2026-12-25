// Step L2c: the job records on Windows, where a file another program has open cannot be read, added to or renamed over.
// On Windows a real second program holds the files. Elsewhere no program can do that to another, so there the test itself
// gives the answers Windows gives. Every test has its own temp folders and its own home folders, never the real ones.
import { after, test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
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
const PLAIN = /could not be (written, so nothing was added|read): .*(another program|not let you).*Try again/;

/**
 * Another program that has a file open, as a sync program or a virus scanner has: from now until free(), or for ms.
 * alone: nobody else may even read it. Else others may read it, not write, rename or delete it.
 */
function hold(t: TestContext, file: string, { alone = false, ms = 0 } = {}): { free: () => void } {
  if (!WINDOWS) {
    const until = ms ? performance.now() + ms : Infinity, is = (f: unknown) => String(f) === file && performance.now() < until;
    const no = (code: string) => { throw Object.assign(new Error(`${code}: put in by the test, '${file}'`), { code }); };
    const mocks = ([["readFileSync", "EBUSY", alone], ["appendFileSync", "EBUSY", true], ["unlinkSync", "EBUSY", true], ["rmSync", "EPERM", true], ["renameSync", "EPERM", true]] as const).map(([name, code, on]) => {
      const real = fs[name] as (...a: unknown[]) => unknown;
      return t.mock.method(fs, name, ((...a: unknown[]) => on && (is(a[0]) || (name === "renameSync" && is(a[1]))) ? no(code) : real(...a)) as never);
    });
    return { free: () => { for (const m of mocks) m.mock.restore(); } };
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
    assert.throws(() => add(a, "two"), PLAIN);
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
  assert.throws(() => add(a, "two"), PLAIN);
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
  // Read by a program that starts, and held all the while: never taken for a damaged one and made new.
  const number = path.join(a.home, ".ivaldi", "writer"), was = fs.readFileSync(number, "utf8"), read = fs.readFileSync;
  own(computer()); // the number is read again after this one's
  const m = t.mock.method(fs, "readFileSync", ((...x: unknown[]) => {
    if (String(x[0]) === number) throw Object.assign(new Error("EBUSY: put in by the test"), { code: "EBUSY" });
    return (read as (...y: unknown[]) => unknown)(...x);
  }) as never);
  add(a, "three");
  m.mock.restore();
  assert.equal(fs.readFileSync(number, "utf8"), was);
  own(computer());
  add(a, "four");
  assert.equal(own(a), file);
  assert.deepEqual(whys(a), ["one", "two", "three", "four"]);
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
    assert.throws(() => add(a, "two"), PLAIN);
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
  assert.throws(() => add(a, "two"), PLAIN);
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
