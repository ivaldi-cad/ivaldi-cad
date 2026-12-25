// Step 2.8d: the shop set's sheets of modelled solids: a list of them, then one sheet each with three views, overall sizes,
// material and how many. Read back from the PDF. The views' lines are measured on the sheet against sizes worked out by hand.
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildDesign, cutList, SCHEMA, sketchTools as T, solidsWith, walk, type Design } from "@gerarden-cad/core";
import { initKernel } from "@gerarden-cad/brep";
import { cutListCSV, shopSolids } from "@gerarden-cad/shop";
import { shopDrawingSet } from "@gerarden-cad/drawings";
import { solidsOf } from "../../server/src/solids.ts";
import { solidGroups, solidSheet } from "../src/solids.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
/** A one point grey PNG for a cover: the cover test draws the real picture. */
const DOT = new Uint8Array(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"));
const O = { drawn: "Claude", date: "12/25/2026", cover: DOT };
type Vec = [number, number, number];
const block = (name: string, at: Vec, w: number, h: number, deep: number, more: object = {}) => {
  const s = structuredClone(T.rectangle(T.newSketch(`${name} sketch`, "front", at), [0, 0], [w, h]).sketch);
  Object.assign(s.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: w }, k7: { size: "l2", value: h } });
  return [s, { kind: "extrude", name, sketch: s.name, distance: deep, ...more }];
};
async function made(drawn: unknown[], qty = 1) {
  const design = { schema: SCHEMA, customer: "Shop Stock", job: "Solids", item: "Foot", version: "v1", qty, template: "blank@1", params: {}, overrides: [], drawn } as unknown as Design;
  await solidsOf({ design });
  const { parts } = buildDesign(design);
  return { design, solids: shopSolids(walk(design).drawn, solidsWith(parts)) };
}
function pages(bytes: Uint8Array): string[] {
  const p = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "gcad-solid-sheet-")), "s.pdf");
  fs.writeFileSync(p, bytes);
  const r = spawnSync("python", [path.join(ROOT, "tools/pdf_runs.py"), p], { encoding: "utf8", maxBuffer: 2 ** 26 });
  assert.equal(r.status, 0, r.stderr);
  return (JSON.parse(r.stdout) as { runs: { text: string }[] }[]).map((pg) => pg.runs.map((x) => x.text).join(" "));
}
before(() => initKernel());

test("three views in line, each the solid's own size at the sheet's scale, and the three overall sizes", async () => {
  const { solids } = await made(block("Block", [10, 20, 30], 6, 4, 1)), s = solidSheet(solids);
  assert.equal(s.scale, "1:2");
  // At 1:2 an inch is 36 points. Front 6 wide 4 high, right 1 wide 4 high, top 6 wide 1 deep.
  const on = s.views.map(({ lines: l, place: p }) => [p.x + p.s * l.box.u0, p.y + p.s * l.box.v0, p.s * (l.box.u1 - l.box.u0), p.s * (l.box.v1 - l.box.v0)].map((x) => Math.round(x * 100) / 100));
  assert.deepEqual(on.map((v) => v.slice(2)), [[216, 144], [36, 144], [216, 36]]);
  assert.equal(on[1]![1], on[0]![1], "the right side stands level with the front");
  assert.equal(on[2]![0], on[0]![0], "the top stands over the front");
  assert.ok(on[2]![1]! > on[0]![1]! + 144 && on[1]![0]! > on[0]![0]! + 216);
  assert.deepEqual(s.dims.map((d) => [d.axis, Math.round(d.value * 1e6) / 1e6, Math.round(Math.abs(d.axis === "h" ? d.b[0] - d.a[0] : d.b[1] - d.a[1]) * 100) / 100]), [["v", 4, 144], ["v", 1, 36], ["h", 6, 216]]);
  assert.deepEqual(s.labels!.map((l) => l.text), ["FRONT", "RIGHT", "TOP"]);
});

test("the top view has the front at the bottom, as a third angle drawing has it", async () => {
  // A step cut from the front left corner, 2 x 0.5: seen from the top it is at the lower left.
  const { solids } = await made([...block("Block", [0, 0, 0], 6, 4, 2), ...block("Bite", [0, 0, 0], 2, 4, 0.5, { op: "cut", into: "Block" })]);
  const top = solidSheet(solids).views[2]!.lines, corners = top.paths.flatMap((d) => [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => `${+m[1]! + 0},${-m[2]! + 0}`));
  assert.ok(corners.includes("2,0.5"), corners.join(" "));
  assert.ok(!corners.includes("0,0"), "that corner is cut away");
});

test("equal solids share a sheet with how many; one of another material, size or shape, or with a hole, has its own", async () => {
  const { solids } = await made([...block("A", [0, 0, 0], 6, 4, 1), ...block("B", [0, 10, 0], 6, 4, 1), ...block("C", [0, 20, 0], 6, 4, 1, { material: "aluminum" }),
    ...block("D", [0, 30, 0], 4, 6, 1), ...block("E", [0, 40, 0], 6, 4, 1), ...block("E cut", [2, 40, 1], 0.1, 0.1, 1, { op: "cut", into: "E" }), ...block("F", [0, 50, 0], 6, 4, 1)]);
  assert.deepEqual(solidGroups(solids).map((g) => g.map((s) => s.line.name)), [["A", "B", "F"], ["C"], ["D"], ["E"]]);
});

