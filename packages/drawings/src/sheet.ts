// The drawing sheet: ASME B (17 x 11) landscape with the border, centring
// marks and title block of the shop's current Fusion drawings, copied point
// for point from "Codey Gerarden - Bed King 80x85 v1 r2 - Shop Drawing" (PDF
// points, origin bottom left as there; pdfkit draws from the top, so y flips).
// Fields as Dave decided (DECISIONS 2026-12-08, Q4): PROJECT, TITLE, DRAWN
// name and date, SIZE B, SCALE and WEIGHT filled; CODE, DWG NO, REV, CHECKED
// and APPROVED left blank.
import type PDFDocument from "pdfkit";

type Doc = InstanceType<typeof PDFDocument>;

export const PAGE_W = 1224, PAGE_H = 792;
/** Inside of the border, PDF points from the bottom left. */
export const FRAME = { x0: 44.6, y0: 27.3, x1: 1179.3, y1: 764.6 };
/** The title block, bottom right, PDF points from the bottom left. */
export const TITLE_BLOCK = { x0: 622.0, y0: 27.3, x1: 1179.3, y1: 207.3 };

export interface TitleFields {
  project: string;
  title: string;
  drawn: string;
  date: string;
  scale: string;
  weight: string;
  sheet: number;
  sheets: number;
}

const Y = (y: number) => PAGE_H - y;
const LINE = 1.02;

function seg(doc: Doc, x0: number, y0: number, x1: number, y1: number, w = LINE): void {
  doc.lineWidth(w).moveTo(x0, Y(y0)).lineTo(x1, Y(y1)).stroke();
}

/** Text with its baseline at PDF point (x, y). Too long for maxW, it keeps its
 * height and is squeezed sideways, as Fusion does (its title is at 89%). */
function label(doc: Doc, s: string, x: number, y: number, size: number, maxW = Infinity): void {
  const w = doc.fontSize(size).widthOfString(s);
  const squeeze = w > maxW ? 100 * maxW / w : 100;
  // pdfkit 0.21 supports horizontalScaling (the PDF Tz operator); @types/pdfkit does not list it yet.
  const opts: PDFKit.Mixins.TextOptions & { horizontalScaling: number } = { baseline: "alphabetic", lineBreak: false, horizontalScaling: squeeze };
  doc.text(s, x, Y(y), opts);
}

// Text heights of the Fusion drawing, read from its PDF: field names and the
// drawn line 10 pt, the short values 12 pt, project and title 24 pt.
export const TEXT = { field: 10.06, value: 12.07, big: 24.14 };

export function drawSheet(doc: Doc, f: TitleFields): void {
  doc.save().strokeColor("#000000").fillColor("#000000").font("Helvetica").lineCap("butt");
  const { x0, y0, x1, y1 } = FRAME;
  seg(doc, x0, y0, x1, y0); seg(doc, x1, y0, x1, y1); seg(doc, x1, y1, x0, y1); seg(doc, x0, y1, x0, y0);
  // Centring marks: a short line out from the middle of each side, with an arrow head.
  const my = (y0 + y1) / 2, mx = (x0 + x1) / 2;
  for (const [ax, out] of [[x0, -1], [x1, 1]] as const) {
    seg(doc, ax, my, ax + out * 18, my);
    seg(doc, ax + out * 10.8, my + 6.3, ax + out * 10.8, my - 6.3);
    seg(doc, ax + out * 10.8, my + 6.3, ax, my); seg(doc, ax, my, ax + out * 10.8, my - 6.3);
  }
  for (const [ay, out] of [[y0, -1], [y1, 1]] as const) {
    seg(doc, mx, ay, mx, ay + out * 18);
    seg(doc, mx - 6.3, ay + out * 10.8, mx + 6.3, ay + out * 10.8);
    seg(doc, mx - 6.3, ay + out * 10.8, mx, ay); seg(doc, mx, ay, mx + 6.3, ay + out * 10.8);
  }
  // Title block lines.
  const t = TITLE_BLOCK;
  seg(doc, t.x0, t.y0, t.x1, t.y0); seg(doc, t.x1, t.y0, t.x1, t.y1); seg(doc, t.x1, t.y1, t.x0, t.y1); seg(doc, t.x0, t.y1, t.x0, t.y0);
  seg(doc, t.x0, 45.3, t.x1, 45.3);
  seg(doc, t.x0, 63.3, 810.7, 63.3);
  seg(doc, t.x0, 81.3, t.x1, 81.3);
  seg(doc, 810.7, 162.7, t.x1, 162.7);
  seg(doc, 810.7, t.y0, 810.7, t.y1);
  seg(doc, 909.3, t.y0, 909.3, 45.3); seg(doc, 1053.3, t.y0, 1053.3, 45.3);
  seg(doc, 837.3, 45.3, 837.3, 81.3); seg(doc, 927.3, 45.3, 927.3, 81.3); seg(doc, 1143.3, 45.3, 1143.3, 81.3);
  // Field names.
  for (const [s, x, y] of [["PROJECT", 814.3, 196.5], ["TITLE", 814.3, 151.9], ["DRAWN", 625.6, 32.7], ["CHECKED", 625.6, 50.7],
    ["APPROVED", 625.6, 68.7], ["SCALE", 814.9, 32.7], ["WEIGHT", 912.9, 32.7], ["SHEET", 1056.9, 32.7], ["SIZE", 812.8, 70.5],
    ["CODE", 867.8, 70.5], ["DWG NO", 930.9, 70.5], ["REV", 1150.9, 70.5]] as const) label(doc, s, x, y, TEXT.field);
  // Values.
  const wide = t.x1 - 814.3 - 2;
  label(doc, f.project, 814.3, 169.9, TEXT.big, wide);
  label(doc, f.title, 814.3, 127.4, TEXT.big, wide);
  label(doc, f.drawn, 686.0, 32.7, TEXT.field, 756.7 - 686.0 - 3);
  label(doc, f.date, 756.7, 32.7, TEXT.field, 810.7 - 756.7 - 2);
  label(doc, "B", 820.0, 51.5, TEXT.value);
  label(doc, f.scale, 853.9, 32.0, TEXT.value, 909.3 - 853.9 - 3);
  label(doc, f.weight, 960.0, 32.0, TEXT.value, 1053.3 - 960.0 - 3);
  label(doc, `${f.sheet}/${f.sheets}`, 1096.5, 32.0, TEXT.value);
  doc.restore();
}
