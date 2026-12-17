// WORKLIST C1 slice 2: the 3D view's modelled parts. A 2 x 3 sketch pushed 1.5 is 9 cubic inches, worked by hand.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { SCHEMA, sketchTools as T, v } from "@gerarden-cad/core";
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
