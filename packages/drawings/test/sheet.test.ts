import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import PDFDocument from "pdfkit";
import { drawSheet, PAGE_W, PAGE_H } from "@gerarden-cad/drawings";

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

test("a title too long for the block keeps its 24 pt height and is squeezed sideways, as Fusion squeezes it to 89%", async () => {
  const raw = fs.readFileSync(await sheetPDF(), "latin1");
  const tz = [...raw.matchAll(/([\d.]+) Tz/g)].map((m) => +m[1]!).filter((v) => v !== 100);
  assert.equal(tz.length, 1, `one squeezed run (the title); got ${tz.join(", ")}`);
  assert.ok(tz[0]! > 85 && tz[0]! < 92, `squeezed to ${tz[0]}%; Fusion 89.45%`);
});
