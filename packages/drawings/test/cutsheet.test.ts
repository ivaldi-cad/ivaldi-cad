import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import PDFDocument from "pdfkit";
import { buildDesign, fraction } from "@gerarden-cad/core";
import { drawSheet, drawCutSheet, cutSheetPages, cutSheetTables, CUT_TEXT, PAGE_W, PAGE_H, TITLE_BLOCK } from "@gerarden-cad/drawings";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const KING = path.join(ROOT, "fixtures/beds/king.design.json");

type Run = { text: string; x: number; y: number; size: number };
type Page = { size: [number, number]; runs: Run[] };
function runs(file: string, ...pages: number[]): Page[] {
  const r = spawnSync("python", [path.join(ROOT, "tools/pdf_runs.py"), file, ...pages.map(String)], { encoding: "utf8", maxBuffer: 2 ** 26 });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout) as Page[];
}

// Sheet 4 of the Fusion set holds its tables as two pictures (JPEG), not text,
// so pdf_runs.py cannot read them. These rows are typed off those pictures, as
// printed; y is each line's baseline measured off the picture, PDF points.
// The first test proves the page still has no table text, so a new golden
// with real text would show up here.
type GTable = { title: string; y: number; head: string[]; headY: number; rows: string[][]; rowY: number };
const GOLDEN: { left: GTable[]; right: GTable[] } = {
  left: [
    {
      title: "STEEL, PER BED  (build 1; 16 ga tube; long-point lengths)", y: 713.0,
      head: ["Qty", "Member", "Length", "Cut", "Where"], headY: 697.6, rowY: 684.1,
      rows: [
        ["2", "2×2 tube", "44", "45/90", "Headboard post (45 at the top, square at the floor)"],
        ["2", "2×2 tube", "24", "45/90", "Footboard post (45 at the top, square at the floor)"],
        ["2", "2×2 tube", "80", "45/45", "Top rail, headboard + footboard (long point)"],
        ["2", "2×2 tube", "80-5/8", "90/90", "Side rail L + R (7ga std side rail plate welded on both ends)"],
        ["2", "2×2 tube", "76", "90/90", "Bottom rail, headboard + footboard (between the posts)"],
        ["1", "2×1 tube", "80-5/8", "90/90", "Center spine, laid flat (2\" wide), 7ga std spine plate welded on both ends"],
        ["16", "1×1 tube", "28", "90/90", "Headboard picket"],
        ["16", "1×1 tube", "8", "90/90", "Footboard picket"],
        ["2", "1×1×1/8 angle", "80-5/8", "90/90", "Slat ledger, inside each side rail"],
      ],
    },
    {
      title: "LASER, PER BED", y: 562.1,
      head: ["Qty", "Material", "Size", "Use"], headY: 546.2, rowY: 533.0,
      rows: [
        ["4", "7 ga", "2 × 4-1/2", "STD side rail plate (shop file), 4 × 5/16 holes"],
        ["2", "7 ga", "4-1/2 × 1", "STD center spine plate (shop file), 2 × 5/16 holes"],
      ],
    },
  ],
  right: [
    {
      title: "WOOD, PER BED", y: 711.4,
      head: ["Qty", "Part", "Size", "Notes"], headY: 695.9, rowY: 682.6,
      rows: [["15", "Pine furring strip slat", "3 × 1 × 75-3/4", "raw, loose on the ledgers"]],
    },
    {
      title: "HARDWARE, PER BED", y: 666.2,
      head: ["Qty", "Item", "Where"], headY: 651.0, rowY: 637.7,
      rows: [
        ["20", "1/4-20 × 3/4 bolt + lock washer", "16 rail plates to posts + 4 spine plates to bottom rails"],
        ["4", "Leg plug, 2×2", "posts"],
      ],
    },
  ],
};

// Where ours prints something else, pinned exactly so a change either way
// fails. Each waits on Dave's dated OK in goldens/KNOWN-DIFFERENCES.md.
// - The wood part is named from the stock catalogue ("Pine furring strip 3x1");
//   the Fusion sheet calls it a slat.
const DIFFERENT: Record<string, string> = { "Pine furring strip slat": "Pine furring strip 3×1" };

/** A length that is not a whole sixteenth carries the model decimal in
 * brackets (HANDOFF section 3, case-goods-common section 8); the Fusion sheet
 * prints the fraction only. */
function sameCell(golden: string, ours: string): boolean {
  if (ours === (DIFFERENT[golden] ?? golden)) return true;
  const m = /^(\S+) \[(-?\d+(?:\.\d+)?)\]$/.exec(ours);
  return !!m && m[1] === golden && fraction(Number(m[2])) === golden && !Number.isInteger(Number(m[2]) * 16);
}

