// The notes block, bottom left of the view sheets, where the shop's Fusion
// drawings put theirs (a picture of text there, 568.9 x 159.5 pt at 43.1, 43.1;
// measured from "Codey Gerarden - Bed King 80x85 v1 r2 - Shop Drawing").
// Ours is real text: a bold NOTES heading and one bullet per note, wrapped to
// the block. Notes that do not fit continue on a sheet of notes alone, never clipped.
import type PDFDocument from "pdfkit";
import { PAGE_H } from "./sheet.ts";

type Doc = InstanceType<typeof PDFDocument>;

export const NOTES_BOX = { x0: 43.14, y0: 43.14, x1: 612.0, y1: 202.62 };
/** Heading and body sizes, and the line pitch, read off Fusion's notes picture (0.2412 pt per pixel). */
export const NOTES_TEXT = { head: 9, body: 8.4, pitch: 13.75 };

const PAD = 4, BULLET = 9;

export interface NoteLine { text: string; bullet: boolean }

/** How many lines the notes block holds under its heading. */
export const notesRoom = (high = NOTES_BOX.y1 - NOTES_BOX.y0) => Math.floor((high - PAD - NOTES_TEXT.pitch) / NOTES_TEXT.pitch);

/**
 * Notes for two sheets where the first sheet's may run long (a console with
 * many doors and drawers): its last notes move to the second sheet, after that
 * sheet's first line, until the first fits. The first line of each (the piece
 * and its size) stays, and a note the second sheet has already is not put there twice.
 */
export function spillNotes(doc: Doc, a: string[], b: string[]): [string[], string[]] {
  const x = [...a], y = [...b];
  while (x.length > 1 && wrapNotes(doc, x).length > notesRoom()) {
    const n = x.pop()!;
    if (!y.includes(n)) y.splice(1, 0, n);
  }
  return [x, y];
}

/** One text in lines of at most `width` points, in the font set. */
export function wrapText(doc: Doc, text: string, width: number): string[] {
  const out: string[] = [];
  let line = "";
  // A word longer than a line (a name of 200 letters) runs on in the next one.
  // Where it breaks is found by halves, never less than a letter, however narrow the line.
  const cut = (w: string): string[] => {
    if (doc.widthOfString(w) <= width) return [w];
    const cs = [...w], lines: string[] = [], fits = (from: number, n: number) => doc.widthOfString(cs.slice(from, from + n).join("")) <= width;
    for (let from = 0; from < cs.length;) {
      const left = cs.length - from;
      let lo = 1, hi = 2;
      while (hi <= left && fits(from, hi)) { lo = hi; hi *= 2; }
      hi = Math.min(hi, left + 1);
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (fits(from, mid)) lo = mid; else hi = mid; }
      lines.push(cs.slice(from, from + lo).join(""));
      from += lo;
    }
    return lines;
  };
  for (const word of text.split(/\s+/).filter(Boolean).flatMap(cut)) {
    const next = line ? `${line} ${word}` : word;
    if (line && doc.widthOfString(next) > width) { out.push(line); line = word; }
    else line = next;
  }
  if (line) out.push(line);
  return out;
}

function wrapNotes(doc: Doc, notes: string[]): NoteLine[] {
  doc.font("Helvetica").fontSize(NOTES_TEXT.body);
  return notes.flatMap((n) => wrapText(doc, n, NOTES_BOX.x1 - NOTES_BOX.x0 - 2 * PAD - BULLET).map((text, i) => ({ text, bullet: i === 0 })));
}

/**
 * Lines over as many sheets as they take: `room` on their own sheet, then `each` on a sheet of lines alone, with the words
 * that send a reader on (`more`) and back (`from`). A note that does not fit goes to the next sheet whole; only one longer
 * than a sheet of its own, beside those words, is split.
 */
export function overSheets<L extends NoteLine>(lines: L[], room: number, each: number, more: L, from: L): L[][] {
  const pages: L[][] = [];
  for (let left = lines; left.length || !pages.length;) {
    const head = pages.length ? [from] : [], holds = (pages.length ? each : room) - head.length;
    const last = left.findLastIndex((l, i) => l.bullet && i < holds); // the last note that starts here may run past the end
    const next = left.findIndex((l, i) => i > 0 && l.bullet), first = next < 0 ? left.length : next; // the lines of the note this sheet starts with
    const waits = !pages.length && first <= each - (next < 0 ? 1 : 2);
    const n = left.length <= holds ? left.length : last > 0 ? last : waits ? 0 : holds - 1;
    pages.push([...head, ...left.slice(0, n), ...(n < left.length ? [more] : [])]);
    left = left.slice(n);
  }
  return pages;
}

/** The notes of sheet number `sheet` in pages: what its own block holds, then what a whole sheet each of `more` points high holds. */
export const notePages = (doc: Doc, notes: string[], sheet: number, more: number): NoteLine[][] =>
  overSheets(wrapNotes(doc, notes), notesRoom(), notesRoom(more), { text: "More notes on the next sheet.", bullet: true }, { text: `The notes of sheet ${sheet}, continued.`, bullet: true });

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
