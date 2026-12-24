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
