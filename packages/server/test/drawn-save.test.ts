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

const king = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../../../fixtures/beds/king.design.json"), "utf8"));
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
  return { status: r.status, o: (await r.json()) as { ok: boolean; refusal?: string; saved?: string; version?: string; design?: { drawn?: unknown[] }; text?: string; from?: string; intervening?: string } };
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

test("Shell saves and reopens one named solid, rolls back and refuses a collapsed cavity atomically", async () => {
  const { SCHEMA, sketchTools: T } = await import("@gerarden-cad/core");
  const { solidsOf } = await import("../src/solids.ts");
  const from = { schema: SCHEMA, customer: "Synthetic", job: "Test", item: "Tray", version: "v1", template: "blank@1", params: {}, overrides: [], qty: 1 };
  const profile = T.rectangle(T.newSketch("Profile", "top", [0, 0, 0]), [0, 0], [8, 6]).sketch;
  Object.assign(profile.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 8 }, k7: { size: "l2", value: 6 } });
  const box = { kind: "extrude", name: "Tray", sketch: profile.name, distance: 4, way: "toward" };
  const shell = { kind: "shell", name: "Hollow", into: box.name, open: { axis: "Z", side: "max" }, thickness: 0.5 };
  const request = { from, drawn: [profile, box, shell], params: {}, by: "Test", why: "Open tray" };
  const saved = await save({ ...request, first: true });
  assert.equal(saved.status, 200, saved.o.refusal);
  const file = path.join(data, saved.o.saved!);
  const bytes = fs.readFileSync(file, "utf8");
  const design = JSON.parse(bytes);
  assert.deepEqual(design.drawn[2], shell);
  for (const marker of [3, 2, 3]) {
    const { solids } = await solidsOf({ design, marker });
    assert.deepEqual(solids.map(s => s.name), ["Tray"]);
    assert.deepEqual(solids[0]!.steps.map(s => s.sourceName), marker === 2 ? ["Tray"] : ["Tray", "Hollow"]);
    assert.ok(Math.abs(solids[0]!.volume - (marker === 2 ? 192 : 69.5)) < 1e-6);
  }
  const files = () => fs.readdirSync(data, { recursive: true }).sort();
  const before = files();
  for (const [distance, thickness] of [[4, 3], [4, 3.1], [4, 3 - 4e-8], [0.5, 0.5], [0.50000005, 0.5], [4, 0], [4, -1]] as const) {
    const drawn = [profile, { ...box, distance }, { ...shell, thickness }];
    const rejected = await save({ ...request, from: design, drawn });
    assert.equal(rejected.status, 400);
    assert.match(rejected.o.refusal!, /Hollow.*thickness/);
    assert.deepEqual(files(), before);
    assert.equal(fs.readFileSync(file, "utf8"), bytes);
    const { solids } = await solidsOf({ design: { ...design, drawn } });
    assert.equal(solids[0]!.steps[1]!.status, "broken");
    assert.match(solids[0]!.steps[1]!.message!, /thickness/);
    assert.ok(Math.abs(solids[0]!.volume - 48 * distance) < 1e-6);
  }
  const resized = { ...profile, locks: { ...profile.locks, k7: { size: "l2", value: 1 } } };
  const drawn = [resized, box, shell];
  const rejected = await save({ ...request, from: design, drawn });
  assert.equal(rejected.status, 400);
  assert.deepEqual(files(), before);
  const preview = (drawn: unknown[]) => solidsOf({ design: { ...design, drawn } });
  const broken = (await preview(drawn)).solids[0]!;
  assert.equal(broken.steps[1]!.status, "broken");
  assert.ok(Math.abs(broken.volume - 32) < 1e-6);
  assert.ok(Math.abs((await preview(request.drawn)).solids[0]!.volume - 69.5) < 1e-6);
  const suppressed = await save({ ...request, from: design, drawn: [resized, box, { ...shell, off: true }] });
  assert.equal(suppressed.status, 200, suppressed.o.refusal);
  assert.equal(suppressed.o.version, "v2");
});

test("Save identifies an intervening recorded revision only when its lineage is proven", async () => {
  const v1 = { ...king, customer: "Test", job: "Save lineage", item: "Mounting plate", version: "v1" };
  const revise = async (from: unknown, w: number) => {
    const { status, o } = await save({ from, params: {}, drawn: [{ ...PLATE, w }], by: "Test", why: "Widen mounting plate" });
    assert.equal(status, 200, o.refusal);
    return o;
  };
  const recorded = (reply: Awaited<ReturnType<typeof revise>>) => [reply.from, reply.version, reply.intervening];
  const v2 = await revise(v1, 5);
  const v2Path = path.join(data, v2.saved!);
  const v2Bytes = fs.readFileSync(v2Path);
  assert.deepEqual(recorded(v2), ["v1", "v2", undefined]);
  const v3 = await revise(v1, 6);
  assert.deepEqual(recorded(v3), ["v1", "v3", "v2"]);
  assert.deepEqual(fs.readFileSync(v2Path), v2Bytes);
  const v4 = await revise(v3.design, 7);
  assert.deepEqual(recorded(v4), ["v3", "v4", undefined]);
  const v5 = await revise(v1, 8);
  assert.deepEqual(recorded(v5), ["v1", "v5", "v4"]);
  const v6 = await revise(v2.design, 9);
  assert.deepEqual(recorded(v6), ["v2", "v6", undefined]);
  fs.writeFileSync(path.join(data, "designs", "Copied mounting plate.json"), JSON.stringify({ ...v1, version: "v20" }));
  const v7 = await revise(v1, 10);
  assert.deepEqual(recorded(v7), ["v1", "v7", undefined]);
});
