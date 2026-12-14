// The Claude connector (docs/phase6/mcp-plan.md): one tool per ivaldi command,
// answering exactly what the command's own run() answers; the internal tools
// (price, record, shop, render) only with --internal; refusals as tool errors
// in plain words; no money from any tool that is not internal. One test starts
// the real server as a child over stdio, as the Claude app does; the rest talk
// to it in this process. Every test works in its own temp data folder with the
// Drive backup off.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { agentMissing } from "../../cli/src/precedents.ts";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { COMMANDS, run } from "@gerarden-cad/cli";
import { createServer, TOOLS } from "../src/index.ts";
import { inputProblems } from "../src/tools.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const SERVER = path.join(ROOT, "packages/mcp/src/server.ts");
const KING = path.join(ROOT, "goldens/beds/codey-king-v1r2.design.json");
const INTERNAL = ["ivaldi_price", "ivaldi_record", "ivaldi_shop", "ivaldi_render"];
const EM_DASH = String.fromCharCode(0x2014);
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-mcp-"));
process.env.IVALDI_DATA = temp();
process.env.IVALDI_BACKUP = "off";

type Body = any;
type Answer = { isError?: boolean; content: { type: string; text: string }[]; structuredContent?: Body; _meta?: Body };

async function connect(internal = false): Promise<Client> {
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createServer({ internal }).connect(a);
  const client = new Client({ name: "ivaldi-test", version: "0.0.0" });
  await client.connect(b);
  return client;
}
const call = async (c: Client, name: string, args: Record<string, unknown> = {}) => (await c.callTool({ name, arguments: args })) as Answer;
const text = (r: Answer) => r.content.map((x) => x.text).join("\n");

/** The tool gives back exactly what run() gives for the same command line. */
async function same(c: Client, tool: string, args: Record<string, unknown>, argv: string[]) {
  const r = await call(c, tool, args);
  const cli = await run(argv);
  assert.equal(text(r), cli.text, `${tool}: the words differ from ivaldi ${argv.join(" ")}`);
  assert.deepEqual(r.structuredContent, JSON.parse(JSON.stringify(cli.json)), `${tool}: the JSON differs from ivaldi ${argv.join(" ")} --json`);
  assert.equal(r._meta?.["ivaldi/exit"], cli.exit, `${tool}: exit code`);
  assert.equal(r.isError === true, cli.json.ok === false, `${tool}: an error only when the command refuses`);
  return r;
}
/** A refusal: a tool error with the reason in plain words, no stack trace. */
function refused(r: Answer, words: RegExp, what: string) {
  assert.equal(r.isError, true, `${what}: not an error: ${text(r)}`);
  assert.match(text(r), words, what);
  assert.ok(!/\n\s+at |TypeError|ReferenceError/.test(text(r)), `${what}: a stack trace leaked:\n${text(r)}`);
  assert.equal(r.structuredContent?.ok, false, what);
}

// Money: a dollar figure in the words, or a money key anywhere in the JSON (as the command line's own test reads it).
const DOLLARS = /\$\s?\d|\d\s?(USD|dollars)\b/i;
const MONEY_KEY = /^(cost|pric|markup|margin|labou?r)|^rates?$/i;
function moneyKeys(v: unknown, at = "$"): string[] {
  if (Array.isArray(v)) return v.flatMap((x, i) => moneyKeys(x, `${at}[${i}]`));
  if (v && typeof v === "object") {
    return Object.entries(v).flatMap(([k, x]) => {
      const words = k.replace(/([a-z0-9])([A-Z])/g, "$1 $2").split(/[^A-Za-z0-9]+/).filter(Boolean);
      return [...(words.some((w) => MONEY_KEY.test(w)) ? [`${at}.${k}`] : []), ...moneyKeys(x, `${at}.${k}`)];
    });
  }
  return [];
}
function noMoney(r: Answer, what: string) {
  assert.ok(!DOLLARS.test(text(r)), `${what} gave money: ${text(r).match(DOLLARS)?.[0]}`);
  assert.deepEqual(moneyKeys(r.structuredContent), [], `${what} has a money key`);
}

