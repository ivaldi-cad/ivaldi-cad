// D3 (sketcher spec section 5): a plate made from a sketch is saved only when that sketch is fully sized. A loose one is
// refused in plain words and nothing is written; a sized one saves.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type http from "node:http";
import type { AddressInfo } from "node:net";
import { buildDesign, SCHEMA, sketchTools as T, v, type SketchLock } from "@gerarden-cad/core";
import { solidsOf } from "../src/solids.ts";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-sized-"));
process.env.IVALDI_DATA = data;
process.env.IVALDI_BACKUP = "off";
const { start } = await import("../src/server.ts");

let server: http.Server;
let port = 0;
before(async () => { server = await start(0); port = (server.address() as AddressInfo).port; });
after(() => { server.close(); fs.rmSync(data, { recursive: true, force: true }); });

const save = async (drawn: unknown[] | undefined, changes: Record<string, unknown> = {}) => {
  const r = await fetch(`http://127.0.0.1:${port}/api/save`, { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ from: scratch, params: {}, drawn, first: true, by: "Claude test", why: "sized check", ...changes }) });
  return { status: r.status, o: (await r.json()) as { ok: boolean; refusal?: string; saved?: string; design?: { drawn?: unknown[]; sizes?: unknown[]; version: string } } };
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
const FORMULA_PLATE = { kind: "plate", name: "Formula plate", stock: "sheet 11ga", plane: "front", at: [0, 0, 0], w: "span + 1", h: 4 };
const FORMULA_SIZES = [{ name: "span", value: 5 }];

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
  const target = await save([rect(), body, locked, hole], { from });
  assert.equal(target.status, 400);
  assert.match(target.o.refusal!, /"Blank" is made from "Sketch 1", which is not fully sized/);
  const circles = await save([sized(), body, placement, hole], { from });
  assert.equal(circles.status, 400);
  assert.match(circles.o.refusal!, /"Drill" is made from "Centres", which is not fully sized/);
});

test("Save and reopen keep a through-hole row as one named operation across rollback and forward", async () => {
  const block = { kind: "extrude", name: "Block", sketch: "Sketch 1", distance: 2 };
  const seed = T.circle(T.newSketch("Centre", "front", [0, 0, 0]), [1, 2], [1.25, 2]).sketch;
  seed.locks = { k1: { fixed: "p1" }, k2: { size: "o1", value: 1 } };
  const row = { kind: "hole", name: "Bolts", sketch: seed.name, into: block.name, depth: "through", copies: { row: { n: 3, step: [2, 0, 0] } } };
  const drawn = [sized(), block, seed, row];
  const { status, o } = await save(drawn, { from: { ...scratch, item: "Bolt row" } });
  assert.equal(status, 200, o.refusal);
  const entries = await (await fetch(`http://127.0.0.1:${port}/api/designs`)).json() as { saved?: string; design: { drawn: unknown[] } }[];
  const design = entries.find((entry) => entry.saved === o.saved)!.design;
  assert.deepEqual(design.drawn.at(-1), row);
  for (const marker of [undefined, 3, 4]) {
    const { solids } = await solidsOf({ design, marker });
    assert.deepEqual(solids.map((s) => [s.name, s.mesh.id]), [["Block", "solid:Block"]]);
    const solid = solids[0]!, active = marker !== 3;
    assert.deepEqual(solid.steps.map((s) => [s.sourceName, s.status]), active ? [["Block", "ok"], ["Bolts", "ok"]] : [["Block", "ok"]]);
    if (active) assert.equal(solid.steps[1]!.words, "Drill 3 holes through");
    const volume = 48 - (active ? 3 * Math.PI * 0.5 ** 2 * 2 : 0);
    assert.ok(Math.abs(solid.volume - volume) < 1e-6);
    assert.ok(Math.abs(solid.weightLb - volume * v("STEEL_DENSITY")) < 1e-6);
  }
});

test("a drawn plate keeps its named-size expression when saved", async () => {
  const drawn = [FORMULA_PLATE];
  const { status, o } = await save(drawn, { from: { ...scratch, item: "Formula plate" }, sizes: FORMULA_SIZES });
  assert.equal(status, 200, o.refusal);
  assert.deepEqual(o.design?.drawn, drawn);
  const file = JSON.parse(fs.readFileSync(path.join(data, o.saved!), "utf8"));
  assert.deepEqual(file.drawn, drawn);
  assert.deepEqual(file.sizes, FORMULA_SIZES);

  const savedWidth = (design: unknown) => {
    const [part] = buildDesign(design).parts;
    assert.equal(part?.shape, "sheet");
    return part.w;
  };
  assert.equal(savedWidth(file), 6);
  const r = await fetch(`http://127.0.0.1:${port}/api/designs`);
  assert.equal(r.status, 200);
  const entries = (await r.json()) as { saved?: string; design: unknown }[];
  const reopened = entries.find((entry) => entry.saved === o.saved);
  assert.deepEqual(reopened?.design, file);

  const updatedSizes = [{ name: "span", value: "6 + 1/2" }];
  const updated = await save(undefined, { from: reopened!.design, first: false, sizes: updatedSizes });
  assert.equal(updated.status, 200, updated.o.refusal);
  assert.equal(updated.o.design?.version, "v2");
  assert.deepEqual(updated.o.design?.drawn, drawn);
  assert.deepEqual(updated.o.design?.sizes, updatedSizes);
  const updatedFile = JSON.parse(fs.readFileSync(path.join(data, updated.o.saved!), "utf8"));
  assert.deepEqual(updatedFile, updated.o.design);
  assert.equal(savedWidth(updatedFile), 7.5);
});

test("invalid drawn formulas and invalid resolved widths write nothing", async () => {
  const before = fs.readdirSync(data, { recursive: true });
  for (const [w, refusal] of [
    ["spna + 1", /"spna" is not a named size or a setting/],
    ["span - 6", /width and height must be sizes above 0/],
  ] as const) {
    const { status, o } = await save([{ ...FORMULA_PLATE, w }], {
      from: { ...scratch, item: "Rejected formula" }, sizes: FORMULA_SIZES,
    });
    assert.equal(status, 400);
    assert.match(o.refusal!, refusal);
    assert.deepEqual(fs.readdirSync(data, { recursive: true }), before);
  }
});

test("a valid formula does not let an unsized sketch save", async () => {
  const before = fs.readdirSync(data, { recursive: true });
  const { status, o } = await save([FORMULA_PLATE, rect(), PLATE], {
    from: { ...scratch, item: "Rejected loose sketch" }, sizes: FORMULA_SIZES,
  });
  assert.equal(status, 400);
  assert.match(o.refusal!, /"Base" is made from "Sketch 1", which is not fully sized/);
  assert.deepEqual(fs.readdirSync(data, { recursive: true }), before);
});
