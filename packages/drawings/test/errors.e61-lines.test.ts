// Row E61: size text on top of a line, or off the drawing area (found in step 2.18, fixed in 2.39). The sheets are read back
// from the PDF by a separate library, and every text is held against every line.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import PDFDocument from "pdfkit";
import { buildDesign, fractionWithDecimal, SCHEMA, solidsWith, walk, type Design, type DrawnPlate } from "@gerarden-cad/core";
import { shopDrawingSet } from "../src/index.ts";
import { plateGroups, plateNotes, plateSheet } from "../src/plates.ts";
import { NOTES_BOX } from "../src/notes.ts";
import { VIEW_AREA } from "../src/beds.ts";
import { DIM } from "../src/dims.ts";
import { initKernel } from "@gerarden-cad/brep";
import { shopSolids } from "@gerarden-cad/shop";
import { solidsOf } from "../../server/src/solids.ts";

test("E61: the sizes of a plate with six 1/4 holes 3/8 apart stay in the drawing area, clear of the notes and the title block", () => {
  const plate = { kind: "plate", name: "Plate", stock: "sheet 11ga", plane: "top", at: [0, 0, 0.1196], w: 12, h: 4,
    holes: Array.from({ length: 6 }, (_, i) => ({ x: 1 + 0.375 * i, y: 2, d: 0.25 })), notches: [{ edge: "bottom", at: 9, w: 0.0625, depth: 0.0625 }] } as unknown as DrawnPlate;
  const sheet = plateSheet([plate]);
  // The area under the views is the title block's height: the notes are on its left, the block on its right.
  const lowest = Math.min(...sheet.dims!.map((d) => (d.axis === "h" ? d.at - DIM.size : Infinity)), ...sheet.labels!.map((l) => l.at[1] - DIM.size));
  assert.ok(lowest >= VIEW_AREA.y0, `the sizes and name reach down to ${lowest.toFixed(0)} pt; the drawing area ends at ${VIEW_AREA.y0}`);
});

const plate = (o: object) => ({ kind: "plate", name: "Plate", stock: "sheet 11ga", plane: "top", at: [0, 0, 0.1196], w: 12, h: 4, ...o }) as unknown as DrawnPlate;
const COVER = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNoaGgAAAMEAYFL09IQAAAAAElFTkSuQmCC", "base64");
const holes = (n: number, f: (i: number) => [number, number], d = (_: number) => 0.25) => Array.from({ length: n }, (_, i) => ({ x: f(i)[0], y: f(i)[1], d: d(i) }));