const king = () => buildDesign(JSON.parse(fs.readFileSync(KING, "utf8")));

async function kingSheet4(): Promise<string> {
  const b = king();
  const doc = new PDFDocument({ size: [PAGE_W, PAGE_H], margin: 0 });
  const parts: Buffer[] = [];
  doc.on("data", (x: Buffer) => parts.push(x));
  const done = new Promise<void>((ok) => doc.on("end", ok));
  drawSheet(doc, { project: "Gerarden Fabrication", title: "Codey Gerarden - Airbnb Bed King v1", drawn: "David Williams", date: "11/17/2026", scale: "", weight: "185.1 lb", sheet: 4, sheets: 4 });
  drawCutSheet(doc, b.parts, { build: b.design.qty, per: "BED" });
  doc.end();
  await done;
  const p = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "gcad-cutsheet-")), "sheet4.pdf");
  fs.writeFileSync(p, Buffer.concat(parts));
  return p;
}

/** Runs outside the title block grouped into lines (same baseline), left to right. */
function lines(rs: Run[], col: "left" | "right"): Run[][] {
  const out: Run[][] = [];
  const inBlock = (r: Run) => r.x > TITLE_BLOCK.x0 - 4 && r.y < TITLE_BLOCK.y1;
  for (const r of rs.filter((r) => !inBlock(r) && (col === "left" ? r.x < 630 : r.x >= 630)).sort((a, b) => b.y - a.y || a.x - b.x)) {
    const l = out.find((l) => Math.abs(l[0]!.y - r.y) < 0.3);
    if (l) l.push(r); else out.push([r]);
  }
  return out;
}
const words = (l: Run[]) => l.map((r) => r.text);

test("sheet 4 for the king: every row of the Fusion cut list is on ours, same words, quantities and sizes, where Fusion has it", async () => {
  const [ours] = runs(await kingSheet4());
  assert.deepEqual(ours!.size, [1224, 792]);
  assert.ok(!ours!.runs.some((r) => r.text.includes(String.fromCharCode(0x2014))), "no em dash anywhere on the sheet");
  for (const col of ["left", "right"] as const) {
    const ls = lines(ours!.runs, col);
    let used = 0;
    for (const t of GOLDEN[col]) {
      const title = ls.find((l) => l.length === 1 && l[0]!.text === t.title);
      assert.ok(title, `ours has the title ${t.title}; ${col} column: ${JSON.stringify(ls.map(words))}`);
      assert.ok(Math.abs(title[0]!.y - t.y) <= 1, `${t.title} at y ${title[0]!.y}; Fusion ${t.y}`);
      assert.ok(Math.abs(title[0]!.size - CUT_TEXT.title) < 0.05);
      // The header and the rows are the lines right below the title, in order.
      const i = ls.indexOf(title);
      const head = ls[i + 1]!, body = ls.slice(i + 2, i + 2 + t.rows.length);
      assert.deepEqual(words(head), t.head);
      assert.ok(Math.abs(head[0]!.y - t.headY) <= 1, `${t.title} header at y ${head[0]!.y}; Fusion ${t.headY}`);
      assert.ok(head.every((r) => Math.abs(r.size - CUT_TEXT.head) < 0.05));
      assert.ok(Math.abs(body[0]![0]!.y - t.rowY) <= 1, `${t.title} first row at y ${body[0]![0]!.y}; Fusion ${t.rowY}`);
      assert.equal(body.length, t.rows.length, `${t.title}: ${t.rows.length} rows`);
      for (const g of t.rows) {
        const hit = body.find((l) => l.length === g.length && l.every((r, k) => sameCell(g[k]!, r.text)));
        assert.ok(hit, `${t.title}: ours has ${JSON.stringify(g)}; ours: ${JSON.stringify(body.map(words))}`);
        assert.ok(hit.every((r) => Math.abs(r.size - CUT_TEXT.body) < 0.05));
      }
      // Rows sit on the Fusion pitch, 13.2 pt.
      body.slice(1).forEach((l, k) => assert.ok(Math.abs(body[k]![0]!.y - l[0]!.y - 13.23) < 0.1));
      // Ours lists nothing Fusion does not: the line after the table is the next title or nothing.
      const after = ls[i + 2 + t.rows.length];
      assert.ok(!after || GOLDEN[col].some((x) => x.title === after[0]!.text), `nothing extra after ${t.title}: ${after && JSON.stringify(words(after))}`);
      used += 2 + t.rows.length;
    }
    assert.equal(ls.length, used, `${col} column has only the Fusion tables`);
  }
});

