// Row E61: size text on top of a line, or off the drawing area (found in step 2.18, fixed in 2.39). The sheets are read back
// from the PDF by a separate library, and every text is held against every line.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import PDFDocument from "pdfkit";
import { fraction, SCHEMA, type Design, type DrawnPlate } from "@gerarden-cad/core";
import { shopDrawingSet } from "../src/index.ts";
import { plateGroups, plateNotes, plateSheet } from "../src/plates.ts";
import { NOTES_BOX } from "../src/notes.ts";
import { VIEW_AREA } from "../src/beds.ts";
import { DIM } from "../src/dims.ts";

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
];
for (const [name, drawn] of CASES) test(`Part of E61: ${name}: on the PDF no text lies on another, on a line or off its area, and every size is drawn or named in the notes (no bevel, weld mark or centre lines on a sheet yet)`, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "e61-")), file = path.join(dir, "set.pdf");
  const design = { schema: SCHEMA, customer: "Shop Stock", job: "Text", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [],
    drawn: drawn.map((d, i) => ({ ...d, name: drawn.length > 1 ? d.name : "Plate", at: [100 * i, 0, 0.1196] })) } as unknown as Design;
  fs.writeFileSync(file, await shopDrawingSet(design, { drawn: "Test", date: "12/24/2026", cover: COVER }));
  const py = (...a: string[]) => JSON.parse(execFileSync("python", [path.join(import.meta.dirname, "../../../tools", a[0]!), ...a.slice(1)], { encoding: "utf8", maxBuffer: 2 ** 27 }));
  try {
    const pages = py("pdf_runs.py", file) as { runs: { text: string; x: number; y: number; size: number }[] }[], groups = plateGroups(drawn);
    assert.equal(pages.length, 2 + groups.length);
    const font = new PDFDocument();
    groups.forEach((g, i) => {
      const segs = py("pdf_svg.py", file, String(2 + i), "-") as [number, number, number, number, number][];
      assert.ok(!segs.some((s) => Math.abs(s[4] - DIM.line) < 0.01 && Math.min(s[1], s[3]) < VIEW_AREA.y0), "a size's line runs into the notes or the title block");
      const runs = pages[2 + i]!.runs.filter((r) => r.y > VIEW_AREA.y0);
      // Each text as the box of its figures, just over half a point in: figures, bars and arrows are drawn that close on purpose.
      const boxes = runs.map((r) => ({ text: r.text, x0: r.x + 0.55, x1: r.x + font.font(/^Mounting|^Plate/.test(r.text) ? "Helvetica-Bold" : "Helvetica").fontSize(r.size).widthOfString(r.text) - 0.55, y0: r.y + 0.5, y1: r.y + 0.716 * r.size - 0.5 }));
      for (const [k, a] of boxes.entries()) {
        assert.ok(a.x0 >= VIEW_AREA.x0 && a.x1 <= VIEW_AREA.x1 && a.y1 <= VIEW_AREA.y1, `"${a.text}" is off the drawing area`);
        for (const b of boxes.slice(k + 1)) assert.ok(!(a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1), `"${a.text}" and "${b.text}" overlap`);
        for (const [x0, y0, x1, y1] of segs) for (let t = 0; t <= 1; t += 1 / 256) {
          const x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
          assert.ok(!(x > a.x0 && x < a.x1 && y > a.y0 && y < a.y1), `a line runs through "${a.text}" at ${x.toFixed(0)}, ${y.toFixed(0)}`);
        }
      }
      // Nothing is left off without a word: each position is a size on the sheet or a word in the notes, which are on the page.
      const sheet = plateSheet(g), notes = plateNotes(g, 1, "PIECE").join(" ");
      const printed = pages[2 + i]!.runs.filter((r) => r.x >= NOTES_BOX.x0 && r.x < 622 && r.y < NOTES_BOX.y1).map((r) => r.text).join(" ").replace(/\s+/g, " ");
      const drawnSize = (axis: "h" | "v", v: number) => sheet.dims.some((d) => d.axis === axis && Math.abs(d.value - v) < 1e-3);
      for (const p of g) {
        for (const [axis, v, word] of [["h", p.w, "wide"], ["v", p.h, "high"], ...(p.holes ?? []).flatMap((o) => [["h", o.x, "across"], ["v", o.y, "up"]]), ...(p.notches ?? []).map((n) => ["h", n.at, "across"])] as ["h" | "v", number, string][]) {
          const said = `${fraction(v)} ${word}`;
          assert.ok(drawnSize(axis, v) || (notes.includes(said) && printed.includes(said)), `${said} is neither drawn nor said`);
        }
        for (const d of new Set((p.holes ?? []).map((o) => fraction(o.d)))) assert.ok(sheet.leaders!.some((l) => l.text.endsWith(`Ø${d}`)) || printed.includes(`Ø${d}`), `Ø${d} is neither drawn nor said`);
      }
    });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("E61: the six holes lose no size to the notes, and a sheet that was clean keeps its places", () => {
  const six = plateSheet(CASES[0]![1]);
  assert.deepEqual(six.left, [[]]);
  assert.deepEqual(six.dims.filter((d) => d.axis === "h").map((d) => +d.value.toFixed(3)), [12, 1, 1.375, 1.75, 2.125, 2.5, 2.875, 9]);
  assert.ok(plateSheet([plate({ holes: holes(2, (i) => [2 + 8 * i, 2]) })]).dims.every((d) => d.clear === undefined));
});
