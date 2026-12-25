// Step AI1: the talk each AI's app really had with the connector (every-ai/*.json, written down on 25 Dec 2026 with every id
// and folder taken out), said again letter for letter to the real program, with no AI. Each makes the part, weight and cut
// list the commands make. The job is the one in docs/connect-your-ai.md. "after" is how many answers the app had when it spoke.
// "odd" is a second talk, said after the job with new ids: the longest list, a file that is not there, a box in the wrong place.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { run } from "@gerarden-cad/cli";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-every-ai-"));
after(() => fs.rmSync(root, { recursive: true, force: true }));
const SERVER = path.resolve(import.meta.dirname, "../src/server.ts"), TALKS = path.join(import.meta.dirname, "every-ai");
type Body = any;
interface Talk { app: string; says: { part: "job" | "odd"; after: number; send: { id?: string | number; method: string; params?: Body } }[] }

/** What was made, without the names of files and the numbers steps go by. */
const plain = (x: unknown): Body => JSON.parse(JSON.stringify(x, (k, v) => (["design", "id", "ids"].includes(k) ? undefined : v)));

let made: Promise<Record<string, Body>> | undefined;
/** The same job by command, once. */
const byCommand = () => made ??= (async () => {
  Object.assign(process.env, { IVALDI_DATA: path.join(root, "command"), IVALDI_BACKUP: "off" });
  const who = ["--by", "AI test", "--why", "trying the connector"];
  let file = "";
  const next = async (command: string, ...args: string[]) => {
    const r = await run([command, ...(file ? [file] : []), ...args, ...who]);
    assert.equal(r.exit, 0, r.text);
    file = r.json.file as string;
  };
  await next("new", "blank@1", "--customer", "Shop Stock", "--job", "Connector test", "--item", "Sample");
  await next("size", "add", "Deep", "value=3/4");
  await next("sketch", "add", "Outline", "plane=top", "at=0,0,0", "--rect", "0,0,6,4");
  await next("extrude", "add", "Block", "sketch=Outline", "distance=1");
  await next("sketch", "add", "Middle", "plane=top", "at=0,0,1", "--circle", "3,2,1/2");
  await next("hole", "add", "Drill", "sketch=Middle", "into=Block", "depth=Deep");
  await next("plate", "add", "Shelf", "stock=sheet 11ga", "plane=top", "at=0,0,1.1196", "w=12", "h=8");
  await next("flange", "add", "Lip", "plate=Shelf", "edge=bottom", "height=2", "angle=90");
  await next("member", "add", "Rail", "stock=tube 1x1 16ga", "from=0,4.5,0.5", "to=24,4.5,0.5");
  return Object.fromEntries(await Promise.all(["check", "parts", "cutlist"].map(async (c) => [c, plain((await run([c, file])).json)])));
})();

/** Says a talk to the connector as the app did, and gives every answer by its id. */
async function say(talk: Talk, data: string): Promise<Map<string | number, Body>> {
  const p = spawn(process.execPath, [SERVER], { cwd: root, env: { ...process.env, IVALDI_DATA: data, IVALDI_BACKUP: "off" }, stdio: ["pipe", "pipe", "ignore"] });
  const answers = new Map<string | number, Body>();
  try {
    const lines = readline.createInterface({ input: p.stdout })[Symbol.asyncIterator]();
    for (const { after: had, send } of talk.says) {
      while (answers.size < had) {
        const { value, done } = await lines.next();
        assert.ok(!done, `${talk.app}: the connector stopped before it answered`);
        const m = JSON.parse(value);
        assert.ok(m.id !== undefined && !m.method, `${talk.app}: it said something nobody asked: ${value.slice(0, 200)}`);
        answers.set(m.id, m);
      }
      p.stdin.write(JSON.stringify(send).replaceAll("<data>", JSON.stringify(data).slice(1, -1)) + "\n");
    }
    const asked = talk.says.filter((s) => s.send.id !== undefined).length;
    while (answers.size < asked) { const { value, done } = await lines.next(); assert.ok(!done, `${talk.app}: not every call was answered`); const m = JSON.parse(value); answers.set(m.id, m); }
    p.stdin.end();
    if (p.exitCode === null) await once(p, "exit");
    assert.equal(p.exitCode, 0, `${talk.app}: the connector ends when the app goes`);
  } finally { p.kill(); }
  return answers;
}

