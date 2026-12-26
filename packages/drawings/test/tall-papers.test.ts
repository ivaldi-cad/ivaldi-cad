// Step 2.44c: a piece too tall for 1:48 goes on to 1:64, as far as a 2 in tube is still two lines on paper; past that it is refused in words
// that name it and its height. A row of the cut list that names many parts takes the lines it needs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import { promisify } from "node:util";
import PDFDocument from "pdfkit";
import { buildDesign, SCHEMA, type Design, type Part } from "@gerarden-cad/core";
import { initKernel, solids } from "@gerarden-cad/brep";
import { CUT_COLUMNS, CUT_TEXT, cutSheetPages, cutSheetTables, drawCutSheet, FRAME, PAGE_H, PAGE_W, ptPerInch, SCALES, TITLE_BLOCK, viewSheets, WEIGHT, wrapText, type CutSheetOptions } from "../src/index.ts";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tall-papers-"));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
await initKernel();

const piece = (item: string, template: string, params: object): Design => ({ schema: SCHEMA, customer: "House", job: "Tall", item, version: "v1", qty: 1, template, params, overrides: [] }) as unknown as Design;
const black = { finish: "black-matte" };
const sheetsOf = (d: Design) => {
  const { design, parts, notes } = buildDesign(d), built = solids(parts);
  try { return viewSheets(design, parts, notes, built, "Shop drawing sets").sheets; } finally { for (const b of built) b.shape.delete(); }
};

// Each is as tall as a 24 ft stick lets it be. view-sizes.test.ts holds every number on the sheets of such pieces clear of the lines.
for (const d of [
  piece("console", "case.console@1", { W: 48, D: 24, H: 289, back: "open", bays: [{ w: 38 }] }),
  piece("picket bed", "bed.picket@1", { ...black, size: "king", head_h: 288, foot_h: 288 }),
  piece("platform bed", "bed.platform@1", { ...black, size: "king", head_h: 288, foot_h: 288 }),
  piece("sofa table", "table.leg@1", { ...black, kind: "sofa", L: 60, D: 20, H: 289 }),
]) test(`a ${d.item} as tall as a stick is drawn at 1:64`, () => {
  const scales = sheetsOf(d).map((s) => s.scale);
  assert.ok(scales.includes("1:64"), scales.join(", "));
});

test("at the smallest scale the two sides of a 2 in tube are still two lines", () => {
  assert.deepEqual(SCALES.slice(-2), [48, 64]);
  assert.ok(2 * ptPerInch(SCALES.at(-1)!) > WEIGHT.object);
});

// ---- the cut list

interface Run { text: string; x: number; y: number; size: number }
const plain = new PDFDocument({ autoFirstPage: false }).font("Helvetica").fontSize(CUT_TEXT.body);
/** The cut list's sheets, read back by a separate library. */
async function read(parts: Part[], o: CutSheetOptions): Promise<Run[][]> {
  const doc = new PDFDocument({ size: [PAGE_W, PAGE_H], margin: 0, autoFirstPage: false }), file = path.join(fs.mkdtempSync(path.join(dir, "p-")), "cut.pdf");
  const done = new Promise((ok) => doc.pipe(fs.createWriteStream(file)).on("finish", ok));
  cutSheetPages(parts, o).forEach((_, i, pages) => { doc.addPage(); drawCutSheet(doc, parts, o, i, pages); });
  doc.end();
  await done;
  return (JSON.parse(execFileSync("python", [path.resolve(import.meta.dirname, "../../../tools/pdf_runs.py"), file], { encoding: "utf8", maxBuffer: 2 ** 27 })) as { runs: Run[] }[]).map((p) => p.runs);
}
/** n uprights alike, each with a name of its own, and one part of another length after them. */
const rack = (n: number, name = (i: number) => `Rack upright ${i + 1} of the back row`): Part[] => {
  const p = buildDesign(piece("console", "case.console@1", { W: 48, D: 24, H: 36, back: "open", bays: [{ w: 38 }] })).parts.find((x) => x.shape === "linear")! as Part & { length: number };
  return [...Array.from({ length: n }, (_, i) => ({ ...p, id: `u${i}`, role: `drawn.u${i}`, name: name(i), where: name(i) })), { ...p, id: "last", length: p.length - 1, name: "Last", where: "Last" }];
};
const o = { build: 1, per: "PIECE" };

