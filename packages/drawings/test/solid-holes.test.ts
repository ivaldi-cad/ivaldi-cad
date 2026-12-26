// Step 2.8k: the sheet of a modelled solid says each drilled hole's size and depth and its wider top, read back out of the PDF.
// Every size is typed or worked out by hand here. The solids are made as the shop files make them, sketches solved first.
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import PDFDocument from "pdfkit";
import { buildDesign, SCHEMA, sketchTools as T, solidsWith, walk, type Design, type DrawnHoleStep, type SketchPlane } from "@gerarden-cad/core";
import { initKernel } from "@gerarden-cad/brep";
import { shopSolids } from "@gerarden-cad/shop";
import { FRAME, NOTES_BOX, shopDrawingSet, TITLE_BLOCK } from "@gerarden-cad/drawings";
import { solveSolidPreviewSketches } from "@gerarden-cad/solver";
import { solidsOf } from "../../server/src/solids.ts";
import { holeNotes } from "../src/holes.ts";
import { solidGroups, solidSheet } from "../src/solids.ts";
import { at } from "../src/views.ts";

const DOT = new Uint8Array(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"));
const O = { drawn: "Claude", date: "12/26/2026", cover: DOT };
type Vec = [number, number, number];
const rect = (name: string, plane: SketchPlane, on: Vec, w: number, h: number) => {
  const s = structuredClone(T.rectangle(T.newSketch(name, plane, on), [0, 0], [w, h]).sketch);
  Object.assign(s.locks ??= {}, { k5: { fixed: "p1" }, k6: { size: "l1", value: w }, k7: { size: "l2", value: h } });
  return s;
};
/** A block w x d x h with its low corner at a place, and any extrude like it: pushed up from its sketch. */
const block = (name: string, on: Vec, w: number, d: number, h: number, more: object = {}) => [rect(`${name} sketch`, "top", on, w, d), { kind: "extrude", name, sketch: `${name} sketch`, distance: h, way: "toward", ...more }];
/** A Hole step on circles [x, y, across] of a sketch of its own. */
const drill = (name: string, on: Vec, circles: Vec[], more: Partial<DrawnHoleStep> & { plane?: SketchPlane } = {}) => {
  const { plane = "top", ...step } = more;
  return [circles.reduce((s, [x, y, d]) => T.circle(s, [x, y], [x + d / 2, y]).sketch, T.newSketch(`${name} sketch`, plane, on)), { kind: "hole", name, sketch: `${name} sketch`, into: "Block", depth: "through", ...step }];
};
async function made(drawn: unknown[], more: object = {}) {
  const design = { schema: SCHEMA, customer: "Shop Stock", job: "Solids", item: "Foot", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn, ...more } as unknown as Design;
  await solidsOf({ design });
  const { parts } = buildDesign(design);
  return { design, solids: shopSolids(await solveSolidPreviewSketches(walk(design).drawn), solidsWith(parts)) };
}
const notes = async (drawn: unknown[], more?: object) => holeNotes(solidGroups((await made(drawn, more)).solids)[0]!);
interface Page { runs: { text: string; x: number; y: number; size: number }[] }
function read(bytes: Uint8Array): Page[] {
  const p = path.join(fs.mkdtempSync(path.join(process.env.KEEP_PDF ?? os.tmpdir(), "gcad-holes-")), "s.pdf");
  fs.writeFileSync(p, bytes);
  const r = spawnSync("python", [path.resolve(import.meta.dirname, "../../../tools/pdf_runs.py"), p], { encoding: "utf8", maxBuffer: 2 ** 26 });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout) as Page[];
}
const words = (p: Page) => p.runs.map((r) => r.text).join(" ");
before(() => initKernel());

const LOST = "Drilled in 1 place, but not as a plain round hole: take every size there from the STEP file in Exports.";
const BASE = block("Block", [0, 0, 0], 6, 4, 2), TOP: Vec = [0, 0, 2]; // its top is at Z = 2