const files = fs.readdirSync(TALKS).sort();
test("three apps' talks are kept", () => assert.deepEqual(files, ["antigravity.json", "claude-code.json", "codex.json"]));

for (const name of files) test(`${name}: the same talk gets the part, weight and cut list the commands make`, { timeout: 120000 }, async () => {
  const talk = JSON.parse(fs.readFileSync(path.join(TALKS, name), "utf8")) as Talk;
  const answers = await say(talk, path.join(root, name)), of = (method: string) => talk.says.filter((s) => s.send.method === method).map((s) => ({ ...s, got: answers.get(s.send.id!) }));

  // The start: it asks for a newer way of talking first, is told no in the way it knows, and gets the version it then asks for.
  assert.equal(of("server/discover")[0]!.got.error.code, -32601);
  const [start] = of("initialize");
  assert.equal(start!.got.result.protocolVersion, start!.send.params.protocolVersion);
  assert.ok(start!.got.result.capabilities.tools);
  const tools = new Set(of("tools/list")[0]!.got.result.tools.map((t: { name: string }) => t.name));

  const calls = of("tools/call");
  for (const { part, send, got } of calls) {
    const tool = send.params.name, r = got.result;
    assert.ok(tools.has(tool), `${tool} is not on the list the app was given`);
    // Words only: no tool gives a picture back. One app reads the words and another the data beside them, so both are whole.
    assert.deepEqual(r.content.map((c: { type: string }) => c.type), ["text"], tool);
    if (part === "job") assert.ok(!r.isError, `${tool}: ${r.content[0].text}`);
  }
  const { check, parts, cutlist } = await byCommand();
  const job = (tool: string) => calls.find((c) => c.part === "job" && c.send.params.name === tool)!.got.result;
  assert.deepEqual(plain(job("ivaldi_check").structuredContent), check);
  assert.deepEqual(plain(job("ivaldi_parts").structuredContent), parts);
  assert.deepEqual(plain(job("ivaldi_cutlist").structuredContent), cutlist);
  // By hand: 6 x 4 x 1 less a 1/2 hole 3/4 deep, in steel at 0.2836 lb a cubic inch.
  const block = 24 - Math.PI / 16 * 0.75, [solid] = job("ivaldi_hole").structuredContent.solids;
  assert.ok(Math.abs(solid.volume - block) < 1e-4 && Math.abs(solid.weightLb - block * 0.2836) < 1e-4, JSON.stringify(solid));
  assert.match(job("ivaldi_hole").content[0].text, /Block: 23\.8527 cu in, 6\.76 lb steel/);
  assert.match(job("ivaldi_check").content[0].text, /3 parts, 12\.28 lb .* PASS: every check passes/);
  for (const line of [/1x1 tube +24 +90\/90 +Rail/, /11 ga +12 x 9-13\/16 .*Shelf \(bent\)/, /Block +6 x 4 x 1 +steel +6\.76 lb/]) assert.match(job("ivaldi_cutlist").content[0].text, line);

  const [long, missing, wrong] = calls.filter((c) => c.part === "odd").map((c) => c.got.result);
  assert.equal(long.structuredContent.templates.at(-1).id, "blank@1");
  assert.match(long.content[0].text, /blank@1 {2}From scratch/);
  for (const [r, words] of [[missing, /There is no file called/], [wrong, /See ivaldi_help with command "size"/]] as const) {
    assert.equal(r.isError, true);
    assert.match(r.content[0].text, words);
    assert.equal(r.structuredContent.refusal, r.content[0].text);
  }
});
