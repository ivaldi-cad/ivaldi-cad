import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import PDFDocument from "pdfkit";
import { buildDesign } from "@gerarden-cad/core";
import { initKernel, solids } from "@gerarden-cad/brep";
import { NOTES_BOX, PAGE_W, PAGE_H, bedNotes, drawNotes, layoutNotes } from "@gerarden-cad/drawings";

const ROOT = path.resolve(import.meta.dirname, "../../..");
await initKernel();
const b = buildDesign(JSON.parse(fs.readFileSync(path.join(ROOT, "goldens/beds/codey-king-v1r2.design.json"), "utf8")));
const notes = bedNotes(b.design.item, b.design.qty, solids(b.parts), b.notes);

test("the king's notes start with the piece, its overall size and the build quantity, then the template's notes", () => {
  assert.equal(notes[0], "Bed King 80x85: 80 W x 85 L x 44 H overall. BUILD QTY 1.");
  assert.deepEqual(notes.slice(1), b.notes);
});

test("the notes are real text in Fusion's notes block, every word read back by pypdf, no em dash", async () => {
  const doc = new PDFDocument({ size: [PAGE_W, PAGE_H], margin: 0 });
  const parts: Buffer[] = [];
  doc.on("data", (x: Buffer) => parts.push(x));
  const done = new Promise<void>((ok) => doc.on("end", ok));
  drawNotes(doc, notes);
  doc.end();
  await done;
  const p = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "gcad-notes-")), "notes.pdf");
  fs.writeFileSync(p, Buffer.concat(parts));
  const r = spawnSync("python", [path.join(ROOT, "tools/pdf_runs.py"), p], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const runs = (JSON.parse(r.stdout) as { runs: { text: string; x: number; y: number }[] }[])[0]!.runs;
  for (const q of runs) assert.ok(q.x >= NOTES_BOX.x0 && q.x < NOTES_BOX.x1 && q.y > NOTES_BOX.y0 && q.y < NOTES_BOX.y1, `${q.text} at ${q.x},${q.y} is in the block`);
  const all = runs.map((q) => q.text).join(" ").replace(/\s+/g, " ");
  assert.ok(all.startsWith("NOTES"));
  for (const n of notes) assert.ok(all.includes(n.replace(/\s+/g, " ")), n);
  assert.ok(!all.includes(String.fromCharCode(0x2014)));
});

test("notes too long for the block are refused in plain words", () => {
  const doc = new PDFDocument({ size: [PAGE_W, PAGE_H], margin: 0 });
  assert.throws(() => layoutNotes(doc, Array.from({ length: 12 }, (_, i) => `note ${i}`)), /notes block holds 10/);
});