test("a plain hole, one with a counterbore and one with a countersink: each sheet of the set says its hole as it was typed, and a solid without holes says what it said", async () => {
  const at = (y: number, name: string, more: object) => [...block(name, [0, y, 0], 6, 4, 2), ...drill(`${name} hole`, [0, y, 2], [[3, 2, 0.5]], { into: name, ...more })];
  const { design, solids } = await made([...at(0, "Plain", { depth: 1.25 }), ...at(10, "Bore", { depth: 1.25, counterbore: { d: 0.875, depth: 0.375 } }), ...at(20, "Sink", { countersink: { d: 1 } }), ...block("Solid", [0, 30, 0], 6, 4, 2)]);
  const all = read(await shopDrawingSet(design, { ...O, modelled: solids })).slice(-4).map(words);
  for (const [i, say] of ["Hole: Ø1/2 x 1-1/4 deep.", "Hole: Ø1/2 x 1-1/4 deep, counterbore Ø7/8 x 3/8 deep.", "Hole: Ø1/2 through, countersink Ø1 at 82 degrees."].entries()) {
    assert.ok(all[i]!.includes(say), all[i]);
    assert.match(all[i]!, /Overall sizes and drilled holes only\. Take every other size, and where each hole is, from the STEP file in Exports\./);
  }
  assert.match(all[3]!, /Overall sizes only\. Take every other size from the STEP file in Exports\./);
  assert.doesNotMatch(all[3]!, /Ø|Hole/);
});

test("holes that are the same are one note with how many, holes that differ in anything are not, and sizes off a sixteenth have the exact one beside them", async () => {
  const row = (y: number, d: number) => [1, 2, 3].map((x): Vec => [x, y, d]);
  assert.deepEqual(await notes([...BASE, ...drill("A", TOP, [...row(1, 0.5), ...row(2, 0.375)], { depth: 0.4375 }), ...drill("B", TOP, [[4, 1, 0.5]], { depth: 0.4375 }), ...drill("C", TOP, [[4, 2, 0.5]], { depth: 0.3 }),
    ...drill("D", TOP, [[5, 1, 0.25]], { countersink: { d: 0.5 } }), ...drill("E", TOP, [[5, 2, 0.25]], { countersink: { d: 0.5, angle: 90 } }), ...drill("F", TOP, [[5, 3, 0.25]], { countersink: { d: 0.5, angle: 82.5 } })]), [
    "Holes: 4 x Ø1/2 x 7/16 deep.", "Holes: 3 x Ø3/8 x 7/16 deep.", "Hole: Ø1/2 x 5/16 [0.3] deep.",
    "Hole: Ø1/4 through, countersink Ø1/2 at 82 degrees.", "Hole: Ø1/4 through, countersink Ø1/2 at 90 degrees.", "Hole: Ø1/4 through, countersink Ø1/2 at 82.5 degrees."]);
});

test("the side a hole goes in at is said when no view looks at it, whichever way it runs", async () => {
  const tops: Partial<DrawnHoleStep>[] = [{ depth: 1, counterbore: { d: 1, depth: 0.25 } }, { countersink: { d: 1 } }], told = ["Hole: Ø1/2 x 1 deep, counterbore Ø1 x 1/4 deep", "Hole: Ø1/2 through, countersink Ø1 at 82 degrees"];
  for (const [i, top] of tops.entries()) for (const [plane, on, side] of [["top", TOP, ""], ["front", [0, 0, 0], ""], ["side", [6, 0, 0], ""]] as [SketchPlane, Vec, string][])
    assert.deepEqual(await notes([...BASE, ...drill("A", on, [[2, 1, 0.5]], { plane, ...top })]), [`${told[i]}${side}.`], plane);
  // A sketch looks one way only, so a hole goes in from below, behind or the left when it goes through.
  for (const [plane, on, side] of [["top", [0, 0, 0], "bottom"], ["front", [0, 4, 0], "back"], ["side", [0, 0, 0], "left"]] as [SketchPlane, Vec, string][]) {
    assert.deepEqual(await notes([...BASE, ...drill("A", on, [[2, 1, 0.5]], { plane, ...tops[1] })]), [`${told[1]}, from the ${side}.`]);
    assert.deepEqual(await notes([...BASE, ...drill("A", on, [[2, 1, 0.5]], { plane, counterbore: { d: 1, depth: 0.25 } })]), [`Hole: Ø1/2 through, counterbore Ø1 x 1/4 deep, from the ${side}.`]);
    assert.deepEqual(await notes([...BASE, ...drill("A", on, [[2, 1, 0.5]], { plane })]), ["Hole: Ø1/2 through."], "a plain one is seen from both ends");
  }
});

