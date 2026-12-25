// The saw cut list as the shop's letter-size PDF, laid out as
// gfd-design-agent's examples/scripts/shop-drawings/saw_cutlist.py draws it
// today: logo, SAW CUT LIST in brand blue #15B0DE (never orange, R30), the
// saw / date / cut-by box, a table per member with check boxes, then the
// stock to pull with the stick plan. Check boxes and squares are drawn, not
// typed, so no extra font is needed.
import path from "node:path";
import type PDFDocument from "pdfkit";
import { v } from "@gerarden-cad/core";
import { sawSolidWords, stickText, stockHeading, type SawList } from "./lists.ts";
import { PaperDocument } from "./paper.ts";
import type { SawHead } from "./sawhtml.ts";

const LOGO = path.resolve(import.meta.dirname, "../assets/gerarden_logo.png");
const IN = 72;
const W = 8.5 * IN, H = 11 * IN, L = 0.6 * IN, R = W - 0.6 * IN, TOP = 1.55 * IN, BOTTOM = H - 0.75 * IN;
const BLUE = "#15B0DE", INK = "#111111", TINT = "#E8F7FC", GRID = "#9a9a9a", GREY = "#666666";
const PAD = 3;

type Doc = InstanceType<typeof PDFDocument>;
type Cell = { text: string; font: string; size: number; align: "center" | "left"; color?: string; check?: boolean };

function header(doc: Doc, h: SawHead, page: number): void {
  doc.save();
  const lh = 0.95 * IN, lw = lh * 989 / 1600;
  doc.image(LOGO, L, 0.35 * IN, { fit: [lw, lh] });
  const x = L + lw + 0.2 * IN;
  doc.fillColor(BLUE).font("Helvetica-Bold").fontSize(10).text("SAW CUT LIST", x, 0.62 * IN, { baseline: "alphabetic", lineBreak: false });
  doc.fillColor(INK).font("Helvetica-Bold").fontSize(15);
  const bx = R - 1.75 * IN, by = 0.45 * IN, room = bx - x; // CAD: page layout, points
  // A title too long for its line runs on in small print, so every letter of it is there; the subtitle goes under it.
  const long = doc.widthOfString(h.title) > room; // CAD: page layout, points
  if (long) doc.fontSize(6.5).text(h.title, x, 0.68 * IN, { width: room - 6 }); // CAD: page layout, points
  else doc.text(h.title, x, 0.86 * IN, { baseline: "alphabetic", lineBreak: false });
  doc.fillColor("#444444").font("Helvetica").fontSize(9).text(h.subtitle, x, (long ? 1.32 : 1.06) * IN, { baseline: "alphabetic", lineBreak: false }); // CAD: page layout, points
  doc.lineWidth(0.8).strokeColor(INK).rect(bx, by, 1.75 * IN, 0.85 * IN).stroke();
  ([["SAW", h.saw ?? ""], ["DATE", h.date], ["CUT BY / DONE", ""]] as const).forEach(([k, v], i) => {
    const yy = 0.36 * IN + (i + 1) * 0.28 * IN;
    doc.fillColor(GREY).font("Helvetica").fontSize(7.5).text(k, bx + 0.08 * IN, yy, { baseline: "alphabetic", lineBreak: false });
    doc.fillColor(INK).font("Helvetica-Bold").fontSize(9.5).text(v, bx + 0.62 * IN, yy, { baseline: "alphabetic", lineBreak: false });
    if (i < 2) doc.lineWidth(0.5).strokeColor("#bbbbbb").moveTo(bx, yy + 0.09 * IN).lineTo(bx + 1.75 * IN, yy + 0.09 * IN).stroke();
  });
  doc.lineWidth(3).strokeColor(BLUE).moveTo(L, 1.42 * IN).lineTo(R, 1.42 * IN).stroke();
  // Footer
  doc.lineWidth(0.8).strokeColor(INK).moveTo(L, H - 0.58 * IN).lineTo(R, H - 0.58 * IN).stroke();
  const fy = H - 0.4 * IN;
  doc.font("Helvetica-Bold").fontSize(8).fillColor(INK).text("GERARDEN ", L, fy, { baseline: "alphabetic", lineBreak: false });
  const gw = doc.widthOfString("GERARDEN ");
  doc.fillColor(BLUE).text("FABRICATION & DESIGN", L + gw, fy, { baseline: "alphabetic", lineBreak: false });
  doc.font("Helvetica").fillColor(GREY);
  const between = 240, tw = doc.widthOfString(h.title); // CAD: page layout, points
  // The header has a long title whole; the foot of the page has its start.
  if (tw > between) doc.text(h.title, (W - between) / 2 + 6, fy - 6, { width: between - 12, height: 8, ellipsis: true }); // CAD: page layout, points
  else doc.text(h.title, W / 2 - tw / 2, fy, { baseline: "alphabetic", lineBreak: false });
  const pg = `Page ${page}`;
  doc.text(pg, R - doc.widthOfString(pg), fy, { baseline: "alphabetic", lineBreak: false });
  doc.restore();
}

