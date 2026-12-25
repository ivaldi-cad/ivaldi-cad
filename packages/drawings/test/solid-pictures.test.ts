// Step 2.8f: the solids a design was modelled with, in the views of the whole piece, the cover picture and the set the customer
// signs. The sizes are worked out by hand from the ones typed in; the sets are read back from their PDFs.
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildDesign, SCHEMA, sketchTools as T, solidsWith, walk, type Design } from "@gerarden-cad/core";
import { initKernel, solids as partSolids } from "@gerarden-cad/brep";
import { shopSolids, type Shape, type ShopSolid } from "@gerarden-cad/shop";
import { approvalSet, coverShot, NOT_FOR_CUSTOMERS, shopDrawingSet } from "@gerarden-cad/drawings";
import { block as bodyOf } from "../../brep/test/outside-files.ts";
import { solidsOf } from "../../server/src/solids.ts";
import { viewSheets } from "../src/shopset.ts";
import { builtSolids, whole } from "../src/whole.ts";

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
const PLATE = { kind: "plate", name: "Plate", stock: "sheet 11ga", plane: "top", at: [8, 0, 0.1196], w: 10, h: 6 };
const CASTER = { kind: "bought", name: "Caster", file: { name: "caster.step", sha256: "a".repeat(64) }, weight: 2 };
const foot = (drawn: unknown[], more: object = {}) => ({ schema: SCHEMA, customer: "Shop Stock", job: "Solids", item: "Foot", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn, ...more }) as unknown as Design;
const king = () => JSON.parse(fs.readFileSync(path.join(ROOT, "fixtures/beds/king.design.json"), "utf8")) as Design;