test("over stdio, as the Claude app starts it: no internal tools without --internal, all of them with it; templates answers as the command does", { timeout: 120000 }, async () => {
  const env = { ...process.env, IVALDI_DATA: temp(), IVALDI_BACKUP: "off" } as Record<string, string>;
  const open = async (args: string[]) => {
    const client = new Client({ name: "ivaldi-test", version: "0.0.0" });
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [SERVER, ...args], env, cwd: os.tmpdir(), stderr: "pipe" }));
    return client;
  };
  const plain = await open([]);
  try {
    const names = (await plain.listTools()).tools.map((t) => t.name);
    for (const t of INTERNAL) assert.ok(!names.includes(t), `${t} is offered without --internal`);
    assert.deepEqual(names.sort(), TOOLS.filter((t) => !t.internal).map((t) => t.name).sort());
    const r = (await plain.callTool({ name: "ivaldi_templates", arguments: {} })) as Answer;
    const cli = await run(["templates"]);
    assert.equal(text(r), cli.text);
    assert.deepEqual(r.structuredContent, JSON.parse(JSON.stringify(cli.json)));
    refused((await plain.callTool({ name: "ivaldi_price", arguments: { design: KING } })) as Answer, /internal/i, "price without --internal");
    assert.match(plain.getInstructions() ?? "", /no price, record, shop or render tools/);
  } finally { await plain.close(); }
  const internal = await open(["--internal"]);
  try {
    const names = (await internal.listTools()).tools.map((t) => t.name);
    assert.deepEqual(names.sort(), TOOLS.map((t) => t.name).sort());
  } finally { await internal.close(); }
});

test("one tool per command and one command per tool, described in the guide's own words, with the plan's input schemas", async () => {
  const c = await connect(true);
  const tools = (await c.listTools()).tools;
  assert.deepEqual(tools.map((t) => t.name).sort(), Object.keys(COMMANDS).map((k) => `ivaldi_${k}`).sort());
  const plan = fs.readFileSync(path.join(ROOT, "docs/phase6/mcp-plan.md"), "utf8").replace(/\r\n/g, "\n");
  const schemas = JSON.parse(plan.match(/```json\n([\s\S]+?)\n```/)![1]!);
  for (const t of tools) {
    const cmd = COMMANDS[t.name.replace(/^ivaldi_/, "")]!;
    assert.ok(t.description!.startsWith(cmd.summary), `${t.name}: description is the guide's summary`);
    for (const d of cmd.details) assert.ok(t.description!.includes(d), `${t.name}: detail missing: ${d}`);
    for (const e of cmd.examples) assert.ok(t.description!.includes(e), `${t.name}: example missing: ${e}`);
    assert.ok(!t.description!.includes(EM_DASH));
    const s = t.inputSchema as Body, p = schemas[t.name];
    assert.ok(p, `${t.name} is in the plan`);
    assert.equal(s.additionalProperties, false, `${t.name}: unknown inputs refused`);
    assert.deepEqual(Object.keys(s.properties ?? {}).sort(), Object.keys(p.properties).sort(), `${t.name}: inputs as the plan`);
    assert.deepEqual([...(s.required ?? [])].sort(), [...(p.required ?? [])].sort(), `${t.name}: required inputs as the plan`);
  }
  await c.close();
});

test("the precedents tool answers exactly what the command answers, and nothing found is an answer", { timeout: 240000 }, async (t) => {
  const noAgent = agentMissing(); // a cloud session has no design agent folder: skip, and npm test fails on the skip
  if (noAgent) return t.skip(noAgent);
  const c = await connect();
  await same(c, "ivaldi_precedents", { type: "bed", size: "82-1/2" }, ["precedents", "--type", "bed", "--size", "82-1/2"]);
  // Nothing found is exit 1 and an answer, not an error.
  const none = await same(c, "ivaldi_precedents", { text: "zzqqxx-no-such-piece" }, ["precedents", "--text", "zzqqxx-no-such-piece"]);
  assert.notEqual(none.isError, true);
  assert.equal(none.structuredContent.found, 0);
});

