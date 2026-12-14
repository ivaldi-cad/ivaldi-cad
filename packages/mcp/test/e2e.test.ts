// Phase 6 end to end (docs/phase6/end-to-end.md): an agent's walk through the
// real connector. The server is started as a child over stdio with --internal,
// as the Claude app starts it, and two designs go from nothing to shop files
// using only the tools: a king platform bed from the house template and a
// console with Client-D-like settings. Each is changed once with a reason,
// checked, compared to its first version and overridden once (a nudge with a
// why), then gets its cut list, parts, shop files, price (internal) and
// history; the bed also gets one small front render in Blender (no Blender is a
// failure, not a skip). Inputs are given the way an agent gives them: lists as
// JSON arrays, yes or no as true or false.
//
// Everything is written in one temp folder (IVALDI_DATA, the designs, the shop
// files and the render) that is deleted at the end; the last test checks that
// nothing reached data/ or out/ in the repo, or the company Drive.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { agentMissing } from "../../cli/src/precedents.ts";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const SERVER = path.join(ROOT, "packages/mcp/src/server.ts");
const DRIVE = path.join("G:", "My Drive", "Gerarden Fabrication", "Metadata", "Ivaldi CAD", "Job record");
const CUSTOMER = "E2E Walk";
const EM_DASH = String.fromCharCode(0x2014);

const work = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-e2e-"));
const DATA = path.join(work, "data"), DESIGNS = path.join(work, "data", "designs") /* inside the data folder: the connector writes designs nowhere else (QA H1) */, OUT = path.join(work, "out");
for (const d of [DATA, DESIGNS, OUT]) fs.mkdirSync(d);

type Body = any;
type Answer = { isError?: boolean; content: { type: string; text: string }[]; structuredContent?: Body; _meta?: Body };
const INTERNAL = new Set(["ivaldi_price", "ivaldi_record", "ivaldi_shop", "ivaldi_render"]);
let client: Client;
/** Every answer of the walk, for the money and em dash checks at the end. */
const answers: { tool: string; r: Answer }[] = [];

async function call(tool: string, args: Record<string, unknown>): Promise<Answer> {
  const r = (await client.callTool({ name: tool, arguments: args }, undefined, { timeout: 540000 })) as Answer;
  answers.push({ tool, r });
  return r;
}
const text = (r: Answer) => r.content.map((x) => x.text).join("\n");
const exit = (r: Answer) => r._meta?.["ivaldi/exit"];
function ok(r: Answer, what: string) {
  assert.notEqual(r.isError, true, `${what} was refused: ${text(r)}`);
  assert.equal(r.structuredContent?.ok, true, what);
}
/** A refusal that names the problem and what to do instead. */
function refused(r: Answer, words: RegExp, what: string) {
  assert.equal(r.isError, true, `${what}: not refused: ${text(r).slice(0, 300)}`);
  assert.match(text(r), words, what);
  assert.ok(!/\n\s+at |TypeError|ReferenceError/.test(text(r)), `${what}: a stack trace leaked:\n${text(r)}`);
}
/** The checks pass, except R68 (door and drawer travel), which is a SKIP until Phase 5 chunk 5e writes it. */
function passesBut68(failed: Body[], what: string) {
  const other = failed.filter((c) => !(c.rule === "R68" && c.state === "SKIP"));
  assert.deepEqual(other.map((c) => `${c.rule} ${c.name} (${c.state})`), [], `${what}: a check fails`);
}

// Money: a dollar figure in the words, or a money key anywhere in the JSON.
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

/** Every file under a folder whose path names the walk's customer. */
function ours(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const hits: string[] = [];
  const walk = (d: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.name.includes(CUSTOMER)) hits.push(p);
      if (e.isDirectory()) walk(p);
    }
  };
  walk(dir);
  return hits;
}

// The temp folder is deleted at the end, and on exit too: the SDK's close() waits
// on a timer that does not keep Node running, so the process could end inside the
// after hook without an error and leave the folder (seen twice in a full npm test).
const cleanup = () => {
  try { fs.rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }); } catch (err) {
    process.stderr.write(`e2e.test: could not delete ${work}: ${(err as Error).message}\n`);
  }
};
process.once("exit", cleanup);