test("a row, a mirror and a named size count every hole, and follow the name", async () => {
  const sink = { countersink: { d: "Head", angle: 90 } } as unknown as Partial<DrawnHoleStep>, sizes = (value: number) => ({ sizes: [{ name: "Head", value }] });
  const row = [...BASE, ...drill("A", TOP, [[1, 1, 0.5]], { ...sink, copies: { row: { n: 4, step: [1.25, 0, 0] } } })], pair = [...BASE, ...drill("A", TOP, [[1, 1, 0.5]], { ...sink, mirror: { axis: "x", at: 3 } })];
  assert.deepEqual(await notes(row, sizes(1)), ["Holes: 4 x Ø1/2 through, countersink Ø1 at 90 degrees."]);
  assert.deepEqual(await notes(row, sizes(0.75)), ["Holes: 4 x Ø1/2 through, countersink Ø3/4 at 90 degrees."]);
  assert.deepEqual(await notes(pair, sizes(1)), ["Holes: 2 x Ø1/2 through, countersink Ø1 at 90 degrees."]);
});

test("a hole a lock holds at another size than the list has it is said as it was drilled", async () => {
  const [sketch, step] = drill("A", TOP, [[3, 2, 0.5]], { depth: 1 }) as [ReturnType<typeof rect>, object];
  const circle = Object.keys(sketch.items).find((id) => "circle" in sketch.items[id]!)!, centre = (sketch.items[circle] as { circle: string }).circle;
  sketch.locks = { k1: { fixed: centre }, k2: { size: circle, value: 0.75 } };
  assert.deepEqual(await notes([...BASE, sketch, step]), ["Hole: Ø3/4 x 1 deep."]);
});

test("a hole that is off, or whose steel is gone, is not on the sheet, and neither is one a cut took in; the ones beside it are", async () => {
  const two = [...BASE, ...drill("A", TOP, [[1, 2, 0.5]], { depth: 1 }), ...drill("B", TOP, [[5, 2, 0.25]], { depth: 1 })], keeps = ["Hole: Ø1/4 x 1 deep."];
  assert.deepEqual(await notes(two.map((s) => ((s as { name: string }).name === "A" ? { ...s as object, off: true } : s))), keeps, "off");
  assert.deepEqual(await notes([...two, ...block("End", [0, 0, 0], 2, 4, 2, { op: "cut", into: "Block" })]), keeps, "its end cut off");
  assert.deepEqual(await notes([...two, ...drill("Wider", TOP, [[1, 2, 1]])]), ["Hole: Ø1 through.", "Hole: Ø1/4 x 1 deep."], "drilled out");
});