test("the read tools answer exactly what the command answers: words, JSON and exit code", { timeout: 240000 }, async () => {
  const c = await connect();
  await same(c, "ivaldi_templates", {}, ["templates"]);
  await same(c, "ivaldi_templates", { template: "bed.platform@1" }, ["templates", "bed.platform@1"]);
  await same(c, "ivaldi_help", {}, ["help"]);
  await same(c, "ivaldi_help", { command: "override" }, ["help", "override"]);
  await same(c, "ivaldi_check", { design: KING }, ["check", KING]);
  await same(c, "ivaldi_cutlist", { design: KING }, ["cutlist", KING]);
  await same(c, "ivaldi_parts", { design: KING }, ["parts", KING]);
  await same(c, "ivaldi_compare", { a: KING, b: KING }, ["compare", KING, KING]);
  // A failed check is exit 1 and an answer, not an error.
  const d = JSON.parse(fs.readFileSync(KING, "utf8"));
  d.overrides = [{ part: "footboard.post.L", move: [0, 0, 0.5], why: "test: post off the floor" }];
  const broken = path.join(temp(), "broken.json");
  fs.writeFileSync(broken, JSON.stringify(d));
  const chk = await same(c, "ivaldi_check", { design: broken }, ["check", broken]);
  assert.equal(chk._meta?.["ivaldi/exit"], 1);
  assert.equal(chk.structuredContent.result, "fail");
  await c.close();
});

test("refusals come back as tool errors in plain words: from the command, from the inputs, and for an internal tool", { timeout: 120000 }, async () => {
  const c = await connect();
  const missing = path.join(temp(), "no such design.json");
  const r = await same(c, "ivaldi_check", { design: missing }, ["check", missing]);
  refused(r, /There is no file called/, "check, missing file");
  refused(await call(c, "ivaldi_check", {}), /design is required/, "check, no design");
  refused(await call(c, "ivaldi_check", { design: KING, colour: "red" }), /"colour" is not an input here\. The inputs: design\./, "unknown input");
  refused(await call(c, "ivaldi_new", { template: "bed.picket@1", params: { size: "king" }, customer: "T", job: "J", item: "I", by: "C", why: "w", qty: 0 }), /qty must be 1 or more/, "qty 0");
  refused(await call(c, "ivaldi_override", { design: KING, action: "move" }), /action must be one of add, remove, list/, "bad action");
  refused(await call(c, "ivaldi_override", { design: KING, action: "add", part: "slat.2", move: [0, 1] }), /move needs at least 3 items/, "short move");
  refused(await call(c, "ivaldi_check", { design: "--json" }), /starts with --/, "an input the command would read as an option");
  refused(await call(c, "ivaldi_new", { template: "bed.picket@1", params: { size: "king", colour: "red" }, customer: "T", job: "J", item: "I", by: "C", why: "w" }),
    /no setting called "colour"/, "unknown parameter (the command's own refusal)");
  for (const t of INTERNAL) refused(await call(c, t, { design: KING }), /internal/i, `${t} without --internal`);
  refused(await call(c, "ivaldi_nothing"), /not an Ivaldi CAD tool/, "unknown tool");
  await c.close();
});

test("the design loop through the tools: new, set, override, compare, history, each with who and why; no money anywhere", { timeout: 360000 }, async () => {
  const c = await connect();
  // Inside the data folder: the connector writes a design nowhere else but the Ivaldi CAD folder (QA H1).
  const dir = fs.mkdtempSync(path.join(process.env.IVALDI_DATA!, "t-"));
  const v1 = path.join(dir, "Bed King v1.json");
  const made = await call(c, "ivaldi_new", {
    template: "bed.picket@1", params: { size: "king", finish: "gold-satin" }, customer: "Test Customer", job: "King bed", item: "Bed King",
    by: "Claude", why: "connector test", out: v1,
  });
  assert.notEqual(made.isError, true, text(made));
  assert.ok(fs.existsSync(v1));
  assert.equal(made.structuredContent.design.params.size, "king");
  const set = await call(c, "ivaldi_set", { design: v1, params: { foot_h: "26-1/2" }, by: "Dave", why: "taller footboard" });
  assert.notEqual(set.isError, true, text(set));
  const v2 = set.structuredContent.file;
  assert.equal(set.structuredContent.version, "v2");
  assert.equal(set.structuredContent.design.params.foot_h, 26.5);
  // A second new to the same file is refused: a version is never written over.
  refused(await call(c, "ivaldi_new", { template: "bed.picket@1", params: { size: "king", finish: "gold-satin" }, customer: "T", job: "J", item: "I", by: "C", why: "w", out: v1 }),
    /already exists/, "new over an existing file");
  const ov = await call(c, "ivaldi_override", { design: v2, action: "add", part: "slat.2", move: [0, "1/2", 0], by: "Brandon", why: "clear the bolt" });
  assert.notEqual(ov.isError, true, text(ov));
  const v3 = ov.structuredContent.file;
  assert.deepEqual(ov.structuredContent.override.move, [0, 0.5, 0]);
  await same(c, "ivaldi_override", { design: v3, action: "list" }, ["override", v3, "list"]);
  await same(c, "ivaldi_compare", { a: v1, b: v3 }, ["compare", v1, v3]);
  const h = await same(c, "ivaldi_history", { job: "Test Customer King bed" }, ["history", "Test Customer King bed"]);
  assert.ok(h.structuredContent.entries.some((e: Body) => e.by === "Dave" && e.why === "taller footboard"), "who and why in the record");
  for (const r of [made, set, ov, h]) noMoney(r, "a design tool");
  for (const t of TOOLS.filter((x) => !x.internal)) noMoney(await call(c, "ivaldi_help", { command: t.command }), `help ${t.command}`);
  noMoney(await call(c, "ivaldi_help"), "help");
  await c.close();
});