/** Height a cell's text needs inside its column. */
function cellHeight(doc: Doc, c: Cell, w: number): number {
  if (c.check) return 13;
  doc.font(c.font).fontSize(c.size);
  return doc.heightOfString(c.text, { width: w - 2 * PAD, lineGap: 0 });
}

interface Table { draw: (y: number, from?: number, to?: number) => number; height: number; hh: number; hs: number[] }

function rows(doc: Doc, widths: number[], head: string[], body: Cell[][]): Table {
  const hh = 8.5 + 2 * PAD + 2;
  const hs = body.map((r) => Math.max(...r.map((c, i) => cellHeight(doc, c, widths[i]!))) + 2 * PAD + 1);
  const height = hh + hs.reduce((n, x) => n + x, 0);
  // Rows from..to (all by default) under the column header: a table taller than a page is drawn a page at a time.
  const draw = (y0: number, from = 0, to = body.length) => {
    const total = widths.reduce((n, x) => n + x, 0);
    doc.save();
    doc.rect(L, y0, total, hh).fill(INK);
    let x = L;
    head.forEach((t, i) => {
      doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(8.5);
      if (t === "CHECK") drawCheck(doc, x + widths[i]! / 2, y0 + hh / 2);
      else doc.text(t, x + PAD, y0 + PAD + 1, { width: widths[i]! - 2 * PAD, align: "center", lineBreak: false });
      x += widths[i]!;
    });
    doc.lineWidth(1.5).strokeColor(BLUE).moveTo(L, y0 + hh).lineTo(L + total, y0 + hh).stroke();
    let y = y0 + hh;
    body.slice(from, to).forEach((r, j) => {
      const k = from + j, rh = hs[k]!;
      if (k % 2 === 1) doc.rect(L, y, total, rh).fill(TINT);
      let cx = L;
      r.forEach((c, i) => {
        const w = widths[i]!;
        if (c.check) {
          doc.lineWidth(0.8).strokeColor(INK).rect(cx + w / 2 - 4.5, y + rh / 2 - 4.5, 9, 9).stroke();
        } else {
          doc.fillColor(c.color ?? INK).font(c.font).fontSize(c.size);
          const th = doc.heightOfString(c.text, { width: w - 2 * PAD });
          doc.text(c.text, cx + PAD, y + (rh - th) / 2, { width: w - 2 * PAD, align: c.align });
        }
        doc.lineWidth(0.4).strokeColor(GRID).rect(cx, y, w, rh).stroke();
        cx += w;
      });
      y += rh;
    });
    doc.lineWidth(0.8).strokeColor(INK).rect(L, y0, total, y - y0).stroke();
    doc.restore();
    return y;
  };
  return { draw, height, hh, hs };
}

