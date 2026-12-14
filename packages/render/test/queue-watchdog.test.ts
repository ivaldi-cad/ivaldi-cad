// One Blender at a time on this PC, and none left running once its caller has
// gone or its time is up. On 8 Dec 2026 a full npm test with several renders at
// once left the graphics card unable to take a scene ("illegal address"), and
// Blenders whose tests had timed out kept the card at 100% for most of an hour
// with nobody waiting for them. These tests need no Blender: the queue is files,
// and the watchdog is tried on a stand-in program (node itself).
//
// No test here races one sleep against another (QA M24, 9 Dec 2026: the first
// one failed on a busy PC, a render asking 30 ms after another found it still
// starting up). Each step waits for the step before it to be seen (a note, a
// ticket, a turn) before it goes on, so the order is the same however slow the
// PC is; the only time limits are the ones that fail a hung test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { blenderRunning, takeTurn, TICKET_QUIET, WATCHDOG, waitingNote, type Turn } from "@gerarden-cad/render";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const queueDir = (name: string) => fs.mkdtempSync(path.join(os.tmpdir(), `ivaldi-queue-${name}-`));
const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === "EPERM"; } };
/** Its state as ps gives it ("S", "Sl", "Z", "Zl"), "" on Windows or when it has gone. */
const stat = (pid: number) => process.platform === "win32" ? "" : spawnSync("ps", ["-p", String(pid), "-o", "stat="], { encoding: "utf8" }).stdout?.trim() ?? "";
/**
 * Whether a program has ended. On Linux and macOS a program that has ended
 * but whose parent has not yet collected it (a zombie, "Z") still answers to
 * its number, so its state is read as well. A zombie first thread whose other
 * threads still run ("Zl" on Linux) has not ended.
 */
const ended = (pid: number) => {
  if (!alive(pid)) return true;
  return /^Z[^l]*$/.test(stat(pid));
};
/** Blocks this program (no event loop, so nothing collects an ended child) for ms. */
const block = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
/** Waits until ok(), looking every 20 ms; fails after ms (a hung test, not a slow one). */
async function until(ok: () => boolean, ms: number, why: string) {
  const end = Date.now() + ms;
  while (!ok()) { if (Date.now() > end) assert.fail(why); await sleep(20); }
}
const HUNG = 60000;

/** A render asking for its turn in the background: its notes, and its turn once it has one. */
function asks(dir: string, what: string, o: { beat?: number } = {}) {
  const notes: string[] = [];
  let turn: Turn | undefined;
  const p = takeTurn({ dir, what, holdSeconds: 60, poll: 20, onWait: (n) => notes.push(n), signal: AbortSignal.timeout(120000), ...o }).then((t) => (turn = t));
  p.catch(() => {}); // looked at by the test when it means to
  return { notes, p, turn: () => turn };
}

