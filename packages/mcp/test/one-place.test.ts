// Step AI1: through the connector a design is written in <data>/designs and nowhere else, however the way there is written.
// Every tool that writes one is tried, by the file it is given and by the design it would write beside.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { run } from "@gerarden-cad/cli";
import { createServer, TOOLS } from "../src/index.ts";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-one-place-"))), data = path.join(root, "try"), backup = path.join(root, "backup");
const REPO = path.resolve(import.meta.dirname, "../../.."), KING = path.join(REPO, "fixtures/beds/king.design.json"); // made up
Object.assign(process.env, { IVALDI_DATA: data, IVALDI_BACKUP: backup });
after(() => fs.rmSync(root, { recursive: true, force: true }));
type Body = any;
const WHO = { by: "An AI", why: "a test" }, BY = ["--by", "Pat", "--why", "a test"];

const [a, b] = InMemoryTransport.createLinkedPair();
await createServer({ internal: true }).connect(a);
const client = new Client({ name: "ivaldi-test", version: "0.0.0" });
await client.connect(b);
after(() => client.close());
const call = async (name: string, input: Record<string, unknown>) => {
  const r = await client.callTool({ name: `ivaldi_${name}`, arguments: input }) as Body;
  return { bad: r.isError === true, text: r.content[0].text as string, json: r.structuredContent as Body };
};
/** Every file under a folder with what is in it, so nothing can be written unseen. */
const all = (dir: string) => (fs.readdirSync(dir, { recursive: true }) as string[]).sort().map((f) => { const at = path.join(dir, f); return [f, fs.lstatSync(at).isFile() ? fs.readFileSync(at, "utf8") : ""]; });
const repo = () => [".", "data", ".agents", "fixtures/beds"].map((d) => path.join(REPO, d)).filter((d) => fs.existsSync(d)).map((d) => fs.readdirSync(d).sort());

const NEW = { template: "blank@1", params: {}, customer: "Shop Stock", job: "One place", ...WHO };
const first = (await call("new", { ...NEW, item: "Seed" })).json.file as string, designs = path.join(data, "designs");
const step = { name: "Wide", params: { value: 3 } };
/** A call of each tool that writes a design, right but for where it goes. */
const WRITERS: Record<string, Record<string, unknown>> = {
  new: { ...NEW, item: "Other" }, set: { params: { foot_h: 26 } }, override: { action: "add", part: "slat.2", move: [0, 0.5, 0] },
  plate: { action: "add", name: "P", params: { stock: "sheet 11ga", at: [0, 0, 0], w: 4, h: 4 } }, member: { action: "add", name: "M", params: { stock: "tube 1x1 16ga", from: [0, 0, 0.5], to: [9, 0, 0.5] } },
  flange: { action: "add", name: "F", params: { plate: "P", edge: "top", height: 2 } }, step: { action: "off", name: "P" }, size: { action: "add", ...step },
  sketch: { action: "add", name: "S", params: { plane: "top" }, rects: [{ x: 0, y: 0, wide: 1, high: 1 }] },
  ...Object.fromEntries(["extrude", "revolve", "hole", "fillet", "chamfer", "shell", "combine"].map((c) => [c, { action: "remove", name: "S" }])),
  open: { file: path.join(REPO, "none.step"), params: { name: "B", at: [0, 0, 0] } }, bought: { action: "change", name: "B", params: { weight: 1 } },
  save: { what: "part", name: "p1" },
};
/** Save changes no design, so it takes no by and no why. */
const who = (command: string) => (command === "save" ? {} : WHO);
const ONLY = new RegExp(`Nothing was written: .* goes only in "${designs.replaceAll(/[/\\]/g, "\\$&")}"`);

test("every tool that writes a design is tried here", () => {
  assert.deepEqual(Object.keys(WRITERS).sort(), TOOLS.filter((t) => !t.internal && t.inputSchema.properties?.out).map((t) => t.command).sort());
});

test("no tool writes a design outside the designs folder, by any way of saying where, and it says where one can go", async () => {
  fs.mkdirSync(path.join(root, "elsewhere"));
  fs.symlinkSync(path.join(root, "elsewhere"), path.join(designs, "way out"));
  assert.equal((await call("rules", { action: "draft", what: "TOE=3", ...WHO })).bad, false); // so the rules folder is there
  fs.symlinkSync(path.join(data, "rules"), path.join(designs, "way in"));
  const away = ["rules/rules.json", "rules/sets/bogus.json", "rules/drafts/1.json", "library/folders.json", "library/cache.json", "journal/x.json", "files/x.json", "x.json", "designs/../rules/x.json", "designs/way out/x.json", "designs/way in/x.json", "Designs/x.json", "designs2/x.json"]
    .map((f) => `${data}/${f}`).concat(path.join(root, "TRY/designs/escaped.json"), path.join(backup, "x.json"), path.join(REPO, "data/rules/rules.json"), path.join(REPO, ".agents/mcp_config.json"), "data/rules/rules.json", "x.json", path.relative(process.cwd(), path.join(data, "x.json")));
  const was = all(root), there = repo();
  for (const [command, input] of Object.entries(WRITERS)) for (const out of away) {
    const r = await call(command, { ...who(command), ...(command === "new" ? {} : { design: first }), ...input, out });
    assert.ok(r.bad, `${command} ${out}: ${r.text}`);
    assert.match(r.text, ONLY, `${command} ${out}`);
    assert.equal(r.json.refusal, r.text);
  }
  assert.deepEqual(all(root), was);
  assert.deepEqual(repo(), there);
});

