// ivaldi render and the one-Blender queue (packages/render queue.ts): a render
// takes its turn on this PC's graphics card like any other. While it waits it
// says what it waits for, as it waits (standard error for a person at the
// command line, onWait for a program calling run()); it says when its turn
// comes (onStart); and when its caller leaves (Ctrl+C, the command killed, or
// a program's signal) it stops and gives back its place, so nothing is left
// waiting or rendering for nobody. Its answer says, in plain words, how long
// each picture waited and when the graphics card failed and the CPU rendered.
//
// These tests never finish a render: a ticket the test writes holds the card
// in a queue of their own (IVALDI_RENDER_QUEUE), and each render is stopped
// before its turn or as Blender starts. The Blender they start is the tests'
// stand-in (packages/render/test/stub-blender.mjs, through BLENDER), never the
// real one: a real Blender in a queue of its own would share the graphics card
// with the real renders in other test files (QA M28, 9 Dec 2026). The real
// Blender goes through the shared queue in packages/render/test/render.test.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pictureLines, run } from "../src/index.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const BIN = path.join(ROOT, "packages/cli/src/ivaldi.ts");
const KING = path.join(ROOT, "goldens/beds/codey-king-v1r2.design.json");
const EM_DASH = String.fromCharCode(0x2014);
const HOLDER = "A test holding the card";
/** The stand-in Blender, rendering for ten minutes unless it is stopped. */
const STUB = { BLENDER: path.join(ROOT, "packages/render/test/stub-blender.mjs"), IVALDI_STUB_BLENDER_SECONDS: "600" };
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-cli-turn-"));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === "EPERM"; } };

/** A ticket that holds the card in this queue, first in line, kept fresh until released. */
function holdCard(queue: string) {
  fs.mkdirSync(queue, { recursive: true });
  const file = path.join(queue, "000000000000000-000000-holder.json");
  const now = Date.now();
  fs.writeFileSync(file, JSON.stringify({ pid: process.pid, what: HOLDER, since: now, held: now, until: now + 600000 }));
  const keep = setInterval(() => { const t = new Date(); try { fs.utimesSync(file, t, t); } catch { /* released */ } }, 2000);
  return { file, release: () => { clearInterval(keep); fs.rmSync(file, { force: true }); } };
}
/** The tickets in the queue besides the test's own holder: each render's place, waiting or rendering. */
function others(queue: string): { name: string; pid?: number }[] {
  if (!fs.existsSync(queue)) return [];
  return fs.readdirSync(queue).filter((n) => n.endsWith(".json") && !n.includes("holder")).map((name) => {
    try { return { name, pid: (JSON.parse(fs.readFileSync(path.join(queue, name), "utf8")) as { pid?: number }).pid }; } catch { return { name }; }
  });
}
/** Tickets whose program is still running: a render someone is still waiting for. */
const live = (queue: string) => others(queue).filter((t) => typeof t.pid === "number" && t.pid !== process.pid && alive(t.pid));

async function until(ok: () => boolean, ms: number, why: () => string) {
  const end = Date.now() + ms;
  while (!ok()) {
    if (Date.now() > end) assert.fail(why());
    await sleep(100);
  }
}
const exited = (c: ChildProcess) => new Promise<void>((ok) => { if (c.exitCode !== null || c.signalCode !== null) ok(); else c.once("exit", () => ok()); });

/** This process's IVALDI_RENDER_QUEUE and the stand-in Blender, for run() in this process; puts them back after. */
function ownQueue(queue: string, log: string) {
  const all: Record<string, string> = { IVALDI_RENDER_QUEUE: queue, ...STUB, IVALDI_STUB_BLENDER_LOG: log };
  const was = Object.fromEntries(Object.keys(all).map((k) => [k, process.env[k]]));
  Object.assign(process.env, all);
  return () => { for (const [k, v] of Object.entries(was)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } };
}
/** Ends whatever a failed test left in its queue (only renders this test started can hold a ticket there). */
function endLeftovers(queue: string) {
  for (const t of live(queue)) { try { process.kill(t.pid!); } catch { /* gone */ } }
}

test("render: a render that must wait says so on standard error as it waits, and a killed command leaves no render behind", { timeout: 180000 }, async () => {
  const dir = temp();
  const queue = path.join(dir, "queue");
  const holder = holdCard(queue);
  const child = spawn(process.execPath, [BIN, "render", KING, "--view", "front", "--width", "64", "--samples", "1", "--out", dir], {
    cwd: dir, env: { ...process.env, IVALDI_DATA: dir, IVALDI_BACKUP: "off", IVALDI_RENDER_QUEUE: queue, ...STUB }, stdio: ["ignore", "pipe", "pipe"],
  });
  let err = "", out = "";
  child.stdout!.on("data", (d) => (out += d));
  try {
    await new Promise<void>((ok, fail) => {
      const t = setTimeout(() => fail(new Error(`no waiting note on standard error within 90 s. It said: ${err}${out}`)), 90000);
      child.stderr!.on("data", (d) => {
        err += d;
        if (/Waiting for another render to finish: A test holding the card \(rendering since \d\d:\d\d\)\./.test(err)) { clearTimeout(t); ok(); }
      });
      child.once("exit", (code) => { clearTimeout(t); fail(new Error(`ivaldi render ended (exit ${code}) before it said it was waiting: ${err}${out}`)); });
    });
    assert.match(err, /^\s+front\s+Waiting for another render to finish: A test holding the card \(rendering since \d\d:\d\d\)\. One Blender at a time on this PC, so renders never fight over the graphics card\.$/m,
      "the note names the view that waits");
    assert.ok(!err.includes(EM_DASH), "an em dash in the note");
    assert.equal(live(queue).length, 1, "the render has its place in the queue");
    // The caller leaves without a word: the command is killed outright.
    child.kill();
    await exited(child);
    await until(() => live(queue).length === 0, 15000, () => `a render is still in the queue after its command was killed: ${JSON.stringify(live(queue))}`);
  } finally {
    child.kill();
    endLeftovers(queue);
    holder.release();
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
  }
});