const CASES: [string, DrawnPlate[]][] = [
  ["six 1/4 holes 3/8 apart and a notch", [plate({ holes: holes(6, (i) => [1 + 0.375 * i, 2]), notches: [{ edge: "bottom", at: 9, w: 0.0625, depth: 0.0625 }] })]],
  ["a 2 x 2 plate whose callout's line would run through its width", [plate({ w: 2, h: 2, holes: [{ x: 0.8, y: 0.8, d: 0.25 }] })]],
  ["twenty holes on a slope", [plate({ holes: holes(20, (i) => [0.5 + 0.55 * i, 0.5 + 0.15 * i]) })]],
  ["holes close to the corner of a large plate", [plate({ w: 96, h: 48, holes: holes(4, (i) => [0.5 + 0.5 * i, 0.5 + 0.5 * i]) })]],
  ["ten hole sizes", [plate({ holes: holes(10, (i) => [1 + i, 2], (i) => 0.125 + i / 16) })]],
  ["three plates whose callouts and names are wider than they are", [1, 2, 3].map((k) => plate({ name: `Mounting Plate for the Long Left Hand Rail of the Lower Middle Drawer Number ${k}`, w: 2, h: 2, notches: [{ edge: "top", at: 1, w: 0.5, depth: 0.25 }] }))],
  // The Tester's plates (24 Dec 2026): a fraction at the end of a 1:1 gap, sizes with their exact size in brackets, more sizes than a sheet holds.
  ["a 6 x 4-1/16 plate", [plate({ w: 6, h: 4.0625 })]],
  ["a plate of sizes that are no sixteenths", [plate({ w: 4.03, h: 2.04, holes: [{ x: 1.02, y: 1.04, d: 0.25 }, { x: 2.01, y: 1.04, d: 0.27 }] })]],
  ["a 15/64 position and a height with the longest fraction", [plate({ w: 6, h: 3.234375, holes: [{ x: 0.234375, y: 2, d: 0.25 }, { x: 3, y: 1.55, d: 0.25 }, { x: 4, y: 2.61, d: 0.25 }] })]],
  ["37 holes up a 2 x 24 plate", [plate({ w: 2, h: 24, holes: holes(37, (i) => [1, 0.5 + 0.4375 * i]) })]],
  ["three 3 x 10 plates of 11 holes", [1, 2, 3].map((k) => plate({ name: `Strip ${k}`, w: 3, h: 10, holes: holes(11, (i) => [1, 0.5 + 0.5 * i]) }))],
  ["120 holes, all their own sizes across and up", [plate({ w: 48, h: 96, holes: holes(120, (i) => [1 + 4.5 * (i % 10) + 0.007 * i, 1 + 7.5 * Math.floor(i / 10) + 0.011 * i], (i) => 0.25 + (i % 20) / 100) })]],
];
const font = new PDFDocument();
/** No text of a sheet's views lies on another or on a line, or is off the drawing area. */
function clearOfAll(runs: { text: string; x: number; y: number; size: number }[], segs: [number, number, number, number, number][]): void {
  // Each text as the box of its figures, just over half a point in: figures, bars and arrows are drawn that close on purpose.
  const boxes = runs.map((r) => ({ text: r.text, x0: r.x + 0.55, x1: r.x + font.font(/^Mounting|^Plate|^Strip|^FRONT|^RIGHT|^TOP/.test(r.text) ? "Helvetica-Bold" : "Helvetica").fontSize(r.size).widthOfString(r.text) - 0.55, y0: r.y + 0.5, y1: r.y + 0.716 * r.size - 0.5 }));
  for (const [k, a] of boxes.entries()) {
    assert.ok(a.x0 >= VIEW_AREA.x0 && a.x1 <= VIEW_AREA.x1 && a.y1 <= VIEW_AREA.y1, `"${a.text}" is off the drawing area`);
    for (const b of boxes.slice(k + 1)) assert.ok(!(a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1), `"${a.text}" and "${b.text}" overlap`);
    for (const [x0, y0, x1, y1] of segs) for (let t = 0, n = Math.ceil(2 * Math.hypot(x1 - x0, y1 - y0)) + 1; t <= 1; t += 1 / n) { // every half point
      const x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
      assert.ok(!(x > a.x0 && x < a.x1 && y > a.y0 && y < a.y1), `a line runs through "${a.text}" at ${x.toFixed(0)}, ${y.toFixed(0)}`);
    }
  }
}
for (const [name, drawn] of CASES) test(`Part of E61: ${name}: on the PDF no text lies on another, on a line or off its area, and every size is drawn or named in the notes (no bevel, weld mark or centre lines on a sheet yet)`, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "e61-")), file = path.join(dir, "set.pdf");
  const design = { schema: SCHEMA, customer: "Shop Stock", job: "Text", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [],
    drawn: drawn.map((d, i) => ({ ...d, name: drawn.length > 1 ? d.name : "Plate", at: [100 * i, 0, 0.1196] })) } as unknown as Design;
  fs.writeFileSync(file, await shopDrawingSet(design, { drawn: "Test", date: "12/24/2026", cover: COVER }));
  const py = (...a: string[]) => JSON.parse(execFileSync("python", [path.join(import.meta.dirname, "../../../tools", a[0]!), ...a.slice(1)], { encoding: "utf8", maxBuffer: 2 ** 27 }));
  try {
    const pages = py("pdf_runs.py", file) as { runs: { text: string; x: number; y: number; size: number }[] }[], groups = plateGroups(drawn);
    let at = 2;
    groups.forEach((g) => {
      const page = at++, more = [pages[page]!];
      while (pages[at]?.runs.some((r) => r.text.includes(`The notes of sheet ${page + 1}, continued.`))) more.push(pages[at++]!);
      const segs = py("pdf_svg.py", file, String(page), "-") as [number, number, number, number, number][];
      assert.ok(!segs.some((s) => Math.abs(s[4] - DIM.line) < 0.01 && Math.min(s[1], s[3]) < VIEW_AREA.y0), "a size's line runs into the notes or the title block");
      const runs = pages[page]!.runs.filter((r) => r.y > VIEW_AREA.y0);
      clearOfAll(runs, segs);
      // Nothing is left off without a word: each position is a size on the sheet or a word in the notes, which are on the page.
      const sheet = plateSheet(g), notes = plateNotes(g, 1, "PIECE").join(" ");
      const printed = more.flatMap((p, k) => p.runs.filter((r) => r.x >= NOTES_BOX.x0 && r.x < 622 && (k > 0 || r.y < NOTES_BOX.y1))).map((r) => r.text).join(" ").replace(/ More notes on the next sheet\.|NOTES |The notes of sheet \d+, continued\. /g, "").replace(/\s+/g, " ");
      const drawnSize = (axis: "h" | "v", v: number) => sheet.dims.some((d) => d.axis === axis && Math.abs(d.value - v) < 1e-3);
      for (const p of g) {
        for (const [axis, v, word] of [["h", p.w, "wide"], ["v", p.h, "high"], ...(p.holes ?? []).flatMap((o) => [["h", o.x, "across"], ["v", o.y, "up"]]), ...(p.notches ?? []).map((n) => ["h", n.at, "across"])] as ["h" | "v", number, string][]) {
          const said = `${fractionWithDecimal(v)} ${word}`;
          assert.ok(drawnSize(axis, v) || (notes.includes(said) && printed.includes(said)), `${said} is neither drawn nor said`);
        }
        for (const d of new Set((p.holes ?? []).map((o) => fractionWithDecimal(o.d)))) assert.ok(sheet.leaders!.some((l) => l.text.endsWith(`Ø${d}`)) || printed.includes(`Ø${d}`), `Ø${d} is neither drawn nor said`);
      }
    });
    assert.equal(at, pages.length, "every page is a plate sheet or its notes");
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("E61: the six holes lose no size to the notes, and a sheet that was clean keeps its places", () => {
  const six = plateSheet(CASES[0]![1]);
  assert.deepEqual(six.left, [[]]);
  assert.deepEqual(six.dims.filter((d) => d.axis === "h").map((d) => +d.value.toFixed(3)), [12, 1, 1.375, 1.75, 2.125, 2.5, 2.875, 9]);
  assert.ok(plateSheet([plate({ holes: holes(2, (i) => [2 + 8 * i, 2]) })]).dims.every((d) => d.clear === undefined));
});

test("Part of E61: a size prints as the cut list has it, and holes and slots share a callout only when every exact size is the same", () => {
  const calls = (o: object) => plateSheet([plate(o)]).leaders!.map((l) => l.text).sort();
  assert.deepEqual(calls({ holes: [{ x: 2, y: 2, d: 0.25 }, { x: 5, y: 2, d: 0.27 }, { x: 8, y: 2, d: 0.25 }] }), ["2 x \u00d81/4", "\u00d81/4 [0.27]"]);
  assert.deepEqual(calls({ h: 6, slots: [{ x: 3, y: 3, w: 2, h: 1, r: 0 }, { x: 8, y: 3, w: 2, h: 1, r: 0.25 }] }), ["2 x 1 SLOT", "2 x 1 SLOT, R 1/4"]);
  assert.deepEqual(calls({ notches: [{ edge: "top", at: 3, w: 1, depth: 0.5 }, { edge: "top", at: 8, w: 1.02, depth: 0.5 }] }), ["1 [1.02] x 1/2 DEEP NOTCH", "1 x 1/2 DEEP NOTCH"]);
  assert.match(plateNotes([plate({ w: 4.03, h: 2.04 })], 1, "PIECE")[0]!, /^Plate 4 \[4\.03\] x 2-1\/16 \[2\.04\]: /);
});

test("Part of E61: a plate drawn alone and a group of them never refuse for the number of sizes", () => {
  const strip = (k: number) => plate({ name: `Strip ${k}`, w: 3, h: 10, holes: holes(11, (i) => [1, 0.5 + 0.5 * i]) });
  assert.deepEqual(plateGroups([strip(1), strip(2), strip(3)]).map((g) => g.length), [1, 1, 1]);
});

test("Part of E61: a size whose exact size finds no room is still drawn, as its fraction, and the notes of that sheet give it exactly", () => {
  let bare = 0;
  for (const [, drawn] of CASES) for (const g of plateGroups(drawn)) {
    const sheet = plateSheet(g), notes = plateNotes(g, 1, "PIECE").join(" ");
    for (const d of sheet.dims.filter((x) => x.bare)) { bare++; assert.ok(notes.includes(fractionWithDecimal(d.value)), `${d.value} is exact nowhere on the sheet`); }
  }
  assert.ok(bare > 0, "a case has one");
});

for (const [size, gap, exact] of [["king", 3.5294, "3-1/2 [3.5294]"], ["queen", 3.5769, "3-9/16 [3.5769]"]] as const) test(`the ${size} picket bed's sheet 2 draws the gap between pickets as its fraction alone, and its notes give it exactly`, async () => {
  const design = { schema: SCHEMA, customer: "Shop Stock", job: "Beds", item: "Bed", version: "v1", qty: 1, template: "bed.picket@1", params: { size, finish: "black-matte" }, overrides: [] } as unknown as Design;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "e61-bed-")), file = path.join(dir, "set.pdf");
  try {
    fs.writeFileSync(file, await shopDrawingSet(design, { drawn: "Test", date: "12/24/2026", cover: COVER }));
    const pages = JSON.parse(execFileSync("python", [path.join(import.meta.dirname, "../../../tools/pdf_runs.py"), file], { encoding: "utf8", maxBuffer: 2 ** 27 })) as { runs: { text: string; x: number; y: number }[] }[];
    const views = pages[1]!.runs.filter((r) => r.y > VIEW_AREA.y0), notes = pages[1]!.runs.filter((r) => r.y <= VIEW_AREA.y0).map((r) => r.text).join(" ").replace(/\s+/g, " ");
    assert.ok(!views.some((r) => r.text.includes("[")), "no bracket on the views of this sheet");
    // The fraction's top and bottom number stand one over the other beside its whole number.
    const [num, den] = exact.slice(2).split(" ")[0]!.split("/");
    assert.ok(views.some((w) => w.text === "3" && views.some((n) => n.text === num && Math.abs(n.x - w.x) < 14 && Math.abs(n.y - w.y - 5.7) < 0.2) && views.some((d) => d.text === den && Math.abs(d.x - w.x) < 14 && Math.abs(w.y - d.y - 5.9) < 0.2)), "the gap is drawn");
    assert.ok(notes.includes(`${exact} clear between`), notes);
    assert.ok(Math.abs(Number(exact.match(/\[(.*)\]/)![1]) - gap) < 1e-9);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// Step 2.8f: a solid's own sheet, and the sheet of the whole piece with solids on it.
const bar = (name: string, at: number[], w: number, h: number, up: number) => [
  { kind: "sketch", name: `${name} sketch`, plane: "top", at, points: { p1: [0, 0], p2: [w, 0], p3: [w, h], p4: [0, h] }, items: { l1: { line: ["p1", "p2"] }, l2: { line: ["p2", "p3"] }, l3: { line: ["p3", "p4"] }, l4: { line: ["p4", "p1"] } } },
  { kind: "extrude", name, sketch: `${name} sketch`, distance: up, way: "toward" }];
for (const [name, template, params, drawn] of [
  ["a thin strip, a tall post, a pin sized block and a plate", "blank@1", {}, [plate({ at: [60, 0, 0.1196], w: 4.03, h: 2.04 }), ...bar("Strip", [0, 0, 0], 40, 0.0625, 0.25), ...bar("Post", [0, 10, 0], 0.5, 40, 0.5), ...bar("Shim", [0, 60, 0], 6, 0.0625, 0.0625)]],
  ["a coffee table with a bar out past its end", "table.leg@1", { kind: "coffee" }, bar("Bar", [3, 1, 5], 60, 1, 2)],
  ["a conference table with a box on its end", "table.conference@1", { finish: "black-matte", size: "10ft" }, bar("Box", [110, 2, 31], 14, 10, 6)],
] as const) test(`Part of E61: ${name}, modelled as solids: on every sheet of the PDF no text lies on another, on a line or off its area`, async () => {
  await initKernel();
  const design = { schema: SCHEMA, customer: "Shop Stock", job: "Text", item: "I", version: "v1", qty: 1, template, params, overrides: [], drawn } as unknown as Design;
  await solidsOf({ design });
  const modelled = shopSolids(walk(design).drawn, solidsWith(buildDesign(design).parts)), dir = fs.mkdtempSync(path.join(os.tmpdir(), "e61-solids-")), file = path.join(dir, "set.pdf");
  fs.writeFileSync(file, await shopDrawingSet(design, { drawn: "Test", date: "12/25/2026", cover: COVER, modelled }));
  const py = (...a: string[]) => JSON.parse(execFileSync("python", [path.join(import.meta.dirname, "../../../tools", a[0]!), ...a.slice(1)], { encoding: "utf8", maxBuffer: 2 ** 27 }));
  try {
    const pages = py("pdf_runs.py", file) as { runs: { text: string; x: number; y: number; size: number }[] }[];
    let sheets = 0;
    for (const [i, p] of pages.entries()) {
      if (i === 0 || p.runs.some((r) => /PER (PIECE|TABLE)|CUT LIST/.test(r.text) && r.y > VIEW_AREA.y0)) continue; // the cover and the lists
      clearOfAll(p.runs.filter((r) => r.y > VIEW_AREA.y0), py("pdf_svg.py", file, String(i), "-"));
      sheets++;
    }
    assert.equal(sheets, template === "blank@1" ? 5 : 3, "the views, the plate and each solid");
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
