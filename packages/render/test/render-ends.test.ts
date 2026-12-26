// A render always ends, or says why (step 2.52; E47, E48): whatever the program
// it started leaves behind, whenever its caller gives up, and also when the
// watchdog or this program itself stands still. After each, the queue is free.
// Each "Blender" here is a small node script, in a queue of its own.
//
// A watchdog is made to stand still by a file loaded into it (NODE_OPTIONS),
// which blocks its thread when its Blender asks: the same on every system.
import { spawnSync } from "node:child_process";
import { after, describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { renderDesign } from "@gerarden-cad/render";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-ends-")), helpers = path.join(dir, "helpers");
const king = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../../../fixtures/beds/king.design.json"), "utf8"));
/** How long a program left behind, or a watchdog standing still, lasts, seconds: a render that waits for it is caught by the clock. */
const LEFT = 60;
const block = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const seen = async (file: string) => { while (!fs.existsSync(file)) await new Promise((r) => setTimeout(r, 20)); };

// The work folders of these renders go in this test's own folder.
for (const k of ["TMPDIR", "TEMP", "TMP"]) process.env[k] = dir;
fs.writeFileSync(path.join(dir, "loaded.mjs"), `import fs from "node:fs";
const out = process.argv.find((a) => a.endsWith(".png"));
if (/watchdog\\.ts$/.test(process.argv[1] ?? "") && out) {
  const block = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  if (out.endsWith("broken.png")) process.exit(9);
  fs.writeFileSync(out + ".watched", "");
  // Blocked after the look at the pipes, so on waking its timers come before what it missed.
  setInterval(() => setImmediate(() => { if (fs.existsSync(out + ".stall") && !fs.existsSync(out + ".still")) { const s = Number(fs.readFileSync(out + ".stall", "utf8")); if (s) { fs.writeFileSync(out + ".still", ""); block(s * 1000); } } }), 20).unref();
  // Says its first line in two pieces, cut inside the number.
  if (out.endsWith("halves.png")) { const write = process.stdout.write.bind(process.stdout); process.stdout.write = (s, ...a) => { const at = /STARTED \\d/.exec(s); if (!at) return write(s, ...a); const n = at.index + at[0].length; write(s.slice(0, n)); block(500); return write(s.slice(n), ...a); }; }
}
`);
process.env.NODE_OPTIONS = `--import=${pathToFileURL(path.join(dir, "loaded.mjs")).href}`;
// One "Blender" for all: it runs the script named after its picture.
process.env.BLENDER = path.join(dir, "blender.mjs");
fs.writeFileSync(process.env.BLENDER, `import path from "node:path"; import { pathToFileURL } from "node:url";
if (process.argv.includes("--version")) { console.log("Blender 4.5.3"); process.exit(0); }
await import(pathToFileURL(process.argv.find((a) => a.endsWith(".png")).replace(/png$/, "mjs")).href);
`);
after(() => {
  // An empty line is no program number: 0 would end this whole test.
  if (fs.existsSync(helpers)) for (const pid of fs.readFileSync(helpers, "utf8").split("\n").map(Number).filter((n) => n > 0)) try { process.kill(pid); } catch { /* gone */ }
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

type Options = { timeoutSeconds: number; device?: "auto" | "cpu"; signal?: AbortSignal; onStart?: () => void };
/** Renders with this script as Blender: what was said, how long it took, seconds, and how often Blender was started. */
async function render(name: string, script: string, o: Options) {
  const out = path.join(dir, `${name}.png`), queue = path.join(dir, `queue-${name}`);
  fs.writeFileSync(path.join(dir, `${name}.mjs`), `import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
const out = ${JSON.stringify(out)}, queue = ${JSON.stringify(queue)}, work = path.dirname(process.argv[process.argv.indexOf("--") + 1]);
fs.appendFileSync(out + ".starts", process.pid + "\\n");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Leaves a program behind that holds the output and runs this. */
const leave = (js = "", cwd = undefined) => { const h = spawn(process.execPath, ["-e", js + ";setTimeout(() => process.exit(), ${LEFT * 1000})"], { cwd, detached: true, windowsHide: true, stdio: ["ignore", "inherit", "inherit"] }); fs.appendFileSync(${JSON.stringify(helpers)}, h.pid + "\\n"); h.unref(); };
/** Makes the watchdog stand still for so many seconds, and waits until it does. */
const still = async (s) => { fs.writeFileSync(out + ".stall", String(s)); while (!fs.existsSync(out + ".still")) await sleep(20); };
const picture = () => { fs.writeFileSync(out, "a picture"); console.log("IVALDI WROTE " + out); };
const forever = () => setTimeout(() => {}, ${LEFT * 1000});
${script}`);
  process.env.IVALDI_RENDER_QUEUE = queue; // read before the first wait, so renders side by side each have their own
  const t0 = Date.now();
  const said = await renderDesign(king, { view: "front", out, width: 64, samples: 1, device: "cpu", ...o }).then(() => "made", (e: Error) => e.message);
  const seconds = (Date.now() - t0) / 1000;
  assert.deepEqual(fs.existsSync(queue) ? fs.readdirSync(queue) : [], [], "the queue is free for the next render");
  assert.ok(seconds < LEFT * 0.75, `it waited ${seconds} s`);
  const starts = fs.existsSync(`${out}.starts`) ? fs.readFileSync(`${out}.starts`, "utf8").trim().split("\n").length : 0;
  return { said, seconds, starts, out };
}
const TIME_UP = /^Blender ran past its time limit \(3 s\) and was stopped/;

describe("a render always ends", { concurrency: 3, timeout: 240_000 }, () => {
  test("when its Blender ends, also when a program Blender started still holds its output", async () => {
    const r = await render("left", `leave(); console.log("IVALDI FAILED on purpose"); process.exitCode = 1;`, { timeoutSeconds: 60 });
    assert.equal(r.said, "Blender could not render: on purpose");
  });

  test("when its time is up, also when a program Blender started still holds its output", async () => {
    assert.match((await render("late", `leave(); forever();`, { timeoutSeconds: 3 })).said, TIME_UP);
  });

  test("the last words are heard, however long the output goes on", async () => {
    const r = await render("words", `leave("let n = 0; const t = setInterval(() => { console.log(++n < 12 ? 'Sample ' + n : 'IVALDI FAILED the last words'); if (n === 12) clearInterval(t); }, 500)"); process.exitCode = 1;`, { timeoutSeconds: 60 });
    assert.equal(r.said, "Blender could not render: the last words");
  });

  test("a program left behind that never stops talking does not hold it", async () => {
    const r = await render("talks", `leave("setInterval(() => console.log('Sample'), 200)"); console.log("IVALDI FAILED on purpose"); process.exitCode = 1;`, { timeoutSeconds: 60 });
    assert.equal(r.said, "Blender could not render: on purpose");
  });

  test("when the watchdog stands still: its time is up, and Blender is ended", async () => {
    assert.match((await render("still", `await still(${LEFT}); forever();`, { timeoutSeconds: 3 })).said, TIME_UP);
  });

  test("a stop while the watchdog stands still says stopped, and does not wait for the time limit", async () => {
    const stop = new AbortController();
    const going = render("still-stop", `await still(${LEFT}); forever();`, { timeoutSeconds: 600, signal: stop.signal });
    await seen(path.join(dir, "still-stop.png.still"));
    stop.abort(new Error("the page was closed"));
    assert.equal((await going).said, "The render was stopped: the page was closed.");
  });

  test("a picture finished while the watchdog stands still is a picture, not out of time", async () => {
    assert.equal((await render("still-good", `await still(${LEFT}); picture();`, { timeoutSeconds: 3 })).said, "made");
  });

  test("a picture finished while the watchdog stood still for a while is a picture, not out of time", async () => {
    assert.equal((await render("woke-good", `await still(6); picture();`, { timeoutSeconds: 3 })).said, "made");
  });

  test("a stop just as its turn comes starts no Blender", async () => {
    const stop = new AbortController();
    const r = await render("stopped", `forever();`, { timeoutSeconds: 60, signal: stop.signal, onStart: () => stop.abort(new Error("the page was closed")) });
    assert.equal(r.said, "The render was stopped: the page was closed.");
    assert.ok(!fs.existsSync(`${r.out}.watched`), "a watchdog was started, to start Blender");
  });

  test("a stop after the graphics card failed starts no second Blender on the processor", async () => {
    const stop = new AbortController();
    const going = render("second", `leave("setInterval(() => console.log('Sample'), 200)"); console.log("IVALDI DEVICE FAILED GPU a fault"); process.exitCode = 1; process.on("exit", () => fs.writeFileSync(out + ".gone", ""));`, { timeoutSeconds: 60, device: "auto", signal: stop.signal });
    await seen(path.join(dir, "second.png.gone"));
    // The talking program holds the output about 10 seconds: by now the watchdog has gone too.
    setTimeout(() => stop.abort(new Error("the page was closed")), 3000);
    const r = await going;
    assert.deepEqual([r.said, r.starts], ["The render was stopped: the page was closed.", 1]);
  });

  test("Blender's number is read from a whole line, never from half of one", async () => {
    const r = await render("halves", `await sleep(1500); const t = JSON.parse(fs.readFileSync(path.join(queue, fs.readdirSync(queue)[0]), "utf8")); console.log("IVALDI FAILED the ticket names " + (t.blender?.pid === process.pid ? "this Blender" : "program " + t.blender?.pid)); process.exitCode = 1;`, { timeoutSeconds: 60 });
    assert.equal(r.said, "Blender could not render: the ticket names this Blender");
  });

  test("a work folder that cannot be cleared does not hide the picture", async () => {
    // Held by a program left in it (Windows), or by a folder nothing may be taken out of (elsewhere).
    const r = await render("held", `const d = path.join(work, "held"); fs.mkdirSync(d); fs.writeFileSync(path.join(d, "x"), ""); fs.writeFileSync(out + ".work", d); leave("", d); fs.chmodSync(d, 0o500); picture();`, { timeoutSeconds: 60 });
    const held = fs.readFileSync(`${r.out}.work`, "utf8");
    assert.ok(fs.existsSync(held), "the folder was cleared after all, so nothing was tried");
    fs.chmodSync(held, 0o700);
    assert.equal(r.said, "made");
  });
});

// These hold this whole program still, or count its timers: one at a time.
test("when this program itself stood still past the limit, a good picture is a picture, and a watchdog that broke is not a time limit", { timeout: 120_000 }, async () => {
  let started = 0;
  const onStart = () => { if (++started === 2) setImmediate(() => block(19_000)); };
  const [good, broken] = await Promise.all([render("here", `picture();`, { timeoutSeconds: 3, onStart }), render("broken", ``, { timeoutSeconds: 3, onStart })]);
  assert.equal(good.said, "made");
  assert.match(broken.said, /^Blender did not write .*\(exit 9\)/);
});

test("words said while this program stood still are heard", { timeout: 120_000 }, async () => {
  const going = render("deaf", `fs.writeFileSync(out + ".watchdog", String(process.ppid)); leave("setTimeout(() => console.log('IVALDI FAILED the last words'), 1500)"); process.exitCode = 1;`, { timeoutSeconds: 60 });
  await seen(path.join(dir, "deaf.png.watchdog"));
  const pid = Number(fs.readFileSync(path.join(dir, "deaf.png.watchdog"), "utf8"));
  for (;;) { try { process.kill(pid, 0); } catch { break; } await new Promise((r) => setTimeout(r, 5)); }
  // After a look at the pipes, so the next thing on waking is a timer.
  await new Promise<void>((r) => setImmediate(() => { block(3000); r(); }));
  assert.equal((await going).said, "Blender could not render: the last words");
});

test("a finished or stopped render leaves no timer behind", { timeout: 120_000 }, async () => {
  const timers = () => process.getActiveResourcesInfo().filter((x) => x === "Timeout").length;
  const before = timers();
  assert.equal((await render("timers", `picture();`, { timeoutSeconds: 60 })).said, "made");
  assert.ok(timers() <= before, `${timers()} timers, ${before} before`);
  const stop = new AbortController(), going = render("timers-stop", `fs.writeFileSync(out + ".on", ""); forever();`, { timeoutSeconds: 60, signal: stop.signal });
  await seen(path.join(dir, "timers-stop.png.on"));
  stop.abort(new Error("the page was closed"));
  assert.equal((await going).said, "The render was stopped: the page was closed.");
  assert.ok(timers() <= before, `${timers()} timers, ${before} before`);
});

test("a time limit that is no time, or longer than a timer can hold, is refused before a turn is taken", async () => {
  for (const timeoutSeconds of [0, -1, NaN, Infinity, 2147475]) {
    const r = await render("limit", `picture();`, { timeoutSeconds });
    assert.match(r.said, /^The time limit of a render must be more than 0 and at most 2147468 seconds, not /);
    assert.ok(!fs.existsSync(path.join(dir, "queue-limit")), "it took a place in the queue");
  }
});

test("a Blender that cannot be started when asked its version says why", async () => {
  const file = path.join(dir, "not-a-program.exe"), keep = process.env.BLENDER;
  fs.writeFileSync(file, "not a program", { mode: 0o644 });
  process.env.BLENDER = file;
  try { await assert.rejects(renderDesign(king, { view: "front", out: path.join(dir, "none.png"), width: 64 }), /^Error: Blender did not say its version: .+/); }
  finally { process.env.BLENDER = keep; }
});

// Step 2.53: on a busy Windows computer Node itself stood still inside process.exit, in 7 of 443 runs of the stand-in, its picture written and said; in none of 444 that ended by themselves.
test("the tests' stand-in Blender ends by itself once its picture is made, never through process.exit", () => {
  const model = path.join(dir, "stand-in.glb"), scene = path.join(dir, "stand-in.json"), out = path.join(dir, "stand-in.png");
  fs.writeFileSync(model, "");
  fs.writeFileSync(scene, JSON.stringify({ width: 6, height: 4 }));
  const r = spawnSync(process.execPath, ["--import=data:text/javascript,process.exit=()=>{process.exitCode=9}", path.join(import.meta.dirname, "stub-blender.mjs"), "--", model, "approval", "front", out, "--scene", scene], { encoding: "utf8", timeout: 60_000 });
  assert.equal(r.status, 0, `${r.stdout}${r.stderr}`);
  assert.match(r.stdout, /^IVALDI WROTE /m);
  assert.ok(fs.existsSync(out));
});