before(async () => {
  client = new Client({ name: "ivaldi-e2e", version: "0.0.0" });
  const env = { ...process.env, IVALDI_DATA: DATA, IVALDI_BACKUP: "off" } as Record<string, string>;
  const transport = new StdioClientTransport({ command: process.execPath, args: [SERVER, "--internal"], env, cwd: os.tmpdir(), stderr: "pipe" });
  await client.connect(transport);
  // Read what the server writes to standard error: an unread pipe can stop the child's close from ever being seen.
  transport.stderr?.on("data", () => {});
});
after(async () => {
  const keep = setInterval(() => {}, 1000); // keeps Node running until the close is done
  try { await client?.close(); } finally { clearInterval(keep); cleanup(); }
});

test("a king platform bed from the house template to shop files, a render, its price and its history, through the tools only", { timeout: 600000 }, async () => {
  const tools = (await client.listTools()).tools.map((t) => t.name);
  for (const t of ["ivaldi_new", "ivaldi_set", "ivaldi_check", "ivaldi_compare", "ivaldi_override", "ivaldi_cutlist", "ivaldi_parts", "ivaldi_shop", "ivaldi_render", "ivaldi_price", "ivaldi_history"]) {
    assert.ok(tools.includes(t), `${t} is offered with --internal`);
  }
  const tpl = await call("ivaldi_templates", { template: "bed.platform@1" });
  ok(tpl, "templates");
  const params = tpl.structuredContent.templates[0].params as Body[];
  assert.deepEqual(params.filter((p) => p.required).map((p) => p.name).sort(), ["finish", "size"]);

  // From nothing: the house platform bed, king.
  const v1 = path.join(DESIGNS, "Bed King v1.json");
  const made = await call("ivaldi_new", {
    template: "bed.platform@1", params: { size: "king", finish: "black-matte" }, customer: CUSTOMER, job: "King platform", item: "Bed King",
    by: "Claude", why: "House platform bed, king", out: v1,
  });
  ok(made, "new");
  assert.equal(exit(made), 0, text(made));
  assert.equal(made.structuredContent.file, v1);
  assert.ok(fs.existsSync(v1));

  // Changed once, with a reason: the next version is written beside it.
  const set = await call("ivaldi_set", { design: v1, params: { foot_h: "24" }, by: "Dave", why: "Taller footboard" });
  ok(set, "set");
  const v2 = set.structuredContent.file as string;
  assert.equal(v2, path.join(DESIGNS, "Bed King v2.json"));
  assert.deepEqual(set.structuredContent.changes, [{ param: "foot_h", to: 24 }]);

  const chk = await call("ivaldi_check", { design: v2 });
  ok(chk, "check");
  assert.equal(chk.structuredContent.result, "pass", text(chk));

  // Compared to its first version: what changed in the file, and what it did to the bed.
  const cmp = await call("ivaldi_compare", { a: v1, b: v2 });
  ok(cmp, "compare");
  assert.ok(cmp.structuredContent.changes.some((c: Body) => c.path === "params.foot_h" && c.to === 24), text(cmp));
  assert.ok(cmp.structuredContent.effect.cutList.changed.length > 0, "the footboard parts are cut longer");
  assert.deepEqual(cmp.structuredContent.check, { before: "pass", after: "pass" });

  // Overridden once: a nudge, with a why.
  const ov = await call("ivaldi_override", { design: v2, action: "add", part: "slat.2", move: [0, "1/2", 0], by: "Brandon", why: "Clear the headboard bolt" });
  ok(ov, "override");
  const v3 = ov.structuredContent.file as string;
  assert.equal(v3, path.join(DESIGNS, "Bed King v3.json"));
  assert.deepEqual(ov.structuredContent.override, { part: "slat.2", move: [0, 0.5, 0], why: "Clear the headboard bolt" });
  assert.equal(ov.structuredContent.check.result, "pass");
  const list = await call("ivaldi_override", { design: v3, action: "list" });
  ok(list, "override list");
  assert.deepEqual(list.structuredContent.overrides.map((o: Body) => o.part), ["slat.2"]);

  const cut = await call("ivaldi_cutlist", { design: v3 });
  ok(cut, "cutlist");
  assert.ok(cut.structuredContent.cutList.steel.length > 0 && cut.structuredContent.cutList.laser.length > 0, "steel and laser lines");
  const parts = await call("ivaldi_parts", { design: v3 });
  ok(parts, "parts");
  assert.equal(parts.structuredContent.overall.text, "80 x 85 x 44", "a king platform bed, 80 wide and 85 long, headboard 44");

  // Shop files, into the temp folder.
  const shop = await call("ivaldi_shop", { pieces: [{ design: v3, qty: 1, tag: "King" }], drawn: "Claude", name: `${CUSTOMER} King platform`, out: OUT, why: "End to end walk" });
  ok(shop, "shop");
  const dir = shop.structuredContent.dir as string;
  assert.equal(dir, path.join(OUT, `${CUSTOMER} King platform - Run 1`));
  const files = shop.structuredContent.files as string[];
  for (const f of ["Saw Cut List.pdf", "Saw Cut List.csv", "Laser DXFs.zip", "Buy list (Brandon).csv", ".step", ".glb", ".stl"]) {
    assert.ok(files.some((x) => x.endsWith(f)), `shop made a ${f}: ${files.join(", ")}`);
  }
  for (const f of files) assert.ok(fs.existsSync(path.join(dir, f)), `${f} is on disk`);
  assert.ok(path.resolve(shop.structuredContent.journal).startsWith(path.resolve(DATA)), `the job record is the temp one: ${shop.structuredContent.journal}`);
  // A platform bed has no drawing set yet: the answer must say so rather than leave the agent to assume one.
  if (!files.some((f) => /Drawings[\\/]/.test(f))) assert.ok(shop.structuredContent.notes.some((n: string) => /No drawing set/.test(n)), "says there is no drawing set");

  // One render view, small (the full-size front view was run once by hand: docs/phase6/end-to-end.md).
  const pic = await call("ivaldi_render", { design: v3, view: "front", width: 64, samples: 1, out: path.join(OUT, "renders") });
  ok(pic, "render");
  assert.equal(pic.structuredContent.files.length, 1, text(pic));
  assert.ok(fs.statSync(pic.structuredContent.files[0]).size > 0);
  assert.ok(path.resolve(pic.structuredContent.files[0]).startsWith(path.resolve(OUT)));
  // Each picture in the answer: its view, its file, and what rendered it; a wait for another render or a fall back to the CPU says so in words.
  const [one] = pic.structuredContent.pictures as Body[];
  assert.equal(one.view, "front");
  assert.equal(one.file, pic.structuredContent.files[0]);
  assert.match(String(one.device), /OPTIX|CUDA|CPU/);
  if (one.waitNote) assert.match(text(pic), /Waited \d+ s for its turn: waiting for /);
  if (one.fallback) assert.ok(text(pic).includes(one.fallback), "the fall back to the CPU is in the words");

  // Price: internal, with its INTERNAL line.
  const price = await call("ivaldi_price", { design: v3 });
  ok(price, "price");
  assert.match(text(price), /INTERNAL: never send to a customer/);

  // The history: every version with who and why, and the shop files.
  const h = await call("ivaldi_history", { job: `${CUSTOMER} King platform` });
  ok(h, "history");
  const e = h.structuredContent.entries as Body[];
  const design = (v: string) => e.find((x) => x.kind === "design" && x.version === v);
  assert.equal(design("v1")?.by, "Claude");
  assert.deepEqual([design("v2")?.by, design("v2")?.why], ["Dave", "Taller footboard"]);
  assert.deepEqual([design("v3")?.by, design("v3")?.why], ["Brandon", "Clear the headboard bolt"]);
  assert.ok(e.some((x) => x.kind === "output" && x.version === "v3"), "the shop files are recorded");
  const byFile = await call("ivaldi_history", { job: v3 });
  ok(byFile, "history by design file");
  assert.equal(byFile.structuredContent.entries.length, e.length, "the same history from the design file");
});

