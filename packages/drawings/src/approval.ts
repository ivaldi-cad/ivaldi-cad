// The customer approval set (HANDOFF 4.5b): the shop set without the cut list
// sheet and with the customer's notes. Laid out as the shop's Fusion approval
// sets ("Client E - Coffee Bar v1 - Customer Approval", 11/15/2026), measured
// from that PDF and the scripts that drew its pictures
// (gfd-design-agent shop-drawings: fusion_customer_assets.py, fusion_approval_block.py):
//   - SPECIFICATIONS on the left and PLEASE CONFIRM (numbered, red) on the right
//     of the notes box, bottom left of the main view sheet;
//   - FOR CUSTOMER APPROVAL with signature and date lines in the empty left box
//     of the title block on that sheet.
// Ours is real text where Fusion placed pictures of text.
import type PDFDocument from "pdfkit";
import { activeSolids, buildDesign, FINISH_WORDS, fractionWithDecimal, nothingToMake, Refusal, safeName, stock, woodWords, worldBox, type CustomerNotes, type Design, type Part } from "@gerarden-cad/core";
import { initKernel, solids } from "@gerarden-cad/brep";
import { exportName, PaperDocument } from "@gerarden-cad/shop";
import { PAGE_H, PAGE_W, drawSheet, type TitleFields } from "./sheet.ts";
import { drawViewSheet } from "./beds.ts";
import { coverImage, drawCover } from "./cover.ts";
import { renderCover } from "./render.ts";
import { SCRATCH_TEMPLATE, setLayout, viewSheets, type SetOptions } from "./shopset.ts";

type Doc = InstanceType<typeof PDFDocument>;

/** House colours of those scripts (gdraw.py): ink and the red flag. */
export const INK = "#111111", FLAG = "#C00000";

/** The notes box (PDF points from the bottom left) and where PLEASE CONFIRM starts in it (4.55 in). */
export const CUSTOMER_BOX = { x0: 53.94, y0: 39.54, x1: 619.2, y1: 198.0, split: 327.6 };
/** The approval block: 2.4 x 1.6 in, at 8.75, 1.2 in on the sheet. */
export const APPROVAL_BLOCK = { x0: 629.94, y0: 86.34, w: 172.86, h: 115.26 };

const IN = 72;
const put = (doc: Doc, s: string, x: number, y: number, o: { align?: "center" } = {}) => {
  const w = doc.widthOfString(s);
  doc.text(s, o.align === "center" ? x - w / 2 : x, PAGE_H - y, { baseline: "alphabetic", lineBreak: false });
};