/** A design as the shop files tool has it. shapes: what the supplier's files hold. */
async function made(design: Design, shapes: [string, Shape[]][] = []) {
  await solidsOf({ design }).catch((e: unknown) => { if (!shapes.length) throw e; }); // the supplier's file is not on disk here
  const b = buildDesign(design), solids = shopSolids(walk(design).drawn, solidsWith(b.parts), new Map(shapes));
  return { design, solids, sheets: viewSheets(design, b.parts, b.notes, [...partSolids(b.parts), ...builtSolids(solids)], "Shop drawing sets").sheets };
}
function pages(bytes: Uint8Array): string[] {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gcad-solid-pictures-")), p = path.join(dir, "s.pdf");
  fs.writeFileSync(p, bytes);
  try {
    const r = spawnSync("python", [path.join(ROOT, "tools/pdf_runs.py"), p], { encoding: "utf8", maxBuffer: 2 ** 26 });
    assert.equal(r.status, 0, r.stderr);
    return (JSON.parse(r.stdout) as { runs: { text: string }[] }[]).map((pg) => pg.runs.map((x) => x.text).join(" ").replace(/\s+/g, " "));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
const sizes = (s: { dims: { axis: string; value: number }[] }) => s.dims.map((d) => `${d.axis} ${+d.value.toFixed(4)}`).sort();
/** The lines a customer reads name no step of the shop's work, by the filter and by the words this step could bring. */
const forCustomer = (text: string) => { for (const re of [...NOT_FOR_CUSTOMERS, /machin|turned|modelled|solid|extrude|revolve|saw|11 ga/i]) assert.doesNotMatch(text, re); };

before(() => initKernel());

test("a plate with a block beside it: both are in the three views of the whole piece, and the overall size counts the block", async () => {
  // The plate runs 8 to 18 across and 0 to 6 deep; the block 0 to 6 across, 1 deep, 4 high.
  const { design, solids, sheets } = await made(foot([PLATE, ...block("Block", [0, 0, 0], 6, 4, 1)]));
  assert.deepEqual(sheets.map(sizes), [["h 18", "v 4", "v 6"]]);
  const text = pages(await shopDrawingSet(design, { ...O, modelled: solids }));
  assert.match(text[1]!, /FRONT.*RIGHT.*TOP|TOP.*FRONT.*RIGHT/);
  assert.match(text[1]!, /Foot: 18 W x 6 D x 4 H overall\. BUILD QTY 1\./);
  assert.doesNotMatch(text.join(" "), /not in this drawing set/);
  const signed = pages(await approvalSet(design, { ...O, modelled: solids })).join(" ");
  for (const line of ['Overall 18" W x 6" D x 4" H.', "Made of 1 steel plate and 1 steel part.", 'Overall size (18" W x 6" D x 4" H shown).', "Finish of the steel part: not chosen yet."]) assert.ok(signed.includes(line), `${line}: ${signed}`);
  assert.doesNotMatch(signed, /not shown here/);
  forCustomer(signed);
});

test("a solid behind a part is hidden by it, and one in front hides the part", async () => {
  const wall = { kind: "plate", name: "Wall", stock: "sheet 11ga", plane: "front", at: [0, 0, 0], w: 10, h: 10 };
  const front = async (y: number, w: number) => {
    const d = foot([wall, ...block("Block", [5 - w / 2, y, 5 - w / 2], w, w, 1)]), { solids } = await made(d);
    return whole([...partSolids(buildDesign(d).parts), ...builtSolids(solids)], "front").paths;
  };
  // Each corner of a square on paper, y down.
  const corners = (paths: readonly string[]) => new Set(paths.flatMap((q) => [...q.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => `${+(+m[1]!).toFixed(3) + 0},${+(-m[2]!).toFixed(3) + 0}`)));
  assert.deepEqual(corners(await front(3, 2)), new Set(["0,0", "10,0", "10,10", "0,10"]), "a small block behind the wall");
  assert.deepEqual(corners(await front(-3, 2)), new Set(["0,0", "10,0", "10,10", "0,10", "4,4", "6,4", "6,6", "4,6"]), "the same block in front of it");
  assert.deepEqual(corners(await front(-3, 12)), new Set(["-1,-1", "11,-1", "11,11", "-1,11"]), "a big block in front of it");
});

test("a bed with a block that stands out past its end: the whole length and the bed's own are both on the sheet, and the customer signs the whole one", async () => {
  // The bed is 80 x 85 x 44. The block starts at its foot end and goes 14 further.
  const bed = king(), was = await made(king()), { design, solids, sheets } = await made({ ...bed, drawn: block("Step", [30, 85, 0], 20, 8, 14, { material: "pine", way: "away" }) } as Design);
  const side = (all: { dims: { axis: string; value: number }[] }[]) => all.flatMap(sizes);
  assert.deepEqual(side(sheets).filter((x) => !side(was.sheets).includes(x)), ["h 99"], "one size more");
  for (const own of side(was.sheets)) assert.ok(side(sheets).includes(own), `the bed's own ${own}`);
  assert.match(pages(await shopDrawingSet(design, { ...O, modelled: solids }))[1]!, /80 W x 99 L x 44 H overall/);
  const signed = pages(await approvalSet(design, { ...O, modelled: solids })).join(" ");
  for (const line of ['Overall 80" W x 99" L x 44" H, with the added parts.', "Added to it: 1 pine part.", 'Without the added parts: 80" W x 85" L', 'Overall size (80" W x 99" L x 44" H shown, with the added parts).', "Finish of the pine part: not chosen yet."]) assert.ok(signed.includes(line), `${line}: ${signed}`);
  forCustomer(signed);
});

test("a platform bed with a block past its end has the whole length on both its views, beside its own sizes", async () => {
  // The bed is 62-1/2 x 85 x 44; the block starts 1 in off its foot end and is 14 deep.
  const bed = (drawn: unknown[]) => foot(drawn, { template: "bed.platform@1", params: { size: "queen", finish: "raw-permalac" } });
  const was = (await made(bed([]))).sheets.map(sizes), now = (await made(bed(block("Step", [20, 86, 0], 20, 8, 14)))).sheets.map(sizes);
  assert.deepEqual(now[0]!.filter((x) => x.endsWith(" 100")), ["h 100", "v 100"]);
  for (const [i, own] of was.entries()) for (const x of own) assert.ok(now[i]!.includes(x), x);
});

test("a block inside the bed's own size adds no size, and is still named to the customer", async () => {
  const { design, solids, sheets } = await made({ ...king(), drawn: block("Box", [30, 40, 0], 6, 4, 6) } as Design);
  assert.deepEqual(sheets.map(sizes), (await made(king())).sheets.map(sizes));
  const signed = pages(await approvalSet(design, { ...O, modelled: solids })).join(" ");
  assert.match(signed, /Added to it: 1 steel part\./);
  assert.doesNotMatch(signed, /with the added parts/);
});

test("a design of one solid alone gets a set for the customer, with its overall size", async () => {
  const { design, solids } = await made(foot(block("Block", [0, 0, 0], 6, 4, 1)));
  const signed = pages(await approvalSet(design, { ...O, modelled: solids })).join(" ");
  for (const line of ['Overall 6" W x 1" D x 4" H.', "Made of 1 steel part.", 'Overall size (6" W x 1" D x 4" H shown).', "FOR CUSTOMER APPROVAL"]) assert.ok(signed.includes(line), `${line}: ${signed}`);
  forCustomer(signed);
});

test("a bought part with its supplier's shape is in the views, the picture and the customer's set; one with no shape is named", async () => {
  // Bought, 1 x 2 x 3, standing off the end of the plate.
  const d = foot([PLATE, CASTER]), { design, solids, sheets } = await made(d, [["Caster", [bodyOf(20, 0, 0, 1, 2, 3) as unknown as Shape]]]);
  assert.deepEqual(sheets.map(sizes), [["h 13", "v 3", "v 6"]]); // 8 to 21 across
  assert.equal(coverShot(design, undefined, solids).parts.length, 2);
  const signed = pages(await approvalSet(design, { ...O, modelled: solids })).join(" ");
  assert.match(signed, /Made of 1 steel plate and 1 piece of hardware\./);
  assert.doesNotMatch(signed, /not shown here/);
  forCustomer(signed);
  assert.match(pages(await shopDrawingSet(d, O)).join(" "), /1 solid is not in this drawing set yet: Caster\./);
  assert.match(pages(await approvalSet(d, O)).join(" "), /1 part of this design is not shown here yet\./);
});

test("the cover picture has each solid in its place, in the look of its material, and is fitted to all of them", async () => {
  const { design, solids } = await made(foot([PLATE, ...block("Block", [0, 0, 0], 6, 4, 1), ...block("Oak", [0, 8, 0], 18, 2, 0.75, { material: "white oak" })]));
  const shot = coverShot(design, undefined, solids), bounds = (p: number[] | readonly number[]) => [0, 1, 2].flatMap((k) => { const xs = p.filter((_, i) => i % 3 === k); return [Math.min(...xs), Math.max(...xs)].map((x) => +x.toFixed(3)); });
  assert.deepEqual(shot.parts.slice(1).map((p) => [p.look, ...bounds([...p.positions])]), [["raw", 0, 6, 0, 1, 0, 4], ["white-oak", 0, 18, 8, 8.75, 0, 2]]);
  const { box, ...plain } = coverShot(design);
  assert.equal(plain.parts.length, 1);
  assert.notDeepEqual(shot.box, box);
  assert.deepEqual(coverShot(design, undefined, []), { box, ...plain });
});

test("a thin solid's own sheet has every size clear of the others and of its lines", async () => {
  // 1/16 thick and long: its size stands beside the plan, where the next one is a hair away.
  const { solids } = await made(foot(block("Strip", [0, 0, 0], 40, 0.25, 0.0625))), { solidSheet } = await import("../src/solids.ts"), { clearNumbers } = await import("../src/clear.ts"), { VIEW_AREA } = await import("../src/beds.ts");
  const s = solidSheet(solids as ShopSolid[]);
  assert.deepEqual(clearNumbers(s, VIEW_AREA), s, "nothing on it has to move");
  assert.deepEqual(sizes(s), ["h 40", "v 0.0625", "v 0.25"]);
});
