// Step AI1: the connector's own words, held to what each AI's app can take in, and to naming no AI company. The wrong
// guesses are from the real runs. The limits are from the apps' own pages, read 25 Dec 2026: one cuts what it is told at the
// start, and a tool's words, at 4,096 letters, and puts an answer over 50,000 in a file unless the tool says it may be long
// (code.claude.com/docs/en/mcp); one asks for the first 512 to stand alone (learn.chatgpt.com/docs/extend/mcp).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { COMMANDS } from "@gerarden-cad/cli";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { callTool, createServer, instructions, offered } from "../src/index.ts";
import { TOOLS } from "../src/tools.ts";

const SRC = path.resolve(import.meta.dirname, "../src");
const COMPANY = /\b(claude|anthropic|openai|chatgpt|gpt|codex|google|gemini|antigravity|copilot|mistral|grok)\b/i;
const said = async (name: string, input: object) => {
  const r = await callTool(name, input);
  assert.equal(r.isError, true, name);
  return (r.content[0] as { text: string }).text;
};
/** Every word in a schema a person or an AI reads. */
const words = (s: unknown): string[] => (s && typeof s === "object" ? Object.entries(s).flatMap(([k, v]) => (k === "description" ? [String(v)] : [k, ...words(v)])) : []);

const [a, b] = InMemoryTransport.createLinkedPair();
await createServer({ internal: true }).connect(a);
const client = new Client({ name: "ivaldi-test", version: "0.0.0" });
await client.connect(b);
const listed = (await client.listTools()).tools;
await client.close();

test("the connector's own words name no AI company", () => {
  for (const internal of [false, true]) assert.doesNotMatch(instructions({ internal }), COMPANY);
  for (const t of TOOLS) {
    assert.doesNotMatch(words(t.inputSchema).join("\n"), COMPANY, t.name);
    // The examples are the commands' own (packages/core/src/words, step AI1a): they come out here, and nothing else does.
    const own = COMMANDS[t.command]!.examples.reduce((all, e) => all.replaceAll(e, ""), listed.find((x) => x.name === t.name)!.description!);
    assert.doesNotMatch(own, COMPANY, t.name);
  }
  for (const f of fs.readdirSync(SRC)) {
    // One name is not words: the key an app looks for on a tool to let a long answer through.
    const code = fs.readFileSync(path.join(SRC, f), "utf8").replaceAll('"anthropic/maxResultSizeChars"', "");
    assert.doesNotMatch(code, COMPANY, f);
  }
});

test("what an AI is told at the start fits: all of it in 4,096 letters, and how to begin and end, and who decides, in the first 512", () => {
  for (const internal of [false, true]) assert.ok(instructions({ internal }).length <= 4096, `${instructions({ internal }).length} letters`);
  const first = instructions().slice(0, 512);
  for (const w of ["inches", "ivaldi_new", "blank@1", "params", "ivaldi_check", "ivaldi_parts", "ivaldi_cutlist"]) assert.ok(first.includes(w), `${w} comes after the first 512`);
  for (const t of instructions({ internal: true }).match(/ivaldi_[a-z]+/g)!) assert.ok(TOOLS.some((x) => x.name === t), `${t} is not a tool`);
  for (const internal of [false, true]) {
    const cut = instructions({ internal }).slice(0, 512);
    assert.ok(cut.includes("The house checks decide, not you: say a design passes only when ivaldi_check says PASS, and tell the person every FAIL and SKIP as it stands."), cut);
    assert.ok(cut.includes("You can draft a change of a rule with ivaldi_rules; only a person can put one on."), cut);
  }
  const furniture = instructions().split("\n").find((l) => l.includes("Furniture:"))!;
  assert.match(furniture, /bed\.picket@1/); assert.doesNotMatch(furniture, /blank@1/);
  for (const t of listed) assert.ok(t.description!.length <= 4096, `${t.name}: ${t.description!.length} letters`);
});

test("a tool that only adds a version says it destroys nothing, so an app need not stop to ask; the inside ones do not say it", () => {
  const safe = new Set(offered().map((t) => t.name));
  for (const t of listed) assert.equal(t.annotations!.destructiveHint, safe.has(t.name) ? false : undefined, t.name);
});

test("the two long lists come through whole: longer than 50,000 letters needs the tool to say so", async () => {
  for (const name of ["ivaldi_templates", "ivaldi_help"]) {
    const r = await callTool(name, {}), long = JSON.stringify(r.structuredContent).length;
    assert.ok(long < (listed.find((t) => t.name === name)!._meta!["anthropic/maxResultSizeChars"] as number), `${name}: ${long}`);
  }
});