for (const n of [40, 150, 600]) test(`${n} uprights alike: every name is on the cut list at its natural width, inside its column and clear of the next row`, async () => {
  const parts = rack(n), pages = await read(parts, o), { x0, x1, top } = CUT_COLUMNS.left;
  const { left: [table] } = cutSheetTables(parts, o);
  assert.deepEqual(table!.rows.map((r) => r[0]), [String(n), "1"], "one row for them all");
  const text: string[] = [];
  for (const [i, runs] of pages.entries()) {
    const own = runs.filter((r) => r.x < x1 && Math.abs(r.size - CUT_TEXT.body) < 0.05).sort((a, b) => b.y - a.y || a.x - b.x);
    for (const r of own) {
      assert.ok(r.x >= x0 && r.x + plain.widthOfString(r.text) <= x1, `sheet ${i + 1}: "${r.text}" is inside its column unsqueezed`);
      assert.ok(r.y > FRAME.y0 + 6 && r.y < top, `sheet ${i + 1}: "${r.text}" at ${r.y} is inside the frame`);
    }
    const where = own.filter((r) => r.x > x0 + 185);
    where.slice(1).forEach((r, k) => assert.ok(where[k]!.y - r.y > CUT_TEXT.body, `sheet ${i + 1}: "${r.text}" is clear of the line over it`));
    text.push(...where.map((r) => r.text));
  }
  const all = text.join(" ").replaceAll("(continued) ", "");
  assert.equal(all, table!.rows.map((r) => r.at(-1)).join(" "));
  assert.equal(pages.length > 1, n > 150);
  // The quantity stands once, whatever sheets its names take.
  assert.equal(pages.flat().filter((r) => r.text === String(n)).length, 1);
});

test("a name of 400 letters with no space in it runs on in the next line", async () => {
  const parts = rack(2, () => "W".repeat(400)), pages = await read(parts, o);
  for (const r of pages[0]!.filter((q) => /^W/.test(q.text))) assert.ok(r.x + plain.widthOfString(r.text) <= CUT_COLUMNS.left.x1);
  assert.equal(pages[0]!.map((r) => (/^WW/.test(r.text) ? r.text.replace(/[^W]/g, "") : "")).join("").length, 800, "both of them, whole");
});

test("the right column's rows do the same, above the title block", async () => {
  const p = buildDesign(piece("console", "case.console@1", { W: 48, D: 24, H: 36, back: "open", bays: [{ w: 38 }] })).parts.find((x) => x.shape === "panel")!;
  const parts = Array.from({ length: 300 }, (_, i) => ({ ...p, id: `b${i}`, role: `drawn.b${i}`, where: `Shelf number ${i + 1} from the head` }));
  assert.equal(cutSheetTables(parts, o).right[0]!.rows.length, 1, "one row for them all");
  const pages = await read(parts, o), names = pages.flatMap((runs) => runs.filter((r) => /Shelf|number|from|head/.test(r.text)));
  assert.ok(pages.length > 1);
  const said = names.map((r) => r.text).join(" ").replaceAll("(continued) ", "");
  assert.deepEqual(said.match(/Shelf number \d+ from the head/g), parts.map((_, i) => `Shelf number ${i + 1} from the head`), "every name once, in order");
  assert.equal(pages.flat().filter((r) => r.text === "300").length, 1, "the count stands once");
  for (const r of names) assert.ok(r.y > TITLE_BLOCK.y1 && r.x + plain.widthOfString(r.text) <= CUT_COLUMNS.right.x1, `"${r.text}" at ${r.x}, ${r.y}`);
});

/** Bought parts with these names and places: the hardware table, in the right column. */
const bought = (...lines: [name: string, where: string][]): Part[] => {
  const p = buildDesign(piece("console", "case.console@1", { W: 36, D: 24, H: 36, back: "open", bays: [{ w: 26, door: { hinge: "L" } }] })).parts.find((x) => x.shape === "item" && cutSheetTables([x], o).right.some((t) => t.title.startsWith("HARDWARE")))!;
  return lines.map(([name, where], i) => ({ ...p, id: `i${i}`, role: `drawn.i${i}`, name, where }) as Part);
};
for (const [what, name, where] of [
  ["a file name of 125 letters", `${"A".repeat(120)}.step, weight not known`, "Drawer slide"],
  ["the same with no place", "A".repeat(150), ""],
  ["words, and many places", "Soft close slide with a very long name ".repeat(12).trim(), "Drawer on the left hand side, ".repeat(40).trim()],
] as const) test(`${what} in the Item column wraps there: no column leaves the table and none runs into the next`, async () => {
  const pages = await read(bought([name, where], ["Screw", "Top"]), o), { x0, x1 } = CUT_COLUMNS.right;
  const [head] = pages, at = (t: string) => head!.find((r) => r.text === t)!.x, columns = [at("Qty"), at("Item"), at("Where"), x1 + 6];
  assert.ok(columns[2]! + plain.widthOfString("Where") <= x1, `Where starts at ${columns[2]}`);
  const said = ["", "", ""];
  for (const r of pages.flat().filter((q) => Math.abs(q.size - CUT_TEXT.body) < 0.05 && q.x >= x0)) {
    const c = columns.findLastIndex((x) => r.x >= x - 0.01);
    assert.ok(Math.abs(r.x - columns[c]!) < 0.01 && r.x + plain.widthOfString(r.text) <= columns[c + 1]! - 5.9, `"${r.text}" at ${r.x} is inside its column`);
    said[c] += r.text;
  }
  const close = (s: string) => s.replace(/\s/g, "");
  assert.deepEqual(said.slice(1).map(close), [`${name}Screw`, `${where}Top`].map(close));
});