test("a hole another cut runs through is said as drilled; one whose face moved says the depth that is there; one that is no hole of its kind any more sends the reader to the STEP file", async () => {
  const hole = (more: Partial<DrawnHoleStep>) => [...BASE, ...drill("A", TOP, [[3, 2, 0.5]], more)], cut = (name: string, on: Vec, w: number, d: number, h: number) => block(name, on, w, d, h, { op: "cut", into: "Block" });
  const lost = [LOST];
  // A slot 1/4 wide and 1/2 deep across the top, through the middle of the hole.
  const slot = cut("Slot", [0, 1.875, 1.5], 6, 0.25, 0.5);
  assert.deepEqual(await notes([...hole({ depth: 1.25 }), ...slot]), ["Hole: Ø1/2 x 1-1/4 deep, its wall not whole all round."]);
  assert.deepEqual(await notes([...hole({ countersink: { d: 1 } }), ...slot]), ["Hole: Ø1/2 through, countersink Ø1 at 82 degrees, its wall not whole all round."]);
  // 1/4 off the whole top: 1 in of a 1-1/4 hole and 1/8 of a 3/8 counterbore are left.
  const face = cut("Face", [0, 0, 1.75], 6, 4, 0.25);
  assert.deepEqual(await notes([...hole({ depth: 1.25 }), ...face]), ["Hole: Ø1/2 x 1 deep."]);
  assert.deepEqual(await notes([...hole({ depth: 1.25, counterbore: { d: 1, depth: 0.375 } }), ...face]), ["Hole: Ø1/2 x 1 deep, counterbore Ø1 x 1/8 deep."]);
  // 1/8 off the top of a 90 degree countersink takes 1/8 off each side of it.
  assert.deepEqual(await notes([...hole({ countersink: { d: 1, angle: 90 } }), ...cut("Face", [0, 0, 1.875], 6, 4, 0.125)]), ["Hole: Ø1/2 through, countersink Ø3/4 at 90 degrees."]);
  assert.deepEqual(await notes([...hole({ countersink: { d: 1, angle: 90 } }), ...cut("Face", [0, 0, 1.5], 6, 4, 0.5)]), ["Hole: Ø1/2 through."], "the whole countersink planed away");
  // A sketch 1/2 over the face: the drill goes 1-1/4 from there, 3/4 into the part.
  assert.deepEqual(await notes([...BASE, ...drill("A", [0, 0, 2.5], [[3, 2, 0.5]], { depth: 1.25 })]), ["Hole: Ø1/2 x 3/4 deep."]);
  assert.deepEqual(await notes([...hole({ depth: 1.25 }), ...cut("Under", [0, 0, 0], 6, 4, 1)]), ["Hole: Ø1/2 through."], "its floor cut away");
  assert.deepEqual(await notes([...hole({ depth: 1.25 }), ...cut("Half", [0, 0, 1.75], 3, 4, 0.25)]), ["Hole: Ø1/2 x 1-1/4 deep, its wall not whole all round."], "half its rim still where it was drilled");
  assert.deepEqual(await notes([...hole({ depth: 1.25 }), ...block("Lid", [2, 1, 2], 2, 2, 0.5, { op: "join", into: "Block" })]), lost, "a plate over its mouth");
  assert.deepEqual(await notes([...hole({ countersink: { d: 1 } }), ...block("Lid", [2, 1, 2], 2, 2, 0.5, { op: "join", into: "Block" })]), lost);
});