test("a console with Client-D-like settings from the console template to shop files, its price and its history, through the tools only", { timeout: 600000 }, async () => {
  const clientD = JSON.parse(fs.readFileSync(path.join(ROOT, "goldens/consoles/client-d-v3r7.case.json"), "utf8")).params as Body;
  const tpl = await call("ivaldi_templates", { template: "case.console@1" });
  ok(tpl, "templates");

  // As an agent writes them: the lists as JSON arrays, dividers as true.
  assert.ok(Array.isArray(clientD.bays) && Array.isArray(clientD.gusset_x) && clientD.dividers === true);
  const v1 = path.join(DESIGNS, "Console v1.json");
  const made = await call("ivaldi_new", {
    template: "case.console@1", params: clientD, customer: CUSTOMER, job: "Media console", item: "Console 57",
    by: "Claude", why: "Client-D-like: 57 x 20 x 17-1/4, three bays", source: "goldens/consoles/client-d-v3r7.case.json", out: v1,
  });
  ok(made, "new console");
  assert.ok(fs.existsSync(v1));
  assert.deepEqual(made.structuredContent.design.params.bays, clientD.bays, "the bays as given");
  assert.equal(made.structuredContent.design.params.dividers, true);
  passesBut68(made.structuredContent.check.failed, "new console");

  // Taller: H alone is refused in plain words that say what to change with it.
  refused(await call("ivaldi_set", { design: v1, params: { H: "18" }, by: "Dave", why: "Taller" }), /boxes add up to .* must fill/, "H without the door boxes");
  const bays = (clientD.bays as Body[]).map((b) => (b.door ? { ...b, door: { ...b.door, boxes: [{ fill: "wood", h: 5.5 }, { fill: "mesh", h: 4.5 }] } } : b));
  const set = await call("ivaldi_set", { design: v1, params: { H: 18, bays }, by: "Dave", why: "Taller by 3/4 for the receiver" });
  ok(set, "set console");
  const v2 = set.structuredContent.file as string;
  assert.equal(v2, path.join(DESIGNS, "Console 57 v2.json"));
  assert.deepEqual(set.structuredContent.changes.map((c: Body) => c.param).sort(), ["H", "bays"]);

  const chk = await call("ivaldi_check", { design: v2 });
  ok(chk, "check console");
  passesBut68(chk.structuredContent.failed, "check console v2");

  const cmp = await call("ivaldi_compare", { a: v1, b: v2 });
  ok(cmp, "compare console");
  const paths = cmp.structuredContent.changes.map((c: Body) => c.path);
  for (const p of ["params.H", "params.bays[0].door.boxes[0].h", "params.bays[2].door.boxes[0].h"]) assert.ok(paths.includes(p), `compare names ${p}: ${paths.join(", ")}`);
  assert.equal(cmp.structuredContent.effect.overall.after.text, "57 x 20 x 18");

  // A bought part cannot be nudged; a gusset can.
  refused(await call("ivaldi_override", { design: v2, action: "add", part: "door.L.handle", move: [0, 0, "1/2"], by: "Brandon", why: "Handle up" }), /bought item/, "a bought item");
  const ov = await call("ivaldi_override", { design: v2, action: "add", part: "top.gusset.front.2", move: ["1/2", 0, 0], by: "Brandon", why: "Clear the centre divider weld" });
  ok(ov, "override console");
  const v3 = ov.structuredContent.file as string;
  assert.equal(v3, path.join(DESIGNS, "Console 57 v3.json"));
  passesBut68(ov.structuredContent.check.failed, "override console");

  const cut = await call("ivaldi_cutlist", { design: v3 });
  ok(cut, "cutlist console");
  assert.ok(cut.structuredContent.cutList.wood.length > 0 && cut.structuredContent.cutList.hardware.length > 0);
  const parts = await call("ivaldi_parts", { design: v3 });
  ok(parts, "parts console");
  assert.equal(parts.structuredContent.overall.text, "57 x 20 x 18");

  // A tag needs its qty in front of it (file:qty:tag): the tool says so before anything runs.
  refused(await call("ivaldi_shop", { pieces: [{ design: v3, tag: "Console" }], drawn: "Claude", out: OUT }), /pieces\[0\].*qty/, "a tag without its qty");
  const shop = await call("ivaldi_shop", { pieces: [{ design: v3, qty: 1, tag: "Console" }], drawn: "Claude", out: OUT, why: "End to end walk" });
  ok(shop, "shop console");
  const dir = shop.structuredContent.dir as string;
  assert.equal(dir, path.join(OUT, `${CUSTOMER} Media console - Run 1`));
  const files = shop.structuredContent.files as string[];
  for (const f of ["Saw Cut List.pdf", "Laser DXFs.zip", ".step"]) assert.ok(files.some((x) => x.endsWith(f)), `shop made a ${f}: ${files.join(", ")}`);
  for (const f of files) assert.ok(fs.existsSync(path.join(dir, f)), `${f} is on disk`);

  const price = await call("ivaldi_price", { design: v3, qty: 2 });
  ok(price, "price console");
  assert.match(text(price), /INTERNAL: never send to a customer/);

  const h = await call("ivaldi_history", { job: `${CUSTOMER} Media console` });
  ok(h, "history console");
  const e = h.structuredContent.entries as Body[];
  assert.deepEqual(e.filter((x) => x.kind === "design").map((x) => `${x.version} ${x.by}`), ["v1 Claude", "v2 Dave", "v3 Brandon"]);
  assert.ok(e.some((x) => x.kind === "output" && x.version === "v3"), "the shop files are recorded");
});