test("renders take turns, first come first served, and never overlap", { timeout: 180000 }, async () => {
  const dir = queueDir("fifo");
  try {
    // a has the card before b asks; b waits behind a (and says so) before c asks.
    const ta = await takeTurn({ dir, what: "a", holdSeconds: 60, poll: 20, onWait: () => assert.fail("a waited, with nobody ahead") });
    assert.equal(ta.waitedSeconds, 0); assert.equal(ta.note, undefined, "the first never waited");
    const b = asks(dir, "b");
    await until(() => b.notes.length > 0, HUNG, "b never said it was waiting");
    const c = asks(dir, "c");
    await until(() => c.notes.length > 0, HUNG, "c never said it was waiting");
    // In plain words, naming what it waits for.
    assert.match(b.notes[0]!, /^Waiting for another render to finish: a \(rendering since \d\d:\d\d\)\. One Blender at a time on this PC, so renders never fight over the graphics card\.$/);
    assert.match(c.notes[0]!, /^Waiting for 2 renders ahead of this one, now: a \(rendering since/);
    assert.ok(!b.turn() && !c.turn(), "nobody else has the card while a has it");
    // a gives it back: b, which asked first, has it; c goes on waiting, now behind b.
    ta.release();
    const tb = await b.p;
    await until(() => /^Waiting for another render to finish: b \(rendering since/.test(c.notes.at(-1)!), HUNG, `c never said it was waiting for b now: ${JSON.stringify(c.notes)}`);
    assert.equal(c.turn(), undefined, "c took the card while b had it");
    tb.release();
    const tc = await c.p;
    tc.release();
    // Each counts from when it asked, so c, asking later, need not have waited longer than b.
    assert.ok(tb.waitedSeconds > 0 && tc.waitedSeconds > 0, `b waited ${tb.waitedSeconds} s, c ${tc.waitedSeconds} s`);
    assert.equal(tb.note, b.notes.at(-1)); assert.equal(tc.note, c.notes.at(-1));
    assert.deepEqual(fs.readdirSync(dir), [], "every ticket gone");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a turn left by a program that has gone, or held past its time, does not hold up the queue", { timeout: 180000 }, async () => {
  const dir = queueDir("stale");
  try {
    // A process that has exited: its pid is free.
    const gone = spawnSync(process.execPath, ["-e", "process.stdout.write(String(process.pid))"], { encoding: "utf8" });
    const deadPid = Number(gone.stdout);
    assert.ok(deadPid > 0 && !alive(deadPid));
    fs.writeFileSync(path.join(dir, "000000000000001-000000-dead.json"), JSON.stringify({ pid: deadPid, what: "a render whose program died", since: 1, held: 1, until: Date.now() + 3600e3 }));
    // A live process (this one) that held the card past its time and the grace after it.
    fs.writeFileSync(path.join(dir, "000000000000002-000000-late.json"), JSON.stringify({ pid: process.pid, what: "a render past its time", since: 2, held: 2, until: Date.now() - 600e3 }));
    const notes: string[] = [];
    const turn = await takeTurn({ dir, what: "next", holdSeconds: 60, poll: 20, onWait: (n) => notes.push(n), signal: AbortSignal.timeout(HUNG) });
    assert.deepEqual(notes, [], "no wait behind either");
    turn.release();
    assert.deepEqual(fs.readdirSync(dir), [], "both left-over tickets cleared");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a render that asked a moment earlier still goes first when its ticket lands a moment after this one looked", { timeout: 180000 }, async () => {
  // Each ticket is named for the moment it asked and written straight after,
  // so two programs asking within a moment could each look at the queue before
  // the other's ticket is there, and both start Blender. A turn is taken only
  // when this render is still first when it looks again.
  const dir = queueDir("race");
  try {
    const r = asks(dir, "this test");
    const since = Date.now() - 1000;
    const earlier = path.join(dir, `${String(since).padStart(15, "0")}-000000-${process.pid}-early.json`);
    fs.writeFileSync(earlier, JSON.stringify({ pid: process.pid, what: "a render that asked first", since }));
    await until(() => r.notes.length > 0 || !!r.turn(), HUNG, "it neither waited nor took the card, waiting behind the render that asked first");
    assert.equal(r.turn(), undefined, "waits behind the render that asked first");
    assert.match(r.notes[0]!, /a render that asked first \(waiting since/);
    fs.unlinkSync(earlier);
    (await r.p).release();
    assert.deepEqual(fs.readdirSync(dir), []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a ticket nobody has kept up for a minute is cleared, even when its program number now belongs to another program", { timeout: 180000 }, async () => {
  // Windows soon gives a free program number to the next program, so "is that
  // program still running" can say yes for a render that died. A live render
  // touches its ticket every few seconds; one left untouched is left over.
  const dir = queueDir("quiet");
  try {
    const f = path.join(dir, "000000000000001-000000-reused.json");
    fs.writeFileSync(f, JSON.stringify({ pid: process.pid, what: "a render whose program died", since: 1 }));
    const old = new Date(Date.now() - (TICKET_QUIET + 30) * 1000);
    fs.utimesSync(f, old, old);
    const notes: string[] = [];
    const turn = await takeTurn({ dir, what: "next", holdSeconds: 60, poll: 20, onWait: (n) => notes.push(n), signal: AbortSignal.timeout(HUNG) });
    assert.deepEqual(notes, [], "no wait behind it");
    turn.release();
    assert.deepEqual(fs.readdirSync(dir), [], "the left-over ticket cleared");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a render keeps its ticket fresh while it waits and while it holds the card, however long, so it is never taken for left over", { timeout: 180000 }, async () => {
  const dir = queueDir("beat");
  try {
    const old = new Date(Date.now() - (TICKET_QUIET + 30) * 1000);
    const fresh = (f: string) => { try { return Date.now() - fs.statSync(path.join(dir, f)).mtimeMs < 5000; } catch { return false; } };
    const holder = await takeTurn({ dir, what: "a long render", holdSeconds: 3600, poll: 20, beat: 50 });
    const [h] = fs.readdirSync(dir);
    fs.utimesSync(path.join(dir, h!), old, old);
    await until(() => fresh(h!), HUNG, "the holder never touched its ticket again");
    const waiter = asks(dir, "a waiting render", { beat: 50 });
    await until(() => waiter.notes.length > 0, HUNG, "the waiter never said it was waiting");
    const w = fs.readdirSync(dir).find((f) => f !== h)!;
    fs.utimesSync(path.join(dir, w), old, old);
    await until(() => fresh(w), HUNG, "the waiter never touched its ticket again");
    assert.ok(fresh(h!) && fs.existsSync(path.join(dir, h!)), "the holder's ticket was never cleared");
    assert.equal(waiter.turn(), undefined, "the waiter took the card from the holder");
    holder.release();
    (await waiter.p).release();
    assert.deepEqual(fs.readdirSync(dir), []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("another program's render holds the card: this one waits, and says so; stopping while waiting gives up its place", { timeout: 180000 }, async () => {
  const dir = queueDir("cross");
  // The other program holds the card until the test tells it to give it back.
  const holder = spawn(process.execPath, ["--input-type=module", "-e", `
    import { takeTurn } from "@gerarden-cad/render";
    const t = await takeTurn({ dir: ${JSON.stringify(dir)}, what: "Codey Gerarden - Bed King 80x85 v1 r2, front", holdSeconds: 60 });
    console.log("HELD");
    process.stdin.once("data", () => { t.release(); console.log("RELEASED"); process.exit(0); });
  `], { cwd: path.resolve(import.meta.dirname, ".."), stdio: ["pipe", "pipe", "inherit"] });
  try {
    let said = "";
    holder.stdout!.on("data", (d) => (said += d));
    await until(() => said.includes("HELD"), 60000, "the other program never took the card");
    // Stopped while waiting: rejected in plain words, its ticket gone.
    const ac = new AbortController();
    const given = takeTurn({ dir, what: "given up", holdSeconds: 60, poll: 20, signal: ac.signal, onWait: () => ac.abort(new Error("the caller gave up")) });
    await assert.rejects(given, /stopped while waiting for another render to finish: the caller gave up/);
    assert.equal(fs.readdirSync(dir).length, 1, "only the holder's ticket");
    const r = asks(dir, "this test");
    await until(() => r.notes.length > 0 || !!r.turn(), HUNG, "it neither waited nor took the card, waiting for the other program");
    assert.equal(r.turn(), undefined, "it took the card from the other program");
    assert.match(r.notes[0]!, /Waiting for another render to finish: Codey Gerarden - Bed King 80x85 v1 r2, front \(rendering since/);
    holder.stdin!.write("go\n");
    const turn = await r.p;
    // The holder frees the ticket, then prints RELEASED: the turn can arrive before that line does (CI run 49376624946).
    await until(() => said.includes("RELEASED"), 10000, "its turn came only once the other program gave the card back");
    assert.ok(turn.waitedSeconds > 0, `waited ${turn.waitedSeconds} s for the other program`);
    assert.equal(turn.note, r.notes.at(-1));
    turn.release();
  } finally {
    holder.kill();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the note says what is rendering and since when", () => {
  const at = new Date(2026, 11, 8, 20, 5).getTime();
  assert.equal(waitingNote([{ what: "Client Z - King Walnut Slab Bed v4, iso-left", since: at - 60e3, held: at }]),
    "Waiting for another render to finish: Client Z - King Walnut Slab Bed v4, iso-left (rendering since 20:05). One Blender at a time on this PC, so renders never fight over the graphics card.");
  assert.match(waitingNote([{ what: "x", since: at, held: at }, { what: "y", since: at }]), /^Waiting for 2 renders ahead of this one, now: x \(rendering since 20:05\)\./);
  // Nobody holding yet (the first is starting up): said as waiting.
  assert.match(waitingNote([{ what: "x", since: at }]), /^Waiting for another render to finish: x \(waiting since 20:05\)\./);
});

// QA M27 (9 Dec 2026): two Blenders could run at once. The queue looked only
// at the tickets ahead of its own, so a holder whose ticket sorts after it (the
// clock set back, or a program slow to write its ticket) was not seen; and a
// holder was cleared when its program had gone, gone quiet or run past its
// time, even while its Blender still ran. Now the card is refused while any
// ticket in the queue holds it, and a holder is cleared only when its owner is
// really gone: never while the Blender it started still runs.
/** A stand-in for Blender: a program that runs until it is ended. */
function standIn() {
  const p = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
  return { pid: p.pid!, image: path.basename(process.execPath), end: async () => { p.kill(); await waitGone(p.pid!, 20000); } };
}
/** A ticket holding the card, as a render writes it once it has its turn. */
const holding = (o: Record<string, unknown>) => { const now = Date.now(); return JSON.stringify({ pid: process.pid, what: "a render holding the card", since: now, held: now, until: now + 600e3, ...o }); };
const deadPid = () => Number(spawnSync(process.execPath, ["-e", "process.stdout.write(String(process.pid))"], { encoding: "utf8" }).stdout);

test("a render holding the card whose ticket sorts after this one's still holds it: this render waits", { timeout: 180000 }, async () => {
  const dir = queueDir("behind");
  try {
    const f = path.join(dir, "999999999999999-000000-late.json");
    fs.writeFileSync(f, holding({}));
    const r = asks(dir, "next");
    await until(() => r.notes.length > 0 || !!r.turn(), HUNG, "it neither waited nor took the card, waiting for the render holding the card");
    assert.equal(r.turn(), undefined, "it took the card while another render held it");
    assert.match(r.notes[0]!, /^Waiting for another render to finish: a render holding the card \(rendering since/);
    fs.unlinkSync(f);
    (await r.p).release();
    assert.deepEqual(fs.readdirSync(dir), []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a holder whose program has gone keeps the card while its Blender still runs", { timeout: 180000 }, async () => {
  const dir = queueDir("orphan");
  const b = standIn();
  try {
    const f = path.join(dir, "000000000000001-000000-orphan.json");
    fs.writeFileSync(f, holding({ pid: deadPid(), blender: { pid: b.pid, image: b.image } }));
    const r = asks(dir, "next");
    await until(() => r.notes.length > 0 || !!r.turn(), HUNG, "it neither waited nor took the card, waiting for the holder's Blender");
    assert.equal(r.turn(), undefined, "it took the card while the holder's Blender still ran");
    assert.ok(fs.existsSync(f), "the holder's ticket was cleared while its Blender still ran");
    await b.end();
    (await r.p).release();
    assert.deepEqual(fs.readdirSync(dir), [], "cleared once its Blender had gone");
  } finally {
    await b.end();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a holder past its time and quiet for a minute (its program stalled) keeps the card while its Blender still runs", { timeout: 180000 }, async () => {
  const dir = queueDir("stalled");
  const b = standIn();
  try {
    const f = path.join(dir, "000000000000001-000000-stalled.json");
    fs.writeFileSync(f, holding({ held: 1, until: Date.now() - 600e3, blender: { pid: b.pid, image: b.image } }));
    const old = new Date(Date.now() - (TICKET_QUIET + 30) * 1000);
    fs.utimesSync(f, old, old);
    const r = asks(dir, "next");
    await until(() => r.notes.length > 0 || !!r.turn(), HUNG, "it neither waited nor took the card, waiting for the stalled holder's Blender");
    assert.equal(r.turn(), undefined, "it took the card while the stalled holder's Blender still ran");
    assert.ok(fs.existsSync(f), "the stalled holder's ticket was cleared while its Blender still ran");
    await b.end();
    (await r.p).release();
    assert.deepEqual(fs.readdirSync(dir), []);
  } finally {
    await b.end();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a render's Blender goes in its ticket, and a turn given back while that Blender is still ending holds the card until it has", { timeout: 180000 }, async () => {
  const dir = queueDir("ending");
  const b = standIn();
  try {
    const turn = await takeTurn({ dir, what: "a render", holdSeconds: 60, poll: 20 });
    turn.running(b.pid, b.image);
    const [f] = fs.readdirSync(dir);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, f!), "utf8")).blender, { pid: b.pid, image: b.image });
    turn.release();
    const r = asks(dir, "next");
    await until(() => r.notes.length > 0 || !!r.turn(), HUNG, "it neither waited nor took the card, waiting for the Blender still ending");
    assert.equal(r.turn(), undefined, "it took the card while the last render's Blender was still ending");
    await b.end();
    (await r.p).release();
    assert.deepEqual(fs.readdirSync(dir), []);
  } finally {
    await b.end();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a turn given back as its Blender is ending waits a moment for it, and leaves no ticket behind", { timeout: 180000 }, async () => {
  // A program that ends (its caller left) while the watchdog is still ending
  // its Blender gives back its turn on the way out: it waits for that Blender
  // rather than leave a ticket for the next render to clear.
  const dir = queueDir("leaving");
  const b = standIn();
  try {
    const turn = await takeTurn({ dir, what: "a render", holdSeconds: 60, poll: 20 });
    turn.running(b.pid, b.image);
    const killer = spawn(process.execPath, ["-e", `setTimeout(() => { try { process.kill(${b.pid}); } catch {} }, 500)`], { stdio: "ignore" });
    turn.release();
    assert.ok(ended(b.pid), "it gave back its turn while its Blender still ran");
    assert.deepEqual(fs.readdirSync(dir), [], "a ticket left behind");
    await new Promise((r) => killer.once("exit", r));
  } finally {
    await b.end();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a Blender that has ended but whose parent has not collected it yet (a zombie on Linux) is not running", { timeout: 60000 }, async () => {
  // On Linux an ended program stays a zombie, still answering to its number,
  // until its parent collects it. A parent that waits without its event loop
  // (as a turn given back does) cannot collect it, and a server whose first
  // program never collects orphans never does: either way the card must not
  // stay held for a Blender that no longer runs.
  const b = standIn();
  try {
    block(300);
    assert.equal(blenderRunning(b), true, "a running stand-in Blender reads as running");
    process.kill(b.pid);
    const end = Date.now() + 5000;
    while (blenderRunning(b) && Date.now() < end) block(50);
    assert.equal(blenderRunning(b), false, "an ended Blender still reads as running");
    // Still uncollected, so it was the zombie that read as not running.
    if (process.platform !== "win32") assert.ok(alive(b.pid) && /^Z/.test(stat(b.pid)), `the stand-in was collected before the check (state "${stat(b.pid)}"), so no zombie was tried`);
  } finally {
    await b.end();
  }
});

/** The program name the system lists for a program number ("python3", "python.exe"). */
const listedAs = (pid: number) => process.platform === "win32"
  ? /^"([^"]+)"/.exec(spawnSync("tasklist", ["/FI", `PID eq ${pid}`, "/FO", "CSV", "/NH"], { encoding: "utf8" }).stdout)?.[1] ?? ""
  : path.basename(spawnSync("ps", ["-p", String(pid), "-o", "comm="], { encoding: "utf8" }).stdout.trim());

test("a Blender whose first thread has ended while its other threads still run is still running", { timeout: 60000 }, async () => {
  // A Blender killed mid-render: its first thread ends at once and on Linux
  // shows as a zombie ("Zl") while its other threads are still letting go of
  // the graphics card. The card is not free until every thread has gone.
  const py = [
    "import ctypes, sys, threading, time",
    "def spin():",
    "    while True: time.sleep(0.05)",
    "threading.Thread(target=spin).start()",
    "sys.stdout.write('leaving\\n'); sys.stdout.flush()",
    "if sys.platform == 'win32': ctypes.windll.kernel32.ExitThread(0)",
    "else: ctypes.CDLL(None).pthread_exit(None)",
  ].join("\n");
  const p = spawn("python", ["-c", py], { stdio: ["ignore", "pipe", "inherit"] });
  const gone = new Promise((r) => p.once("exit", r));
  try {
    await new Promise<void>((res, rej) => {
      let out = "";
      p.stdout!.on("data", (d) => { out += d; if (out.includes("leaving")) res(); });
      p.once("exit", () => rej(new Error(`the stand-in ended before its first thread left: ${out}`)));
    });
    // On Linux, wait until the first thread is a zombie, so that is what is tried.
    if (process.platform === "linux") await until(() => /^Z/.test(stat(p.pid!)), HUNG, `its first thread never ended (state "${stat(p.pid!)}")`);
    else await sleep(500);
    const b = { pid: p.pid!, image: listedAs(p.pid!) };
    assert.ok(b.image, "no name listed for the stand-in");
    assert.equal(blenderRunning(b), true, `a Blender with threads still running (state "${stat(p.pid!)}") reads as ended`);
    assert.equal(ended(p.pid!), false);
  } finally {
    p.kill();
    await gone;
  }
});

test("when the list of running programs cannot be read, a living Blender counts as running", { timeout: 60000 }, async () => {
  // Never clear the card while a Blender might hold it: a ps that refuses
  // (busybox's ps has no -p) or a tasklist that cannot be found tells nothing.
  const b = standIn();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-nops-"));
  const keep = process.env.PATH;
  try {
    block(300);
    if (process.platform !== "win32") fs.writeFileSync(path.join(dir, "ps"), "#!/bin/sh\necho 'ps: invalid option -- p' >&2\nexit 1\n", { mode: 0o755 });
    process.env.PATH = dir;
    assert.equal(blenderRunning(b), true, "a living Blender read as not running when its name could not be read");
  } finally {
    process.env.PATH = keep;
    await b.end();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a holder whose ticket was cleared while it stalled has lost its turn: it does not take the card back", { timeout: 180000 }, async () => {
  const dir = queueDir("lost");
  try {
    const turn = await takeTurn({ dir, what: "a render", holdSeconds: 60, poll: 20, beat: 20 });
    assert.equal(turn.stillHeld(), true);
    const [f] = fs.readdirSync(dir);
    fs.unlinkSync(path.join(dir, f!));
    // Long enough for several beats: none of them puts the ticket back.
    await sleep(300);
    assert.equal(turn.stillHeld(), false, "it still thinks it holds the card");
    assert.deepEqual(fs.readdirSync(dir), [], "it put its ticket back and took the card again");
    turn.release();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// The watchdog runs the program it is given (Blender, in renders) and ends it
// when its time is up or its caller has gone: the pipe to its caller closes
// when the caller ends or gives up, whatever the reason.
const FOREVER = ["-e", "console.log('child ' + process.pid); setInterval(() => {}, 1000)"];
const childPid = (log: string) => Number(/child (\d+)/.exec(log)?.[1]);
const waitGone = async (pid: number, ms: number) => { const t0 = Date.now(); while (alive(pid) && Date.now() - t0 < ms) await sleep(100); return !alive(pid); };

test("the watchdog passes a program's output and exit code through, and names the program it started", { timeout: 180000 }, async () => {
  // The pipe from the caller stays open: the caller is still there.
  const p = spawn(process.execPath, [WATCHDOG, "60", process.execPath, "-e", "console.log('IVALDI WROTE x.png ' + process.pid); console.error('a warning'); process.exit(7)"], { stdio: ["pipe", "pipe", "pipe"] });
  let out = "", err = "";
  p.stdout.on("data", (d) => (out += d));
  p.stderr.on("data", (d) => (err += d));
  const code = await new Promise<number | null>((r) => p.on("close", r));
  assert.equal(code, 7);
  assert.match(out, /IVALDI WROTE x\.png/);
  assert.match(err, /a warning/);
  // The program's number, so its render's ticket can say which Blender holds the card.
  const started = /^IVALDI WATCHDOG STARTED (\d+)$/m.exec(out)?.[1];
  assert.equal(started, /IVALDI WROTE x\.png (\d+)/.exec(out)?.[1], out);
  assert.doesNotMatch(out.replace(/^IVALDI WATCHDOG STARTED \d+\r?\n/m, ""), /WATCHDOG/, "nothing else to say when the program ends by itself");
});

test("the watchdog ends a program whose time is up, and says so", { timeout: 180000 }, async () => {
  const p = spawn(process.execPath, [WATCHDOG, "1.5", process.execPath, ...FOREVER], { stdio: ["pipe", "pipe", "pipe"] });
  let log = "";
  p.stdout.on("data", (d) => (log += d));
  const code = await new Promise<number | null>((r) => p.on("close", r));
  assert.notEqual(code, 0);
  assert.match(log, /^IVALDI WATCHDOG TIME UP 1\.5$/m);
  assert.ok(await waitGone(childPid(log), 20000), "the program is ended");
});

test("the watchdog ends a program whose caller has gone (ended or gave up)", { timeout: 180000 }, async () => {
  // The caller gives up: it closes the pipe.
  const p = spawn(process.execPath, [WATCHDOG, "600", process.execPath, ...FOREVER], { stdio: ["pipe", "pipe", "pipe"] });
  let log = "";
  p.stdout.on("data", (d) => (log += d));
  while (!childPid(log)) await sleep(50);
  p.stdin.end();
  await new Promise((r) => p.on("close", r));
  assert.match(log, /^IVALDI WATCHDOG STOPPED the caller has gone$/m);
  assert.ok(await waitGone(childPid(log), 20000), "the program is ended when the caller gives up");
  // The caller is killed outright: nothing of it is left to close anything.
  const caller = spawn(process.execPath, ["-e", `
    const { spawn } = require("node:child_process");
    const w = spawn(process.execPath, [${JSON.stringify(WATCHDOG)}, "600", process.execPath, ${FOREVER.map((x) => JSON.stringify(x)).join(", ")}], { stdio: ["pipe", "pipe", "inherit"] });
    w.stdout.on("data", (d) => process.stdout.write(d));
  `], { stdio: ["ignore", "pipe", "inherit"] });
  let clog = "";
  caller.stdout!.on("data", (d) => (clog += d));
  while (!childPid(clog)) await sleep(50);
  caller.kill("SIGKILL");
  assert.ok(await waitGone(childPid(clog), 20000), "the program is ended when its caller is killed");
});
