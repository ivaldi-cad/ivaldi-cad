// One Blender at a time on this PC (packages/render queue.ts): a render the
// connector runs takes its turn like any other. While it waits, its beats say
// so, naming the render it waits for; when its turn comes a beat says Blender
// has started; and when the client cancels the call, or goes away, the render
// stops and gives back its place, so nothing is left waiting or rendering for
// nobody. These tests never finish a render: a ticket the test writes holds the
// card in a queue of their own (IVALDI_RENDER_QUEUE), and each render is stopped
// before its turn or as Blender starts. The Blender they start is the tests'
// stand-in (packages/render/test/stub-blender.mjs, through BLENDER), never the
// real one: a real Blender in a queue of its own would share the graphics card
// with the real renders in other test files (QA M28, 9 Dec 2026).
import { after, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const SERVER = path.join(ROOT, "packages/mcp/src/server.ts");
const KING = path.join(ROOT, "goldens/beds/codey-king-v1r2.design.json");
const EM_DASH = String.fromCharCode(0x2014);
const HOLDER = "A test holding the card";
const PREFIX = "Rendering the front view of codey-king-v1r2.design.json in Blender: ";

const ROOT_TMP = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-mcp-turn-"));
const temp = () => fs.mkdtempSync(path.join(ROOT_TMP, "t-"));
const cleanup = () => {
  try { fs.rmSync(ROOT_TMP, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }); } catch (err) {
    process.stderr.write(`render-turn.test: could not delete ${ROOT_TMP}: ${(err as Error).message}\n`);
  }
};
process.once("exit", cleanup);
after(cleanup);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === "EPERM"; } };

function holdCard(queue: string) {
  fs.mkdirSync(queue, { recursive: true });
  const file = path.join(queue, "000000000000000-000000-holder.json");
  const now = Date.now();
  fs.writeFileSync(file, JSON.stringify({ pid: process.pid, what: HOLDER, since: now, held: now, until: now + 600000 }));
  const keep = setInterval(() => { const t = new Date(); try { fs.utimesSync(file, t, t); } catch { /* released */ } }, 2000);
  return { release: () => { clearInterval(keep); fs.rmSync(file, { force: true }); } };
}
function others(queue: string): { name: string; pid?: number }[] {
  if (!fs.existsSync(queue)) return [];
  return fs.readdirSync(queue).filter((n) => n.endsWith(".json") && !n.includes("holder")).map((name) => {
    try { return { name, pid: (JSON.parse(fs.readFileSync(path.join(queue, name), "utf8")) as { pid?: number }).pid }; } catch { return { name }; }
  });
}
const live = (queue: string) => others(queue).filter((t) => typeof t.pid === "number" && t.pid !== process.pid && alive(t.pid));
function endLeftovers(queue: string) {
  for (const t of live(queue)) { try { process.kill(t.pid!); } catch { /* gone */ } }
}
async function until(ok: () => boolean, ms: number, why: () => string) {
  const end = Date.now() + ms;
  while (!ok()) {
    if (Date.now() > end) assert.fail(why());
    await sleep(100);
  }
}

async function open(queue: string) {
  const env = { ...process.env, IVALDI_DATA: temp(), IVALDI_BACKUP: "off", IVALDI_PROGRESS_MS: "250", IVALDI_RENDER_QUEUE: queue,
    BLENDER: path.join(ROOT, "packages/render/test/stub-blender.mjs"), IVALDI_STUB_BLENDER_SECONDS: "600" } as Record<string, string>;
  const client = new Client({ name: "ivaldi-turn-test", version: "0.0.0" });
  const transport = new StdioClientTransport({ command: process.execPath, args: [SERVER, "--internal"], env, cwd: os.tmpdir(), stderr: "pipe" });
  await client.connect(transport);
  transport.stderr?.on("data", () => {});
  return { client, pid: transport.pid! };
}
async function shut(c: Client) {
  const keep = setInterval(() => {}, 1000);
  try { await c.close(); } finally { clearInterval(keep); }
}

