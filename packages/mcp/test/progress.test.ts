// Long jobs and the client's time limit (docs/phase6/end-to-end.md, "what an
// agent still cannot do", 6): shop files and renders run far past the MCP
// client's default 60 s, so when the client asks for progress (a progressToken)
// the connector sends a beat while the command runs, with plain words saying
// what it is doing. A client that resets its time limit on progress then keeps
// waiting. The server is the real one over stdio; IVALDI_PROGRESS_MS makes the
// beats 1/4 s apart, so a client limit of 5 s (20 beats, room for a loaded PC)
// shows the difference in seconds, not minutes. On a faster PC (Dave's desktop,
// 13 Dec 2026) the king's shop files and a 1024 px render finished in about 3-1/2 s,
// under the limit, so the tests proved nothing there and failed: the jobs are now
// the king and the queen's shop files together, and a 2048 px render.
//
// Under load (another helper's Blender renders on the same PC) a picket bed's
// shop files took over 4 minutes, so each test has the suite's own 10 minutes,
// the long jobs are the smallest that still run past the limit, and a call that
// gives up says how many beats came and the longest wait between them.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { BEAT_MS } from "../src/index.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const SERVER = path.join(ROOT, "packages/mcp/src/server.ts");
// A picket bed: its shop files (with its drawing set) take about 14 s on a busy PC, the smallest
// shop job that is still well past the limit. A platform bed's (no drawing set yet) take about 5 s.
const KING = path.join(ROOT, "goldens/beds/codey-king-v1r2.design.json");
const QUEEN = path.join(ROOT, "goldens/beds/codey-queen-v1r2.design.json");
const EM_DASH = String.fromCharCode(0x2014);
/** The client's time limit in these tests: short, but 20 beats long. */
const LIMIT = 5000;
/** The suite's own limit for a test (tools/test.mjs). */
const SUITE = 600000;

// Every folder these tests make is inside one, deleted at the end, and on exit
// too: the SDK's close() waits on a timer that does not keep Node running, so a
// process can end inside an after hook without an error and leave the folder.
const ROOT_TMP = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-mcp-progress-"));
const temp = () => fs.mkdtempSync(path.join(ROOT_TMP, "t-"));
const cleanup = () => {
  try { fs.rmSync(ROOT_TMP, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }); } catch (err) {
    process.stderr.write(`progress.test: could not delete ${ROOT_TMP}: ${(err as Error).message}\n`);
  }
};
process.once("exit", cleanup);
after(cleanup);

type Beat = { progress: number; total?: number; message?: string };
type Answer = { isError?: boolean; content: { type: string; text: string }[]; structuredContent?: any };

let data = "";
async function open(): Promise<Client> {
  data = temp();
  const env = { ...process.env, IVALDI_DATA: data, IVALDI_BACKUP: "off", IVALDI_PROGRESS_MS: "250" } as Record<string, string>;
  const client = new Client({ name: "ivaldi-progress-test", version: "0.0.0" });
  const transport = new StdioClientTransport({ command: process.execPath, args: [SERVER, "--internal"], env, cwd: os.tmpdir(), stderr: "pipe" });
  await client.connect(transport);
  // Read what the server writes to standard error: an unread pipe can stop the child's close from ever being seen.
  transport.stderr?.on("data", () => {});
  return client;
}
/** Closes the client, keeping Node running until it has (see cleanup). */
async function shut(c: Client) {
  const keep = setInterval(() => {}, 1000);
  try { await c.close(); } finally { clearInterval(keep); }
}

/** The longest wait between the call, its beats and the end, in ms. */
function longestWait(times: number[]): number {
  return times.slice(1).reduce((m, t, i) => Math.max(m, t - times[i]!), 0);
}
/** Why a call that waits on beats gave up, in plain words. */
function gaveUp(name: string, beats: number, waited: number, limit: number, ms: number): string {
  const why = beats === 0 ? "No beat came at all: the connector is not sending progress for this tool."
    : waited >= limit ? `The beats came too far apart for the client's limit (they are sent every 1/4 s here; a PC under heavy load can hold them up).`
      : "The beats came in time, so the client gave up for another reason.";
  return `${name} gave up after ${ms} ms: ${beats} beat${beats === 1 ? "" : "s"}, the longest wait for one ${waited} ms against the client's limit of ${limit} ms. ${why}`;
}

