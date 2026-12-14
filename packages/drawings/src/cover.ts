// Sheet 1 of the shop drawing set, the cover: the sheet and title block with
// one large shaded picture of the piece above it, placed exactly where the
// shop's Fusion cover has it ("Codey Gerarden - Bed King 80x85 v1 r2 - Shop
// Drawing", page 1: an image 2402 x 1601 px drawn at 13201 x 8801 from 3119,
// 3719 under a 0.06 scale, PDF points from the bottom left). The picture comes
// in as PNG bytes (render.ts makes it), so placing it needs no browser.
import type PDFDocument from "pdfkit";
import { templateKind } from "@gerarden-cad/core";
import { drawSheet, PAGE_H, type TitleFields } from "./sheet.ts";

type Doc = InstanceType<typeof PDFDocument>;

/** Where the cover picture sits, PDF points from the bottom left. */
export const COVER_IMAGE = { x: 187.14, y: 223.14, w: 792.06, h: 528.06 };
/** Where Client D's console r7 cover has its picture (1649 x 940 px): centred, its bottom where the bed covers' is. */
export const CONSOLE_COVER_IMAGE = { x: 161.94, y: 223.14, w: 900.06, h: 513.24 };

export const coverImage = (template: string) => (templateKind(template) === "case" ? CONSOLE_COVER_IMAGE : COVER_IMAGE);

/** Draws the cover on the current page of doc: the sheet, then the picture (at the bed covers' place unless told). */
export function drawCover(doc: Doc, png: Uint8Array, fields: TitleFields, at = COVER_IMAGE): void {
  drawSheet(doc, fields);
  const { x, y, w, h } = at;
  doc.image(Buffer.from(png), x, PAGE_H - y - h, { width: w, height: h });
}
