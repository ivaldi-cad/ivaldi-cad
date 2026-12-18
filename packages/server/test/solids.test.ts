// WORKLIST C1 slice 2: the 3D view's modelled parts. A 2 x 3 sketch pushed 1.5 is 9 cubic inches, worked by hand.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { SCHEMA, sketchTools as T, v, walk, type Design } from "@gerarden-cad/core";
import { start } from "../src/server.ts";

let server: http.Server, base = "";
before(async () => { server = await start(0); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; });
after(() => server.close());

const ask = (o: unknown, headers: Record<string, string> = {}) => fetch(`${base}/api/solids`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(o) });
const sk = T.rectangle(T.newSketch("S1", "front", [0, 0, 0]), [0, 0], [2, 3]).sketch;
const design = (drawn: unknown[]) => ({ schema: SCHEMA, customer: "Shop Stock", job: "J", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn });
const foot = { kind: "extrude", name: "Foot", sketch: "S1", distance: 1.5 };

test("an extrude comes back as a mesh with its volume and steel weight", async () => {
  const o = (await (await ask({ design: design([sk, foot]) })).json()) as { ok: boolean; solids: { name: string; volume: number; weightLb: number; mesh: { positions: number[]; indices: number[] }; steps: { status: string }[] }[] };
  assert.equal(o.ok, true);
  const s = o.solids[0]!;
  assert.equal(s.name, "Foot");
  assert.ok(Math.abs(s.volume - 9) < 1e-6);
  assert.ok(Math.abs(s.weightLb - 9 * v("STEEL_DENSITY")) < 1e-6);
  assert.ok(s.mesh.positions.length >= 24 && s.mesh.indices.length >= 36 && s.steps[0]!.status === "ok"); // a box: 8 corners, 12 triangles
});

test("the marker leaves later steps out, and another site may not ask", async () => {
  const o = (await (await ask({ design: design([sk, foot]), marker: 1 })).json()) as { solids: unknown[] };
  assert.equal(o.solids.length, 0);
  const r = await ask({ design: design([sk, foot]) }, { origin: "http://evil.example" });
  assert.equal(r.status, 403);
});

test("a design that is not a design is refused in words", async () => {
  const r = await ask({ design: 5 });
  assert.equal(r.status, 400);
});

test("a partial revolve returns a mesh and respects the rollback marker", async () => {
  const profile = T.rectangle(T.newSketch("S1", "front", [0, 0, 0]), [1, 1], [3, 4]).sketch;
  const ring = { kind: "revolve", name: "Ring", sketch: "S1", axis: "x", angle: 90 };
  const d = design([profile, ring]);
  const r = await ask({ design: d });
  assert.equal(r.status, 200);
  const { solids: [s] } = await r.json();
  assert.equal(s.name, "Ring");
  assert.ok(Math.abs(s.volume - 7.5 * Math.PI) < 1e-3);
  assert.ok(s.mesh.indices.length > 0);
  assert.equal(s.steps[0].status, "ok");
  assert.deepEqual((await (await ask({ design: d, marker: 1 })).json()).solids, []);
});

test("Hole previews the locked diameter, returns a useful miss, and respects rollback", async () => {
  const profile = structuredClone(sk);
  Object.assign(profile.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: 2 }, k7: { size: "l2", value: 3 } });
  const placement = T.circle(T.newSketch("Centres", "front", [0, 0, 0]), [1, 1], [1.25, 1]).sketch;
  placement.locks = { k1: { fixed: "p1" }, k2: { size: "o1", value: 1 } };
  const hole = { kind: "hole", name: "Drill", sketch: placement.name, into: foot.name, depth: 0.5 };
  const d = design([profile, foot, placement, hole]);
  const r = await ask({ design: d });
  assert.equal(r.status, 200);
  const { solids: [drilled] } = await r.json();
  assert.deepEqual(drilled.steps.map((s: { status: string }) => s.status), ["ok", "ok"]);
  assert.ok(Math.abs(drilled.volume - (9 - Math.PI / 8)) < 1e-6);
  assert.ok(drilled.mesh.indices.length > 0);

  const { solids: [rolled] } = await (await ask({ design: d, marker: 3 })).json();
  assert.ok(Math.abs(rolled.volume - 9) < 1e-6);
  assert.equal(rolled.steps.length, 1);

  const miss = { ...placement, at: [5, 0, 0] };
  const { solids: [missed] } = await (await ask({ design: design([profile, foot, miss, hole]) })).json();
  assert.equal(missed.steps[1].status, "broken");
  assert.match(missed.steps[1].message, /does not cut the target part/);
  assert.ok(Math.abs(missed.volume - 9) < 1e-6);

  const refused = await ask({ design: design([profile, foot, placement, { ...hole, depth: 0 }]) });
  assert.equal(refused.status, 400);
  assert.match((await refused.json()).refusal, /depth.*more than 0/);
});

test("a locked Hole keeps both its unsized target and an unrelated unsized extrude in the preview", async () => {
  const otherProfile = { ...sk, name: "Other profile", at: [4, 0, 0] };
  const other = { ...foot, name: "Other", sketch: otherProfile.name };
  const before = [sk, foot, otherProfile, other];
  const r = await ask({ design: design(before) });
  assert.equal(r.status, 200);
  const { solids: [blank, otherBlank] } = await r.json();
  const placement = T.circle(T.newSketch("Centres", "front", [0, 0, 0]), [1, 1], [1.25, 1]).sketch;
  placement.locks = { k1: { fixed: "p1" }, k2: { size: "o1", value: 1 } };
  const hole = { kind: "hole", name: "Drill", sketch: placement.name, into: foot.name, depth: 0.5 };
  const cut = await ask({ design: design([...before, placement, hole]) });
  assert.equal(cut.status, 200, cut.ok ? undefined : (await cut.json()).refusal);
  const { solids: [drilled, unchanged] } = await cut.json();
  assert.equal(drilled.steps[1].status, "ok");
  assert.ok(Math.abs(drilled.volume - (blank.volume - Math.PI / 8)) < 1e-6);
  assert.ok(drilled.mesh.indices.length > 0);
  assert.deepEqual(unchanged, otherBlank);
});

test("an earlier cut waiting on an off sketch is rejected before solids replay", async () => {
  const cutter = { ...sk, name: "Cutter", off: true };
  const cut = { ...foot, name: "Cut", sketch: cutter.name, op: "cut", into: foot.name };
  const placement = T.circle(T.newSketch("Centres", "front", [0, 0, 0]), [1, 1], [1.25, 1]).sketch;
  placement.locks = { k1: { fixed: "p1" }, k2: { size: "o1", value: 1 } };
  const hole = { kind: "hole", name: "Drill", sketch: placement.name, into: foot.name, depth: 0.5 };
  const waiting = design([sk, foot, cutter, cut, placement, hole]);
  assert.equal(walk(waiting as Design).infos[3]!.state, "waits");
  const refused = await ask({ design: waiting });
  assert.equal(refused.status, 400);
  assert.match((await refused.json()).refusal, /"Cut" is made from "Cutter", which is turned off/);

  const inactive = await ask({ design: design([sk, foot, cutter, { ...cut, off: true }, placement, hole]) });
  assert.equal(inactive.status, 200);
  const { solids: [drilled] } = await inactive.json();
  assert.deepEqual(drilled.steps.map((s: { status: string }) => s.status), ["ok", "ok"]);
  assert.ok(Math.abs(drilled.volume - (9 - Math.PI / 8)) < 1e-6);
});