// Read from the design agent folder, which a cloud session does not have: skips with the reason, and npm test fails on the skip.
test("the precedents tool finds the beds and consoles we have built", { timeout: 120000 }, async (t) => {
  const noAgent = agentMissing();
  if (noAgent) return t.skip(noAgent);
  const beds = await call("ivaldi_precedents", { type: "bed", size: 85 });
  ok(beds, "precedents");
  assert.ok(beds.structuredContent.found > 0, "beds we have built");
  const consoles = await call("ivaldi_precedents", { type: "console", size: 57 });
  ok(consoles, "precedents");
  assert.ok(consoles.structuredContent.found > 0, "consoles we have built");
});

test("the walk's answers: money only from price, no em dash, and nothing written outside the temp folder", () => {
  assert.ok(answers.length >= 25, `the walk ran (${answers.length} calls)`);
  for (const { tool, r } of answers) {
    assert.ok(!text(r).includes(EM_DASH), `${tool} answered with an em dash`);
    if (tool === "ivaldi_price") continue;
    assert.ok(!DOLLARS.test(text(r)), `${tool} gave money: ${text(r).match(DOLLARS)?.[0]}`);
    assert.deepEqual(moneyKeys(r.structuredContent), [], `${tool} has a money key`);
    if (!INTERNAL.has(tool)) assert.ok(!/INTERNAL/.test(text(r)), `${tool} carries the price command's mark`);
  }
  // The job record never keeps money.
  const journal = path.join(DATA, "journal");
  for (const f of fs.readdirSync(journal)) assert.ok(!DOLLARS.test(fs.readFileSync(path.join(journal, f), "utf8")), `money in the job record ${f}`);
  // Nothing reached the real job record, the repo's out/ or the company Drive.
  assert.deepEqual(ours(path.join(ROOT, "data")), [], "the walk wrote to data/ in the repo");
  assert.deepEqual(ours(path.join(ROOT, "out")), [], "the walk wrote to out/ in the repo");
  assert.deepEqual(ours(DRIVE), [], "the walk wrote to the company Drive");
  assert.ok(ours(DATA).length >= 2, "the walk's job records are in the temp data folder");
});