test("a design that lies outside is read, and its next version is not written beside it", async () => {
  const outside = path.join(root, "elsewhere", "king.json"), link = path.join(root, "elsewhere", "link.json");
  fs.copyFileSync(KING, outside); fs.symlinkSync(first, link);
  const was = all(root), there = repo();
  for (const [command, input] of Object.entries(WRITERS)) if (command !== "new") for (const design of [KING, "fixtures/beds/king.design.json", outside, link, path.join(designs, "way out", "king.json")]) {
    const r = await call(command, { ...who(command), design, ...input });
    assert.ok(r.bad, `${command} ${design}: ${r.text}`);
    assert.match(r.text, ONLY, `${command} ${design}`);
    assert.match(r.text, command === "save" ? /Give out as a \.step, \.stl or \.dxf file in there/ : /Give out as a \.json file in there/);
  }
  assert.deepEqual(all(root), was);
  assert.deepEqual(repo(), there);
  for (const c of ["check", "parts", "cutlist"]) assert.equal((await call(c, { design: KING })).bad, false, c);
  assert.equal((await call("override", { design: KING, action: "list" })).bad, false, "a list writes nothing");
});

test("what is right is still written: beside its design, by a way round that ends inside, and from a design outside", async () => {
  const beside = await call("size", { design: first, action: "add", ...step, ...WHO });
  assert.equal(path.dirname(beside.json.file), path.dirname(first), beside.text);
  const round = await call("size", { design: beside.json.file, action: "change", name: "Wide", params: { value: 4 }, out: `${data}/rules/../designs/new folder/Seed v3.json`, ...WHO });
  assert.equal(round.json.file, path.join(designs, "new folder", "Seed v3.json"), round.text);
  const king = await call("set", { design: KING, params: { foot_h: 26 }, out: path.join(designs, "King.json"), ...WHO });
  assert.equal(king.bad, false, king.text);
});

test("the inside tools make their files in a folder of their own, and in none that Ivaldi keeps", async () => {
  const was = all(root);
  for (const at of ["rules/sets", "rules", "library", "journal/x", "files", "designs/../rules"]) {
    for (const [command, input] of [["shop", { pieces: [{ design: KING }], drawn: "Pat" }], ["render", { design: KING, view: "front" }]] as const) {
      const r = await call(command, { ...input, out: `${data}/${at}` });
      assert.ok(r.bad && /a folder Ivaldi keeps for itself/.test(r.text), `${command} ${at}: ${r.text}`);
    }
  }
  assert.deepEqual(all(root), was);
});

test("by command a person writes no design among the rules, the library, the job record or the files, and letter case counts where the disk says so", async () => {
  const was = all(root), size = ["size", first, "add", "Deep", "value=3", ...BY];
  for (const f of ["rules/rules.json", "rules/sets/bogus.json", "library/folders.json", "journal/x.json", "files/x.json", "designs/way in/x.json"]) {
    const r = await run([...size, "--out", path.join(data, f)]);
    assert.equal(r.exit, 2, `${f}: ${r.text}`);
    assert.match(r.text, /a folder Ivaldi keeps for itself/, f);
  }
  const other = path.join(root, "TRY", "escaped.json"), folds = fs.existsSync(path.join(root, "TRY")), r = await run([...size, "--out", other]);
  assert.equal(r.exit === 0, folds, r.text);
  if (folds) return; // a Mac or Windows: the same folder, so nothing got out
  assert.match(r.text, /is outside the folders a design may be written in/);
  assert.deepEqual(all(root), was);
  // As before: anywhere else in the data folder, and in the folder the command runs in.
  assert.equal((await run([...size, "--out", path.join(data, "mine", "Seed.json")])).exit, 0);
});

test("a tool that says it destroys nothing takes away nothing but Ivaldi's own old spare files, in its own folder", async () => {
  const spare = "01234567-89ab-cdef-0123-456789abcdef.tmp", old = new Date(Date.now() - 7200000);
  const ours = path.join(path.dirname(first), spare), theirs = path.join(root, "elsewhere", spare);
  for (const f of [ours, theirs]) { fs.writeFileSync(f, ""); fs.utimesSync(f, old, old); }
  assert.equal((await call("new", { ...NEW, item: "Clean" })).bad, false);
  assert.equal((await call("new", { ...NEW, item: "Clean 2", out: path.join(root, "elsewhere", "c.json") })).bad, true);
  assert.deepEqual([fs.existsSync(ours), fs.existsSync(theirs)], [false, true]);
});
