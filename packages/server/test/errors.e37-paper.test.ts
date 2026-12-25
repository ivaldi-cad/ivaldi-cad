// Step 2.39, row E37: odd names on paper. The PDFs are read back by a separate library. What does not print yet: letters
// neither Helvetica nor Barlow has (Japanese, Cyrillic and others), which are said in plain words in their place.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import PDFDocument from "pdfkit";
import { buildDesign, checkDesign, SCHEMA } from "@gerarden-cad/core";
import { approvalSet, shopDrawingSet } from "@gerarden-cad/drawings";
import { notPrinted, printable, sawList, sawListPDF } from "@gerarden-cad/shop";

const ROOT = path.resolve(import.meta.dirname, "../../..");
// A 1 x 1 picture for the cover, so no browser draws one.
const COVER = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNoaGgAAAMEAYFL09IQAAAAAElFTkSuQmCC", "base64");
const plate = (name: string, x: number) => ({ kind: "plate", name, stock: "sheet 11ga", plane: "top", at: [x, 0, 0.1196], w: 8, h: 4 });
const tube = (name: string, x: number) => ({ kind: "member", name, stock: "tube 2x2 11ga", from: [x + 1, 1, 0.1196], to: [x + 1, 1, 12] });
const piece = (plates: string[], tubes: string[], item = "Paper") => {
  const design = checkDesign({ schema: SCHEMA, customer: "Shop Stock", job: "Names", item, version: "v1", qty: 1, template: "blank@1", params: {}, overrides: [],
    drawn: [...plates.map((n, i) => plate(n, 10 * i)), ...tubes.map((n, i) => tube(n, 10 * (plates.length + i)))] });
  return { design, parts: buildDesign(design).parts };
};

interface Page { size: number[]; runs: { text: string; x: number; y: number; size: number }[] }
function read(pdf: Uint8Array): Page[] {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "ivaldi-paper-")), "p.pdf");
  fs.writeFileSync(file, pdf);
  const r = spawnSync("python", [path.join(ROOT, "tools/pdf_runs.py"), file], { encoding: "utf8", maxBuffer: 2 ** 26 });
  fs.rmSync(path.dirname(file), { recursive: true, force: true });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout) as Page[];
}
const words = (pages: Page[]) => pages.flatMap((p) => p.runs.map((x) => x.text)).join("\n");
const drawing = (p: ReturnType<typeof piece>) => shopDrawingSet(p.design, { drawn: "Test", date: "12/24/2026", cover: COVER });
const saw = (p: ReturnType<typeof piece>, title = "Names") => sawListPDF(sawList([p]), { title, subtitle: "", date: "12/24/2026", saw: "" });

test("Part of E37: Japanese part names are said in plain words on the shop drawing and the saw cut list, and named in the answer (the letters themselves do not print yet: no font here has them)", async () => {
  const p = piece(["棚板の脚", "Ladder Ж2"], ["テーブル"]);
  const sheet = words(read(await drawing(p)));
  assert.ok(sheet.includes("[4 Japanese letters not printed] 8 x 4"), "the plate's name");
  assert.ok(sheet.includes("Ladder [1 Cyrillic letter not printed]2 8 x 4"), "the letters that do print stay");
  const list = words(read(await saw(p)));
  assert.ok(list.includes("[4 Japanese letters not printed]"), "the tube's name");
  const [line, ...rest] = notPrinted([p], { job: "Names", "drawn by": "山" });
  assert.equal(rest.length, 0);
  for (const s of ['part "棚板の脚"', 'part "Ladder Ж2"', 'part "テーブル"', 'drawn by "山"']) assert.ok(line!.includes(s), `the answer names ${s}`);
  assert.ok(!line!.includes('job "Names"'));
});

test("Part of E37: accents of Western and Central Europe, an ampersand, less than, quotes and a slash print as typed on both (a part's name cannot hold the last three; the saw list's title can)", async () => {
  const p = piece(["Étagère Ñandú", "Žebřík łącznik", "Nut & Bolt"], ["Příčka ő", "Pied à côté", "Arm & Rest"]);
  const sheet = words(read(await drawing(p))), list = words(read(await saw(p, 'Leg <1/2" & "ř" top')));
  for (const n of ["Étagère Ñandú 8 x 4", "Žebřík łącznik 8 x 4", "Nut & Bolt 8 x 4"]) assert.ok(sheet.includes(n), `the drawing prints ${n}`);
  for (const n of ["Příčka ő", "Pied à côté", "Arm & Rest"]) assert.ok(sheet.includes(n) && list.replaceAll("\n", " ").includes(n), `both print ${n}`);
  assert.ok(list.includes('Leg <1/2" & "ř" top'));
  assert.deepEqual(notPrinted([p]), []);
  assert.equal(printable("e\u0301"), "é", "an accent typed as a mark of its own");
});

