// Text on paper (step 2.39, row E37). The PDFs are set in Helvetica, which every PDF reader has, but which holds only the
// letters of Western Europe. A text with others (a Polish or a Czech name) is set in Barlow, the house font in tools/fonts.
// Letters neither font has are said in plain words where they stand, never as a box, a question mark or a code:
// "[4 Japanese letters not printed]". notPrinted names them in the answer, so a person knows before printing.
import path from "node:path";
import PDFDocument from "pdfkit";
import type { Piece } from "./lists.ts";

const BARLOW = path.resolve(import.meta.dirname, "../../../tools/fonts/Barlow");
/** What a PDF's Helvetica holds past plain and accented Latin: the quotes, dashes and signs of Windows-1252, by code point. */
const SIGNS = new Set([338, 339, 352, 353, 376, 381, 382, 402, 710, 732, 8208, 8209, 8211, 8212, 8216, 8217, 8218, 8220, 8221, 8222, 8224, 8225, 8226, 8230, 8239, 8240, 8249, 8250, 8364, 8482]); // CAD: code points
const inHelvetica = (c: string) => /[\t\n\r\x20-\x7e\xa0-\xff]/.test(c) || SIGNS.has(c.codePointAt(0)!);

/** Whether Barlow has a letter: asked of the font itself, opened the first time a text needs it. */
let barlow: { hasGlyphForCodePoint(c: number): boolean } | undefined;
const inBarlow = (c: string) => {
  barlow ??= (new PDFDocument().font(`${BARLOW}-Regular.ttf`) as unknown as { _font: { font: typeof barlow } })._font.font!;
  return barlow.hasGlyphForCodePoint(c.codePointAt(0)!);
};

const SCRIPTS: readonly (readonly [RegExp, string])[] = [
  [/[\p{Script=Hiragana}\p{Script=Katakana}]/u, "Japanese"], [/\p{Script=Hangul}/u, "Korean"], [/\p{Script=Han}/u, "Chinese or Japanese"],
  [/\p{Script=Cyrillic}/u, "Cyrillic"], [/\p{Script=Greek}/u, "Greek"], [/\p{Script=Arabic}/u, "Arabic"], [/\p{Script=Hebrew}/u, "Hebrew"],
];

/** A text as it prints: as typed, but letters no font here has are said in words. */
export function printable(s: string): string {
  if ([...s].every(inHelvetica)) return s;
  let out = "", lost = "";
  const say = () => {
    if (!lost) return;
    const n = [...lost].length, script = SCRIPTS.find(([re]) => re.test(lost))?.[1];
    out += `[${n} ${script ? `${script} ` : ""}letter${n === 1 ? "" : "s"} not printed]`;
    lost = "";
  };
  // An accent typed as a mark of its own joins its letter first, as the reader sees it.
  for (const c of s.normalize("NFC")) if (inHelvetica(c) || inBarlow(c)) { say(); out += c; } else lost += c;
  say();
  return out;
}

/** pdfkit's document, with every text and every measure of it in letters that print. A text Helvetica holds is untouched. */
export class PaperDocument extends PDFDocument {
  /** Does f with s as it prints, in Barlow if Helvetica does not hold it. */
  #set<T>(s: string, f: (s: string) => T): T {
    const p = printable(s), face = (this as unknown as { _font: { name: string } })._font.name;
    // Inside a text already in Barlow pdfkit measures it word by word, in that face.
    if (!face.startsWith("Helvetica") || [...p].every(inHelvetica)) return f(p);
    this.font(`${BARLOW}-${face.endsWith("Bold") ? "Bold" : "Regular"}.ttf`);
    try { return f(p); } finally { this.font(face); }
  }
  override text(s: string, ...a: unknown[]): this { return this.#set(s, (p) => super.text(p, ...(a as [])) as this); }
  override widthOfString(s: string, o?: PDFKit.Mixins.TextOptions): number { return this.#set(s, (p) => super.widthOfString(p, o)); }
  override heightOfString(s: string, o?: PDFKit.Mixins.TextOptions): number { return this.#set(s, (p) => super.heightOfString(p, o)); }
}

/** One line for the answer naming each part and field with letters the PDFs do not print; none when all of them print. */
export function notPrinted(pieces: Piece[], more: Record<string, string | undefined> = {}): string[] {
  const said = [
    ...Object.entries(more).map(([k, v]) => [k, v] as const),
    ...pieces.flatMap(({ design: d, parts, tag }) => [
      ["tag", tag], ["customer", d.customer], ["item", d.item], ["version", d.version], ...parts.flatMap((p) => [["part", p.where], ["colour", "color" in p ? p.color : undefined]] as const),
      ...[...(d.drawing?.customer?.spec ?? []), ...(d.drawing?.customer?.confirm ?? [])].map((t) => ["customer note", t] as const),
    ] as const),
  ];
  const lost = [...new Set(said.filter(([, v]) => v !== undefined && printable(v) !== v.normalize("NFC")).map(([k, v]) => `${k} "${v}"`))];
  return lost.length ? [`The PDFs cannot print some letters and say so in their place; the lists and files have them as typed: ${lost.join(", ")}.`] : [];
}
