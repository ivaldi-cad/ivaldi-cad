// Dimensions drawn the way the shop's Fusion drawings draw them, measured from
// "Codey Gerarden - Bed King 80x85 v1 r2 - Shop Drawing": 0.72 pt lines, filled
// arrows 8.64 long and 2.88 wide, extension lines starting 5.04 off the part and
// running 5.04 past the dimension line, text 12.07 pt upright in a break of the
// line, fractions stacked to the nearest 1/16. A dimension too short for its
// arrows and text puts the arrows outside, pointing in.
import type PDFDocument from "pdfkit";
import { toSixteenths } from "@gerarden-cad/core";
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

const Y = (y: number) => PAGE_H - y;

/** 3.5294 -> { whole: "3", num: "1", den: "2" }; 80 -> { whole: "80" }. */
export function dimText(inches: number): { whole: string; num?: string; den?: string } {
  const s = toSixteenths(inches);
  const whole = Math.floor(s / 16), n = s % 16;
  if (n === 0) return { whole: String(whole) };
  let num = n, den = 16;
  while (num % 2 === 0) { num /= 2; den /= 2; }
  return { whole: whole === 0 ? "" : String(whole), num: String(num), den: String(den) };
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
   * hold the number it stands past the line's end, 1 the right or top one, -1 the left or bottom.
   */
  clear?: 1 | -1;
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

/** How far from the middle of its gap a number of this cover stands: 0, or past the arrows when the gap cannot hold it. */
const stands = (gap: number, covers: number, clear: Dim["clear"]) =>
  (clear && gap < covers + DIM.padX ? clear * (gap / 2 + 2 * DIM.arrow + DIM.padX + covers / 2) : 0);

/** The bottom and top of an upright size's number on the sheet. */
export function numberSpan(d: Dim): [number, number] {
  const h = tall(d.value), y = (d.a[1] + d.b[1]) / 2 + stands(Math.abs(d.b[1] - d.a[1]), h, d.clear);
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

/** Where a size's number stands on the sheet, its extension lines (own), and those with its dimension line and tails (lines). */
export function dimMarks(doc: Doc, d: Dim): { box: Rect; own: Line[]; lines: Line[] } {
  const h = d.axis === "h", k = h ? 0 : 1, t = text(doc, d.value);
  const mid = (d.a[k]! + d.b[k]!) / 2 + stands(Math.abs(d.b[k]! - d.a[k]!), h ? t.w : t.h, d.clear);
  const [cx, cy] = h ? [mid, d.at] : [d.at, mid];
  const own = extensions(d), lo = Math.min(d.a[k]!, d.b[k]!) - 2 * DIM.arrow, hi = Math.max(d.a[k]!, d.b[k]!) + 2 * DIM.arrow;
  return { box: [cx - t.w / 2, cy - t.h / 2, cx + t.w / 2, cy + t.h / 2], own, lines: [...own, h ? [[lo, d.at], [hi, d.at]] : [[d.at, lo], [d.at, hi]]] };
}

/** Where a callout's text stands on the sheet, and its leader. */
export function leaderMarks(doc: Doc, l: Leader): { box: Rect; lines: Line[] } {
  const x = l.to[0] + LEADER.shoulder + LEADER.gap;
  return { box: [x, l.to[1] - CAP / 2, x + doc.font("Helvetica").fontSize(DIM.size).widthOfString(l.text), l.to[1] + CAP / 2], lines: [[l.from, l.to]] };
}

/** Width and height of the dimension text, and a function drawing it centred on (cx, cy). */
function text(doc: Doc, inches: number): { w: number; h: number; draw: (cx: number, cy: number) => void } {
  const t = dimText(inches);
  doc.font("Helvetica").fontSize(DIM.size);
  const ww = t.whole ? doc.widthOfString(t.whole) : 0;
  const fw = t.num ? Math.max(doc.widthOfString(t.num), doc.widthOfString(t.den!)) : 0;
  const bar = fw * 0.85;
  const w = ww + bar;
  return {
    w,
    h: tall(inches),
    draw: (cx, cy) => {
      const x0 = cx - w / 2, base = cy - CAP / 2;
      const put = (s: string, x: number, y: number) => doc.text(s, x, Y(y), { baseline: "alphabetic", lineBreak: false });
      if (t.whole) put(t.whole, x0, base);
      if (t.num) {
        const bx = x0 + ww, mid = bx + bar / 2;
        put(t.num, mid - doc.widthOfString(t.num) / 2, base + STACK.up);
        put(t.den!, mid - doc.widthOfString(t.den!) / 2, base - STACK.down);
        seg(doc, bx, base + 4.28, bx + bar, base + 4.28);
      }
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

export function drawDim(doc: Doc, d: Dim): void {
  doc.save().strokeColor("#000000").fillColor("#000000").lineCap("butt");
  const h = d.axis === "h";
  for (const [p, q] of extensions(d)) seg(doc, ...p, ...q);
  const lo = Math.min(h ? d.a[0] : d.a[1], h ? d.b[0] : d.b[1]);
  const hi = Math.max(h ? d.a[0] : d.a[1], h ? d.b[0] : d.b[1]);
  const t = text(doc, d.value);
  const room = h ? t.w + 2 * DIM.padX : (d.clear ? t.h : CAP) + 2 * DIM.padY;
  const mid = (lo + hi) / 2;
  const P = (along: number): Pt => (h ? [along, d.at] : [d.at, along]);
  const line = (a: number, b: number) => { const [x0, y0] = P(a), [x1, y1] = P(b); seg(doc, x0, y0, x1, y1); };
  const [ux, uy] = h ? [1, 0] : [0, 1];
  if (hi - lo >= room + 2 * DIM.arrow) {
    arrow(doc, P(lo), -ux, -uy); arrow(doc, P(hi), ux, uy);
    line(lo + DIM.arrow, mid - room / 2); line(mid + room / 2, hi - DIM.arrow);
  } else {
    // Too short: arrows outside pointing in, with a tail as long as an arrow.
    arrow(doc, P(lo), ux, uy); arrow(doc, P(hi), -ux, -uy);
    line(lo - DIM.arrow, lo - 2 * DIM.arrow); line(hi + DIM.arrow, hi + 2 * DIM.arrow);
  }
  const [cx, cy] = P(mid + stands(hi - lo, h ? t.w : t.h, d.clear));
  t.draw(cx, cy);
  doc.restore();
}
