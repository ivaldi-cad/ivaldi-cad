// END-RESULT step 1: a plate drawn in the app saves as the next version, like a changed setting,
// and goes in the job record; a plate that cannot be cut writes nothing.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import type { AddressInfo } from "node:net";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-drawn-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const { start } = await import("../src/server.ts");

const king = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../../../goldens/beds/codey-king-v1r2.design.json"), "utf8"));
const PLATE = {
  kind: "plate", name: "Mounting Plate 4x4", stock: "sheet 11ga", plane: "front", at: [10, 2, 6], w: 4, h: 4, r: 0.25,
  holes: [{ x: 0.5, y: 0.5, d: 0.375 }], slots: [{ x: 2, y: 2, w: 1.5, h: 0.375, r: 0.1875 }],
};

let server: http.Server;
let port = 0;
before(async () => { server = await start(0); port = (server.address() as AddressInfo).port; });
after(() => { server.close(); fs.rmSync(data, { recursive: true, force: true }); });

const save = async (body: unknown) => {
  const r = await fetch(`http://127.0.0.1:${port}/api/save`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { status: r.status, o: (await r.json()) as { ok: boolean; refusal?: string; saved?: string; version?: string; design?: { drawn?: unknown[] }; text?: string } };
};

let withPlate: unknown;
test("a drawn plate saves as the next version, with no setting changed", async () => {
  const { status, o } = await save({ from: king, params: {}, drawn: [PLATE], by: "Claude test", why: "draw a mounting plate" });
  assert.equal(status, 200, o.refusal);
  assert.equal(o.ok, true);
  const file = JSON.parse(fs.readFileSync(path.join(data, o.saved!), "utf8"));
  assert.deepEqual(file.drawn, [PLATE]);
  assert.deepEqual(file.params, king.params);
  assert.match(o.text!, /drawn: Mounting Plate 4x4 added/);
  withPlate = o.design;
});

test("taking a drawn plate out again is a change too", async () => {
  const { o } = await save({ from: withPlate, params: {}, drawn: [], by: "Claude test", why: "plate not needed" });
  assert.equal(o.ok, true, o.refusal);
  assert.match(o.text!, /drawn: Mounting Plate 4x4 taken out/);
});

test("the same plates again is nothing to save", async () => {
  const { status, o } = await save({ from: withPlate, params: {}, drawn: [PLATE], by: "Claude test", why: "again" });
  assert.equal(status, 400);
  assert.match(o.refusal!, /Nothing changes/);
});

test("a plate that cannot be cut is refused in plain words and nothing is written", async () => {
  const before = fs.existsSync(path.join(data, "designs")) ? fs.readdirSync(path.join(data, "designs"), { recursive: true }).length : 0;
  const { status, o } = await save({ from: king, params: {}, drawn: [{ ...PLATE, holes: [{ x: 0.1, y: 2, d: 0.375 }] }], by: "Claude test", why: "bad hole" });
  assert.equal(status, 400);
  assert.match(o.refusal!, /hole 1 at 0.1, 2 runs off the plate/);
  const after = fs.existsSync(path.join(data, "designs")) ? fs.readdirSync(path.join(data, "designs"), { recursive: true }).length : 0;
  assert.equal(after, before);
});

test("drawn must be a list", async () => {
  const { status, o } = await save({ from: king, params: {}, drawn: "plate", by: "Claude test", why: "bad" });
  assert.equal(status, 400);
  assert.match(o.refusal!, /"drawn" must be a list/);
});