test("a hole as deep as its part goes through, one through a tube's near wall says so, and one that stops in a round bar has no flat face to measure its depth from", async () => {
  for (const depth of [2, 3]) assert.deepEqual(await notes([...BASE, ...drill("A", TOP, [[3, 2, 0.5]], { depth })]), ["Hole: Ø1/2 through."]);
  assert.deepEqual(await notes([...BASE, ...drill("A", TOP, [[3, 2, 0.5]], { depth: 1 }), ...drill("B", [0, 0, 1], [[3, 2, 0.5]], { depth: 1 })]), ["Hole: Ø1/2 through."], "two that meet are one");
  const tube = [...BASE, ...block("Inside", [0, 0.25, 0.25], 6, 3.5, 1.5, { op: "cut", into: "Block" })];
  assert.deepEqual(await notes([...tube, ...drill("A", TOP, [[3, 2, 0.5]])]), ["Hole: Ø1/2 through."], "both walls");
  assert.deepEqual(await notes([...tube, ...drill("A", TOP, [[3, 2, 0.5]], { depth: 1, countersink: { d: 0.75 } })]), ["Hole: Ø1/2 through one wall, countersink Ø3/4 at 82 degrees."]);
  assert.deepEqual(await notes([...tube, ...drill("A", [0, 0, 0.25], [[3, 2, 0.5]], { depth: 0.125 })]), ["Hole: Ø1/2 x 1/8 deep, from the top."], "inside, where no view sees it");
  const bar = [T.circle(T.newSketch("Round", "side", [6, 0, 0]), [0, 0], [1, 0]).sketch, { kind: "extrude", name: "Block", sketch: "Round", distance: 6 }];
  assert.deepEqual(await notes([...bar, ...drill("A", [0, 0, 1], [[3, 0, 0.5]], { depth: 0.75 })]), [LOST]);
  assert.deepEqual(await notes([...bar, ...drill("A", [0, 0, 1], [[3, 0, 0.5]])]), ["Hole: Ø1/2 through, its wall not whole all round."]);
  assert.deepEqual(await notes([...bar, ...drill("A", [0, 0, 1], [[3, 0.5, 0.5]], { depth: 0.75 })]), [LOST]);
});

test("a hole keeps its note when its part is joined into another, and two drills on one line are one hole", async () => {
  const pad = [...block("Pad", [10, 0, 0], 2, 2, 1), ...drill("A", [10, 0, 1], [[1, 1, 0.5]], { into: "Pad", depth: 0.5 })];
  assert.deepEqual(await notes([...BASE, ...pad, ...block("Bar", [6, 0, 0], 4, 2, 1, { op: "join", into: "Block" }), { kind: "combine", name: "Join", into: "Block", tool: "Pad", op: "join" }]), ["Hole: Ø1/2 x 1/2 deep."]);
  assert.deepEqual(await notes([...BASE, ...drill("A", TOP, [[3, 2, 0.5]]), ...drill("B", TOP, [[3, 2, 0.875]], { depth: 0.375 })]), ["Hole: Ø1/2 through, counterbore Ø7/8 x 3/8 deep."]);
  assert.deepEqual(await notes([...BASE, ...drill("A", TOP, [[3, 2, 0.5]], { depth: 1 }), ...drill("B", TOP, [[3, 2, 0.5]])]), ["Hole: Ø1/2 through."], "drilled on through");
});

// The six of the review of 26 Dec 2026, each on a block 8 x 5 x 2 drilled down at (4, 2).
const SLAB = block("Block", [0, 0, 0], 8, 5, 2), BORE = { counterbore: { d: 1, depth: 0.375 } }, SINK = { countersink: { d: 1, angle: 90 } };
const SAID = [[BORE, "counterbore Ø1 x 3/8 deep"], [SINK, "countersink Ø1 at 90 degrees"]] as const;
const once = (name: string, more: Partial<DrawnHoleStep> = {}, d = 0.5, z = 2) => drill(name, [0, 0, z], [[4, 2, d]], more);
const change = (op: "cut" | "join", name: string, on: Vec, w: number, d: number, h: number) => block(name, on, w, d, h, { op, into: "Block" });

test("steel a later join puts in the way of the cutter, in the hole or only in its wider top: no size is said", async () => {
  assert.deepEqual(await notes([...SLAB, ...once("A", BORE), ...change("join", "Over", [4.3, 1, 1.625], 1, 2, 0.375)]), [LOST]);
  assert.deepEqual(await notes([...SLAB, ...once("A", SINK), ...change("join", "Over", [4.3, 1, 1.75], 1, 2, 0.25)]), [LOST]);
  assert.deepEqual(await notes([...SLAB, ...once("A"), ...change("join", "Over", [4.246, 1, 0], 1, 2, 2)]), [LOST]);
  // A lid over the rim, clear of the hole itself: no cutter and no bolt head gets to that top.
  for (const [more] of SAID) assert.deepEqual(await notes([...SLAB, ...once("A", more), ...change("join", "Over", [4.3, 1, 2], 1, 2, 0.25)]), [LOST]);
});