test("render: run() tells its caller when it waits and when its turn comes, and stops when the caller's signal does", { timeout: 300000 }, async () => {
  const dir = temp();
  const queue = path.join(dir, "queue");
  const log = path.join(dir, "blenders.log");
  const restore = ownQueue(queue, log);
  const holder = holdCard(queue);
  const argv = ["render", KING, "--view", "front", "--width", "64", "--samples", "1", "--out", dir];
  try {
    // Stopped while it waits.
    const ac = new AbortController();
    const notes: [string, string][] = [];
    const r = await run(argv, {
      signal: ac.signal,
      onWait: (note, view) => { notes.push([view, note]); ac.abort(new Error("the test left")); },
      onStart: () => assert.fail("its turn never came"),
    });
    assert.equal(notes.length, 1, JSON.stringify(notes));
    assert.equal(notes[0]![0], "front");
    assert.match(notes[0]![1], /^Waiting for another render to finish: A test holding the card \(rendering since \d\d:\d\d\)\. One Blender at a time on this PC/);
    assert.equal(r.exit, 1);
    assert.equal(r.json.ok, false);
    assert.equal(r.text, "The render was stopped while waiting for another render to finish: the test left");
    assert.equal(r.json.stopped, r.text, "the JSON says it was stopped, not that something went wrong");
    assert.ok(!/tell Dave|went wrong/.test(r.text), "being stopped by its caller is not a fault");
    assert.deepEqual(others(queue), [], "its place in the queue given back");

    // Its turn comes when the holder is done: Blender starts, and then the caller leaves.
    const ac2 = new AbortController();
    const said: string[] = [];
    const r2 = await run(argv, {
      signal: ac2.signal,
      onWait: () => { said.push("waiting"); holder.release(); },
      // The caller leaves once Blender (the stand-in) is running, however long it takes to start on a busy PC.
      onStart: (view) => {
        said.push(`started ${view}`);
        const started = setInterval(() => { if (fs.existsSync(log) && /^start /m.test(fs.readFileSync(log, "utf8"))) { clearInterval(started); ac2.abort(new Error("the test left")); } }, 50);
      },
    });
    assert.deepEqual(said, ["waiting", "started front"]);
    assert.equal(r2.text, "The render was stopped: the test left.", JSON.stringify(r2.json));
    assert.match(fs.readFileSync(log, "utf8"), /^start \d+ \d+$/m, "the Blender it started was the stand-in, not the real one");
    assert.equal(r2.exit, 1);
    assert.deepEqual(others(queue), [], "its turn given back");
    assert.deepEqual(fs.readdirSync(dir).filter((f) => f.endsWith(".png")), [], "nothing written");
  } finally {
    restore();
    endLeftovers(queue);
    holder.release();
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
  }
});

test("render: each picture's line says how long it waited for its turn and when the CPU rendered it instead of the graphics card", () => {
  const base = { out: "C:/jobs/King - approval - front.png", width: 64, height: 43, samples: 1, renderSeconds: 2.04, seconds: 14.23, materials: {}, frame: [80, 85, 44] as [number, number, number] };
  assert.deepEqual(pictureLines("front", { ...base, device: "OPTIX" }), ["  front     64 x 43  14.2 s (rendering 2.0 s on OPTIX)  C:/jobs/King - approval - front.png"], "no wait, no fall back: one line, as tools/render.ts prints it");
  const note = "Waiting for another render to finish: Codey Gerarden - Bed King 80x85 v1 r2, iso-left (rendering since 19:42). One Blender at a time on this PC, so renders never fight over the graphics card.";
  const fallback = "The graphics card could not render this picture (GPU: Illegal address in CUDA queue), so it was rendered on the CPU instead.";
  const lines = pictureLines("iso-right", { ...base, device: "CPU", waitedSeconds: 11.6, waitNote: note, fallback });
  assert.deepEqual(lines, [
    "  iso-right 64 x 43  14.2 s (rendering 2.0 s on CPU)  C:/jobs/King - approval - front.png",
    "            Waited 12 s for its turn: waiting for another render to finish: Codey Gerarden - Bed King 80x85 v1 r2, iso-left (rendering since 19:42). One Blender at a time on this PC, so renders never fight over the graphics card.",
    `            ${fallback}`,
  ]);
  for (const l of lines) assert.ok(!l.includes(EM_DASH), "an em dash");
});