test("king steel rows: ours runs 45/45, then 45/90, then 90/90 (R64); the Fusion sheet put the 45/90 posts first", () => {
  const b = king();
  const { left } = cutSheetTables(b.parts, { build: 1, per: "BED" });
  assert.deepEqual(left[0]!.rows.map((r) => `${r[2]} ${r[3]}`), [
    "80 45/45", "44 45/90", "24 45/90", "80-5/8 [80.6414] 90/90", "76 90/90", "80-5/8 [80.6414] 90/90", "28 90/90", "8 90/90", "80-5/8 [80.6414] 90/90",
  ]);
  assert.deepEqual(GOLDEN.left[0]!.rows.map((r) => r[3]), ["45/90", "45/90", "45/45", "90/90", "90/90", "90/90", "90/90", "90/90", "90/90"]);
});

test("the queen builds two: the steel title says so, and its rows are the queen's", () => {
  const b = buildDesign(JSON.parse(fs.readFileSync(path.join(ROOT, "fixtures/beds/queen.design.json"), "utf8")));
  const { left } = cutSheetTables(b.parts, { build: b.design.qty, per: "BED" });
  assert.equal(left[0]!.title, "STEEL, PER BED  (build 2; 16 ga tube; long-point lengths)");
  assert.ok(left[0]!.rows.some((r) => r.join("|") === "2|2×2 tube|62-1/2|45/45|Top rail, headboard + footboard (long point)"));
  assert.ok(left[0]!.rows.some((r) => r.join("|") === "12|1×1 tube|28|90/90|Headboard picket"));
});

test("a cut list too long for one sheet continues on the next, every row once and in order under its title and heads", () => {
  const b = king(), o = { build: 1, per: "BED" };
  const many = Array.from({ length: 12 }, (_, k) => b.parts.map((p) => ({ ...p, id: `${p.id}#${k}`, where: `${p.where} ${k}` }))).flat();
  const pages = cutSheetPages(many, o), all = cutSheetTables(many, o);
  assert.ok(pages.length > 2, `${pages.length} sheets`);
  for (const k of ["left", "right"] as const) {
    const parts = pages.flatMap((p) => p[k]);
    for (const t of all[k]) {
      const own = parts.filter((q) => q.title.replace(", continued", "") === t.title);
      assert.deepEqual(own.map((q) => q.title), own.map((_, i) => (i ? `${t.title}, continued` : t.title)));
      assert.deepEqual(own.flatMap((q) => q.rows), t.rows);
      for (const q of own) { assert.ok(q.rows.length > 0); assert.deepEqual(q.head, t.head); }
    }
  }
  const doc = new PDFDocument({ size: [PAGE_W, PAGE_H], margin: 0 });
  pages.forEach((_, i) => drawCutSheet(doc, many, o, i));
  assert.equal(cutSheetPages(b.parts, o).length, 1);
});

test("a drawer console's sheet 4 has the R64 slide plate and drawer box tables: plates after the straps, boxes as Brandon orders them before the hardware", () => {
  const b = buildDesign({ schema: "gerarden-cad/design@1", customer: "House", job: "Sample", item: "Coffee bar", version: "v1", qty: 1, template: "case.console@1",
    params: { W: 45, D: 17, H: 36, finish: "black-matte", panel_wood: "walnut 3/4", bays: [{ w: 35, drawers: { faces: [6.5, 9.5, 13] } }], side_panels: "wood", back: "open" }, overrides: [] });
  const t = cutSheetTables(b.parts, { build: 1, per: "CONSOLE" });
  assert.deepEqual(t.left.map((x) => x.title.split(",")[0]), ["STEEL", "LASER", "STRAPS", "SLIDE PLATES"]);
  assert.deepEqual(t.right.map((x) => x.title.split(",")[0]), ["WOOD", "DRAWER BOXES", "HARDWARE"]);
  assert.deepEqual(t.left[3]!.rows, [["6", "1/8 × 1-5/8 slide plate", "12-1/2", "90/90", "Slide plate, cut from the 12in Blum mount blank (R16)"]]);
  assert.deepEqual(t.right[1]!.rows.map((r) => r[0]), ["(x1) 34.34w x 12d x 5h", "(x1) 34.34w x 12d x 8h", "(x1) 34.34w x 12d x 11.5h"]);
  assert.ok(!t.right[2]!.rows.some((r) => /Drawer box/.test(r.join(" "))));
});