test("a hole filled and drilled again is one hole", async () => {
  for (const [more, say] of [...SAID.map(([m, w]) => [m, `Hole: Ø1/2 through, ${w}.`]), [{ depth: 1 }, "Hole: Ø1/2 x 1 deep."]] as [Partial<DrawnHoleStep>, string][])
    assert.deepEqual(await notes([...SLAB, ...once("A", more), ...change("join", "Fill", [3, 1, 0], 2, 2, 2), ...once("B", more)]), [say]);
});

test("where the pilot is gone the note never says it: a counterbore alone is a plain hole, a countersink alone has no name", async () => {
  const bore = [...SLAB, ...once("A", BORE)];
  assert.deepEqual(await notes([...bore, ...change("cut", "Under", [0, 0, 0], 8, 5, 1.625)]), ["Hole: Ø1 through."]);
  assert.deepEqual(await notes([...bore, ...change("join", "Fill", [3, 1, 0], 2, 2, 1.625)]), ["Hole: Ø1 x 3/8 deep."]);
  assert.deepEqual(await notes([...SLAB, ...once("A", SINK), ...change("cut", "Under", [0, 0, 0], 8, 5, 1.8)]), [LOST]);
});

test("a hole drilled deeper is one hole, all its depth from the mouth and its top still on it", async () => {
  for (const [more, say] of SAID) assert.deepEqual(await notes([...SLAB, ...once("A", { ...more, depth: 0.75 }), ...once("B", { depth: 1.5 })]), [`Hole: Ø1/2 x 1-1/2 deep, ${say}.`]);
  assert.deepEqual(await notes([...SLAB, ...once("A", { depth: 0.5 }), ...once("B", { depth: 1.5 })]), ["Hole: Ø1/2 x 1-1/2 deep."]);
  assert.deepEqual(await notes([...SLAB, ...once("A", { depth: 0.5 }), ...once("B", { depth: 0.75 }, 0.5, 0.75)]), ["Hole: Ø1/2 x 3/4 deep, from the bottom.", "Hole: Ø1/2 x 1/2 deep."], "one from each side is two");
});

test("a floor of a ten thousandth is a floor", async () => {
  assert.deepEqual(await notes([...SLAB, ...once("A", { depth: 1 }), ...change("cut", "Under", [0, 0, 0], 8, 5, 0.9999)]), ["Hole: Ø1/2 x 1 deep."]);
  assert.deepEqual(await notes([...SLAB, ...once("A", { depth: 1 }), ...change("cut", "Under", [0, 0, 0], 8, 5, 1)]), ["Hole: Ø1/2 through."]);
});

test("a hole made wider by a ten thousandth is one hole, with its exact size", async () => {
  assert.deepEqual(await notes([...SLAB, ...once("A"), ...once("B", {}, 0.5001)]), ["Hole: Ø1/2 [0.5001] through."]);
  assert.deepEqual(await notes([...SLAB, ...once("A"), ...once("B", {}, 0.50015)]), ["Hole: Ø1/2 [0.5001] through."], "four decimals, as on every sheet");
});

test("two holes of two sizes in the two walls of a tube are each through their own", async () => {
  const tube = [...SLAB, ...change("cut", "Inside", [0, 0.25, 0.25], 8, 4.5, 1.5)];
  assert.deepEqual(await notes([...tube, ...once("A", { depth: 1 }), ...once("B", { depth: 1 }, 0.75, 1)]), ["Hole: Ø3/4 through one wall, from the bottom.", "Hole: Ø1/2 through one wall."]);
});

test("a hole through one wall whose far end a later join half closes is not through", async () => {
  const tube = [...SLAB, ...change("cut", "Inside", [0, 0.25, 0.75], 8, 4.5, 0.5), ...once("A", {}, 0.4375), ...change("join", "Over", [4.246, 1, 0.5], 1, 2, 1)];
  assert.deepEqual(await notes([...tube, ...once("B", { depth: 1 }, 0.625, 0.75)]), [LOST]);
});