test("internal: price answers as the command does, with its INTERNAL line; shop and render refuse a bad design before any tool runs", { timeout: 240000 }, async () => {
  const c = await connect(true);
  const p = await same(c, "ivaldi_price", { design: KING, qty: 2 }, ["price", `${KING}:2`]);
  assert.match(text(p), /INTERNAL: never send to a customer/);
  assert.match(p.structuredContent.internal, /INTERNAL/);
  const missing = path.join(temp(), "missing.json");
  refused(await same(c, "ivaldi_shop", { pieces: [{ design: missing, qty: 2, tag: "Queens" }], drawn: "Claude" }, ["shop", `${missing}:2:Queens`, "--drawn", "Claude"]),
    /There is no file called/, "shop, missing design");
  refused(await same(c, "ivaldi_render", { design: missing, view: "front" }, ["render", missing, "--view", "front"]), /There is no file called/, "render, missing design");
  // The command takes design.json[:qty[:tag]]: a tag alone is refused before anything runs (docs/phase6/end-to-end.md).
  refused(await call(c, "ivaldi_shop", { pieces: [{ design: KING, tag: "12" }], drawn: "Claude" }), /pieces\[0\]: a tag goes after the qty/, "numeric tag alone");
  refused(await call(c, "ivaldi_shop", { pieces: [{ design: KING, tag: "King" }], drawn: "Claude" }), /Give qty too/, "a tag without its qty");
  refused(await call(c, "ivaldi_record", { kind: "backup", design: KING }), /Usage: ivaldi record/, "record backup takes no design");
  await c.close();
});