function wrap(doc: Doc, s: string, width: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const w of s.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${w}` : w;
    if (line && doc.widthOfString(next) > width) { out.push(line); line = w; } else line = next;
  }
  if (line) out.push(line);
  return out;
}

/**
 * One column as fusion_customer_assets.py draws it: a bold 8.5 pt title, then
 * items in 8 pt, 0.19 in apart, the first 0.25 in below the title, each with a
 * bullet or its number in the column's colour and the text in ink.
 */
function column(doc: Doc, x: number, width: number, title: string, items: string[], color: string, numbered: boolean): void {
  const top = CUSTOMER_BOX.y1 - 0.05 * IN;
  doc.font("Helvetica-Bold").fontSize(8.5).fillColor(color);
  put(doc, title, x, top - 0.716 * 8.5);
  doc.font("Helvetica").fontSize(8);
  let y = top - 0.25 * IN;
  const lines = items.map((it) => wrap(doc, it, width - 0.17 * IN));
  const needed = lines.reduce((n, l) => n + l.length, 0);
  const room = Math.floor((y - CUSTOMER_BOX.y0) / (0.19 * IN));
  if (needed > room) throw new Error(`${title} takes ${needed} lines; the notes box holds ${room}. Shorten the items.`);
  lines.forEach((ls, i) => {
    doc.fillColor(color);
    if (numbered) put(doc, `${i + 1}.`, x, y - 0.716 * 8);
    else doc.circle(x + 2.2, PAGE_H - (y - 0.716 * 8 / 2 - 0.5), 1.2).fill();
    doc.fillColor(INK);
    for (const l of ls) { put(doc, l, x + 0.17 * IN, y - 0.716 * 8); y -= 0.19 * IN; }
  });
}

export function drawCustomerNotes(doc: Doc, c: CustomerNotes): void {
  if (c.spec.length === 0 || c.confirm.length === 0) throw new Error("An approval set needs both SPECIFICATIONS and PLEASE CONFIRM items.");
  doc.save();
  const b = CUSTOMER_BOX, x = b.x0 + 0.05 * IN, split = b.x0 + b.split;
  column(doc, x, split - x - 8, "SPECIFICATIONS", c.spec, INK, false);
  column(doc, split, b.x1 - split - 4, "PLEASE CONFIRM", c.confirm, FLAG, true);
  doc.restore();
}

/** FOR CUSTOMER APPROVAL, as fusion_approval_block.py draws it (inches inside its 2.4 x 1.6 box). */
export function drawApprovalBlock(doc: Doc, notShown = 0): void {
  const { x0, y0 } = APPROVAL_BLOCK;
  const X = (u: number) => x0 + u * IN, Yb = (v: number) => y0 + v * IN;
  doc.save();
  doc.font("Helvetica-Bold").fontSize(9.5).fillColor(FLAG);
  put(doc, "FOR CUSTOMER APPROVAL", X(1.2), Yb(1.52) - 0.716 * 9.5, { align: "center" });
  doc.font("Helvetica").fontSize(7).fillColor(INK);
  put(doc, "Please check every size and spec.", X(1.2), Yb(1.28) - 0.716 * 7, { align: "center" });
  put(doc, "Fabrication starts after approval.", X(1.2), Yb(1.15) - 0.716 * 7, { align: "center" });
  // Beside the signature, so nobody approves a solid the set does not show (PLAN.md 2.8a). A count: names are the shop's words.
  if (notShown) {
    doc.font("Helvetica-Bold").fillColor(FLAG);
    put(doc, `${notShown} part${notShown === 1 ? "" : "s"} of this design ${notShown === 1 ? "is" : "are"} not shown here yet.`, X(1.2), Yb(0.97) - 0.716 * 7, { align: "center" }); // CAD: place in the block, inches
    doc.font("Helvetica").fillColor(INK);
  }
  doc.fontSize(7.5);
  for (const [v, lab] of [[0.62, "Approved by"], [0.22, "Date"]] as const) {
    put(doc, lab, X(0.05), Yb(v) + 1.5);
    doc.lineWidth(0.6).strokeColor(INK).moveTo(X(0.75), PAGE_H - Yb(v)).lineTo(X(2.35), PAGE_H - Yb(v)).stroke();
  }
  doc.restore();
}

/** The set's file name as the shop names them: "<customer> - <item> <version> - Customer Approval.pdf". */
export const approvalName = (d: Design) => safeName(exportName(d), " - Customer Approval.pdf");

/**
 * Words that never reach a customer (HANDOFF 4.5b; QA 2026-12-09, M5): rule codes, gauges (also written
 * together, "11ga"), cut and joining methods, brands, holds, money, the shop's people, phone numbers,
 * email addresses and file paths, each with what it is in plain words for the refusal (QA R2-02).
 * Run on every customer note and every title-block field a customer reads.
 */
const CUSTOMER_FILTER: readonly (readonly [RegExp, string])[] = [
  [/\bR\d{1,3}\b/, "a house rule code"], [/\bga\b|\dga\b|gauge/i, "a gauge"],
  [/\b(45|90)\/(45|90)\b|\bmit(er|re)|long point|\bLP\b/i, "how a corner is cut"], [/\bBlum\b|Permalac/i, "a supplier's brand"],
  [/\blaser|\bweld|\b(MIG|TIG)\b|\bplasma\b/i, "how the shop cuts or joins steel"],
  [/\bhold\b/i, "a hold"], [/\$|\bcost|\bmargin|\bprice|\brate\b|\bmarkup|\bprofit/i, "money"],
  [/\b(Kyle|Brandon|Tone|Milligan|Jubert)\b/, "a name from the shop"],
  [/\(?\b\d{3}\)?[-. ]\d{3}[-. ]\d{4}\b/, "a phone number"], [/[\w.+-]+@[\w-]+\.\w/, "an email address"],
  [/\b[A-Za-z]:[\\/]|\\\\\w|\bMy Drive\b|\.(json|dxf|stp|step|f3d|csv|zip)\b/i, "a file path"],
];
export const NOT_FOR_CUSTOMERS: RegExp[] = CUSTOMER_FILTER.map(([re]) => re);
/**
 * Refuses a line a customer would read that holds shop words, in plain words: the field, the words found, what they are
 * and what to change (QA R2-02: a Refusal, so ivaldi shop can keep the shop's own files and say why there is no
 * approval set, where a plain Error stopped the whole run with a regex in its message).
 */
const shopOnly = (what: string, line: string, fix: string) => {
  for (const [re, kind] of CUSTOMER_FILTER) {
    const m = re.exec(line);
    if (!m) continue;
    // The whole word the match is in ("Welding", not "Weld"; "11ga", not "1ga"), without the punctuation around it.
    let i = m.index, j = m.index + m[0].length;
    while (i > 0 && !/\s/.test(line[i - 1]!)) i--;
    while (j < line.length && !/\s/.test(line[j]!)) j++;
    const word = line.slice(i, j).replace(/^["'(]+|[.,;:!?)"']+$/g, "") || m[0];
    throw new Refusal(`${what} "${line}" has "${word}" in it (${kind}), which only the shop should see; ${fix}.`);
  }
};

/** "a, b and c". */
const listed = (xs: readonly string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}` : xs.join(""));
/** What each kind of steel is called to a customer: what it is, never its gauge or the shop's name for its section. */
const STEEL_WORDS: Record<string, readonly [one: string, many: string]> = {
  plate: ["steel plate", "steel plates"], mesh: ["steel mesh panel", "steel mesh panels"], tube: ["steel tube", "steel tubes"],
  angle: ["steel angle", "steel angles"], channel: ["steel channel", "steel channels"], strap: ["flat steel bar", "flat steel bars"],
};
/** A steel part's kind, as STEEL_WORDS names it: sheet and plate are plate, expanded mesh is mesh. */
const steelKind = (p: Part) => { const s = stock(p.stock); return s.kind === "sheet" ? (s.lbPerSqFt === undefined ? "plate" : "mesh") : s.kind; };
/** A wood part's wood, in the customer's words (with its stain where the stain is part of the wood). */
const woodOf = (p: Part) => { const s = stock(p.stock); return s.kind === "wood" ? woodWords(s) : "wood"; };
/**
 * What a wood part is, as the template sets name their tops for the customer (QA R2-03; console.ts, Dave 2026-12-08): a
 * solid slab, a butcher block, or a panel of 3/4 boards. A customer approving a top reads which one it is.
 */