test("a design of solids alone gets a set: the cover, the whole piece, the list, then a sheet for each, with sizes, material, weight and how many", async () => {
  const { design, solids } = await made([...block("Block", [0, 0, 0], 6, 4, 1), ...block("Twin", [0, 10, 0], 6, 4, 1), ...block("Shim", [0, 20, 0], 6, 4, 0.1196)], 3);
  const all = pages(await shopDrawingSet(design, { ...O, modelled: solids })), text = all.slice(2);
  assert.equal(all.length, 5);
  assert.match(all[1]!, /Foot: 6 W x 20-1\/8 \[20\.1196\] D x 4 H overall\. BUILD QTY 3\./);
  // 24 cu in is 6.81 lb; 6 x 4 x 0.1196 is 2.8704 cu in, 0.81 lb. In all 14.43.
  assert.match(text[0]!, /MODELLED PARTS, PER PIECE .*2 Block, Twin 6 x 1 x 4 steel 6\.81 lb machined from a block 4 .*1 Shim 6 x 1\/8 \[0\.1196\] x 4 steel 0\.81 lb laser, 11 ga 5$/);
  assert.match(text[1]!, /Block, Twin: steel, 6 W x 1 D x 4 H overall, 6\.81 lb each\. QTY 2 PER PIECE, BUILD 6\./);
  assert.match(text[1]!, /Not in the laser files: it is 1 in thick, and no sheet on the laser list is\./);
  assert.match(text[2]!, /Shim: .* QTY 1 PER PIECE, BUILD 3\..*Cut on the laser from 11 ga/);
  all.forEach((t, i) => { if (i) assert.match(t, /14\.43 lb/); assert.ok(t.includes(`${i + 1}/5`)); assert.doesNotMatch(t, /not in this drawing set/); });
});

test("a solid the set is not given is still named as left out, and one too big for any scale is refused by name", async () => {
  const { design, solids } = await made([...block("Block", [0, 0, 0], 6, 4, 1), ...block("Pad", [0, 10, 0], 2, 2, 1)]);
  await assert.rejects(shopDrawingSet(design, { ...O, modelled: solids.slice(0, 1) }), /has only solids \(Pad\), and its drawing set cannot be made from solids yet/);
  const { solids: big } = await made(block("Mast", [0, 0, 0], 4, 600, 1));
  assert.throws(() => solidSheet(big), /"Mast" does not fit a drawing sheet at any standard scale, even 1:48/);
});

test("the title block and the cut list say one weight: a bought part counts, and nothing weighed is not known, never 0", async () => {
  const PLATE = { kind: "plate", name: "Plate", stock: "sheet 11ga", plane: "top", at: [10, 0, 0.1196], w: 4, h: 4 };
  const caster = { kind: "bought", name: "Caster", file: { name: "caster.step", sha256: "a".repeat(64) }, weight: 2 };
  // By hand: the plate 0.54 lb, the block 6.81 lb, the caster 2 lb as typed.
  for (const [what, drawn, row, cell] of [
    ["plate, block and caster", [PLATE, ...block("Block", [0, 0, 0], 6, 4, 1), caster], "9.35 lb", "9.35 lb"],
    ["plate and caster", [PLATE, caster], "2.54 lb", "2.54 lb"],
    ["plate and a brass block", [PLATE, ...block("Block", [0, 0, 0], 6, 4, 1, { material: "brass" })], "0.54 lb for the parts that are weighed, 1 solid not weighed (Block: no known density for brass)", "0.54 lb, 1 not weighed"],
    ["a brass block alone", block("Block", [0, 0, 0], 6, 4, 1, { material: "brass" }), "weight not known, 1 solid not weighed (Block: no known density for brass)", "weight not known"],
  ] as const) {
    const d = { schema: SCHEMA, customer: "Shop Stock", job: "Solids", item: "Foot", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn } as unknown as Design;
    await solidsOf({ design: d }).catch(() => undefined);
    const { parts } = buildDesign(d), lines = solidsWith(parts), solids = shopSolids(walk(d).drawn, lines), cut = cutList(parts);
    assert.ok(cutListCSV(cut, solids).endsWith(`\r\nWeight,${row.includes(",") ? `"${row}"` : row}\r\n`), `${what}: ${cutListCSV(cut, solids)}`);
    pages(await shopDrawingSet(d, { ...O, modelled: solids })).forEach((t, i) => assert.ok(t.includes(` ${cell} ${i + 1}/`), `${what}: ${t}`));
  }
});

test("a bought part beside solids alone is on the set's hardware sheet", async () => {
  const caster = { kind: "bought", name: "Caster", file: { name: "caster.step", sha256: "a".repeat(64) }, weight: 2 };
  const { design, solids } = await made([...block("Block", [0, 0, 0], 6, 4, 1), caster]);
  const text = pages(await shopDrawingSet(design, { ...O, modelled: solids }));
  assert.equal(text.length, 4, "the cover, the hardware, the list of solids and the block");
  assert.match(text[1]!, /HARDWARE, PER PIECE .*Caster/);
  assert.match(text[2]!, /1 Block .* 4$/);
});
