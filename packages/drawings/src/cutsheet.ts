// Sheet 4 of the shop drawing set: the cut list as real tables (HANDOFF 3a),
// laid out as sheet 4 of "Codey Gerarden - Bed King 80x85 v1 r2 - Shop
// Drawing". There the tables are two pictures, not text, so every position and
// size here was measured off those pictures and turned into PDF points (origin
// bottom left; pdfkit draws from the top, so y flips). Steel, laser, straps
// and slide plates sit in the left column; wood, drawer boxes and hardware in
// the right column, above the title block (R64). The frame and title block are drawSheet's: call it first.
import type PDFDocument from "pdfkit";
import { cutList, stock, type CutList, type Part } from "@gerarden-cad/core";
import { ruler } from "./dims.ts";
import { wrapText } from "./notes.ts";
import { FRAME, PAGE_H, TITLE_BLOCK } from "./sheet.ts";

type Doc = InstanceType<typeof PDFDocument>;

const Y = (y: number) => PAGE_H - y;

// Text heights from the Fusion sheet (cap heights measured, over Helvetica's
// 0.718 cap ratio): section titles 8.5 pt bold, column heads 6.8 pt bold,
// rows 7.5 pt.
export const CUT_TEXT = { title: 8.5, head: 6.8, body: 7.5 };

// Vertical rhythm, points: title baseline to the table's top line, header row,
// body row, the baseline above a row's bottom line, and table bottom to the
// next title's baseline.
const TITLE_DROP = 6.6, HEAD_H = 12.9, ROW_H = 13.23, BASE_UP = 4.0, NEXT_TITLE = 12.4;
const INK = "#111111", HEAD_FILL = "#EAEEF7", RULE = "#9C9C9C";
/** Least space between the end of one column's longest text and the next column. */
const COL_GAP = 6;

/** A cell squeezed to less than this of its natural width takes more lines instead, this far apart, points (step 2.44c). */
const LEAST = 0.45, LINE_H = 9; // CAD: text on the sheet
/** The last column is left this much, points, or what its longest text takes, where the columns before it leave it no room. */
const LAST_ROOM = 90; // CAD: text on the sheet

/** The two columns, PDF points. The Fusion picture starts the left tables at
 * x 43.1, 1.5 pt over the frame line; ours start inside the frame. */
export const CUT_COLUMNS = {
  left: { x0: FRAME.x0 + 5.4, x1: 615.5, top: 713.0 },
  right: { x0: 651.4, x1: 1170.0, top: 711.4, floor: TITLE_BLOCK.y1 + 6 },
};

interface Table { title: string; head: string[]; at: number[]; rows: string[][] }

/** 2x2 -> 2×2 and 4 x 5/16 -> 4 × 5/16, as the shop's sheet prints them. */
export const times = (s: string) => s.replace(/(\d)( ?)x( ?)(?=\d)/g, "$1$2×$3");

export interface CutSheetOptions {
  /** How many of the piece are built (the design's qty). */
  build: number;
  /** The piece, in capitals for the titles: "BED". */
  per: string;
}

