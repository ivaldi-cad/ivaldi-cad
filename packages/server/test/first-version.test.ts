// QA 12 Dec 2026, BUG-10, with Dave's answers of the same day ("yes new design starts at v1"; "Yes to all 4"): a design
// started from scratch is first saved as v1, not v2 after an empty v1; a changed house template is saved for a customer,
// job and item as that job's v1, never under "House template / Sample"; and either is refused, with nothing written, when
// that customer, job and item already has a version. The app asks the server which versions an item already has.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type http from "node:http";
import type { AddressInfo } from "node:net";
import { SCHEMA } from "@gerarden-cad/core";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-first-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const { start, designs } = await import("../src/server.ts");
const { journalFile } = await import("../src/journal.ts");

let server: http.Server;
let port = 0;
before(async () => { server = await start(0); port = (server.address() as AddressInfo).port; });
after(() => { server.close(); fs.rmSync(data, { recursive: true, force: true }); });

type Answer = { ok: boolean; refusal?: string; saved?: string; version?: string };
const save = async (body: unknown) => {
  const r = await fetch(`http://127.0.0.1:${port}/api/save`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { status: r.status, o: (await r.json()) as Answer };
};
const has = async (customer: string, job: string, item: string) => {
  const r = await fetch(`http://127.0.0.1:${port}/api/versions?${new URLSearchParams({ customer, job, item })}`);
  assert.equal(r.status, 200);
  return ((await r.json()) as { versions: string[] }).versions;
};
/** Every file in the data folder's designs and job record, so a refusal can be shown to write nothing. */
const files = () => (fs.existsSync(data) ? (fs.readdirSync(data, { recursive: true }) as string[]).filter((f) => /\.(json|jsonl)$/.test(f)).sort() : []);
const record = (job: string) => fs.readFileSync(journalFile(job, data), "utf8").trim().split("\n").map((l) => JSON.parse(l) as { kind: string; item: string; version: string; why: string });

const PLATE = { kind: "plate", name: "Bracket", stock: "sheet 11ga", plane: "front", at: [6, 0, 0], w: 4, h: 4, r: 0.25 };
const scratch = { schema: SCHEMA, customer: "Scratch Co", job: "Brackets", item: "Wall Bracket", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [] };
const house = () => designs().find((d) => /^Coffee table, 48 x 24 x 18 \(house template\)/.test(d.name))!.design as { customer: string; job: string; item: string; version: string };

test("a design from scratch is first saved as v1, with nothing recorded before it", async () => {
  const { status, o } = await save({ from: scratch, params: {}, drawn: [PLATE], by: "Claude test", why: "a wall bracket", first: true });
  assert.equal(status, 200, o.refusal);
  assert.equal(o.version, "v1");
  assert.equal(o.saved, "designs/Scratch Co/Brackets/Wall Bracket v1.json");
  assert.ok(!fs.existsSync(path.join(data, "designs", "Scratch Co", "Brackets", "Wall Bracket v2.json")), "no v2");
  const saved = JSON.parse(fs.readFileSync(path.join(data, o.saved!), "utf8")) as { version: string; drawn: unknown[] };
  assert.equal(saved.version, "v1");
  assert.equal(saved.drawn.length, 1);
  const designsIn = record("Scratch Co Brackets").filter((e) => e.kind === "design");
  assert.deepEqual(designsIn.map((e) => e.version), ["v1"], "one version in the job record: no empty v1 before it");
  assert.deepEqual(await has("Scratch Co", "Brackets", "Wall Bracket"), ["v1"]);
});

test("a second design from scratch with the same customer, job and item is refused, naming the version it has, and writes nothing", async () => {
  const before = files();
  const { status, o } = await save({ from: scratch, params: {}, drawn: [{ ...PLATE, name: "Other" }], by: "Claude test", why: "again", first: true });
  assert.equal(status, 400);
  assert.match(o.refusal!, /^Wall Bracket already has v1 for this job; open it, or give the new one its own item name\./);
  assert.deepEqual(files(), before, "nothing written");
});

test("a changed house template is saved for a customer, job and item as that job's v1, not under House template", async () => {
  const from = house();
  assert.equal(from.customer, "House template");
  const { status, o } = await save({ from, params: { lower: "stretcher" }, as: { customer: "Pat Doe", job: "Living Room", item: "Coffee table" }, by: "Claude test", why: "Pat's coffee table" });
  assert.equal(status, 200, o.refusal);
  assert.equal(o.version, "v1");
  assert.equal(o.saved, "designs/Pat Doe/Living Room/Coffee table v1.json");
  const saved = JSON.parse(fs.readFileSync(path.join(data, o.saved!), "utf8")) as { customer: string; job: string; item: string; version: string; params: Record<string, unknown> };
  assert.deepEqual([saved.customer, saved.job, saved.item, saved.version, saved.params.lower], ["Pat Doe", "Living Room", "Coffee table", "v1", "stretcher"]);
  assert.ok(!fs.existsSync(path.join(data, "designs", "House template")), "nothing under House template");
  assert.deepEqual(record("Pat Doe Living Room").filter((e) => e.kind === "design").map((e) => e.version), ["v1"]);
  // From then on it is that job's design: the next change is its v2.
  const next = await save({ from: saved, params: { lower: "steel" }, by: "Claude test", why: "steel shelf" });
  assert.equal(next.o.version, "v2", next.o.refusal);
});

test("a house template is never saved without saying who it is for, nor for an item that already has a version", async () => {
  const before = files();
  const plain = await save({ from: house(), params: { lower: "stretcher" }, by: "Claude test", why: "no customer" });
  assert.equal(plain.status, 400);
  assert.match(plain.o.refusal!, /house template.*who it is for/i);
  const again = await save({ from: house(), params: { lower: "none" }, as: { customer: "Pat Doe", job: "Living Room", item: "Coffee table" }, by: "Claude test", why: "again" });
  assert.equal(again.status, 400);
  assert.match(again.o.refusal!, /^Coffee table already has v1 and v2 for this job; open the latest, or give the new one its own item name\./);
  const blank = await save({ from: house(), params: { lower: "none" }, as: { customer: "Pat Doe", job: " ", item: "Coffee table" }, by: "Claude test", why: "no job" });
  assert.equal(blank.status, 400);
  assert.deepEqual(files(), before, "nothing written");
});

test("the versions an item already has: the design list's (a house template's v1 included) and the job record's", async () => {
  assert.deepEqual(await has("House template", "Sample", "Coffee table"), ["v1"]);
  assert.deepEqual(await has("pat doe", "living room", "coffee table"), ["v1", "v2"], "the same names in another case are the same item");
  assert.deepEqual(await has("Nobody", "Nothing", "Coffee table"), []);
  assert.deepEqual(await has("", "", ""), []);
});

test("E22, E37: the server, command and connector find just this job's versions with only the records on disk", async () => {
  const { run } = await import("@gerarden-cad/cli");
  const { callTool } = await import("@gerarden-cad/mcp");
  const { record: write } = await import("../src/journal.ts");
  const customer = "Test", item = "Shelf", prefix = "B".repeat(120);
  for (const [a, b] of [["机", "棚"], [prefix + "1", prefix + "2"], ["Bed 1/2", "Bed 1:2"], ["Room", "Róom"]] as const) {
    for (const [job, version] of [[a, "v1"], [b, "v2"]] as const) {
      write({ kind: "design", job: `${customer} ${job}`, item, version, by: "Test", why: "Check the list", data: {} });
    }
    for (const [job, version] of [[a, "v1"], [b, "v2"]] as const) {
      const full = `${customer} ${job}`;
      assert.deepEqual(await has(customer, job, item), [version]);
      const command = await run(["history", full]);
      assert.deepEqual((command.json.entries as { version: string }[]).map((e) => e.version), [version]);
      const answer = await callTool("ivaldi_history", { job: full });
      assert.deepEqual(answer.structuredContent?.entries, command.json.entries);
    }
  }
});

const table = (job: string, version = "v1", L = 48) => ({
  schema: SCHEMA, customer: "QA", job, item: "Shelf", version, qty: 1, template: "table.leg@1", params: { kind: "coffee", L }, overrides: [],
});
const who = { by: "Test", why: "Check restored versions" };

test("E22: an old backup beside a newer record leaves both versions taken, even without the designs", async () => {
  const { recordDesign, history, verify } = await import("../src/journal.ts");
  const { run } = await import("@gerarden-cad/cli");
  const job = "QA 机", old = path.join(data, "old"), v1 = table("机");
  recordDesign(v1, who, old);
  recordDesign(table("机", "v2", 50), who);
  assert.deepEqual(await has("QA", "机", "Shelf"), ["v2"]);
  const first = path.join(data, "journal", "QA _.jsonl");
  fs.copyFileSync(journalFile(job, old), first, fs.constants.COPYFILE_EXCL);
  assert.deepEqual(await has("QA", "机", "Shelf"), ["v1", "v2"]);
  const source = path.join(data, "Shelf v1.json");
  fs.writeFileSync(source, JSON.stringify(v1));
  const made = await run(["set", source, "L=52", "--by", who.by, "--why", who.why]);
  assert.equal(made.json.version, "v3", made.text);
  assert.deepEqual(fs.readFileSync(first), fs.readFileSync(journalFile(job, old)), "the old one stays as it was");
  assert.deepEqual(history(job).filter(e => e.kind === "design").map(e => e.version), ["v1", "v2", "v3"]);
  assert.ok(verify(job).ok);
  recordDesign(table("机", "v2", 54), who, path.join(data, "other"));
  fs.copyFileSync(journalFile(job, path.join(data, "other")), path.join(data, "journal", "Other copy.jsonl"));
  const both = await run(["history", job]);
  assert.equal((both.json.entries as {version: string}[]).filter(e => e.version === "v2").length, 2);
  assert.match(both.text, /Shelf v2.*different designs/i);
  assert.ok(verify(job).ok, "both independent chains are still intact");
});

test("E37: capitals keep one job with and without design files, but an accent starts another", async () => {
  const { recordDesign } = await import("../src/journal.ts");
  const { run } = await import("@gerarden-cad/cli");
  const { callTool } = await import("@gerarden-cad/mcp");
  recordDesign(table("Beds"), who);
  const lower = table("beds");
  for (const present of [false, true]) {
    if (present) {
      const folder = path.join(data, "designs", "QA", "Beds");
      fs.mkdirSync(folder, { recursive: true });
      fs.writeFileSync(path.join(folder, "Shelf v1.json"), JSON.stringify(table("Beds")));
    }
    assert.deepEqual(await has("qa", "beds", "Shelf"), ["v1"]);
    assert.equal((await save({ from: lower, params: { L: 50 }, first: true, ...who })).status, 400);
    const reply = await callTool("ivaldi_new", { template: lower.template, customer: "QA", job: lower.job, item: lower.item, params: lower.params, ...who });
    assert.match(String(reply.structuredContent?.refusal), /already/);
  }
  assert.equal((await save({ from: table("Béds"), params: { L: 50 }, first: true, ...who })).status, 200);
  const reply = await callTool("ivaldi_history", { job: "QA beds" });
  assert.deepEqual((reply.structuredContent?.entries as {job: string}[]).map(e => e.job), ["QA Beds"]);
  const source = path.join(data, "Beds v1.json");
  fs.writeFileSync(source, JSON.stringify(table("Beds")));
  const result = await run(["set", source, "L=53", "--by", who.by, "--why", who.why]);
  assert.equal(result.json.version, "v2", result.text);
  assert.deepEqual(await has("QA", "beds", "Shelf"), ["v1", "v2"]);
});
