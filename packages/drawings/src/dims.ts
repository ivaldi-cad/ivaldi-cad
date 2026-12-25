// Dimensions drawn the way the shop's Fusion drawings draw them, measured from
// "Codey Gerarden - Bed King 80x85 v1 r2 - Shop Drawing": 0.72 pt lines, filled
// arrows 8.64 long and 2.88 wide, extension lines starting 5.04 off the part and
// running 5.04 past the dimension line, text 12.07 pt upright in a break of the
// line, fractions stacked to the nearest 1/16, a size that is no sixteenth with its exact size after it in brackets, as
// the cut list has it. A dimension too short for its arrows and text puts the arrows outside, pointing in.
import type PDFDocument from "pdfkit";
import { dimensionSize } from "@gerarden-cad/core";
import { PaperDocument } from "@gerarden-cad/shop";
import { PAGE_H } from "./sheet.ts";

type Doc = InstanceType<typeof PDFDocument>;
type Pt = readonly [number, number];

export const DIM = {
  line: 0.72, arrow: 8.64, half: 1.44, gap: 5.04, over: 5.04,
  /** Dimension line distance from the part, as Fusion places them. */
  off: 25.92,
  size: 12.07, padX: 3.07, padY: 3.6,
};

/** A stacked fraction's top number stands this far above the whole number's line, its bottom number this far under it. */
const STACK = { up: 5.7, down: 5.9 };

/** Between a size and its exact size in brackets, points. */
const EXACT = 4;

const Y = (y: number) => PAGE_H - y;

/** 3.5294 -> { whole: "3", num: "1", den: "2", exact: "[3.5294]" }; 0.01 -> { whole: "0.0100" }. */
export function dimText(inches: number): { whole: string; num?: string; den?: string; exact?: string } {
  const [size = "", exact] = dimensionSize(inches).split(" "), [, whole = "", num, den] = size.match(/^(?:(\d+)-)?(\d+)\/(\d+)$/) ?? [];
  return { ...(num ? { whole, num, den: den! } : { whole: size }), ...(exact ? { exact } : {}) };
}

/** A dimension between two points on the sheet (PDF points, y up). */
export interface Dim {
  a: Pt;
  b: Pt;
  /** h measures along x with a horizontal line at y = at; v measures along y with a vertical line at x = at. */
  axis: "h" | "v";
  at: number;
  /** The value in inches (the points are only where it is drawn). */
  value: number;
  /**
   * The number keeps clear of every line of its own: the break in the line fits a stacked fraction, and where the gap cannot
   * hold the number it stands past the line's end, 1 the right or top one, -1 the left or bottom. A size with its exact
   * size in brackets is too wide to share its gap, so it always keeps clear, at the right or top when none is given.
   */
  clear?: 1 | -1;
  /** The number stands past the line's end, where clear says, however long the line is. */
  past?: true;
  /** Its exact size does not fit in the line: the fraction stands alone, and the notes of the same sheet give the exact size. */
  bare?: true;
}

/** A box on the sheet, PDF points: left, bottom, right, top. */
export type Rect = readonly [number, number, number, number];
/** A line on the sheet, end to end. */
export type Line = readonly [Pt, Pt];

function arrow(doc: Doc, tip: Pt, dx: number, dy: number): void {
  // Pointing along (dx, dy), a unit axis direction.
  const bx = tip[0] - dx * DIM.arrow, by = tip[1] - dy * DIM.arrow;
  doc.lineWidth(0.25).polygon([tip[0], Y(tip[1])], [bx - dy * DIM.half, Y(by + dx * DIM.half)], [bx + dy * DIM.half, Y(by - dx * DIM.half)]).fillAndStroke();
}

function seg(doc: Doc, x0: number, y0: number, x1: number, y1: number, w = DIM.line): void {
  doc.lineWidth(w).moveTo(x0, Y(y0)).lineTo(x1, Y(y1)).stroke();
}

/** How tall a number is drawn, points: a figure's height, and its fraction's two over and under it. */
const CAP = 0.716 * DIM.size;
const tall = (inches: number) => (dimText(inches).num ? CAP + STACK.up + STACK.down : CAP);

/** Which end a number keeps clear at. */
function side(d: Dim) {
  const t = dimText(d.value);
  return d.clear ?? (t.whole.includes(".") || (!d.bare && t.exact) ? 1 : undefined);
}

/** How far from the middle of its gap a number of this cover stands: 0, or past the arrows when the gap cannot hold it. */
const stands = (gap: number, covers: number, clear: Dim["clear"], past?: true) =>
  (clear && (past || gap < covers + DIM.padX) ? clear * (gap / 2 + 2 * DIM.arrow + DIM.padX + covers / 2) : 0);

/** The bottom and top of an upright size's number on the sheet. */
export function numberSpan(d: Dim): [number, number] {
  const h = tall(d.value), y = (d.a[1] + d.b[1]) / 2 + stands(Math.abs(d.b[1] - d.a[1]), h, side(d), d.past);
  return [y - h / 2, y + h / 2];
}

