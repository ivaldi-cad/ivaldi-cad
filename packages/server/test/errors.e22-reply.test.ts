// Step 2.18, row E22: the save went through and its reply was lost on the way back.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type http from "node:http";
import type { AddressInfo } from "node:net";
import { SCHEMA, type Design } from "@gerarden-cad/core";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-e22-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const { start } = await import("../src/server.ts");
const { journalFile } = await import("../src/journal.ts");
let server: http.Server, base = "";
before(async () => { server = await start(0); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`; });
after(() => { server.close(); fs.rmSync(data, { recursive: true, force: true }); });

const save = async (o: object) => {
  const r = await fetch(`${base}/save`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ params: {}, by: "Test", why: "Saving check", ...o }) });
  return { status: r.status, o: await r.json() as { refusal?: string; saved: string; version: string; design: Design; already?: true } };
};
const fresh = (item: string) => ({ schema: SCHEMA, customer: "Shop Stock", job: "Saving", item, version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [] });
const plate = (w: number) => ({ kind: "plate", name: "Top", stock: "sheet 11ga", plane: "top", at: [0, 0, 0], w, h: 10 });
const files = (item: string) => (fs.readdirSync(path.join(data, "designs"), { recursive: true }) as string[]).map((f) => path.basename(f)).filter((f) => f.startsWith(item)).sort();

test("E22: the same save pressed again after its reply was lost makes one version, not two", async () => {
  const first = await save({ from: fresh("Reply"), first: true, drawn: [plate(20)] });
  const o = { from: first.o.design, drawn: [plate(24)] };
  await save(o); // it reached the disk; the screen never saw this answer, so the same work is saved again
  await save(o);
  assert.deepEqual(files("Reply"), ["Reply v1.json", "Reply v2.json"], "one press of Save again made a second copy of the same design");
});

test("E22: a first save pressed again is the same v1, other work under that name is still refused, and other work from v1 is the next version", async () => {
  const o = { from: fresh("First"), first: true, drawn: [plate(20)] };
  const first = await save(o);
  const again = await save(o);
  assert.equal(again.status, 200, again.o.refusal);
  assert.equal(again.o.saved, first.o.saved);
  const other = await save({ ...o, drawn: [plate(21)] });
  assert.equal(other.status, 400);
  assert.match(other.o.refusal!, /^First already has v1 for this job; open it/);
  const lines = fs.readFileSync(journalFile("Shop Stock Saving", data), "utf8").trim().split("\n").filter((l) => l.includes('"item":"First","version":"v1"'));
  assert.equal(lines.length, 2, "one design and one check, not two of each");
  await save({ from: first.o.design, drawn: [plate(24)] });
  assert.equal((await save({ from: first.o.design, drawn: [plate(25)] })).o.version, "v3");
  assert.equal((await save({ from: first.o.design, drawn: [plate(24)] })).o.version, "v4", "the same as an older version, not the newest, is a version of its own");
});

test("E22: the answer says when the version was there already, and the first name and reason stay in the record", async () => {
  const first = await save({ from: fresh("Said"), first: true, drawn: [plate(20)] });
  const o = { from: first.o.design, drawn: [plate(24)] };
  assert.equal((await save({ ...o, why: "the first reason" })).o.already, undefined);
  assert.equal((await save({ ...o, why: "another reason" })).o.already, true);
  const whys = fs.readFileSync(journalFile("Shop Stock Saving", data), "utf8").trim().split("\n").map((l) => JSON.parse(l)).filter((e) => e.item === "Said" && e.kind === "design" && e.version === "v2").map((e) => e.why);
  assert.deepEqual(whys, ["the first reason"]);
});

test("E22: a save that removes a setting says it was written and not recorded, and the same save again finishes it", async (t) => {
  const from = { ...fresh("Removal"), template: "table.leg@1", params: { kind: "coffee", L: 48, H: 19 } };
  const removal = async () => {
    const r = await fetch(`${base}/save/v2`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ from, params: {}, removeParams: ["H"], by: "Test", why: "Default height" }) });
    return { status: r.status, o: await r.json() as { refusal?: string; notRecorded?: string; version?: string; already?: true } };
  };
  const dir = path.join(data, "designs", "Shop Stock", "Saving");
  fs.writeFileSync(path.join(dir, "Removal v1.json"), JSON.stringify(from));
  const fault = t.mock.method(fs, "appendFileSync", () => { throw new Error("EBUSY: put in by the test"); });
  const bad = await removal();
  fault.mock.restore();
  assert.equal(bad.status, 500);
  assert.equal(bad.o.notRecorded, "Removal v2");
  assert.match(bad.o.refusal!, /^Removal v2 was written, but the job record was not\. Save again/);
  const again = await removal();
  assert.equal(again.status, 200, again.o.refusal);
  assert.deepEqual([again.o.version, again.o.already], ["v2", undefined], "its own name and reason went in now, so nothing is said about first ones");
});

test("E22: two saves at the same moment: the same work is one version, different work is two", async () => {
  const first = await save({ from: fresh("Both"), first: true, drawn: [plate(20)] });
  const at = (w: number) => save({ from: first.o.design, drawn: [plate(w)] });
  const same = await Promise.all([at(24), at(24)]);
  assert.deepEqual(same.map((r) => r.o.version), ["v2", "v2"]);
  const two = await Promise.all([at(26), at(28)]);
  assert.deepEqual(two.map((r) => r.o.version).sort(), ["v3", "v4"]);
  assert.deepEqual(files("Both"), ["Both v1.json", "Both v2.json", "Both v3.json", "Both v4.json"]);
});
