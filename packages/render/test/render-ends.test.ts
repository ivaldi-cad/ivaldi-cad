// A render always ends, or says why (step 2.52; E47, E48): whatever the program
// it started leaves behind, whenever its caller gives up, and also when the
// watchdog itself stands still. After each, the queue is free for the next one.
// Each "Blender" here is a small node script, in a queue of this test's own.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { renderDesign } from "@gerarden-cad/render";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-ends-")), queue = path.join(dir, "queue");
process.env.IVALDI_RENDER_QUEUE = queue;
const king = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../../../fixtures/beds/king.design.json"), "utf8"));
/** How long a program left behind lives, seconds: a render that waits for it is caught by the clock. */
const LEFT = 40;
const helpers = path.join(dir, "helpers");
after(() => {
  if (fs.existsSync(helpers)) for (const pid of fs.readFileSync(helpers, "utf8").trim().split("\n")) try { process.kill(Number(pid)); } catch { /* gone */ }
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

/** Renders with this script as Blender: what was said, and how long it took, seconds. */
async function render(name: string, script: string, o: { timeoutSeconds: number; signal?: AbortSignal; onStart?: () => void }) {
  const file = path.join(dir, `${name}.mjs`);
  fs.writeFileSync(file, `import { spawn } from "node:child_process";
import fs from "node:fs";
if (process.argv.includes("--version")) { console.log("Blender 4.5.3"); process.exit(0); }
const leave = () => { const h = spawn(process.execPath, ["-e", "setTimeout(() => {}, ${LEFT * 1000})"], { detached: true, stdio: ["ignore", "inherit", "inherit"] }); fs.appendFileSync(${JSON.stringify(helpers)}, h.pid + "\\n"); h.unref(); };
${script}`);
  process.env.BLENDER = file;
  const t0 = Date.now();
  const said = await renderDesign(king, { view: "front", out: path.join(dir, `${name}.png`), width: 64, samples: 1, device: "cpu", ...o }).then(() => "made", (e: Error) => e.message);
  assert.deepEqual(fs.readdirSync(queue), [], "the queue is free for the next render");
  return { said, seconds: (Date.now() - t0) / 1000 };
}

test("a render ends when its Blender ends, also when a program Blender started still holds its output", { timeout: 120_000 }, async () => {
  const r = await render("left", `leave(); console.log("IVALDI FAILED on purpose"); process.exitCode = 1;`, { timeoutSeconds: 60 });
  assert.equal(r.said, "Blender could not render: on purpose");
  assert.ok(r.seconds < LEFT / 2, `it waited ${r.seconds} s for the program left behind`);
});

test("a render whose time is up ends and says so, also when a program Blender started still holds its output", { timeout: 120_000 }, async () => {
  const r = await render("late", `leave(); setInterval(() => {}, 1000);`, { timeoutSeconds: 3 });
  assert.match(r.said, /^Blender ran past its time limit \(3 s\) and was stopped/);
  assert.ok(r.seconds < LEFT / 2, `it waited ${r.seconds} s for the program left behind`);
});

test("a render stopped just as its turn comes is stopped, not left to run to its time limit", { timeout: 120_000 }, async () => {
  const stop = new AbortController();
  const r = await render("stopped", `setInterval(() => {}, 1000);`, { timeoutSeconds: 40, signal: stop.signal, onStart: () => stop.abort(new Error("the page was closed")) });
  assert.equal(r.said, "The render was stopped: the page was closed.");
});

test("a render ends and says so when the watchdog itself stands still", { timeout: 120_000 }, async () => {
  // Windows cannot hold a program still: there the watchdog ends it, with the same words.
  const r = await render("still", `try { process.kill(process.ppid, "SIGSTOP"); } catch {} setTimeout(() => {}, ${LEFT * 1000}); setTimeout(() => { try { process.kill(process.ppid, "SIGCONT"); } catch {} }, ${(LEFT - 1) * 1000});`, { timeoutSeconds: 3 });
  assert.match(r.said, /^Blender ran past its time limit \(3 s\) and was stopped/);
  assert.ok(r.seconds < LEFT - 5, `it waited ${r.seconds} s`);
});

test("a Blender that cannot be started when asked its version says why", async () => {
  const file = path.join(dir, "not-a-program.exe");
  fs.writeFileSync(file, "not a program", { mode: 0o644 });
  process.env.BLENDER = file;
  await assert.rejects(renderDesign(king, { view: "front", out: path.join(dir, "none.png"), width: 64 }), /^Error: Blender did not say its version: .+/);
});