/** A call with a short time limit that resets on progress; the beats it got, how long it took, and the longest wait between beats. */
async function withBeats(c: Client, name: string, args: Record<string, unknown>, timeout: number) {
  const beats: Beat[] = [];
  const t0 = Date.now();
  const at = [t0];
  try {
    const r = (await c.callTool({ name, arguments: args }, undefined, { timeout, resetTimeoutOnProgress: true, onprogress: (p: Beat) => { beats.push(p); at.push(Date.now()); } })) as Answer;
    return { r, beats, ms: Date.now() - t0, waited: longestWait(at) };
  } catch (err) {
    const end = Date.now();
    throw new Error(`${gaveUp(name, beats.length, longestWait([...at, end]), timeout, end - t0)} (${(err as Error).message})`);
  }
}
function beatsSay(beats: Beat[], words: RegExp, what: string) {
  assert.ok(beats.length >= 2, `${what}: ${beats.length} beats`);
  for (let i = 1; i < beats.length; i++) assert.ok(beats[i]!.progress > beats[i - 1]!.progress, `${what}: progress goes up`);
  for (const b of beats) {
    assert.match(b.message ?? "", words, `${what}: the beat says what it is doing`);
    assert.ok(!(b.message ?? "").includes(EM_DASH), `${what}: an em dash in a beat`);
  }
}

test("a beat at least every 10 s by default; a call that gives up says how the beats went", () => {
  assert.ok(BEAT_MS > 0 && BEAT_MS <= 10000, `BEAT_MS ${BEAT_MS}`);
  assert.equal(longestWait([0, 250, 500, 6200, 6450]), 5700);
  assert.match(gaveUp("ivaldi_shop", 0, 5000, 5000, 5003), /0 beats.*No beat came at all/);
  assert.match(gaveUp("ivaldi_shop", 23, 5700, 5000, 11000), /23 beats, the longest wait for one 5700 ms against the client's limit of 5000 ms\. The beats came too far apart/);
});

test("shop files: with a 5 s client limit the call finishes with progress, the beats saying what it is making; without progress the client gives up", { timeout: SUITE }, async () => {
  const c = await open();
  try {
    const { r, beats, ms, waited } = await withBeats(c, "ivaldi_shop", { pieces: [{ design: KING, qty: 1, tag: "King" }, { design: QUEEN, qty: 1, tag: "Queen" }], drawn: "Claude", out: temp(), why: "progress test" }, LIMIT);
    assert.notEqual(r.isError, true, r.content.map((x) => x.text).join("\n"));
    assert.ok(ms > LIMIT, `the job took ${ms} ms: longer than the client's limit, so only the beats kept it waiting`);
    assert.ok(waited < LIMIT, `the longest wait for a beat was ${waited} ms`);
    assert.ok(r.structuredContent.files.length > 0);
    beatsSay(beats, /shop files/i, "shop");

    // No progress asked for: the client gives up at its limit. The smallest shop job (a platform bed's,
    // about 5 s) against a 1 s limit: with no beats in play, a slower PC only makes this surer.
    const small = path.join(data, "Bed Queen v1.json"); // in the data folder: the connector writes a design nowhere else (QA H1)
    const made = (await c.callTool({ name: "ivaldi_new", arguments: { template: "bed.platform@1", params: { size: "queen", finish: "black-matte" }, customer: "Progress Test", job: "Beds", item: "Bed Queen", by: "Claude", why: "progress test", out: small } })) as Answer;
    assert.notEqual(made.isError, true, made.content.map((x) => x.text).join("\n"));
    await assert.rejects(c.callTool({ name: "ivaldi_shop", arguments: { pieces: [{ design: small }], drawn: "Claude", out: temp(), why: "progress test" } }, undefined, { timeout: 1000 }),
      /timed out/i, "without progress the client's limit runs out");
    // The connector still finishes that job; wait for its files to be recorded before closing, so nothing is left writing.
    const deadline = Date.now() + 300000;
    const recorded = async () => ((await c.callTool({ name: "ivaldi_history", arguments: { job: small } })) as Answer).structuredContent.entries.some((e: any) => e.kind === "output");
    while (!(await recorded())) {
      assert.ok(Date.now() < deadline, "the timed-out shop job never finished");
      await new Promise((ok) => setTimeout(ok, 1000));
    }
  } finally { await shut(c); }
});

test("render: the beats name the view being rendered, and the client keeps waiting past its limit", { timeout: SUITE }, async () => {
  const c = await open();
  try {
    // A render that surely outlasts the limit (10 Dec: a 64 px, 1 sample render now takes 3-1/2 s on this laptop, under the 5 s
    // limit, so the test proved nothing; 1024 px at 128 samples takes about 12 s there, but 3-1/2 s on Dave's desktop, so 2048 px).
    const { r, beats, ms, waited } = await withBeats(c, "ivaldi_render", { design: KING, view: "front", width: 2048, samples: 128, out: temp() }, LIMIT);
    assert.notEqual(r.isError, true, r.content.map((x) => x.text).join("\n"));
    assert.ok(ms > LIMIT, `the render took ${ms} ms`);
    assert.ok(waited < LIMIT, `the longest wait for a beat was ${waited} ms`);
    assert.equal(r.structuredContent.files.length, 1);
    beatsSay(beats, /rendering the front view/i, "render");
    // A fast tool sends no beats and answers as before.
    const quick = await withBeats(c, "ivaldi_check", { design: KING }, 60000);
    assert.equal(quick.r.structuredContent.result, "pass");
    assert.deepEqual(quick.beats, [], "no beats for a quick tool");
  } finally { await shut(c); }
});
