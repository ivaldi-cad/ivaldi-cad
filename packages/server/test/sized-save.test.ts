// D3 (sketcher spec section 5): a plate made from a sketch is saved only when that sketch is fully sized. A loose one is
// refused in plain words and nothing is written; a sized one saves.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type http from "node:http";
import type { AddressInfo } from "node:net";
import { SCHEMA, sketchTools as T, type SketchLock } from "@gerarden-cad/core";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-sized-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const { start } = await import("../src/server.ts");

let server: http.Server;
let port = 0;
before(async () => { server = await start(0); port = (server.address() as AddressInfo).port; });
after(() => { server.close(); fs.rmSync(data, { recursive: true, force: true }); });

const save = async (drawn: unknown[], from = scratch) => {
  const r = await fetch(`http://127.0.0.1:${port}/api/save`, { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ from, params: {}, drawn, first: true, by: "Claude test", why: "sized check" }) });
  return { status: r.status, o: (await r.json()) as { ok: boolean; refusal?: string } };
};
const scratch = { schema: SCHEMA, customer: "Scratch Co", job: "Brackets", item: "Wall Bracket", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [] };
const rect = () => T.rectangle(T.newSketch("Sketch 1", "front", [0, 0, 0]), [0, 0], [6, 4]).sketch;
const sized = () => {
  const s = structuredClone(rect());
  let n = 4;
  for (const k of [{ fixed: "p1" }, { size: "l1", value: 6 }, { size: "l2", value: 4 }] as SketchLock[]) s.locks![`k${++n}`] = k;
  return s;
};
const PLATE = { kind: "plate", name: "Base", stock: "sheet 11ga", sketch: "Sketch 1" };

test("a plate made from a loose sketch is refused and nothing is written", async () => {
  const { status, o } = await save([rect(), PLATE]);
  assert.equal(status, 400);
  assert.match(o.refusal!, /"Base" is made from "Sketch 1", which is not fully sized/);
  assert.equal(fs.existsSync(path.join(data, "designs")), false);
});

test("a plate made from a fully sized sketch saves", async () => {
  const { status, o } = await save([sized(), PLATE]);
  assert.equal(status, 200, o.refusal);
});

test("Save still requires both the extrude profile and Hole placement sketch to be fully sized", async () => {
  const body = { kind: "extrude", name: "Blank", sketch: "Sketch 1", distance: 1 };
  const placement = T.circle(T.newSketch("Centres", "front", [0, 0, 0]), [1, 1], [1.5, 1]).sketch;
  const locked = { ...placement, locks: { k1: { fixed: "p1" }, k2: { size: "o1", value: 1 } } };
  const hole = { kind: "hole", name: "Drill", sketch: placement.name, into: body.name, depth: 0.5 };
  const from = { ...scratch, item: "Drill blank" };
  const target = await save([rect(), body, locked, hole], from);
  assert.equal(target.status, 400);
  assert.match(target.o.refusal!, /"Blank" is made from "Sketch 1", which is not fully sized/);
  const circles = await save([sized(), body, placement, hole], from);
  assert.equal(circles.status, 400);
  assert.match(circles.o.refusal!, /"Drill" is made from "Centres", which is not fully sized/);
});