/** A text in pieces that each stand on one page: a row of names longer than a page goes on in the next one (step 2.44c). first: the room for the first of them. */
function pieces(doc: Doc, text: string, font: string, size: number, width: number, most: number, first: number): string[] {
  const fits = (s: string) => doc.font(font).fontSize(size).heightOfString(s, { width: width - 2 * PAD }) <= (out.length ? most : first);
  const out: string[] = [];
  while (!fits(text)) {
    let lo = 1, hi = text.length; // the most letters that fit, by halves
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (fits(text.slice(0, mid))) lo = mid; else hi = mid; }
    // Between two names, else between two words, where that fills at least half of the room.
    const cut = [text.lastIndexOf(", ", lo - 1) + 1, text.lastIndexOf(" ", lo)].find((at) => at > Math.max(NEXT.length, lo / 2)) ?? lo; // CAD: half of the room
    out.push(text.slice(0, cut));
    text = NEXT + text.slice(cut).trimStart();
  }
  return [...out, text];
}
const NEXT = "(continued) ";

function drawCheck(doc: Doc, cx: number, cy: number): void {
  doc.save().lineWidth(1.2).strokeColor("#ffffff").moveTo(cx - 3.5, cy).lineTo(cx - 1, cy + 3).lineTo(cx + 4, cy - 3.5).stroke().restore();
}

function heading(doc: Doc, y: number, big: string, small: string): number {
  doc.save().rect(L, y + 3, 8, 8).fill(BLUE).restore();
  doc.fillColor(INK).font("Helvetica-Bold").fontSize(11.5).text(big, L + 14, y + 1, { continued: true, lineBreak: false })
    .fillColor(GREY).font("Helvetica").fontSize(9).text(`  ${small}`, { lineBreak: false });
  return y + 17;
}