test("Part of E37: a name of 200 letters prints whole, inside the page, on the drawing and the saw list (on the cut list sheet it is squeezed into its column)", async () => {
  const long = "W".repeat(200), p = piece([long, "Shelf"], ["M".repeat(200)], "Q".repeat(200));
  const sheets = read(await drawing(p)), list = read(await saw(p, "T".repeat(200)));
  const count = (pages: Page[], c: string) => pages.flatMap((q) => q.runs).reduce((n, r) => n + r.text.split(c).length - 1, 0);
  // Its plate sheet has it under the plate and in the notes, and no other plate is on that sheet.
  const own = sheets.filter((q) => count([q], "W") >= 400);
  assert.equal(own.length, 1);
  assert.ok(!words(own).includes("Shelf"));
  for (const q of sheets) assert.ok(count([q], "Q") >= 200, "the title block has the item's name whole");
  assert.ok(count(list, "T") >= 200, "the saw list's title is whole");
  assert.ok(count(list, "M") >= 200, "the tube's name is whole");
  const bold = new PDFDocument().font("Helvetica-Bold"); // the widest face used
  for (const q of [own[0]!, list[0]!]) for (const r of q.runs.filter((x) => /^[WTM]{20,}/.test(x.text))) {
    assert.ok(r.x >= 0 && r.x + bold.fontSize(r.size).widthOfString(r.text) <= q.size[0]!, `a line of ${r.text.length} letters runs off the page`);
  }
});

test("a text Helvetica holds is drawn in Helvetica alone, as before", async () => {
  const pdf = Buffer.from(await saw(piece(["Top"], ["Leg à côté"]))).toString("latin1");
  assert.ok(!pdf.includes("Barlow"));
  assert.ok(Buffer.from(await saw(piece(["Top"], ["Příčka"]))).toString("latin1").includes("Barlow"));
});

test("Part of E37: a letter the font would swap for another is said in its place: a no-break hyphen, a soft hyphen, a narrow space; a true hyphen prints", async () => {
  const p = piece(["Tab\u2011A", "Nut\u00adB", "Arm\u202fC", "Leg\u2010D"], ["Rail\u2011E"]);
  const sheet = words(read(await drawing(p))), list = words(read(await saw(p)));
  for (const s of ["Tab[1 letter not printed]A 8 x 4", "Nut[1 letter not printed]B 8 x 4", "Arm[1 letter not printed]C 8 x 4", "Leg\u2010D 8 x 4"]) assert.ok(sheet.includes(s), s);
  assert.ok(list.replaceAll("\n", " ").includes("Rail[1 letter not printed]E"));
  const line = notPrinted([p]).join();
  for (const s of ["Tab\u2011A", "Nut\u00adB", "Arm\u202fC", "Rail\u2011E"]) assert.ok(line.includes(`part "${s}"`), s);
  assert.ok(!line.includes("Leg"));
});

test("the same design gives the same papers, byte for byte, whatever the clock says, and another design another id", async () => {
  const p = piece(["Shelf"], ["Leg"]), q = piece(["Shelf", "Cleat"], ["Leg", "Post"]);
  const all = async (x: typeof p) => [await drawing(x), await saw(x), await approvalSet(x.design, { drawn: "Test", date: "12/24/2026", cover: COVER })].map((b) => Buffer.from(b).toString("latin1"));
  const one = await all(p);
  await new Promise((ok) => setTimeout(ok, 1100)); // a PDF's date is to the second
  const two = await all(p), other = await all(q);
  const id = (s: string) => /\/ID \[(.*?)\]/s.exec(s)![1];
  one.forEach((s, i) => {
    assert.ok(s === two[i], `paper ${i + 1} differs`);
    assert.match(s, /\(D:20261224120000Z\)/, "its date is the one printed on it");
    assert.notEqual(id(s), id(other[i]!));
  });
});
