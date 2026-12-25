import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import PDFDocument from "pdfkit";
import { buildDesign } from "@gerarden-cad/core";
import { initKernel, solids } from "@gerarden-cad/brep";
import { NOTES_BOX, PAGE_W, PAGE_H, VIEW_AREA, bedNotes, drawNoteLines, notePages, notesRoom, overSheets, spillNotes, type NoteLine } from "@gerarden-cad/drawings";

const ROOT = path.resolve(import.meta.dirname, "../../..");
await initKernel();
const b = buildDesign(JSON.parse(fs.readFileSync(path.join(ROOT, "fixtures/beds/king.design.json"), "utf8")));
const HIGH = VIEW_AREA.y1 - VIEW_AREA.y0;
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
  const [lines, ...more] = notePages(doc, notes, 2, HIGH);
  assert.deepEqual(more, []);
  drawNoteLines(doc, lines!);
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

test("notes too long for the block continue on sheets of their own: each note whole on one sheet, once and in order, each sheet saying where they go on", () => {
  const doc = new PDFDocument({ size: [PAGE_W, PAGE_H], margin: 0 });
  const many = Array.from({ length: 80 }, (_, i) => `Note ${i}${i % 3 ? "" : " and more words".repeat(12)}.`);
  const pages = notePages(doc, many, 3, HIGH), MORE = "More notes on the next sheet.", FROM = "The notes of sheet 3, continued.";
  assert.ok(pages.length > 3, `${pages.length} sheets`);
  pages.forEach((p, i) => {
    assert.ok(p.length <= notesRoom(i ? HIGH : undefined), `sheet ${i} holds its ${p.length} lines`);
    assert.equal(p.at(-1)!.text === MORE, i < pages.length - 1);
    assert.equal(p[0]!.text === FROM, i > 0);
    assert.ok(p[i ? 1 : 0]!.bullet, "a sheet starts with a note's first line");
  });
  assert.equal(pages.flat().map((l) => l.text).filter((t) => t !== MORE && t !== FROM).join(" "), many.join(" "));
  // One note longer than its block runs over to the next sheet; no notes at all are still one sheet.
  const long = notePages(doc, ["word ".repeat(400).trim()], 3, HIGH);
  assert.equal(long.flat().map((l) => l.text).filter((t) => t !== MORE && t !== FROM).join(" ").split(" ").length, 400);
  assert.deepEqual(notePages(doc, [], 3, HIGH), [[]]);
});

test("a note is split over two sheets only when it is longer than a whole sheet of notes", () => {
  const more: NoteLine = { text: "more", bullet: true }, from: NoteLine = { text: "from", bullet: true };
  let seed = 5;
  const any = (n: number) => (seed = (seed * 16807) % 2147483647) % n;
  for (let k = 0; k < 3000; k++) {
    const room = 3 + any(9), each = room + any(30);
    const sizes = Array.from({ length: 1 + any(6) }, () => 1 + any(each + 6)), lines = sizes.flatMap((n, i) => Array.from({ length: n }, (_, j) => ({ text: `${i}.${j}`, bullet: j === 0 })));
    const pages = overSheets(lines, room, each, more, from), about = JSON.stringify({ room, each, sizes });
    assert.deepEqual(pages.flat().filter((l) => l !== more && l !== from), lines, about);
    pages.forEach((p, i) => {
      assert.ok(p.length <= (i ? each : room), `${about}: sheet ${i} holds its lines`);
      assert.equal(p.at(-1) === more, i < pages.length - 1, about);
      assert.equal(p[0] === from, i > 0, about);
      assert.ok(i === 0 || p.length > 2 || i === pages.length - 1, `${about}: no empty sheet`);
    });
    // Beside "from the sheet before" and, when others follow, "on the next sheet".
    sizes.forEach((n, i) => { if (n <= each - (i < sizes.length - 1 ? 2 : 1)) assert.equal(pages.filter((p) => p.some((l) => l.text.startsWith(`${i}.`))).length, 1, `${about}: note ${i} is whole`); });
  }
});

test("a note both sheets have is not put on the second one again when the first runs over", () => {
  const doc = new PDFDocument({ size: [PAGE_W, PAGE_H], margin: 0 });
  const own = Array.from({ length: 12 }, (_, i) => `Note ${i}.`);
  assert.deepEqual(spillNotes(doc, ["First.", ...own, "Feet."], ["First.", "Feet.", "Cut list."]), [["First.", ...own.slice(0, 9)], ["First.", ...own.slice(9), "Feet.", "Cut list."]]);
});