test("solids that share a sheet say their holes are in each", async () => {
  const one = (y: number, name: string) => [...block(name, [0, y, 0], 6, 4, 2), ...drill(`${name} hole`, [0, y, 2], [[1, 1, 0.5], [3, 2, 0.5]], { into: name })];
  assert.deepEqual(await notes([...one(0, "A"), ...one(10, "B")]), ["Holes in each: 2 x Ø1/2 through."]);
});

// Rows E33 and E61 of the error list, and the holes a sheet has room for.
test("E61, E33: 40 holes of 40 sizes, a long name, and a second solid: every note once on the right sheet, none over a view, a line, another text or the title block", async () => {
  const name = "Foot block with a name that goes on for as long as anybody would ever care to type it ".repeat(2).trim();
  const many = Array.from({ length: 40 }, (_, i): Vec => [1 + (i % 10) * 1.1, 1 + Math.floor(i / 10) * 1.1, 0.2 + i / 100]);
  const { design, solids } = await made([...block(name, [0, 0, 0], 12, 6, 2), ...drill("A", TOP, many, { into: name, depth: 1 }), ...block("Other", [0, 20, 0], 3, 3, 1), ...drill("B", [0, 20, 1], [[1, 1, 0.75]], { into: "Other" })]);
  const pages = read(await shopDrawingSet(design, { ...O, modelled: solids })), text = pages.map((p) => words(p).replace(/\s+/g, " "));
  const own = pages.map((_, i) => i).filter((i) => /\bØ/.test(text[i]!) || text[i]!.includes("Ø")), other = own.pop()!;
  assert.ok(own.length > 1, "more notes than one block holds go on to the next sheet");
  assert.match(text[other]!, /Other: .*Hole: Ø3\/4 through\./);
  assert.equal(text[other]!.split("Ø").length, 2, "the other solid's sheet has its own hole and no other's");
  const said = own.map((i) => text[i]!).join(" ");
  assert.equal(said.split("Ø").length - 1, 40);
  for (const s of ["Hole: Ø3/16 [0.2] x 1 deep.", "Hole: Ø1/4 x 1 deep.", "Hole: Ø9/16 [0.59] x 1 deep."]) assert.equal(said.split(s).length, 2, s);
  const font = new PDFDocument().font("Helvetica"), sheet = solidSheet([solids[0]!]);
  const views = sheet.views.map(({ lines: { box }, place }) => { const [x0, y0] = at(place, box.u0, box.v0), [x1, y1] = at(place, box.u1, box.v1); return { x0, y0, x1, y1 }; });
  const hit = (a: (typeof views)[number], b: typeof a) => a.x0 < b.x1 - 1 && b.x0 < a.x1 - 1 && a.y0 < b.y1 - 1 && b.y0 < a.y1 - 1;
  for (const [k, i] of own.entries()) {
    const boxes = pages[i]!.runs.filter((r) => r.x >= NOTES_BOX.x0 && r.x < NOTES_BOX.x1 && (k || r.y < NOTES_BOX.y1)).map((r) => ({ text: r.text, x0: r.x, x1: r.x + font.fontSize(r.size).widthOfString(r.text), y0: r.y, y1: r.y + 0.716 * r.size }));
    assert.ok(boxes.length > 5);
    for (const [j, a] of boxes.entries()) {
      assert.ok(a.x0 > FRAME.x0 && a.x1 <= NOTES_BOX.x1 && a.y0 > FRAME.y0 && !hit(a, TITLE_BLOCK), `"${a.text}" leaves its block`);
      if (!k) for (const v of views) assert.ok(!hit(a, v), `"${a.text}" is on a view`);
      for (const b of boxes.slice(j + 1)) assert.ok(!hit(a, b), `"${a.text}" and "${b.text}" overlap`);
    }
  }
});