test("a guess that puts a box in the wrong place is told where it goes, by its real name", async () => {
  const at = { design: "a.json", action: "add", name: "A", by: "AI", why: "w" }, NEW = { template: "blank@1", customer: "C", job: "J", item: "I", by: "AI", why: "w" };
  const holes = [{ x: 1, y: 1, d: 1 }], notch = [{ edge: "top", at: 6, w: 1, depth: 1 }];
  assert.match(await said("ivaldi_new", NEW), /params is required\. Give params as \{ setting: value \}, or \{\} for none\./);
  assert.match(await said("ivaldi_size", { ...at, value: "3/4" }), /Put value inside params\./);
  assert.match(await said("ivaldi_plate", { ...at, stock: "sheet 11ga" }), /Put stock inside params\./);
  assert.match(await said("ivaldi_new", { ...NEW, template: "bed.picket@1", foot_h: 26 }), /Put foot_h inside params\./);
  assert.match(await said("ivaldi_sketch", { ...at, params: { rect: ["0,0,6,4"] } }), /Give rects beside params, not inside it, as a list of \{ x, y, wide, high \}\./);
  assert.match(await said("ivaldi_plate", { ...at, params: { holes } }), /Give holes beside params, not inside it, as a list of \{ x, y, d \}\./);
  assert.match(await said("ivaldi_plate", { ...at, hole: holes }), /Give holes beside params, not hole, as a list of/);
  assert.match(await said("ivaldi_plate", { ...at, notch }), /Give notches beside params, not notch, as a list of \{ edge, at, w, depth \}\./);
  assert.match(await said("ivaldi_plate", { ...at, params: { notch } }), /Give notches beside params, not inside it/);
  assert.match(await said("ivaldi_set", { design: "a.json", material: { Block: "aluminum" }, by: "AI", why: "w" }), /Give materials beside params, not material, as \{ "Block": "aluminum" \}\./);
  assert.match(await said("ivaldi_extrude", { ...at, material: "steel" }), /Put material inside params\./);
});

test("a guess it is not sure of gets no hint: a word nobody knows, a step taken out or listed, a box that may not be empty", async () => {
  const at = { design: "a.json", action: "add", name: "A", by: "AI", why: "w" }, NEW = { template: "blank@1", params: {}, customer: "C", job: "J", item: "I", by: "AI", why: "w" };
  for (const [tool, input] of [
    ["plate", { ...at, shape: "round" }], ["plate", { ...at, from: [0, 0, 0] }], ["plate", { ...at, reason: "r" }], ["member", { ...at, hole: [] }], ["member", { ...at, at: [0, 0, 0] }], ["set", { design: "a.json", file: "b", by: "AI", why: "w" }],
    ["new", { ...NEW, file: "b" }], ["new", { ...NEW, foot_h: 26 }], ["size", { ...at, param: { value: 1 } }], ["size", { ...at, action: "remove", value: 1 }], ["size", { design: "a.json", action: "list", value: 1 }],
    ["extrude", { ...at, action: "remove", distance: 1 }], ["plate", { ...at, action: "remove", hole: [] }], ["check", { design: "a.json", colour: "red" }],
  ] as const) assert.doesNotMatch(await said(`ivaldi_${tool}`, input), /inside params|beside params|Give params/, `${tool} ${JSON.stringify(input)}`);
  for (const [tool, input] of [["bought", { ...at, action: "change" }], ["new", { ...NEW, params: undefined, template: "bed.picket@1" }]] as const) {
    const words = await said(`ivaldi_${tool}`, input);
    assert.match(words, /Give params as \{ setting: value \}\./); assert.doesNotMatch(words, /for none/);
    assert.equal((await callTool(`ivaldi_${tool}`, { ...input, params: {} })).isError, true, "an empty one is refused, so nobody is told to give it");
  }
});

test("on a change it says that a list takes the place of the whole list that is there", async () => {
  const at = { design: "a.json", action: "change", name: "A", by: "AI", why: "w" }, holes = [{ x: 1, y: 1, d: 1 }];
  for (const tool of ["ivaldi_plate", "ivaldi_flange"]) assert.match(await said(tool, { ...at, hole: holes }), /takes the place of the whole list of holes that is there, so give each one that is to stay/);
  assert.match(await said("ivaldi_sketch", { ...at, params: { rect: [] } }), /take the place of every shape in the sketch, so give each one that is to stay/);
  assert.doesNotMatch(await said("ivaldi_plate", { ...at, action: "add", hole: holes }), /takes the place/);
  assert.doesNotMatch(await said("ivaldi_size", { ...at, value: 1 }), /take/);
});

test("the page: who keeps Ivaldi in a desktop app is given a block without the try-out folder", () => {
  const page = fs.readFileSync(path.resolve(SRC, "../../../docs/connect-your-ai.md"), "utf8"), other = page.slice(page.indexOf("## Other apps"));
  assert.match(other, /leave the try-out folder out/);
  assert.deepEqual(JSON.parse(other.match(/```json\n([\s\S]+?)\n```/)![1]!).mcpServers["ivaldi-cad"], { command: "node", args: ["/path/to/ivaldi/packages/mcp/src/server.ts"] });
  assert.doesNotMatch(other, /block above|\/path\/to\/try/);
});
