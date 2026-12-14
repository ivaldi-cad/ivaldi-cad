// WORKLIST D2 (spec section 7, tests 4 and 6): a plate made from a sketch goes to the laser as the form plate does,
// a fillet's arc a true ARC, and the thin-web check still stands guard.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDesign, Refusal, SCHEMA, sketchTools as T, type Design } from "@gerarden-cad/core";
import { laserPack } from "@gerarden-cad/shop";
import { arcsOf, looseEnds } from "./dxf-read.ts";

const S0 = T.newSketch("Sketch 1", "front", [0, 0, 0]);
const RECT = T.rectangle(S0, [0, 0], [6, 4]).sketch;
const SK1 = T.circle(RECT, [3, 2], [3.25, 2]).sketch;
const BASE = { kind: "plate", name: "Base", stock: "sheet 11ga", sketch: "Sketch 1" };
const FORM = { kind: "plate", name: "Base", stock: "sheet 11ga", plane: "front", at: [0, 0, 0], w: 6, h: 4, holes: [{ x: 3, y: 2, d: 0.5 }] };
const blank = (...drawn: unknown[]): Design => ({ schema: SCHEMA, customer: "Shop Stock", job: "Sketch", item: "Sketch", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: drawn as Design["drawn"] });
const pack = (d: Design) => { const b = buildDesign(d); return laserPack([{ design: b.design, parts: b.parts }]); };

test("a plate made from a sketch writes the same laser file and ProNest line as the form plate (spec test 6)", () => {
  const a = pack(blank(SK1, BASE)), b = pack(blank(SK1, FORM));
  assert.deepEqual(a.files.map((f) => [f.name, f.text]), b.files.map((f) => [f.name, f.text]));
  assert.equal(a.csv, b.csv);
});

test("a fillet's arc reaches the laser file as a true arc (spec test 4)", () => {
  const [file] = pack(blank(T.fillet(RECT, "p3", 1).sketch, BASE)).files;
  assert.equal(file!.text.match(/^ARC$/gm)?.length, 1);
  assert.equal(file!.text.match(/^LINE$/gm)?.length, 4);
  assert.deepEqual(arcsOf(file!.text).map((a) => a.r), [1]);
  assert.deepEqual(looseEnds(file!.text), []);
});

test("the thin-web check still applies to a plate made from a sketch", () => {
  const near = T.circle(RECT, [0.3, 2], [0.55, 2]).sketch;
  assert.throws(() => pack(blank(near, { ...BASE, name: "Web Plate" })), (e: unknown) => e instanceof Refusal
    && /^Web Plate 6 x 4: the steel between hole 1 and the edge is 0\.05", under the 0\.0625" the laser can cut\. No laser files were written\./.test((e as Error).message));
});