const woodPiece = (p: Part): readonly [one: string, many: string] => {
  const s = stock(p.stock), w = woodOf(p);
  if (/\bslab\b/.test(s.id)) return [`solid ${w} slab`, `solid ${w} slabs`];
  if (/\bbutcher block\b/.test(s.id)) return [`${w} butcher block`, `${w} butcher blocks`];
  return [`${w} panel`, `${w} panels`];
};
/**
 * A steel part's finish as the customer reads it: the house's words, with its colour for a powder coat (Client W's red
 * table). Core refuses a colour on any other finish (QA R2-04); the colour is put in front of a powder coat only, all the same.
 */
const finishWords = (p: Part) => `${p.finish === "powder-coat" && "color" in p && p.color ? `${p.color} ` : ""}${FINISH_WORDS[p.finish]}`;
/**
 * A wood part's wood as the console says it ("Wood: black walnut."): a stain only where one is named, so the stain asked per
 * job reads as the wood itself, never "stained to match" (QA R2-03); pine left raw reads "raw pine".
 */
const woodFinish = (p: Part) => (p.finish === "stain per job" ? woodOf(p) : FINISH_WORDS[p.finish]);

/**
 * The customer notes of a design drawn from scratch (QA NEW-05, Dave 12 Dec 2026), made from what is drawn as the template
 * sets make theirs from their settings: its overall size, what it is made of and its finish, in the customer's words (no
 * gauges, sections, cuts or hole sizes). A design's own drawing.customer lists are drawn in place of these, as on any set.
 */
