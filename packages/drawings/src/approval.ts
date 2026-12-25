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
import { buildDesign, dimensionSize, FINISH_WORDS, fraction, fractionWithDecimal, parseInches, Refusal, safeName, stock, templateKind, woodWords, worldBox, type CustomerNotes, type Design, type Part } from "@gerarden-cad/core";
import { boxOf, initKernel, solids, type Built } from "@gerarden-cad/brep";
import { exportName, modelledOf, PaperDocument, type ShopSolid } from "@gerarden-cad/shop";
import { PAGE_H, PAGE_W, drawSheet, type TitleFields } from "./sheet.ts";
import { drawViewSheet, VIEW_AREA } from "./beds.ts";
import { overSheets, wrapText, type NoteLine } from "./notes.ts";
import { coverImage, drawCover } from "./cover.ts";
import { renderCover } from "./render.ts";
import { needSomething, SCRATCH_TEMPLATE, setLayout, solidsLeft, viewSheets, type SetOptions } from "./shopset.ts";
import { builtSolids, isSolidRole } from "./whole.ts";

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

/** A line of a column; n: the number its item has in place of a bullet. */
interface CustomerLine extends NoteLine { n?: number }
/** indent: how far the text of each column stands from its bullet or number, points. */
interface CustomerPage { spec: CustomerLine[]; confirm: CustomerLine[]; indent: Record<"spec" | "confirm", number> }

/** Points: from the box's edge to a column, and from line to line. */
const INSET = 0.05 * IN, PITCH = 0.19 * IN;
/** The customer's columns: where each starts and how wide it is, points. */
const COLUMNS = { spec: { x: CUSTOMER_BOX.x0 + INSET, w: CUSTOMER_BOX.split - INSET - 8 }, confirm: { x: CUSTOMER_BOX.x0 + CUSTOMER_BOX.split, w: CUSTOMER_BOX.x1 - (CUSTOMER_BOX.x0 + CUSTOMER_BOX.split) - 4 } };

/** The customer's lines sheet by sheet: what the notes box holds, then what sheets of these lines alone hold. */
export function customerPages(doc: Doc, c: CustomerNotes): CustomerPage[] {
  if (c.spec.length === 0 || c.confirm.length === 0) throw new Error("An approval set needs both SPECIFICATIONS and PLEASE CONFIRM items.");
  doc.font("Helvetica").fontSize(8);
  const room = (box: { y0: number; y1: number }) => Math.floor((box.y1 - INSET - 0.25 * IN - box.y0) / PITCH);
  // The gap between a number and its text is the one a list of one digit has.
  const indent = { spec: 0.17 * IN, confirm: 0.17 * IN + doc.widthOfString(`${c.confirm.length}.`) - doc.widthOfString("1.") };
  const [spec, confirm] = (["spec", "confirm"] as const).map((k) => overSheets<CustomerLine>(
    c[k].flatMap((item, i) => wrapText(doc, item, COLUMNS[k].w - indent[k]).map((text, j) => ({ text, bullet: j === 0, ...(k === "confirm" ? { n: i + 1 } : {}) }))),
    room(CUSTOMER_BOX), room(VIEW_AREA), { text: "More on the next sheet.", bullet: true }, { text: "Continued from the sheet before.", bullet: true }));
  return Array.from({ length: Math.max(spec!.length, confirm!.length) }, (_, i) => ({ spec: spec![i] ?? [], confirm: confirm![i] ?? [], indent }));
}

/**
 * One column as fusion_customer_assets.py draws it: a bold 8.5 pt title, then
 * items in 8 pt, 0.19 in apart, the first 0.25 in below the title, each with a
 * bullet or its number in the column's colour and the text in ink.
 */
function column(doc: Doc, x: number, title: string, lines: CustomerLine[], color: string, from: number, indent: number): void {
  if (!lines.length) return;
  const top = from - INSET;
  doc.font("Helvetica-Bold").fontSize(8.5).fillColor(color);
  put(doc, title, x, top - 0.716 * 8.5);
  doc.font("Helvetica").fontSize(8);
  let y = top - 0.25 * IN;
  for (const l of lines) {
    if (l.bullet) {
      doc.fillColor(color);
      if (l.n) put(doc, `${l.n}.`, x, y - 0.716 * 8);
      else doc.circle(x + 2.2, PAGE_H - (y - 0.716 * 8 / 2 - 0.5), 1.2).fill();
      doc.fillColor(INK);
    }
    put(doc, l.text, x + indent, y - 0.716 * 8);
    y -= PITCH;
  }
}