test("the argument lists the tools build are the command lines the guide shows", () => {
  const argv = (name: string, input: Record<string, unknown>) => TOOLS.find((t) => t.name === name)!.argv(input);
  assert.deepEqual(argv("ivaldi_shop", { pieces: [{ design: "a.json", qty: 2, tag: "Queens" }, { design: "b.json" }, { design: "c.json", qty: 1 }], drawn: "Claude", name: "Beds r2" }),
    ["shop", "a.json:2:Queens", "b.json", "c.json:1", "--drawn", "Claude", "--name", "Beds r2"]);
  // A tag only after a qty, as the command line takes it: "c.json:King" is refused by the shop tool.
  assert.throws(() => argv("ivaldi_shop", { pieces: [{ design: "c.json", tag: "King" }], drawn: "Claude" }), /a tag goes after the qty/);
  // Lists as JSON arrays and yes/no as true or false, the way an agent writes them, reach the command as text.
  assert.deepEqual(argv("ivaldi_new", { template: "case.console@1", params: { W: 57, bays: [{ w: 12.5, door: { hinge: "L" } }, { w: 18 }], gusset_x: [11.25, 28.5], dividers: true, top_stain: "Jacobean Oak" }, customer: "C", job: "J", item: "I", by: "B", why: "W" }),
    ["new", "case.console@1", "--param", "W=57", "--param", 'bays=[{"w":12.5,"door":{"hinge":"L"}},{"w":18}]', "--param", "gusset_x=[11.25,28.5]", "--param", "dividers=yes", "--param", "top_stain=Jacobean Oak",
      "--customer", "C", "--job", "J", "--item", "I", "--by", "B", "--why", "W"]);
  // QA 2026-12-09 M21: the render tool takes every option the command and the guide name (preset, frame, look, mattress,
  // keep), not only some of them.
  const render = { design: "d.json", preset: "lit", view: "front", frame: "80x85x44", look: "walnut=oak", mattress: true, keep: true };
  assert.deepEqual(inputProblems(TOOLS.find((t) => t.name === "ivaldi_render")!.inputSchema, render, "input"), []);
  assert.deepEqual(argv("ivaldi_render", render), ["render", "d.json", "--preset", "lit", "--view", "front", "--frame", "80x85x44", "--look", "walnut=oak", "--mattress", "--keep"]);
  assert.deepEqual(argv("ivaldi_set", { design: "d.json", params: { dividers: false }, by: "B", why: "W" }), ["set", "d.json", "--param", "dividers=no", "--by", "B", "--why", "W"]);
  assert.deepEqual(argv("ivaldi_new", { template: "bed.picket@1", params: { size: "king", foot_h: 26 }, customer: "C", job: "J", item: "I", by: "B", why: "W", qty: 2 }),
    ["new", "bed.picket@1", "--param", "size=king", "--param", "foot_h=26", "--customer", "C", "--job", "J", "--item", "I", "--by", "B", "--why", "W", "--qty", "2"]);
  assert.deepEqual(argv("ivaldi_override", { design: "d.json", action: "add", part: "slat.2", move: [0, "1/2", -1], why: "W", by: "B", force: true }),
    ["override", "d.json", "add", "slat.2", "--move", "0,1/2,-1", "--why", "W", "--by", "B", "--force"]);
  assert.deepEqual(argv("ivaldi_precedents", { type: "console", size: 82, all: true }), ["precedents", "--type", "console", "--size", "82", "--all"]);
  assert.deepEqual(argv("ivaldi_price", { design: "d.json", qty: 3 }), ["price", "d.json:3"]);
  assert.deepEqual(argv("ivaldi_record", { kind: "approval", design: "d.json", by: "Dave", why: "yes", set: "Approval.pdf" }),
    ["record", "approval", "d.json", "--by", "Dave", "--why", "yes", "--set", "Approval.pdf"]);
  assert.deepEqual(argv("ivaldi_render", { design: "d.json", view: "all", width: 1200 }), ["render", "d.json", "--view", "all", "--width", "1200"]);
});

test("the connector is stdio only: no port, no web server, no HTTP transport, and pricing only through the command's own price", () => {
  const src = path.join(ROOT, "packages/mcp/src");
  for (const f of fs.readdirSync(src)) {
    const code = fs.readFileSync(path.join(src, f), "utf8");
    assert.ok(!/streamableHttp|server\/sse|express|hono|node:http|\.listen\(/.test(code.replace(/^\s*\/\/.*$/gm, "")), `${f} reaches for a network transport`);
    assert.ok(!/@gerarden-cad\/pricing|rates\.json/.test(code), `${f} touches pricing directly`);
    assert.ok(!code.includes(EM_DASH), `${f} has an em dash`);
  }
  // What the running connector loads: the SDK's own stdio pieces, never its web server libraries.
  const code = [
    'import { registerHooks } from "node:module";',
    "const seen = new Set();",
    "registerHooks({ resolve(s, c, next) { const r = next(s, c); seen.add(r.url); return r; } });",
    `await import(${JSON.stringify(pathToFileURL(path.join(ROOT, "packages/mcp/src/index.ts")).href)});`,
    'await import("@modelcontextprotocol/sdk/server/stdio.js");',
    "console.log(JSON.stringify([...new Set([...seen].map((u) => u.match(/node_modules\\/((?:@[^/]+\\/)?[^/]+)/)?.[1]).filter(Boolean))]));",
  ].join("\n");
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", code], { cwd: ROOT, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const loaded: string[] = JSON.parse(r.stdout.trim().split("\n").pop()!);
  assert.ok(loaded.includes("@modelcontextprotocol/sdk"), loaded.join(" "));
  for (const web of ["express", "hono", "@hono/node-server", "cors", "express-rate-limit", "jose", "eventsource", "raw-body"]) {
    assert.ok(!loaded.includes(web), `the connector loads ${web}: ${loaded.join(" ")}`);
  }
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "packages/mcp/package.json"), "utf8"));
  assert.equal(pkg.dependencies["@modelcontextprotocol/sdk"], "1.32.2", "the SDK pinned to the version Dave said yes to");
});