/** A size's extension lines: from each point, square to the dimension line, starting off the part. */
function extensions(d: Dim): Line[] {
  const h = d.axis === "h";
  return [d.a, d.b].flatMap((p): Line[] => {
    const from = h ? p[1] : p[0], dist = d.at - from, sg = Math.sign(dist);
    if (Math.abs(dist) <= DIM.gap) return []; // the dimension line runs on the part itself
    const a = from + sg * DIM.gap, b = d.at + sg * DIM.over;
    return [h ? [[p[0], a], [p[0], b]] : [[a, p[1]], [b, p[1]]]];
  });
}

/** For measuring text; nothing is drawn on it. */
export const ruler = new PaperDocument({ autoFirstPage: false });

/** How far an upright size's text reaches left and right of its line: the number is centred on it, the exact size after that. */
export function sides(inches: number, bare?: true): [number, number] {
  const t = text(ruler, inches, bare);
  return [t.nw / 2, t.w - t.nw / 2];
}

/** Whether a size across finds room for its text between its arrows' points. */
export const fitsAcross = (d: Dim): boolean => text(ruler, d.value).w + 2 * DIM.padX <= Math.abs(d.b[0] - d.a[0]);

/** Where a size's number stands on the sheet, its extension lines (own), and those with its dimension line and tails (lines). */
export function dimMarks(doc: Doc, d: Dim): { box: Rect; own: Line[]; lines: Line[] } {
  const h = d.axis === "h", k = h ? 0 : 1, t = text(doc, d.value, d.bare), [x0, cy] = place(d, t);
  const own = extensions(d), lo = Math.min(d.a[k]!, d.b[k]!) - 2 * DIM.arrow, hi = Math.max(d.a[k]!, d.b[k]!) + 2 * DIM.arrow;
  return { box: [x0, cy - t.h / 2, x0 + t.w, cy + t.h / 2], own, lines: [...own, h ? [[lo, d.at], [hi, d.at]] : [[d.at, lo], [d.at, hi]]] };
}

/** Where a callout's text stands on the sheet, and its leader. */
export function leaderMarks(doc: Doc, l: Leader): { box: Rect; lines: Line[] } {
  const x = l.to[0] + LEADER.shoulder + LEADER.gap;
  return { box: [x, l.to[1] - CAP / 2, x + doc.font("Helvetica").fontSize(DIM.size).widthOfString(l.text), l.to[1] + CAP / 2], lines: [[l.from, l.to]] };
}

/** Width of the dimension text, of its number alone (nw), its height, and from x0, its middle at cy, the boxes of its figures and a function drawing it. */
function text(doc: Doc, inches: number, bare?: true): { w: number; nw: number; h: number; boxes: (x0: number, cy: number) => Rect[]; draw: (x0: number, cy: number) => void } {
  const { exact, ...t } = dimText(inches);
  doc.font("Helvetica").fontSize(DIM.size);
  const ww = t.whole ? doc.widthOfString(t.whole) : 0;
  const fw = t.num ? Math.max(doc.widthOfString(t.num), doc.widthOfString(t.den!)) : 0;
  const bar = fw * 0.85;
  const ew = exact && !bare ? doc.widthOfString(exact) : 0, space = ew && EXACT;
  const nw = ww + bar, w = nw + space + ew;
  return {
    w, nw,
    h: tall(inches),
    boxes: (x0, cy) => {
      const base = cy - CAP / 2, mid = x0 + ww + bar / 2;
      const box = (wide: number, x: number, y: number): Rect => [x, y, x + wide, y + CAP];
      const half = (s: string, y: number) => { const wide = doc.font("Helvetica").fontSize(DIM.size).widthOfString(s); return box(wide, mid - wide / 2, y); };
      return [...(t.whole ? [box(ww, x0, base)] : []), ...(t.num ? [half(t.num, base + STACK.up), half(t.den!, base - STACK.down)] : []), ...(ew ? [box(ew, x0 + nw + space, base)] : [])];
    },
    draw: (x0, cy) => {
      const base = cy - CAP / 2;
      const put = (s: string, x: number, y: number) => doc.text(s, x, Y(y), { baseline: "alphabetic", lineBreak: false });
      if (t.whole) put(t.whole, x0, base);
      if (t.num) {
        const bx = x0 + ww, mid = bx + bar / 2;
        put(t.num, mid - doc.widthOfString(t.num) / 2, base + STACK.up);
        put(t.den!, mid - doc.widthOfString(t.den!) / 2, base - STACK.down);
        seg(doc, bx, base + 4.28, bx + bar, base + 4.28);
      }
      if (ew) put(exact!, x0 + nw + space, base);
    },
  };
}

/**
 * A leader, as Client D's r7 sheet 3 calls out his cord hole: a thin line from a point on the part (an arrow there) up to
 * an elbow, a short shoulder to the right, and the text after it, upright, centred on the shoulder.
 */