export function scratchNotes(design: Design, parts: Part[]): CustomerNotes {
  const solid = parts.filter((p): p is Exclude<Part, { shape: "item" }> => p.shape !== "item");
  const boxes = solid.map(worldBox);
  const span = (k: number) => Math.max(...boxes.map((b) => b[2 * k + 1]!)) - Math.min(...boxes.map((b) => b[2 * k]!));
  const size = `${fractionWithDecimal(span(0))}" W x ${fractionWithDecimal(span(1))}" D x ${fractionWithDecimal(span(2))}" H`;
  const steel = solid.filter((p) => stock(p.stock).kind !== "wood"), wood = solid.filter((p) => stock(p.stock).kind === "wood");
  const counted = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const species = [...new Set(wood.map(woodOf))];
  const pieces = [...new Map(wood.map((p) => [woodPiece(p)[0], woodPiece(p)] as const)).values()];
  const made = [
    ...Object.entries(STEEL_WORDS).map(([k, [one, many]]) => counted(steel.filter((p) => steelKind(p) === k).length, one, many)).filter((t) => !t.startsWith("0 ")),
    ...pieces.map(([one, many]) => counted(wood.filter((p) => woodPiece(p)[0] === one).length, one, many)),
  ];
  const steelFinish = [...new Set(steel.map(finishWords))], woods = [...new Set(wood.map(woodFinish))];
  const own = design.drawing?.customer;
  return {
    spec: own?.spec ?? [
      `Overall ${size}.`,
      `Made of ${listed(made)}.`,
      ...(steelFinish.length ? [`Steel: ${listed(steelFinish)}.`] : []),
      ...(woods.length ? [`Wood: ${listed(woods)}.`] : []),
    ],
    // The finish asked about is the steel's, as on the console's set; the wood is confirmed by its wood.
    confirm: own?.confirm ?? [
      `Overall size (${size} shown).`,
      ...(species.length ? [`Wood (${listed(species)} shown).`] : []),
      ...(steelFinish.length === 1 ? [`Finish: ${steelFinish[0]}, or another colour?`] : steelFinish.length ? ["Each finish, as the picture shows it."] : []),
    ],
  };
}

export async function approvalSet(design: Design, o: SetOptions): Promise<Uint8Array> {
  const scratch = design.template === SCRATCH_TEMPLATE;
  if (!scratch && !setLayout(design.template)) throw new Error(`Approval sets are only laid out for beds, consoles, bars and tables so far; ${design.item} uses ${design.template}.`);
  await initKernel();
  const b = buildDesign(design);
  const left = o.solids ?? activeSolids(b.design.drawn);
  if (scratch && b.parts.length === 0) throw nothingToMake(design.item, left, "approval set");
  const customer = scratch ? scratchNotes(design, b.parts) : b.customer;
  if (!customer) throw new Error(`${design.item} has no customer notes; add drawing.customer to the design.`);
  for (const line of [...customer.spec, ...customer.confirm]) shopOnly("A customer note", line, "change those words in the design, or ask Dave");
  // The title block: the project line and the title (customer, item, version). Drawn is whoever drew it, as on Fusion's sets.
  shopOnly("The project line", o.project ?? "", "change the project line");
  shopOnly("The title", exportName(design), "rename the customer or the item, or ask Dave");
  // DRAWN is in the title block a customer reads, and is the PDF's author (QA R2-05): no shop names, paths or phone numbers.
  shopOnly("The drawn-by name", o.drawn, "give a name the customer may read as who drew it, or ask Dave");
  // Every part's exact solid is made, as for the shop set, so a part that cannot be made stops the set here.
  const built = solids(b.parts);
  // A design drawn from scratch has no view sheets (its members get no assembly view yet, Dave 12 Dec 2026) and its plate
  // sheets carry the shop's callouts, so its set is the cover alone, carrying the notes and the approval block.
  const sheets = scratch ? [] : viewSheets(design, b.parts, b.notes, built, "Approval sets").sheets.filter((s) => !s.shop);
  const png = o.cover ?? await renderCover(design);
  const field = (sheet: number, scale: string): TitleFields => ({
    project: o.project ?? "Gerarden Fabrication", title: exportName(design), drawn: o.drawn, date: o.date,
    // WEIGHT stays blank for the customer, as on Fusion's approval sets (Dave, 2026-12-08).
    scale, weight: "", sheet, sheets: 1 + sheets.length,
  });
  const doc = new PaperDocument({ size: [PAGE_W, PAGE_H], margin: 0, autoFirstPage: false, date: o.date, info: { Title: `${exportName(design)} - Customer Approval`, Author: o.drawn, Creator: "Ivaldi CAD" } });
  const parts: Buffer[] = [];
  doc.on("data", (x: Buffer) => parts.push(x));
  const done = new Promise<void>((ok) => doc.on("end", ok));
  doc.addPage();
  drawCover(doc, png, field(1, ""), coverImage(design.template));
  if (!sheets.length) { drawCustomerNotes(doc, customer); drawApprovalBlock(doc, left.length); }
  sheets.forEach((s, i) => {
    doc.addPage();
    drawSheet(doc, field(i + 2, s.scale));
    drawViewSheet(doc, s);
    if (i === 0) { drawCustomerNotes(doc, customer); drawApprovalBlock(doc, left.length); }
  });
  doc.end();
  await done;
  return new Uint8Array(Buffer.concat(parts));
}