type Beat = { progress: number; message?: string };
/** Starts a 64 px front render of the king; its beats' words, as they come. */
function startRender(c: Client, out: string, signal?: AbortSignal) {
  const beats: string[] = [];
  const call = c.callTool({ name: "ivaldi_render", arguments: { design: KING, view: "front", width: 64, samples: 1, out } }, undefined, {
    timeout: 120000, resetTimeoutOnProgress: true, onprogress: (p: Beat) => { beats.push(p.message ?? ""); }, ...(signal ? { signal } : {}),
  });
  call.catch(() => {}); // looked at by the test when it means to
  return { beats, call };
}
/** The last few beats, for a failure message. */
const lastBeats = (beats: string[]) => `${beats.length} beats, the last: ${JSON.stringify(beats.slice(-3))}`;
const WAITING = new RegExp(`^${PREFIX.replace(/[.]/g, "\\.")}waiting for another render to finish: A test holding the card \\(rendering since \\d\\d:\\d\\d\\)\\. One Blender at a time on this PC, so renders never fight over the graphics card\\. Waited \\d+ s so far\\.$`);

test("render: while it waits the beats say what for; the client cancels and the render gives back its place", { timeout: 300000 }, async () => {
  const queue = path.join(temp(), "queue");
  const holder = holdCard(queue);
  const { client, pid } = await open(queue);
  try {
    const ac = new AbortController();
    const { beats, call } = startRender(client, temp(), ac.signal);
    await until(() => beats.some((b) => WAITING.test(b)), 90000, () => `no beat said it was waiting. ${lastBeats(beats)}`);
    await until(() => beats.filter((b) => WAITING.test(b)).length >= 2, 10000, () => `the waiting beats did not go on. ${lastBeats(beats)}`);
    for (const b of beats) {
      assert.ok(b.startsWith(PREFIX), `every beat names the render: ${b}`);
      assert.ok(!b.includes(EM_DASH), `an em dash: ${b}`);
    }
    assert.equal(live(queue).length, 1, "the render has its place in the queue");
    ac.abort();
    await assert.rejects(call, /abort/i);
    await until(() => others(queue).length === 0, 15000, () => `the cancelled render is still in the queue: ${JSON.stringify(others(queue))}`);
    // The connector itself is still there, and answers.
    const check = (await client.callTool({ name: "ivaldi_check", arguments: { design: KING } })) as unknown as { structuredContent: { result: string } };
    assert.equal(check.structuredContent.result, "pass");
    assert.ok(alive(pid));
  } finally {
    holder.release();
    await shut(client);
    endLeftovers(queue);
  }
});

test("render: a beat says when its turn comes; the client goes away and nothing is left rendering", { timeout: 300000 }, async () => {
  const queue = path.join(temp(), "queue");
  const out = temp();
  const holder = holdCard(queue);
  const { client, pid } = await open(queue);
  try {
    const { beats } = startRender(client, out);
    await until(() => beats.some((b) => WAITING.test(b)), 90000, () => `no beat said it was waiting. ${lastBeats(beats)}`);
    holder.release();
    const TURN = new RegExp(`^${PREFIX.replace(/[.]/g, "\\.")}its turn came after \\d+ s of waiting: Blender has started\\.$`);
    await until(() => beats.some((b) => TURN.test(b)), 30000, () => `no beat said its turn came. ${lastBeats(beats)}`);
    const at = beats.findIndex((b) => TURN.test(b));
    await until(() => beats.length > at + 2, 10000, () => `the beats stopped after its turn came: ${lastBeats(beats)}`);
    for (const b of beats.slice(at + 1)) assert.match(b, new RegExp(`^${PREFIX.replace(/[.]/g, "\\.")}\\d+ s so far\\.$`), "after its turn the beats no longer say it is waiting");
    // The client goes away while Blender runs.
    await shut(client);
    await until(() => !alive(pid), 15000, () => "the connector is still running after its client went away");
    await until(() => live(queue).length === 0, 15000, () => `a render is still in the queue after its client went away: ${JSON.stringify(live(queue))}`);
    // Not only killed: the connector saw its client go, stopped the render, and the render gave back its turn.
    assert.deepEqual(others(queue), [], "the render gave back its turn");
    await sleep(500);
    assert.deepEqual(fs.readdirSync(out).filter((f) => f.endsWith(".png")), [], "nothing written");
  } finally {
    holder.release();
    await shut(client);
    endLeftovers(queue);
  }
});