export interface Leader { from: Pt; to: Pt; text: string }
export const LEADER = { shoulder: 8.7, gap: 3.1 };

export function drawLeader(doc: Doc, l: Leader): void {
  doc.save().strokeColor("#000000").fillColor("#000000").lineCap("butt");
  const dx = l.from[0] - l.to[0], dy = l.from[1] - l.to[1], n = Math.hypot(dx, dy);
  arrowAlong(doc, l.from, dx / n, dy / n);
  seg(doc, l.from[0], l.from[1], l.to[0], l.to[1]);
  seg(doc, l.to[0], l.to[1], l.to[0] + LEADER.shoulder, l.to[1]);
  doc.font("Helvetica").fontSize(DIM.size);
  doc.text(l.text, l.to[0] + LEADER.shoulder + LEADER.gap, Y(l.to[1] - 0.716 * DIM.size / 2), { baseline: "alphabetic", lineBreak: false });
  doc.restore();
}

/** An arrow whose tip is at tip, pointing along any unit direction. */
function arrowAlong(doc: Doc, tip: Pt, dx: number, dy: number): void {
  const bx = tip[0] - dx * DIM.arrow, by = tip[1] - dy * DIM.arrow;
  doc.lineWidth(0.25).polygon([tip[0], Y(tip[1])], [bx - dy * DIM.half, Y(by + dx * DIM.half)], [bx + dy * DIM.half, Y(by - dx * DIM.half)]).fillAndStroke();
}

/** What of a size is drawn along its line: the arrows, each its tip and the way it points, and the pieces of the line. */
function strokes(doc: Doc, d: Dim): { arrows: [Pt, number, number][]; pieces: Line[] } {
  const h = d.axis === "h", k = h ? 0 : 1, t = text(doc, d.value, d.bare);
  const lo = Math.min(d.a[k]!, d.b[k]!), hi = Math.max(d.a[k]!, d.b[k]!), mid = (lo + hi) / 2;
  const room = h ? t.w + 2 * DIM.padX : t.h + 2 * DIM.padY;
  const P = (along: number): Pt => (h ? [along, d.at] : [d.at, along]);
  const [ux, uy] = h ? [1, 0] : [0, 1];
  const tail = 2 * DIM.arrow;
  if (d.past && hi - lo > tail) return { arrows: [[P(lo), -ux, -uy], [P(hi), ux, uy]], pieces: [[P(lo + DIM.arrow), P(hi - DIM.arrow)], d.clear === -1 ? [P(lo), P(lo - tail)] : [P(hi), P(hi + tail)]] };
  if (hi - lo >= room + tail) return { arrows: [[P(lo), -ux, -uy], [P(hi), ux, uy]], pieces: [[P(lo + DIM.arrow), P(mid - room / 2)], [P(mid + room / 2), P(hi - DIM.arrow)]] };
  // Too short: arrows outside pointing in, with a tail as long as an arrow.
  return { arrows: [[P(lo), ux, uy], [P(hi), -ux, -uy]], pieces: [[P(lo - DIM.arrow), P(lo - tail)], [P(hi + DIM.arrow), P(hi + tail)]] };
}

/** Where a size's number stands: its left end and its middle level. */
function place(d: Dim, t: { w: number; nw: number; h: number }): [number, number] {
  const h = d.axis === "h", k = h ? 0 : 1;
  const mid = (d.a[k]! + d.b[k]!) / 2 + stands(Math.abs(d.b[k]! - d.a[k]!), h ? t.w : t.h, side(d), d.past);
  return h ? [mid - t.w / 2, d.at] : [d.at - t.nw / 2, mid];
}

/** All a size puts on the sheet, as it is drawn: a box round each of its figures, its extension lines, and along its line the arrows' edges and the pieces between them. */
export function dimInk(d: Dim): { boxes: Rect[]; extensions: Line[]; along: Line[] } {
  const t = text(ruler, d.value, d.bare), { arrows, pieces } = strokes(ruler, d);
  const edges = arrows.flatMap(([[x, y], dx, dy]): Line[] => {
    const bx = x - dx * DIM.arrow, by = y - dy * DIM.arrow, p: Pt = [bx - dy * DIM.half, by + dx * DIM.half], q: Pt = [bx + dy * DIM.half, by - dx * DIM.half];
    return [[[x, y], p], [p, q], [q, [x, y]]];
  });
  return { boxes: t.boxes(...place(d, t)), extensions: extensions(d), along: [...edges, ...pieces] };
}

export function drawDim(doc: Doc, d: Dim): void {
  doc.save().strokeColor("#000000").fillColor("#000000").lineCap("butt");
  const { arrows, pieces } = strokes(doc, d), t = text(doc, d.value, d.bare);
  for (const [p, q] of extensions(d)) seg(doc, ...p, ...q);
  for (const a of arrows) arrow(doc, ...a);
  for (const [p, q] of pieces) seg(doc, ...p, ...q);
  t.draw(...place(d, t));
  doc.restore();
}
