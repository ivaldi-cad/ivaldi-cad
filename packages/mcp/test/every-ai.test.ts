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
import { COMMANDS, run } from "@gerarden-cad/cli";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-every-ai-"));
after(() => fs.rmSync(root, { recursive: true, force: true }));
const SERVER = path.resolve(import.meta.dirname, "../src/server.ts"), TALKS = path.join(import.meta.dirname, "every-ai");
type Body = any;
interface Talk { app: string; says: { part: "job" | "odd"; after: number; send: { id?: string | number; method: string; params?: Body } }[] }

/** What was made, without the names of files and the numbers steps go by. */
const plain = (x: unknown): Body => JSON.parse(JSON.stringify(x, (k, v) => (["design", "id", "ids"].includes(k) ? undefined : v)));

/** What a build step says came of it. The rest of its words are the names and the reason the AI picked itself. */
const cameOut = (text: string) => text.match(/\d+ parts?, .*$/m)?.[0];

let made: Promise<Record<string, Body> & { steps: { text: string; json: Body }[] }> | undefined;
/** The same job by command, once. */
const byCommand = () => made ??= (async () => {
  const data = path.join(root, "command"), steps: { text: string; json: Body }[] = [];
  Object.assign(process.env, { IVALDI_DATA: data, IVALDI_BACKUP: "off" });
  const who = ["--by", "AI test", "--why", "trying the connector"];
  let file = "";
  const next = async (command: string, ...args: string[]) => {
    const r = await run([command, ...(file ? [file] : []), ...args, ...who]);
    assert.equal(r.exit, 0, r.text);
    file = r.json.file as string;
    steps.push({ text: r.text, json: r.json });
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
  const read = Object.fromEntries(await Promise.all(["check", "parts", "cutlist"].map(async (c) => { const r = await run([c, file]); return [c, { text: r.text, json: plain(r.json) }]; })));
  return { ...read, steps };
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
  const data = path.join(root, name), answers = await say(talk, data), of = (method: string) => talk.says.filter((s) => s.send.method === method).map((s) => ({ ...s, got: answers.get(s.send.id!) }));

  // The start: it asks for a newer way of talking first, is told no in the way it knows, and gets the version it then asks for.
  assert.equal(of("server/discover")[0]!.got.error.code, -32601);
  const [start] = of("initialize");
  assert.equal(start!.got.result.protocolVersion, start!.send.params.protocolVersion);
  assert.ok(start!.got.result.capabilities.tools);
  const first = start!.got.result.instructions.slice(0, 512);
  for (const w of [/^Ivaldi CAD makes parts and furniture in inches\. Start with ivaldi_new/, /The house checks decide, not you/, /only a person can put one on\./]) assert.match(first, w);
  const tools = new Map<string, Body>(of("tools/list")[0]!.got.result.tools.map((t: { name: string }) => [t.name, t]));

  const calls = of("tools/call"), { check, parts, cutlist, steps } = await byCommand();
  let file = "", built = 0;
  for (const { part, send, got } of calls) {
    const tool = send.params.name, r = got.result;
    assert.ok(tools.has(tool), `${tool} is not on the list the app was given`);
    // Words only: no tool gives a picture back. One app reads the words and another the data beside them, so both are whole.
    assert.deepEqual(r.content.map((c: { type: string }) => c.type), ["text"], tool);
    // What the app was told of the tool: what it does, the boxes, that it destroys nothing, and how long an answer may be.
    const t = tools.get(tool), text = r.content[0].text as string, longest = t._meta["anthropic/maxResultSizeChars"];
    assert.ok(t.description.startsWith(COMMANDS[tool.replace("ivaldi_", "")]!.summary), tool);
    assert.equal(t.annotations.destructiveHint, false, tool);
    assert.ok(text.trim() && text.length <= longest && JSON.stringify(r.structuredContent).length <= longest, `${tool}: ${text.length} letters, and it says ${longest} at most`);
    if (part !== "job") continue;
    assert.ok(!r.isError, `${tool}: ${text}`);
    const given = send.params.arguments;
    for (const k of Object.keys(given)) assert.ok(t.inputSchema.properties[k], `${tool} is not told of ${k}`);
    if (tool !== "ivaldi_new") assert.equal(given.design.replace("<data>", data), file, `${tool} is given the file the last answer names`);
    if (["ivaldi_check", "ivaldi_parts", "ivaldi_cutlist"].includes(tool)) continue;
    const by = steps[built++]!;
    file = r.structuredContent.file;
    assert.ok(text.startsWith(`Wrote ${file}\n`) && fs.existsSync(file), `${tool}: ${text}`);
    assert.ok(text.includes(`by ${given.by}: ${given.why}`) && (!given.name || text.includes(given.name)), `${tool}: ${text}`);
    assert.ok(cameOut(by.text) && cameOut(text) === cameOut(by.text), `${tool}: ${text}`);
    assert.equal(r.structuredContent.version, by.json.version, tool);
    assert.deepEqual([r.structuredContent.ok, r.structuredContent.parts, r.structuredContent.weightLb], [true, by.json.parts, by.json.weightLb], tool);
  }
  assert.equal(built, steps.length);
  const job = (tool: string) => calls.find((c) => c.part === "job" && c.send.params.name === tool)!.got.result;
  for (const [tool, by] of [["ivaldi_check", check], ["ivaldi_parts", parts], ["ivaldi_cutlist", cutlist]]) {
    assert.deepEqual(plain(job(tool).structuredContent), by.json);
    assert.equal(job(tool).content[0].text, by.text);
  }
  // By hand: 6 x 4 x 1 less a 1/2 hole 3/4 deep, in steel at 0.2836 lb a cubic inch.
  const block = 24 - Math.PI / 16 * 0.75, [solid] = job("ivaldi_hole").structuredContent.solids;
  assert.ok(Math.abs(solid.volume - block) < 1e-4 && Math.abs(solid.weightLb - block * 0.2836) < 1e-4, JSON.stringify(solid));
  // Each by its own number, as docs/connect-your-ai.md gives them, so one that gains what another loses is seen.
  const weights: [string, number][] = [["Shelf", 3.98], ["Rail", 1.53], ["Block", 6.76]], said = job("ivaldi_parts");
  assert.equal(said.structuredContent.parts.length, weights.length);
  for (const [part, lb] of weights) {
    const row = said.structuredContent.parts.find((p: Body) => p.name.startsWith(part));
    assert.equal(row.weightLb.toFixed(2), String(lb), part);
    assert.match(said.content[0].text, new RegExp(`${part} .*, ${lb} lb$`, "m"));
  }
  assert.match(said.content[0].text, /3 parts, 12\.28 lb /);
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
  // Two put the size in the wrong place and are told where it goes; one sent a box nobody knows, and is told the boxes there are.
  const guess = calls.findLast((c) => c.part === "odd")!.send.params.arguments;
  if ("value" in guess) assert.match(wrong.content[0].text, /Put value inside params\./);
  else { assert.match(wrong.content[0].text, /"A" is not an input here\. The inputs: design, action, name, params/); assert.doesNotMatch(wrong.content[0].text, /inside params/); }
});
