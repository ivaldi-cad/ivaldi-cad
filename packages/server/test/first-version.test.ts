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
const record = (job: string) => fs.readFileSync(path.join(data, "journal", `${job}.jsonl`), "utf8").trim().split("\n").map((l) => JSON.parse(l) as { kind: string; item: string; version: string; why: string });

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

test("an em dash in who or why is refused before anything is written, so the same save goes through once it is taken out", async () => {
  const from = { ...scratch, item: "Shelf Bracket" }, em = String.fromCharCode(0x2014);
  const body = { from, params: {}, drawn: [PLATE], by: "Claude test", why: "a shelf bracket", first: true };
  const next = { from: { ...from, drawn: [PLATE] }, params: {}, drawn: [{ ...PLATE, w: 5 }], by: "Claude test", why: "wider" };
  for (const good of [body, next]) {
    const before = files();
    for (const bad of [{ why: `wider ${em} it sagged` }, { by: `Claude ${em} test` }]) {
      const { status, o } = await save({ ...good, ...bad });
      assert.equal(status, 400);
      assert.match(o.refusal!, /no em dash/);
      assert.deepEqual(files(), before, "nothing written");
    }
    const { status, o } = await save(good);
    assert.equal(status, 200, o.refusal);
  }
  assert.deepEqual(await has("Scratch Co", "Brackets", "Shelf Bracket"), ["v1", "v2"]);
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