/** One sheet's customer lines, in the notes box or from `top` on a sheet of these lines alone. */
export function drawCustomerNotes(doc: Doc, p: CustomerPage, top = CUSTOMER_BOX.y1): void {
  doc.save();
  column(doc, COLUMNS.spec.x, "SPECIFICATIONS", p.spec, INK, top, p.indent.spec);
  column(doc, COLUMNS.confirm.x, "PLEASE CONFIRM", p.confirm, FLAG, top, p.indent.confirm);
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

const CODES = "USD|EUR|GBP|AUD|NZD|CHF|JPY|CNY|RMB|MXN|INR|SEK|NOK|DKK|PLN|CZK|HUF|HKD|SGD|KRW|BRL|ZAR";
/**
 * Money: a word for it, a currency sign, an amount in words, or a currency's code on either side of a number. CAD is ours too:
 * it is money beside a number, but not in "Ivaldi CAD 2 x 4", "2 CAD drawings" or a part number, CAD-204. A bare number, 1,499,
 * reads the same as a size or a part number and is let through.
 */
const MONEY = [
  /\p{Sc}|\bcost|\bmargin|\bprice|\brate\b|\bmarkup|\bprofit/iu,
  /\b(dollars?|bucks|cents|euros)\b|(\p{N}|\b(an?|one))[\s-]*(buck|cent)\b|\p{N}[\s-]*euro\b(?!\s+(hinge|screw|style|cup|slide|handle|hardware|top|pallet))/iu,
  new RegExp(`(?<![\\p{L}\\p{N}-])(${CODES})[^\\p{L}\\p{N}]{0,3}\\p{N}|\\p{N}[km]?[^\\p{L}\\p{N}]{0,3}(${CODES})(?!\\p{L})`, "iu"),
  /(?<![\p{L}\p{N}-]|\b(Ivaldi|Gerarden)\s)CAD[\s:=(]*\p{N}|\p{N}[km]?[^\p{L}\p{N}]{0,3}CAD(?!\p{L}|\s+(drawing|file|model|plated))/iu,
];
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
  [/\bhold\b/i, "a hold"], ...MONEY.map((re) => [re, "money"] as const),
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

/** The parts modelled as solids, in the customer's words: what each is made of, never how the shop makes it. */
function solidWords(modelled: readonly ShopSolid[]): { made: string[]; confirm: string[] } {
  const ours = modelledOf(modelled), bought = modelled.length - ours.length, of = new Map<string, number>();
  for (const { line: { material } } of ours) of.set(material, (of.get(material) ?? 0) + 1);
  const some = [...of].map(([m, n]) => ({ part: `${m} ${n === 1 ? "part" : "parts"}`, n }));
  return {
    made: [...some.map(({ part, n }) => `${n} ${part}`), ...(bought ? [`${bought} ${bought === 1 ? "piece" : "pieces"} of hardware`] : [])],
    // Nobody has said a solid's finish (a solid has none in the design), so it is asked and never read into the piece's own.
    confirm: some.map(({ part }) => `Finish of the ${part}: not chosen yet.`),
  };
}

/** The plates a hanging case hangs on, behind its back: not in the depth the customer reads (core case-goods). */
const HANGERS = /^hang\./;
const reach = (spans: readonly (readonly [number, number])[]) => [Math.min(...spans.map(([lo]) => lo)), Math.max(...spans.map(([, hi]) => hi))] as const;

/**
 * The size of a template's piece with its solids along X, Y and Z, in words. own: the template's own line with its size. What it
 * states is more than is built where a part waits (a conference table's border), and stands in the template's corner, at 0, so
 * the outside is of both together. A way the solids do not make longer reads as the template has it.
 */
function sizeWith(own: string, names: string, built: readonly Built[]): { size: string; bigger: boolean } {
  const ways = [...names].map((name, k) => {
    const spans = (bs: readonly Built[]) => bs.map((b) => { const x = boxOf(b.shape); return [name === "H" && !isSolidRole(b.part.role) ? 0 : x[2 * k]!, x[2 * k + 1]!] as const; }); // CAD: a box is x0 x1 y0 y1 z0 z1; the piece stands on the floor
    const rest = built.filter((b) => !isSolidRole(b.part.role)), alone = reach(spans(rest)), said = own.match(new RegExp(`([\\d/-]+)" ${name}\\b`))?.[1];
    const stated = said === undefined || said === fraction(alone[1] - alone[0]) ? [] : [[0, parseInches(said)] as const];
    const long = ([lo, hi]: readonly [number, number]) => hi - lo, piece = reach([alone, ...stated]), all = long(reach([piece, ...spans(built)]));
    if (dimensionSize(all) !== dimensionSize(long(piece))) return { bigger: true, words: `${fractionWithDecimal(all)}" ${name}` };
    const same = long(reach([...spans(rest.filter((b) => !HANGERS.test(b.part.role))), ...stated]));
    return { bigger: false, words: `${said !== undefined && said === fraction(same) ? said : fractionWithDecimal(same)}" ${name}` };
  });
  return { size: ways.map((w) => w.words).join(" x "), bigger: ways.some((w) => w.bigger) };
}

/**
 * A template's customer notes with its solids: they are named, and where they make the piece bigger the size the customer
 * signs is the whole one. Lists a person typed for this design are drawn as typed, as on any set.
 */
export function withSolids(design: Design, notes: CustomerNotes, modelled: readonly ShopSolid[], built: readonly Built[]): CustomerNotes {
  if (!modelled.length) return notes;
  const typed = design.drawing?.customer, { made, confirm } = solidWords(modelled), kind = templateKind(design.template), added = `Added to it: ${listed(made)}.`;
  // A size a person typed is not the template's.
  const own = (typed?.spec ? buildDesign({ ...design, drawing: undefined }).customer! : notes).spec[0]!;
  const { size, bigger } = sizeWith(own, kind === "bed" ? "WLH" : kind === "table" ? "LWH" : "WDH", built);
  // The template's own first line has the size of the piece without them, which stays true as that.
  const [first, ...more] = notes.spec, spec = bigger ? [`Overall ${size}, with the added parts.`, added, first!.replace(/^Overall /, "Without the added parts: "), ...more] : [first!, added, ...more];
  // The size that was asked about, a table's too, is not the one that is signed.
  const asked = bigger ? [`Overall size (${size} shown, with the added parts).`, ...notes.confirm.filter((l) => !/^(Overall|Table) size \(/.test(l))] : notes.confirm;
  return { spec: typed?.spec ?? spec, confirm: typed?.confirm ?? [...asked, ...confirm] };
}

/**
 * The customer notes of a design drawn from scratch (QA NEW-05, Dave 12 Dec 2026), made from what is drawn as the template
 * sets make theirs from their settings: its overall size, what it is made of and its finish, in the customer's words (no
 * gauges, sections, cuts or hole sizes). A design's own drawing.customer lists are drawn in place of these, as on any set.
 */
export function scratchNotes(design: Design, parts: Part[], modelled: readonly ShopSolid[] = []): CustomerNotes {
  const solid = parts.filter((p): p is Exclude<Part, { shape: "item" }> => p.shape !== "item");
  const boxes = [...solid.map(worldBox), ...builtSolids(modelled).map((b) => boxOf(b.shape))], more = solidWords(modelled);
  const span = (k: number) => Math.max(...boxes.map((b) => b[2 * k + 1]!)) - Math.min(...boxes.map((b) => b[2 * k]!));
  const size = `${fractionWithDecimal(span(0))}" W x ${fractionWithDecimal(span(1))}" D x ${fractionWithDecimal(span(2))}" H`;
  const steel = solid.filter((p) => stock(p.stock).kind !== "wood"), wood = solid.filter((p) => stock(p.stock).kind === "wood");
  const counted = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const species = [...new Set(wood.map(woodOf))];
  const pieces = [...new Map(wood.map((p) => [woodPiece(p)[0], woodPiece(p)] as const)).values()];
  const made = [
    ...Object.entries(STEEL_WORDS).map(([k, [one, many]]) => counted(steel.filter((p) => steelKind(p) === k).length, one, many)).filter((t) => !t.startsWith("0 ")),
    ...pieces.map(([one, many]) => counted(wood.filter((p) => woodPiece(p)[0] === one).length, one, many)),
    ...more.made,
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
      ...more.confirm,
    ],
  };
}

export async function approvalSet(design: Design, o: SetOptions): Promise<Uint8Array> {
  const scratch = design.template === SCRATCH_TEMPLATE;
  if (!scratch && !setLayout(design.template)) throw new Error(`Approval sets are only laid out for beds, consoles, bars and tables so far; ${design.item} uses ${design.template}.`);
  await initKernel();
  const b = buildDesign(design);
  const modelled = o.modelled ?? [], left = solidsLeft(b.design, o);
  needSomething(b.design, b.parts, o, "approval set");
  // Every part's exact solid is made, as for the shop set, so a part that cannot be made stops the set here.
  const built = [...solids(b.parts), ...builtSolids(modelled)];
  const customer = scratch ? scratchNotes(design, b.parts, modelled) : b.customer && withSolids(design, b.customer, modelled, built);
  if (!customer) throw new Error(`${design.item} has no customer notes; add drawing.customer to the design.`);
  for (const line of [...customer.spec, ...customer.confirm]) shopOnly("A customer note", line, "change those words in the design, or ask Dave");
  // The title block: the project line and the title (customer, item, version). Drawn is whoever drew it, as on Fusion's sets.
  shopOnly("The project line", o.project ?? "", "change the project line");
  shopOnly("The date", o.date, "give the date alone");
  shopOnly("The title", exportName(design), "rename the customer or the item, or ask Dave");
  // DRAWN is in the title block a customer reads, and is the PDF's author (QA R2-05): no shop names, paths or phone numbers.
  shopOnly("The drawn-by name", o.drawn, "give a name the customer may read as who drew it, or ask Dave");
  // A design drawn from scratch with no solid has no view sheets (its members get no assembly view yet, Dave 12 Dec 2026) and its
  // plate sheets carry the shop's callouts, so its set is the cover alone, carrying the notes and the approval block.
  const sheets = viewSheets(design, b.parts, b.notes, built, "Approval sets").sheets.filter((s) => !s.shop);
  const png = o.cover ?? await renderCover(design, undefined, modelled);
  const doc = new PaperDocument({ size: [PAGE_W, PAGE_H], margin: 0, autoFirstPage: false, date: o.date, info: { Title: `${exportName(design)} - Customer Approval`, Author: o.drawn, Creator: "Ivaldi CAD" } });
  const [lines, ...more] = customerPages(doc, customer);
  const field = (sheet: number, scale: string): TitleFields => ({
    project: o.project ?? "Gerarden Fabrication", title: exportName(design), drawn: o.drawn, date: o.date,
    // WEIGHT stays blank for the customer, as on Fusion's approval sets (Dave, 2026-12-08).
    scale, weight: "", sheet, sheets: 1 + sheets.length + more.length,
  });
  const parts: Buffer[] = [];
  doc.on("data", (x: Buffer) => parts.push(x));
  const done = new Promise<void>((ok) => doc.on("end", ok));
  let at = 1;
  const next = (scale: string) => { doc.addPage(); drawSheet(doc, field(++at, scale)); };
  const notes = () => {
    drawCustomerNotes(doc, lines!);
    drawApprovalBlock(doc, left.length);
    for (const p of more) { next(""); drawCustomerNotes(doc, p, VIEW_AREA.y1); }
  };
  doc.addPage();
  drawCover(doc, png, field(1, ""), coverImage(design.template));
  if (!sheets.length) notes();
  sheets.forEach((s, i) => {
    next(s.scale);
    drawViewSheet(doc, s);
    if (i === 0) notes();
  });
  doc.end();
  await done;
  return new Uint8Array(Buffer.concat(parts));
}
