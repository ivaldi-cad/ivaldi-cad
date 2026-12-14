import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import PDFDocument from "pdfkit";
import { drawSheet, PAGE_W, PAGE_H } from "@gerarden-cad/drawings";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const KING = path.join(ROOT, "goldens/drawings/Codey Gerarden - Bed King 80x85 v1 r2 - Shop Drawing (QTY 1).pdf");

type Run = { text: string; x: number; y: number; size: number };
type Page = { size: [number, number]; runs: Run[] };
function runs(file: string, ...pages: number[]): Page[] {
  const r = spawnSync("python", [path.join(ROOT, "tools/pdf_runs.py"), file, ...pages.map(String)], { encoding: "utf8", maxBuffer: 2 ** 26 });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout) as Page[];
}

async function sheetPDF(): Promise<string> {
  const doc = new PDFDocument({ size: [PAGE_W, PAGE_H], margin: 0, compress: false });
  const parts: Buffer[] = [];
  doc.on("data", (b: Buffer) => parts.push(b));
  const done = new Promise<void>((ok) => doc.on("end", ok));
  drawSheet(doc, { project: "Gerarden Fabrication", title: "Codey Gerarden - Airbnb Bed King v1", drawn: "David Williams", date: "11/17/2026", scale: "1:12", weight: "185.1 lb", sheet: 2, sheets: 4 });
  doc.end();
  await done;
  const p = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "gcad-sheet-")), "sheet.pdf");
  fs.writeFileSync(p, Buffer.concat(parts));
  return p;
}

test("the sheet is 17 x 11 with the Fusion title block: every field name and value where the shop's drawing has it, the same size", async () => {
  const [ours] = runs(await sheetPDF());
  const [fusion] = runs(KING, 1);
  assert.deepEqual(ours!.size, [1224, 792]);
  assert.deepEqual(fusion!.size, [1224, 792], "the shop drawing is ASME B landscape too");
  // Everything in the Fusion title block (x > 600, y < 210) is on ours at the same
  // place, within 1.5 pt, and the same height within 0.5 pt. Fusion's Arial and
  // our Helvetica have the same metrics.
  const block = fusion!.runs.filter((r) => r.x > 600 && r.y < 210);
  assert.equal(block.length, 19, "12 field names and 7 values in the Fusion title block");
  for (const f of block) {
    const o = ours!.runs.find((r) => r.text === f.text);
    assert.ok(o, `ours has ${f.text}`);
    assert.ok(Math.abs(o.x - f.x) <= 1.5 && Math.abs(o.y - f.y) <= 1.5, `${f.text} at ${o.x},${o.y}; Fusion ${f.x},${f.y}`);
    assert.ok(Math.abs(o.size - f.size) <= 0.5, `${f.text} ${o.size} pt; Fusion ${f.size} pt`);
  }
  // Weight is filled (DECISIONS 2026-12-08 Q4); DWG NO, REV, CODE stay blank.
  assert.ok(ours!.runs.some((r) => r.text === "185.1 lb"));
  assert.equal(ours!.runs.length, block.length + 1);
});

test("a title too long for the block keeps its 24 pt height and is squeezed sideways, as Fusion squeezes it to 89%", async () => {
  const raw = fs.readFileSync(await sheetPDF(), "latin1");
  const tz = [...raw.matchAll(/([\d.]+) Tz/g)].map((m) => +m[1]!).filter((v) => v !== 100);
  assert.equal(tz.length, 1, `one squeezed run (the title); got ${tz.join(", ")}`);
  assert.ok(tz[0]! > 85 && tz[0]! < 92, `squeezed to ${tz[0]}%; Fusion 89.45%`);
});
