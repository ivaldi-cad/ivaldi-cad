// The notes block, bottom left of the view sheets, where the shop's Fusion
// drawings put theirs (a picture of text there, 568.9 x 159.5 pt at 43.1, 43.1;
// measured from "Codey Gerarden - Bed King 80x85 v1 r2 - Shop Drawing").
// Ours is real text: a bold NOTES heading and one bullet per note, wrapped to
// the block. Notes that do not fit are refused in plain words, never clipped.
import type PDFDocument from "pdfkit";
import { Refusal } from "@gerarden-cad/core";
import { PAGE_H } from "./sheet.ts";

type Doc = InstanceType<typeof PDFDocument>;

export const NOTES_BOX = { x0: 43.14, y0: 43.14, x1: 612.0, y1: 202.62 };
/** Heading and body sizes, and the line pitch, read off Fusion's notes picture (0.2412 pt per pixel). */
export const NOTES_TEXT = { head: 9, body: 8.4, pitch: 13.75 };

const PAD = 4, BULLET = 9;

interface NoteLine { text: string; bullet: boolean }

/** The lines as they will be drawn (bullets wrapped to the block), or an error if they do not fit. */
export function layoutNotes(doc: Doc, notes: string[]): NoteLine[] {
  const out = wrapNotes(doc, notes);
  const room = notesRoom();
  if (out.length > room) throw new Refusal(`The notes take ${out.length} lines; the notes block holds ${room}. Shorten them or move some to another sheet.`);
  return out;
}

/** How many lines the notes block holds under its heading. */
export const notesRoom = (high = NOTES_BOX.y1 - NOTES_BOX.y0) => Math.floor((high - PAD - NOTES_TEXT.pitch) / NOTES_TEXT.pitch);

/**
 * Notes for two sheets where the first sheet's may run long (a console with
 * many doors and drawers): its last notes move to the second sheet, after that
 * sheet's first line, until the first fits. The first line of each (the piece
 * and its size) stays.
 */
export function spillNotes(doc: Doc, a: string[], b: string[]): [string[], string[]] {
  const x = [...a], y = [...b];
  while (x.length > 1 && wrapNotes(doc, x).length > notesRoom()) y.splice(1, 0, x.pop()!);
  return [x, y];
}

function wrapNotes(doc: Doc, notes: string[]): NoteLine[] {
  const width = NOTES_BOX.x1 - NOTES_BOX.x0 - 2 * PAD - BULLET;
  doc.font("Helvetica").fontSize(NOTES_TEXT.body);
  const out: NoteLine[] = [];
  for (const n of notes) {
    let line = "";
    let first = true;
    // A word longer than a line (a name of 200 letters) runs on in the next one.
    const cut = (w: string): string[] => {
      if (doc.widthOfString(w) <= width) return [w];
      const cs = [...w];
      let k = cs.length - 1;
      while (k > 1 && doc.widthOfString(cs.slice(0, k).join("")) > width) k--;
      return [cs.slice(0, k).join(""), ...cut(cs.slice(k).join(""))];
    };
    for (const word of n.split(/\s+/).filter(Boolean).flatMap(cut)) {
      const next = line ? `${line} ${word}` : word;
      if (line && doc.widthOfString(next) > width) { out.push({ text: line, bullet: first }); first = false; line = word; }
      else line = next;
    }
    if (line) out.push({ text: line, bullet: first });
  }
  return out;
}

/** The notes of sheet number `sheet` in pages: what its own block holds, then what a whole sheet each of `more` points high holds. */
export function notePages(doc: Doc, notes: string[], sheet: number, more: number): NoteLine[][] {
  const lines = wrapNotes(doc, notes), room = notesRoom();
  if (lines.length <= room) return [lines];
  const pages = [[...lines.splice(0, room - 1), { text: "More notes on the next sheet.", bullet: true }]];
  const each = notesRoom(more) - 1;
  while (lines.length) pages.push([{ text: `The notes of sheet ${sheet}, continued.`, bullet: true }, ...lines.splice(0, each)]);
  return pages;
}

export const drawNotes = (doc: Doc, notes: string[]): void => drawNoteLines(doc, layoutNotes(doc, notes));

/** Lines of notes under their heading, from the top of the notes block or from `top` on a sheet of notes alone. */
export function drawNoteLines(doc: Doc, lines: NoteLine[], top = NOTES_BOX.y1): void {
  const x = NOTES_BOX.x0 + PAD;
  let y = top - PAD - 0.716 * NOTES_TEXT.head;
  const put = (s: string, at: number) => doc.text(s, at, PAGE_H - y, { baseline: "alphabetic", lineBreak: false });
  doc.save().fillColor("#000000").font("Helvetica-Bold").fontSize(NOTES_TEXT.head);
  put("NOTES", x);
  doc.font("Helvetica").fontSize(NOTES_TEXT.body);
  for (const l of lines) {
    y -= NOTES_TEXT.pitch;
    if (l.bullet) doc.circle(x + 2.5, PAGE_H - y - 2.6, 1.3).fill();
    put(l.text, x + BULLET);
  }
  doc.restore();
}
