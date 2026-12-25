// Step 2.18, row E22: the design file is written, and then the job record cannot be.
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
  return { status: r.status, o: await r.json() as { refusal?: string; saved: string; version: string; design: Design } };
};
const fresh = (item: string) => ({ schema: SCHEMA, customer: "Shop Stock", job: "Saving", item, version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [] });
const plate = (w: number) => ({ kind: "plate", name: "Top", stock: "sheet 11ga", plane: "top", at: [0, 0, 0], w, h: 10 });
const files = (item: string) => (fs.readdirSync(path.join(data, "designs"), { recursive: true }) as string[]).map((f) => path.basename(f)).filter((f) => f.startsWith(item)).sort();

test("E22: when the job record cannot be written after the design is, saving again makes one version, not two", async (t) => {
  const first = await save({ from: fresh("Record"), first: true, drawn: [plate(20)] });
  const o = { from: first.o.design, drawn: [plate(24)] };
  const fault = t.mock.method(fs, "appendFileSync", () => { throw Object.assign(new Error("EBUSY: put in by the test"), { code: "EBUSY" }); });
  const bad = await save(o);
  fault.mock.restore();
  assert.equal(bad.status, 500);
  const told = /nothing was written/.test(bad.o.refusal!), there = files("Record").length;
  assert.ok(!told || there === 1, `it said nothing was written, and ${there} files are there: ${files("Record").join(", ")}`);
  await save(o);
  assert.deepEqual(files("Record"), ["Record v1.json", "Record v2.json"]);
});

const kept = () => fs.readFileSync(journalFile("Shop Stock Saving", data), "utf8").trim().split("\n").map((l) => JSON.parse(l) as { kind: string; item: string; version: string });
const keptOf = (item: string) => kept().filter((e) => e.item === item).map((e) => `${e.kind} ${e.version}`);

test("E22: it says the file was written and the record was not, and saving again finishes the record", async (t) => {
  const first = { from: fresh("Told"), first: true, drawn: [plate(20)] };
  for (const at of [1, 2]) { // the design's line, then its check's line, cannot be written
    let n = 0;
    const real = fs.appendFileSync;
    const o = at === 1 ? first : { from: JSON.parse(fs.readFileSync(path.join(data, "designs", "Shop Stock", "Saving", "Told v1.json"), "utf8")), drawn: [plate(24)] };
    const fault = t.mock.method(fs, "appendFileSync", ((...a: Parameters<typeof real>) => { if (++n === at) throw new Error("EBUSY: put in by the test"); real(...a); }) as never);
    const bad = await save(o);
    fault.mock.restore();
    assert.equal(bad.status, 500);
    assert.match(bad.o.refusal!, new RegExp(`^Told v${at} was written, but the job record was not\\. Save again`));
    const again = await save(o);
    assert.equal(again.status, 200, again.o.refusal);
    assert.equal(again.o.version, `v${at}`);
  }
  assert.deepEqual(files("Told"), ["Told v1.json", "Told v2.json"]);
  assert.deepEqual(keptOf("Told"), ["design v1", "check v1", "design v2", "check v2"]);
});

test("E22: a version that was written but not recorded goes in the record before the next one is made, and saving it again finishes it", async (t) => {
  const v1 = (await save({ from: fresh("Late"), first: true, drawn: [plate(20)] })).o.design;
  const folder = path.join(data, "designs", "Shop Stock", "Saving");
  const fault = t.mock.method(fs, "appendFileSync", () => { throw new Error("EBUSY: put in by the test"); });
  const bad = await save({ from: v1, drawn: [plate(22)] });
  fault.mock.restore();
  assert.match(bad.o.refusal!, /^Late v2 was written, but the job record was not/);
  fs.writeFileSync(path.join(folder, "Late v7.json"), "{half a des"); // cannot be opened: left alone
  assert.equal((await save({ from: v1, drawn: [plate(24)], why: "wider" })).o.version, "v3");
  const lines = () => fs.readFileSync(journalFile("Shop Stock Saving", data), "utf8").trim().split("\n").map((l) => JSON.parse(l)).filter((e) => e.item === "Late");
  assert.deepEqual(keptOf("Late"), ["design v1", "check v1", "design v2", "design v3", "check v3"]);
  const found = lines().find((e) => e.kind === "design" && e.version === "v2");
  assert.match(found.why, /found written but not recorded/);
  assert.equal(found.data.design.drawn[0].w, 22);
  // The first save again, as its message says: it is v2, now with its check, and no second copy.
  const again = await save({ from: v1, drawn: [plate(22)] });
  assert.equal(again.o.version, "v2", again.o.refusal);
  assert.deepEqual(files("Late"), ["Late v1.json", "Late v2.json", "Late v3.json", "Late v7.json"]);
  assert.deepEqual(keptOf("Late").slice(5), ["check v2"]);
  assert.equal((await save({ from: v1, drawn: [plate(22)] })).o.version, "v4", "finished, it is an older version like any other");
  assert.equal(fs.readFileSync(path.join(folder, "Late v7.json"), "utf8"), "{half a des");
});

test("E22: words the job record refuses are refused before the design is written", async () => {
  const bad = await save({ from: fresh("Words"), first: true, drawn: [plate(20)], why: `wider ${String.fromCharCode(0x2014)} for Pat` });
  assert.equal(bad.status, 400);
  assert.deepEqual(files("Words"), [], "it was refused, and the file is there");
});