/** The tables of sheet 4, as text, in the order they are drawn. */
export function cutSheetTables(parts: Part[], o: CutSheetOptions): { left: Table[]; right: Table[]; cut: CutList } {
  const cut = cutList(parts);
  const byId = new Map(parts.map((p) => [p.id, p]));
  const gaugeOf = (ids: string[]) => {
    const s = stock(byId.get(ids[0]!)!.stock);
    return s.kind === "tube" ? s.gauge : undefined;
  };
  // The tube gauge most of the steel is: named once in the title; any other
  // gauge is named on its own line.
  const count = new Map<string, number>();
  for (const l of cut.steel) { const g = gaugeOf(l.ids); if (g) count.set(g, (count.get(g) ?? 0) + l.qty); }
  const main = [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const ga = (g: string) => g.replace("ga", " ga");
  const member = (m: string, ids: string[]) => { const g = gaugeOf(ids); return times(g && g !== main ? `${m} ${ga(g)}` : m); };
  const steelHead = ["Qty", "Member", "Length", "Cut", "Where"], steelAt = [4.0, 29.5, 103.0, 150.8, 191.0];
  const per = `, PER ${o.per}`;
  const left: Table[] = [
    {
      title: `STEEL${per}  (build ${o.build}; ${main ? `${ga(main)} tube; ` : ""}long-point lengths)`,
      head: steelHead, at: steelAt,
      rows: cut.steel.map((l) => [String(l.qty), member(l.member, l.ids), l.lengthText, l.cut, times(l.where)]),
    },
    {
      title: `LASER${per}`, head: ["Qty", "Material", "Size", "Use"], at: [4.0, 29.5, 103.0, 176.1],
      rows: cut.laser.map((l) => [String(l.qty), times(l.material), times(l.sizeText), times(l.where)]),
    },
    {
      title: `STRAPS${per}`, head: steelHead, at: steelAt,
      rows: cut.straps.map((l) => [String(l.qty), times(l.member), l.lengthText, l.cut, times(l.where)]),
    },
    {
      // R64: the slide plate lengths, each saw cut from its own Blum mount blank (R16).
      title: `SLIDE PLATES${per}  (one to a Blum mount blank)`, head: steelHead, at: steelAt,
      rows: cut.slidePlates.map((l) => [String(l.qty), times(l.member), l.lengthText, l.cut, times(l.where)]),
    },
  ];
  const right: Table[] = [
    {
      title: `WOOD${per}`, head: ["Qty", "Part", "Size", "Notes"], at: [4.0, 29.0, 163.3, 279.2],
      rows: cut.wood.map((l) => [String(l.qty), times(l.part), times(l.sizeText), times(l.where)]),
    },
    {
      // R64: the drawer boxes as Brandon orders them, "(x1) 34.34w x 12d x 5h" (KNOWN-DIFFERENCES, Brandon 2 Dec).
      title: `DRAWER BOXES${per}  (W x D x H)`, head: ["Box", "Where"], at: [4.0, 246.8],
      rows: cut.drawerBoxes.map((l) => [l.line, times(l.where)]),
    },
    {
      title: `HARDWARE${per}`, head: ["Qty", "Item", "Where"], at: [4.0, 36.0, 246.8],
      rows: cut.hardware.map((l) => [String(l.qty), times(l.item), times(l.where)]),
    },
  ];
  const some = (t: Table[]) => t.filter((x) => x.rows.length > 0);
  return { left: some(left), right: some(right), cut };
}

/** Text with its baseline at PDF point (x, y), squeezed sideways to maxW if
 * it is longer, keeping its height (as sheet.ts does). */
function put(doc: Doc, s: string, x: number, y: number, maxW: number): void {
  const w = doc.widthOfString(s);
  // pdfkit 0.21 supports horizontalScaling (the PDF Tz operator); @types/pdfkit does not list it yet.
  const opts: PDFKit.Mixins.TextOptions & { horizontalScaling: number } = { baseline: "alphabetic", lineBreak: false, horizontalScaling: w > maxW ? 100 * maxW / w : 100 };
  doc.text(s, x, Y(y), opts);
}

/** Text x of each column: the Fusion place, moved right only where the column before it holds something too long to clear
 * it, and never so far that the last one has no room: then the widest columns are held to one width, and wrap. */
function columnsX(doc: Doc, t: Table, x0: number, x1: number): number[] {
  doc.font("Helvetica-Bold").fontSize(CUT_TEXT.head);
  const heads = t.head.map((h) => doc.widthOfString(h));
  doc.font("Helvetica").fontSize(CUT_TEXT.body);
  const wide = heads.map((w, i) => t.rows.reduce((m, r) => Math.max(m, doc.widthOfString(r[i]!)), w));
  const place = (most: number) => {
    const xs: number[] = [];
    t.at.forEach((a, i) => xs.push(i ? Math.max(x0 + a, xs[i - 1]! + Math.min(wide[i - 1]!, most) + COL_GAP) : x0 + a));
    return xs;
  };
  const far = (squeeze: number) => x1 - 3 - Math.max(heads.at(-1)!, Math.min(squeeze * wide.at(-1)!, LAST_ROOM)); // CAD: a column's place on the sheet, points
  let xs = place(Infinity);
  if (xs.at(-1)! > far(LEAST)) for (let most = x1 - x0; xs.at(-1)! > far(1); most--) xs = place(most);
  return xs;
}

/** Where a table's columns start, the room each has, every cell in the lines it takes, and how many lines over one stand above each row's bottom. */
function lay(doc: Doc, t: Table, x0: number, x1: number) {
  const xs = columnsX(doc, t, x0, x1), room = (i: number) => (i + 1 < xs.length ? xs[i + 1]! - COL_GAP : x1 - 3) - xs[i]!;
  doc.font("Helvetica").fontSize(CUT_TEXT.body);
  // A column before the last has less room than its text only where it is held back, and wraps; the last one is squeezed first.
  const cells = t.rows.map((r) => r.map((c, i) => ((i + 1 < r.length ? 1 : LEAST) * doc.widthOfString(c) > room(i) + 0.01 ? wrapText(doc, c, room(i)) : [c]))); // CAD: rounding, points
  let n = 0;
  const over = cells.map((r) => (n += Math.max(...r.map((c) => c.length)) - 1));
  return { xs, room, cells, /** How far under the head the bottom of row k is, counted from 1. */ down: (k: number) => k * ROW_H + (over[k - 1] ?? 0) * LINE_H };
}

/** One titled table with its title baseline at y; returns the table's bottom. */
function drawTable(doc: Doc, t: Table, x0: number, x1: number, y: number): number {
  const { xs, room, cells, down } = lay(doc, t, x0, x1);
  doc.fillColor(INK).font("Helvetica-Bold").fontSize(CUT_TEXT.title);
  put(doc, t.title, x0, y, x1 - x0);
  const top = y - TITLE_DROP, hb = top - HEAD_H;
  const bottom = hb - down(t.rows.length);
  // Body rules first, so the dark header box sits on top of them.
  doc.lineWidth(0.4).strokeColor(RULE);
  for (let k = 1; k <= t.rows.length; k++) doc.moveTo(x0, Y(hb - down(k))).lineTo(x1, Y(hb - down(k))).stroke();
  doc.moveTo(x0, Y(hb)).lineTo(x0, Y(bottom)).stroke();
  doc.moveTo(x1, Y(hb)).lineTo(x1, Y(bottom)).stroke();
  doc.rect(x0, Y(top), x1 - x0, HEAD_H).fill(HEAD_FILL);
  doc.lineWidth(0.8).strokeColor(INK).rect(x0, Y(top), x1 - x0, HEAD_H).stroke();
  doc.fillColor(INK).font("Helvetica-Bold").fontSize(CUT_TEXT.head);
  t.head.forEach((h, i) => put(doc, h, xs[i]!, hb + BASE_UP, room(i)));
  doc.font("Helvetica").fontSize(CUT_TEXT.body);
  cells.forEach((r, k) => r.forEach((c, i) => c.forEach((s, j) => put(doc, s, xs[i]!, hb - down(k) - ROW_H - j * LINE_H + BASE_UP, room(i)))));
  return bottom;
}

/**
 * A column's tables over as many sheets as they take; a table that runs on keeps its title and its column heads. A row goes
 * to the next sheet whole; only one longer than a sheet is split, its names going on in a row that says so and counts nothing.
 */
function flow(tables: Table[], { x0, x1, top }: { x0: number; x1: number; top: number }, floor: number): Table[][] {
  const high = top - floor;
  const pages: Table[][] = [[]];
  let room = high;
  for (let t of tables) for (;;) {
    const page = pages.at(-1)!, gap = page.length ? NEXT_TITLE : 0;
    const { cells, down } = lay(ruler, t, x0, x1), free = room - gap - TITLE_DROP - HEAD_H;
    if (down(t.rows.length) <= free) { page.push(t); room = free - down(t.rows.length); break; }
    const n = t.rows.findIndex((_, k) => down(k + 1) > free);
    if (!n && !page.length) {
      const m = 1 + Math.floor((free - ROW_H) / LINE_H), part = (from: number, to?: number) => cells[0]!.map((c) => c.slice(from, to).join(" "));
      t = { ...t, rows: [part(0, m), part(m).map((c) => c && `(continued) ${c}`), ...t.rows.slice(1)] };
      continue;
    }
    if (n > 0) {
      page.push({ ...t, rows: t.rows.slice(0, n) });
      t = { ...t, title: t.title.replace(/(, continued)?$/, ", continued"), rows: t.rows.slice(n) };
    }
    pages.push([]);
    room = high;
  }
  return pages;
}

/** The tables of each sheet the cut list takes: one, unless a column is longer than its sheet. */
export function cutSheetPages(parts: Part[], o: CutSheetOptions): { left: Table[]; right: Table[] }[] {
  const { left, right } = cutSheetTables(parts, o);
  const l = flow(left, CUT_COLUMNS.left, FRAME.y0 + 6), r = flow(right, CUT_COLUMNS.right, CUT_COLUMNS.right.floor);
  return Array.from({ length: Math.max(l.length, r.length) }, (_, i) => ({ left: l[i] ?? [], right: r[i] ?? [] }));
}

/**
 * Draws the cut list tables of sheet 4 on the current page, or with `sheet` those of the sheets after it (cutSheetPages
 * counts them, and hands them over if they are made already); a list that goes on says so. It does not draw the frame or title block: call drawSheet(doc, fields) for those.
 */
export function drawCutSheet(doc: Doc, parts: Part[], o: CutSheetOptions, sheet = 0, pages = cutSheetPages(parts, o)): void {
  doc.save().lineCap("butt");
  for (const k of ["left", "right"] as const) {
    const c = CUT_COLUMNS[k];
    let y = c.top;
    for (const t of pages[sheet]![k]) y = drawTable(doc, t, c.x0, c.x1, y) - NEXT_TITLE;
  }
  if (sheet + 1 < pages.length) {
    doc.fillColor(INK).font("Helvetica-Bold").fontSize(CUT_TEXT.title);
    put(doc, "More of the cut list on the next sheet.", CUT_COLUMNS.right.x0, CUT_COLUMNS.right.top + NEXT_TITLE, Infinity);
  }
  doc.restore();
}
