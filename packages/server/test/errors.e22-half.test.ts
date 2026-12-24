// Step 2.18, row E22: a disk that fills up half way through writing a design.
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

/** Makes the next design file stop half way, as a disk that fills up does: half the text lands under the name it was given. */
function halfWritten(t: { mock: { method: (o: object, k: string, f: unknown) => { mock: { restore(): void } } } }) {
  const real = fs.writeFileSync;
  return t.mock.method(fs, "writeFileSync", (f: fs.PathOrFileDescriptor, text: string, ...rest: unknown[]) => {
    if (!String(f).includes(`${path.sep}designs${path.sep}`)) return (real as (...a: unknown[]) => void)(f, text, ...rest);
    (real as (...a: unknown[]) => void)(f, text.slice(0, text.length / 2), ...rest);
    throw Object.assign(new Error("ENOSPC: put in by the test"), { code: "ENOSPC" });
  });
}

test("E22: a disk that fills up half way through a first save leaves the name free, so the same save goes through once there is room", async (t) => {
  const o = { from: fresh("First"), first: true, drawn: [plate(20)] };
  const fault = halfWritten(t);
  const bad = await save(o);
  fault.mock.restore();
  assert.equal(bad.status, 500);
  const again = await save(o);
  assert.equal(again.status, 200, `the name is free, and it is refused: ${again.o.refusal}`);
});

test("E22: a disk that fills up half way through a later save leaves no broken file, and the next save is v2", async (t) => {
  const first = await save({ from: fresh("Later"), first: true, drawn: [plate(20)] });
  const o = { from: first.o.design, drawn: [plate(24)] };
  const fault = halfWritten(t);
  const bad = await save(o);
  fault.mock.restore();
  assert.match(bad.o.refusal!, /nothing was written/);
  assert.deepEqual(files("Later"), ["Later v1.json"], "it said nothing was written, and half a design file is there");
  assert.equal((await save(o)).o.version, "v2");
});

test("E22: a file that takes the name while a save is being written is kept, and no spare file is left behind", async (t) => {
  const first = await save({ from: fresh("Moment"), first: true, drawn: [plate(20)] });
  const v2 = path.join(data, "designs", "Shop Stock", "Saving", "Moment v2.json");
  const real = fs.writeFileSync;
  // Another program's save lands after this one has looked for a free name, while its own text goes to the disk.
  const other = t.mock.method(fs, "writeFileSync", ((f: fs.PathOrFileDescriptor, ...rest: unknown[]) => {
    if (String(f).includes(`${path.sep}designs${path.sep}`)) real(v2, "the other save");
    return (real as (...a: unknown[]) => void)(f, ...rest);
  }) as never);
  const bad = await save({ from: first.o.design, drawn: [plate(24)] });
  other.mock.restore();
  assert.match(bad.o.refusal!, /already exists/);
  assert.equal(fs.readFileSync(v2, "utf8"), "the other save");
  assert.deepEqual(fs.readdirSync(path.dirname(v2)).filter((f) => !f.endsWith(".json")), []);
});

test("E22: a disk that cannot link files still takes a save, and still never over a file that is there", async (t) => {
  const link = t.mock.method(fs, "linkSync", () => { throw Object.assign(new Error("EPERM: put in by the test"), { code: "EPERM" }); });
  const first = await save({ from: fresh("Stick"), first: true, drawn: [plate(20)] });
  assert.equal(first.status, 200, first.o.refusal);
  assert.equal((await save({ from: first.o.design, drawn: [plate(24)] })).o.version, "v2");
  link.mock.restore();
  assert.deepEqual(files("Stick"), ["Stick v1.json", "Stick v2.json"]);
});