/** The saw cut list PDF. Resolves to the file's bytes. */
export function sawListPDF(s: SawList, h: SawHead): Promise<Uint8Array> {
  const doc = new PaperDocument({ size: "LETTER", margin: 0, autoFirstPage: false, date: h.date, info: { Title: `${h.title} - Saw Cut List`, Author: "Gerarden Fabrication", Creator: "Ivaldi CAD" } });
  const parts: Buffer[] = [];
  doc.on("data", (b: Buffer) => parts.push(b));
  const done = new Promise<Uint8Array>((ok) => doc.on("end", () => ok(new Uint8Array(Buffer.concat(parts)))));
  let page = 0, y = 0, placed = false;
  const newPage = () => { doc.addPage(); header(doc, h, ++page); y = TOP; };
  const fit = (need: number) => { if (y + need > BOTTOM) newPage(); };
  /**
   * A table under its heading. One that fits on a page is never split: it goes
   * whole to the next page if it does not fit here. One taller than a page is
   * split row by row, its heading (marked continued) and column header
   * repeated on each page, never drawn past the footer (QA 2026-12-09, H5).
   * after: room the table needs below its last row.
   */
  const place = (t: Table, gap: number, head: (cont: boolean) => number, after = 0) => {
    // Under the intro alone a table starts at once, split if it has to be: page 1 is never the intro and nothing else.
    const under = page === 1 && !placed && y + 17 + gap + t.height + after > BOTTOM; // CAD: page layout, points
    placed = true;
    if (!under && 17 + gap + t.height + after <= BOTTOM - TOP) { fit(17 + gap + t.height + after); y = head(false); y = t.draw(y); return; }
    let i = 0;
    while (i < t.hs.length) {
      if (y + gap + 17 + t.hh + t.hs[i]! > BOTTOM) newPage();
      y = head(i > 0);
      let j = i, h = t.hh;
      while (j < t.hs.length && y + h + t.hs[j]! <= BOTTOM) h += t.hs[j++]!;
      if (j === i) j = i + 1; // a row taller than a page: pieces() and PER_ROW keep them shorter, so this does not happen
      y = t.draw(y, i, j);
      i = j;
      if (i < t.hs.length) newPage();
    }
  };
  newPage();
  const solid = sawSolidWords(s);
  doc.fillColor(INK).font("Helvetica").fontSize(9).text("All lengths in inches. ", L, y, { continued: true, width: R - L })
    .font("Helvetica-Bold").text("45/45 lengths are long point to long point.", { continued: true })
    .font("Helvetica").text(" 16 ga tube unless noted. Check off each line as it is cut. Laser parts, wood and mesh are not on this sheet" + (solid.length ? ", but for modelled parts." : "."));
  y = doc.y;
  for (const t of solid) {
    const font = () => doc.fillColor(INK).font("Helvetica-Bold").fontSize(9); // CAD: text size, points; a new page's header leaves its own
    fit(font().heightOfString(t, { width: R - L }));
    font().text(t, L, y, { width: R - L });
    y = doc.y;
  }
  y += 4;

  const cw = [0.35, 0.5, 0.9, 0.65, 4.9].map((x) => x * IN);
  // What a row may take of a page, and of what the intro leaves on this one, under the heading and the column heads.
  const most = BOTTOM - TOP - 60, left = BOTTOM - y - 48; // CAD: page layout, points
  for (const [i, m] of s.members.entries()) {
    // The box to check, the count, the length and the cut stand once, beside the first of the names.
    const body: Cell[][] = m.rows.flatMap((r, j) => pieces(doc, `${r.where}  [${r.tags}]`, "Helvetica", 9.5, cw[4]!, most, i || j || left < 100 ? most : left).map((where, k): Cell[] => [ // CAD: text size, and room for the heading, points
      { text: "", font: "Helvetica", size: 9, align: "center", check: k === 0 },
      { text: k ? "" : String(r.qty), font: "Helvetica-Bold", size: 11, align: "center" },
      { text: k ? "" : r.lengthText, font: "Helvetica-Bold", size: 11, align: "center" },
      { text: k ? "" : r.cut, font: "Helvetica-Bold", size: 11, align: "center" },
      { text: where, font: "Helvetica", size: 9.5, align: "left" },
    ]));
    const t = rows(doc, cw, ["CHECK", "QTY", "LENGTH", "CUT", "WHERE IT GOES"], body);
    place(t, 6, (cont) => heading(doc, y + 6, m.member.toUpperCase(), cont ? `${m.pcs} pcs, continued` : `${m.pcs} pcs`));
  }

  const sw = [1.4, 0.65, 5.25].map((x) => x * IN);
  // At most 12 sticks to a row, so no row outgrows a page; a member with more runs on in rows marked continued.
  const PER_ROW = 12;
  const body: Cell[][] = s.members.flatMap((m) => Array.from({ length: Math.max(1, Math.ceil(m.sticks.length / PER_ROW)) }, (_, k): Cell[] => [
    { text: k > 0 ? `${m.member}, continued` : m.stick === v("STICK_LENGTH") ? m.member : `${m.member}\n${m.stickLabel}`, font: "Helvetica", size: 9.5, align: "left" },
    { text: k > 0 ? "" : String(m.sticks.length), font: "Helvetica", size: 9.5, align: "center" },
    { text: m.sticks.slice(k * PER_ROW, (k + 1) * PER_ROW).map((x, i) => `#${k * PER_ROW + i + 1}: ${stickText(x, m.stick)}`).join("\n"), font: "Helvetica", size: 9, align: "left" },
  ]));
  const t = rows(doc, sw, ["MEMBER", "STICKS", "STICK PLAN (cuts per stick, then drop)"], body);
  place(t, 8, (cont) => heading(doc, y + 8, "STOCK TO PULL", `${stockHeading()}${cont ? ", continued" : ""}`), 20);
  if (y + 20 > BOTTOM) newPage();
  doc.fillColor(INK).font("Helvetica-Bold").fontSize(9).text(`Total: ${s.total} pieces.`, L, y + 5, { continued: true })
    .font("Helvetica").text(" Use drops from stock on hand first if they are long enough.");
  doc.end();
  return done;
}
