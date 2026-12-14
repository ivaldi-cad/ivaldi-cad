// The small "Ivaldi CAD by Ergane Group" mark (brand direction B, DECISIONS
// 2026-12-08: "B Instrument", shown inside only; "by Ergane Group", Dave 9 Dec 2026). It goes in the title block's
// empty top-left cell, left of PROJECT and TITLE and above APPROVED, on the
// shop's own drawing sets only: never on the customer approval set, which a
// customer sees. The drawing is docs/brand/ivaldi-cad-icon.svg: the letter I
// drawn as a dimension, inside a sheet's corner marks.
import type PDFDocument from "pdfkit";
import { PAGE_H } from "./sheet.ts";

type Doc = InstanceType<typeof PDFDocument>;

/** The icon's paths on a 100 x 100 square, as in docs/brand/ivaldi-cad-icon.svg. */
export const MARK_ICON = {
  corners: "M8 26V8h18M74 8h18v18M92 74v18H74M26 92H8V74",
  extensions: "M33 23H67M33 77H67",
  dimension: "M50 36V64",
  arrows: "M50 24.5L41 39H59Z M50 75.5L41 61H59Z",
};
export const BRAND = { graphite: "#1F2933", blue: "#15B0DE", deepBlue: "#0B7FA3", pencil: "#5F6B78" };

/** Where the mark sits: the bottom left of the cell (x 622 to 810.7, y 81.3 to 207.3), PDF points from the bottom left. */
export const MARK_AT = { x: 630, y: 88, icon: 26 };

/** Draws the mark on the current page. Text is Helvetica, as the rest of the sheet. */
export function drawMark(doc: Doc): void {
  const { x, y, icon } = MARK_AT;
  const top = PAGE_H - y - icon;
  doc.save();
  doc.save().translate(x, top).scale(icon / 100);
  doc.path(MARK_ICON.corners).lineWidth(4.5).lineCap("square").strokeColor(BRAND.graphite).stroke();
  doc.path(MARK_ICON.extensions).lineWidth(3).lineCap("butt").strokeColor(BRAND.graphite).stroke();
  doc.path(MARK_ICON.dimension).lineWidth(5).strokeColor(BRAND.blue).stroke();
  doc.path(MARK_ICON.arrows).fillColor(BRAND.blue).fill();
  doc.restore();
  const tx = x + icon + 7;
  const opts = { baseline: "alphabetic", lineBreak: false } as const;
  doc.font("Helvetica-Bold").fontSize(13).fillColor(BRAND.graphite);
  const w = doc.widthOfString("IVALDI", { characterSpacing: 1 });
  doc.text("IVALDI", tx, PAGE_H - (y + 12), { ...opts, characterSpacing: 1 });
  doc.lineWidth(0.8).strokeColor(BRAND.blue).moveTo(tx + w + 4, PAGE_H - (y + 22)).lineTo(tx + w + 4, PAGE_H - (y + 11)).stroke();
  doc.font("Courier-Bold").fontSize(10).fillColor(BRAND.deepBlue).text("CAD", tx + w + 8, PAGE_H - (y + 12), opts);
  doc.font("Helvetica").fontSize(7).fillColor(BRAND.pencil).text("by Ergane Group", tx, PAGE_H - (y + 2), opts);
  doc.restore();
}
