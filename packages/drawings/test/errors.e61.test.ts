// Step 2.18, row E61: size text on top of other text or an outline. A 12 x 4 plate with six 1/4 holes 3/8 apart and a 1/16
// notch, drawn as the shop drawing set, its text read back from the PDF by a separate library. Lines that run through the
// notes and the title block on this same plate are on their own branch.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import PDFDocument from "pdfkit";
import { SCHEMA, type Design, type DrawnPlate } from "@gerarden-cad/core";
import { shopDrawingSet } from "../src/index.ts";
import { plateSheet } from "../src/plates.ts";
import { PAGE_H, PAGE_W } from "../src/sheet.ts";
import { at } from "../src/views.ts";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-e61-"));
after(() => fs.rmSync(dir, { recursive: true, force: true }));
const COVER = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNoaGgAAAMEAYFL09IQAAAAAElFTkSuQmCC", "base64");

const plate = { kind: "plate", name: "Plate", stock: "sheet 11ga", plane: "top", at: [0, 0, 0.1196], w: 12, h: 4,
  holes: Array.from({ length: 6 }, (_, i) => ({ x: 1 + 0.375 * i, y: 2, d: 0.25 })), notches: [{ edge: "bottom", at: 9, w: 0.0625, depth: 0.0625 }] } as unknown as DrawnPlate;

test("Part of E61: on the sheet of a plate with six 1/4 holes 3/8 apart and a 1/16 notch no two texts overlap, none lies on the plate and none is off the page (not the lines through the notes and title block; no bevel, weld mark or centre lines on a sheet, and the 3D view is not tried)", async () => {
  const design = { schema: SCHEMA, customer: "Shop Stock", job: "Text", item: "I", version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [], drawn: [plate] } as unknown as Design;
  const file = path.join(dir, "set.pdf");
  fs.writeFileSync(file, await shopDrawingSet(design, { drawn: "Test", date: "12/24/2026", cover: COVER }));
  const r = spawnSync("python", [path.join(import.meta.dirname, "../../../tools/pdf_runs.py"), file], { encoding: "utf8", maxBuffer: 2 ** 26 });
  assert.equal(r.status, 0, r.stderr);
  const runs = (JSON.parse(r.stdout) as { runs: { text: string; x: number; y: number; size: number }[] }[]).at(-1)!.runs;
  for (const want of ["12", "4", "9", "6 x Ø1/4", "1/16 x 1/16 DEEP NOTCH", "Plate 12 x 4"]) assert.ok(runs.some((t) => t.text === want), `the sheet says ${want}`);

  // Each text as a box: its baseline, the width the font gives it, the height of a capital. 1 pt of give, as the box of a
  // whole number reaches half a point into its own fraction's.
  const font = new PDFDocument().font("Helvetica");
  const boxes = runs.map((t) => ({ text: t.text, x0: t.x, x1: t.x + font.fontSize(t.size).widthOfString(t.text), y0: t.y, y1: t.y + 0.716 * t.size }));
  const sheet = plateSheet([plate]), P = sheet.views[0]!.place;
  const [x0, y0] = at(P, 0, 0), [x1, y1] = at(P, 12, 4);
  const hit = (a: { x0: number; x1: number; y0: number; y1: number }, b: typeof a) => a.x0 < b.x1 - 1 && b.x0 < a.x1 - 1 && a.y0 < b.y1 - 1 && b.y0 < a.y1 - 1;
  for (const [i, a] of boxes.entries()) {
    assert.ok(a.x0 >= 0 && a.x1 <= PAGE_W && a.y0 >= 0 && a.y1 <= PAGE_H, `"${a.text}" is off the page`);
    assert.ok(!hit(a, { x0, x1, y0, y1 }), `"${a.text}" is on the plate`);
    for (const b of boxes.slice(i + 1)) assert.ok(!hit(a, b), `"${a.text}" and "${b.text}" overlap`);
  }
});