test("a line narrower than one letter takes one letter at a time, and ends", () => {
  assert.deepEqual([wrapText(plain, "Wide", 1), wrapText(plain, "Wide", -5), wrapText(plain, "", -5)], [[..."Wide"], [..."Wide"], []]);
});

test("one word of 8,000 letters, and 2,000 names, are on the cut list whole, in seconds", async () => {
  for (const parts of [rack(1, () => "Z".repeat(8000)), rack(2000)]) {
    const from = performance.now(), pages = await read(parts, o), took = performance.now() - from;
    const all = pages.flat().filter((r) => Math.abs(r.size - CUT_TEXT.body) < 0.05 && r.x > CUT_COLUMNS.left.x0 + 185).map((r) => r.text).join(" ");
    if (parts.length === 2) assert.equal(all.match(/Z/g)!.length, 8000);
    else assert.equal(all.replaceAll("(continued) ", "").match(/Rack upright \d+/g)!.length, 2000);
    assert.ok(took < 20000, `${(took / 1000).toFixed(1)} s`);
  }
});

// ---- what is past 1:64 all the same

test("a piece too tall for 1:64 is refused by name and height, the same by command and on the page, with no file written", { timeout: 240000 }, async () => {
  process.env.IVALDI_DATA = path.join(dir, "data");
  process.env.IVALDI_BACKUP = "off";
  // A console with a tall steel post standing on its top.
  const at = [[0, 0], [4, 0], [4, 4], [0, 4]], sketch = { kind: "sketch", name: "Block end", plane: "top", at: [20, 10, 36], points: Object.fromEntries(at.map((p, i) => [`p${i + 1}`, p])), items: Object.fromEntries(at.map((_, i) => [`l${i + 1}`, { line: [`p${i + 1}`, `p${(i + 1) % 4 + 1}`] }])), locks: Object.fromEntries(at.map((_, i) => [`k${i + 1}`, { fixed: `p${i + 1}` }])) };
  const design = { ...piece("Mast Console", "case.console@1", { W: 48, D: 24, H: 36, back: "open", bays: [{ w: 38 }] }), drawn: [sketch, { kind: "extrude", name: "Block", sketch: "Block end", distance: 464, way: "toward", material: "steel" }] };
  const saved = "designs/House/Mast Console/v1.json", file = path.join(process.env.IVALDI_DATA, saved), out = path.join(dir, "out");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(design));
  const words = "Mast Console (48 W x 24 D x 500 H overall) cannot be drawn. The front does not fit a drawing sheet at any standard scale, even 1:64. Make it smaller, or as more than one piece. No shop files were made.";
  const said = await promisify(execFile)(process.execPath, [path.resolve(import.meta.dirname, "../../cli/src/ivaldi.ts"), "shop", file, "--drawn", "Test", "--out", out, "--why", "tall"]).then(() => "made", (e: { stderr: string }) => e.stderr.trim());
  assert.equal(said, words);
  assert.equal(fs.existsSync(out), false);
  // Beside a piece that is fine, whichever is first: nothing for either.
  const fine = path.join(dir, "fine.json");
  fs.writeFileSync(fine, JSON.stringify(piece("Fine Console", "case.console@1", { W: 48, D: 24, H: 36, back: "open", bays: [{ w: 38 }] })));
  await Promise.all([[fine, file], [file, fine]].map(async (two) => {
    const both = await promisify(execFile)(process.execPath, [path.resolve(import.meta.dirname, "../../../tools/shop-files.ts"), ...two, "--drawn", "Test", "--out", out, "--why", "two"]).then(() => "made", (e: { stderr: string }) => e.stderr.trim());
    assert.equal(both, words);
  }));
  assert.equal(fs.existsSync(out), false);

  const { designs, start } = await import("../../server/src/server.ts"), server = await start(0);
  try {
    const a = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/shop`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ saved, print: designs().find((d) => d.saved === saved)!.print, by: "Test", why: "tall" }) });
    assert.deepEqual([a.status, ((await a.json()) as { refusal: string }).refusal], [400, words]);
    assert.equal(fs.existsSync(path.join(process.env.IVALDI_DATA, "shop")), false);
  } finally { server.close(); }
});
