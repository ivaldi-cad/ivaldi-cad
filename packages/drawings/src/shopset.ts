// The shop drawing set of one design, as one PDF in the order of the shop's
// Fusion sets: 1 cover picture, 2 end views with dimensions, 3 side view, 4 the
// cut list (a console: 2 the front, 3 the side and the back, as Client D's r7). ASME B landscape with the title block on every sheet. SCALE is
// filled on the view sheets and WEIGHT on all (DECISIONS 2026-12-08, Q4). Every
// sheet carries the small Ivaldi CAD by Ergane Group mark (mark.ts); the approval set does not.
import { activeBought, activeSolids, buildDesign, cutList, fractionWithDecimal, isFromSketch, nothingToMake, platesOf, Refusal, safeName, solidsNotInText, stockWeight, type Design, type Part } from "@gerarden-cad/core";
import { initKernel, solids, type Built } from "@gerarden-cad/brep";
import { exportName, PaperDocument, solidWeight, type ShopSolid } from "@gerarden-cad/shop";
import { PAGE_H, PAGE_W, drawSheet, type TitleFields } from "./sheet.ts";
import { bedNotes, boardsSheet, drawViewSheet, sideSheet, VIEW_AREA, type ViewSheet } from "./beds.ts";
import { caseFrontSheet, barFrontSheet, caseNotes, caseShapes, caseSideBackSheet } from "./cases.ts";
import { drawNoteLines, notePages, spillNotes, type NoteLine } from "./notes.ts";
import { CUT_COLUMNS, cutSheetPages, drawCutSheet } from "./cutsheet.ts";
import { coverImage, drawCover } from "./cover.ts";
import { platformBedSheets } from "./platform-bed.ts";
import { tableEndSheet, tableFrontSheet, tableNotes } from "./tables.ts";
import { legTableEndSheet, legTableFrontSheet, legTableNotes } from "./legtables.ts";
import { plateGroups, plateNotes, plateSheet } from "./plates.ts";
import { renderCover } from "./render.ts";
import { drawSolidList, LISTED, solidGroups, solidNotes, solidSheet, wholeSheet } from "./solids.ts";
import { builtSolids, isSolidRole, outside } from "./whole.ts";
import { drawMark } from "./mark.ts";
import { NoScale } from "./views.ts";

export interface SetOptions {
  /** Who drew it, for DRAWN (the Fusion sets say "David Williams"). */
  drawn: string;
  /** DRAWN date as the shop writes it, e.g. 11/17/2026. */
  date: string;
  /** PROJECT; the shop's sets say "Gerarden Fabrication". */
  project?: string;
  /** The cover picture, if already made (tests pass one to skip the renderer). */
  cover?: Uint8Array;
  /** The names of the solids the set has to show, if the caller has worked them out; else those of the drawn list. One with no shape in modelled is named as left out. */
  solids?: string[];
  /** The solids and bought parts, each with its shape: in the picture and the views (step 2.8f), and on the shop set a sheet for each we make (step 2.8d). */
  modelled?: readonly ShopSolid[];
}

/** The set's file name as the shop names them: "<customer> - <item> <version> - Shop Drawing (QTY n).pdf". */
export const setName = (d: Design) => safeName(exportName(d), ` - Shop Drawing (QTY ${d.qty}).pdf`);

/** The console's notes that go on sheet 3, with the side and back views (Client D's r7). */
const BACK_NOTES = /^(Interior|Shelves|Shelf ledgers|Back|Floor|Finish)\b/;

/**
 * A bar's notes as its sheets carry them (Client C v8's set, goldens/drawings/): each appliance bay's hold and the
 * "nothing above it" line merged into one note, every word kept, so the notes fit the two sheets' blocks.
 */
export function barNotes(notes: string[]): string[] {
  const bays = notes.filter((n) => /^Bay \d+, /.test(n));
  const above = notes.find((n) => n.startsWith("No header, false front or filler above an appliance"));
  if (!bays.length) return notes;
  const merged = [...bays.map((n) => n.replace(/\.$/, "")), ...(above ? [above.replace(/\.$/, "")] : [])].join("; ") + ".";
  const at = notes.indexOf(bays[0]!);
  const out = notes.filter((n) => n !== above && !bays.includes(n));
  out.splice(at, 0, merged);
  return out;
}

/**
 * How one template's set is laid out: sheets 2 and 3 (the view sheets) with the notes on each, and the word after PER on
 * the cut list. Each template with a shop drawing set says it here, once (architecture review 13 Dec 2026, weak spot 2).
 */
export interface SetLayout {
  per: string;
  views(design: Design, parts: Part[], notes: string[], built: Built[]): { sheets: ViewSheet[]; notes: string[][] };
}

/** A console's or a bar's sheets, as Client D's r7: the frame, top, doors and drawers on the front's sheet; the inside, shelves
 * and back on the side and back's, which names the back's scale (its title block gives the side's) and where the cut list is. */
const caseLayout = (bar: boolean, per: string): SetLayout => ({
  per,
  views(design, parts, notes, built) {
    const c = caseShapes(built, parts);
    const front = bar ? barFrontSheet(c) : caseFrontSheet(c);
    const side = caseSideBackSheet(c, parts, front);
    const [first, ...rest] = caseNotes(design.item, design.qty, built, bar ? barNotes(notes) : notes);
    const back = (s: string) => BACK_NOTES.test(s);
    const n3 = [first!, ...rest.filter(back), ...(side.backScale === side.scale ? [] : [`Back view drawn at ${side.backScale} (side view ${side.scale}).`]), "Cut list on sheet 4."];
    return { sheets: [front, side], notes: [[first!, ...rest.filter((s) => !back(s))], n3] };
  },
});

const LAYOUTS: Readonly<Record<string, SetLayout>> = {
  "bed.picket@1": {
    per: "BED",
    views(design, _parts, notes, built) {
      const n = bedNotes(design.item, design.qty, built, notes);
      return { sheets: [boardsSheet(built), sideSheet(built)], notes: [n, n] };
    },
  },
  "bed.platform@1": { per: "BED", views: platformBedSheets },
  "case.console@1": caseLayout(false, "CONSOLE"),
  "case.bar@1": caseLayout(true, "BAR"),
  "table.conference@1": {
    per: "TABLE",
    views: (design, _parts, notes, built) => ({ sheets: [tableFrontSheet(built), tableEndSheet(built)], notes: tableNotes(design.item, design.qty, built, notes) }),
  },
  "table.leg@1": {
    per: "TABLE",
    views: (design, _parts, notes, built) => ({ sheets: [legTableFrontSheet(built), legTableEndSheet(built)], notes: legTableNotes(design.item, design.qty, built, notes) }),
  },
};

/** The layout of a template's shop drawing set; none for a template whose set is not laid out yet. */
export const setLayout = (template: string): SetLayout | undefined => (Object.hasOwn(LAYOUTS, template) ? LAYOUTS[template] : undefined);

/** The templates the sets are laid out for. */
export const SET_TEMPLATES = Object.keys(LAYOUTS);

/**
 * A design drawn from scratch (END-RESULT B7) gets a short shop set, built as the template sets are: the cover, the cut
 * list, then its plate sheets, PER PIECE, and a customer approval set as well (QA NEW-05, Dave 12 Dec 2026: "Yes to all
 * 4"; approval.ts). One with a modelled solid beside something else gets a sheet of the whole piece too (step 2.8f); no view
 * sheet of drawn members alone yet.
 */
export const SCRATCH_TEMPLATE = "blank@1";
/** The solids of a design that a set was given no shape of: never left out in silence. */
export const solidsLeft = (design: Design, o: Pick<SetOptions, "solids" | "modelled">): string[] => {
  const shown = new Set((o.modelled ?? []).map((s) => s.line.name));
  return (o.solids ?? [...activeSolids(design.drawn), ...activeBought(design.drawn).map((b) => b.name)]).filter((n) => !shown.has(n));
};
/** Stops either set of a design drawn from scratch that has nothing to draw, or a solid of its own that is missing, by name. */
export function needSomething(design: Design, parts: readonly Part[], o: Pick<SetOptions, "solids" | "modelled">, what: string): void {
  if (design.template !== SCRATCH_TEMPLATE || parts.length) return;
  const left = solidsLeft(design, o), made = new Set(activeSolids(design.drawn));
  if (o.modelled?.length && !left.some((n) => made.has(n))) return;
  if (left.length && !left.some((n) => made.has(n))) throw new Refusal(`${design.item} has only bought parts (${left.join(", ")}), and no shape of them to draw, so its ${what} cannot be made.`);
  throw nothingToMake(design.item, left, what);
}
/** Whether a design gets a shop drawing set: a template set, or the short set of a design drawn from scratch. */
export const hasShopSet = (template: string) => setLayout(template) !== undefined || template === SCRATCH_TEMPLATE;

/**
 * The view sheets of a design, sheet 2 on, the notes on each and the word after PER on the
 * cut list. what names the set in the refusal ("Shop drawing sets"). built has the solids after the parts (whole.ts).
 */
export function viewSheets(design: Design, parts: Part[], notes: string[], built: Built[], what: string): { sheets: ViewSheet[]; notes: string[][]; per: string } {
  const size = () => { const [w, d, h] = outside(built).map(fractionWithDecimal); return `${w} W x ${d} D x ${h} H overall`; };
  /** What finds no scale is said with the piece it is and how big it is (step 2.44c). */
  const named = (e: unknown) => (e instanceof NoScale ? new Refusal(`${design.item} (${size()}) cannot be drawn. ${e.message} Make it smaller, or as more than one piece.`) : e);
  if (design.template === SCRATCH_TEMPLATE) {
    // One solid alone is the whole piece already on its own sheet.
    if (built.length < 2 || !built.some((b) => isSolidRole(b.part.role))) return { sheets: [], notes: [[], []], per: "PIECE" };
    try { return { sheets: [wholeSheet(built)], notes: [[`${design.item}: ${size()}. BUILD QTY ${design.qty}.`]], per: "PIECE" }; } catch (e) { throw named(e); }
  }
  const layout = setLayout(design.template);
  if (!layout) throw new Error(`${what} are only laid out for beds, consoles, bars and tables so far; ${design.item} uses ${design.template}.`);
  try { return { ...layout.views(design, parts, notes, built), per: layout.per }; } catch (e) { throw named(e); }
}

export type LaidSet = Awaited<ReturnType<typeof layShopSet>>;
/** A shop set's sheets laid out, before its picture is made: whatever is too big or cannot be drawn is refused here. */
export async function layShopSet(design: Design, o: Pick<SetOptions, "solids" | "modelled">) {
  const scratch = design.template === SCRATCH_TEMPLATE;
  if (!scratch && !setLayout(design.template)) throw new Error(`Shop drawing sets are only laid out for beds, consoles, bars and tables so far; ${design.item} uses ${design.template}.`);
  // A plate made from a sketch has no plate sheet yet (the sheets draw the form plate's holes and slots), so say so plainly.
  const fromSketch = (design.drawn ?? []).find(isFromSketch);
  if (fromSketch) throw new Refusal(`"${fromSketch.name}" is made from "${fromSketch.sketch}", and the shop drawing set cannot draw a plate made from a sketch yet; draw it with the plate form for now. The cut list and laser files take it as it is.`);
  await initKernel();
  const b = buildDesign(design);
  const groups = solidGroups(o.modelled ?? []), left = solidsLeft(b.design, o);
  needSomething(b.design, b.parts, o, "drawing set");
  // Every part's exact solid is made, as for a template set, so a part that cannot be made stops the set here.
  const built = [...solids(b.parts), ...builtSolids(o.modelled)];
  const { sheets, notes, per } = viewSheets(design, b.parts, b.notes, built, "Shop drawing sets");
  // Drawn plates (END-RESULT B5) get sheets of their own after the cut list, so where a note says it is stays true.
  const plates = plateGroups(platesOf(design.drawn));
  return { b, groups, left, sheets, notes, per, plates, plateSheets: plates.map((g) => plateSheet(g)), solidSheets: groups.map((g) => solidSheet(g)) };
}

/** laid: the same design's sheets, if they are laid out already. */
export async function shopDrawingSet(design: Design, o: SetOptions, laid?: LaidSet): Promise<Uint8Array> {
  const { b, groups, left, sheets, notes, per, plates, plateSheets, solidSheets } = laid ?? await layShopSet(design, o);
  // A design of solids alone has a cut list only when it buys something: its solids are on their own list.
  const cl = cutList(b.parts), some = b.parts.length > 0, png = o.cover ?? await renderCover(design, undefined, o.modelled);
  const doc = new PaperDocument({ size: [PAGE_W, PAGE_H], margin: 0, autoFirstPage: false, date: o.date, info: { Title: `${exportName(design)} - Shop Drawing`, Author: o.drawn, Creator: "Ivaldi CAD" } });
  // Each sheet's notes, and the sheets of notes alone that follow it when they are more than its block holds.
  const notesFrom = (sheet: number, all: string[][]) => {
    const on: NoteLine[][][] = [];
    for (const n of all) on.push(notePages(doc, n, sheet + on.flat().length, VIEW_AREA.y1 - VIEW_AREA.y0));
    return on;
  };
  const viewNotesOn = notesFrom(2, sheets.length ? notes.length > 1 ? [...spillNotes(doc, notes[0]!, notes[1]!), ...notes.slice(2)] : notes : []);
  // The cut list follows the cover and the view sheets: sheet 4 of most template sets, 7 of the platform bed's, 2 of a design
  // from scratch, and as many more as the view sheets' notes take sheets of their own.
  const cutAt = 2 + viewNotesOn.flat().length, cut = { build: design.qty, per }, cuts = some || cl.hardware.length ? cutSheetPages(b.parts, cut) : [];
  for (const l of viewNotesOn.flat(2)) if (l.text === "Cut list on sheet 4.") l.text = `Cut list on sheet ${cutAt}.`;
  const plateNotesOn = notesFrom(cutAt + cuts.length, plates.map((g) => plateNotes(g, design.qty, per)));
  const lists = Math.ceil(groups.length / LISTED), solidsAt = cutAt + cuts.length + plateNotesOn.flat().length + lists;
  const solidNotesOn = notesFrom(solidsAt, groups.map((g) => solidNotes(g, design.qty, per)));
  const solidOn = groups.map((_, i) => solidsAt + solidNotesOn.slice(0, i).flat().length);
  const count = solidsAt - 1 + solidNotesOn.flat().length;
  const field = (sheet: number, scale: string): TitleFields => ({
    project: o.project ?? "Gerarden Fabrication", title: exportName(design), drawn: o.drawn, date: o.date,
    // What the weight covers, in the cell (Dave, 9 Dec 2026): bought parts have no sourced weight (core WEIGHT_NOTE).
    scale, weight: cl.solids?.length ? solidWeight(cl).short : `${stockWeight(cl).toFixed(1)} lb steel+wood`, sheet, sheets: count,
  });

  const parts: Buffer[] = [];
  doc.on("data", (x: Buffer) => parts.push(x));
  const done = new Promise<void>((ok) => doc.on("end", ok));
  let at = 0;
  doc.addPage();
  drawCover(doc, png, field(++at, ""), coverImage(design.template));
  drawMark(doc);
  const next = (scale: string) => { doc.addPage(); drawSheet(doc, field(++at, scale)); drawMark(doc); };
  const drawViews = (s: ViewSheet, pages: NoteLine[][]) => pages.forEach((lines, k) => {
    next(k ? "" : s.scale);
    if (!k) drawViewSheet(doc, s);
    drawNoteLines(doc, lines, k ? VIEW_AREA.y1 : undefined);
  });
  sheets.forEach((s, i) => drawViews(s, viewNotesOn[i]!));
  cuts.forEach((_, k) => {
    next("");
    drawCutSheet(doc, b.parts, cut, k, cuts);
    // Above the tables, inside the frame; the count comes first, so a list of names too long for two lines still says how many.
    if (!k && left.length) doc.font("Helvetica-Bold").fontSize(10).fillColor("#C00000").text(solidsNotInText(left, "this drawing set"), CUT_COLUMNS.left.x0, PAGE_H - 758, { width: CUT_COLUMNS.right.x1 - CUT_COLUMNS.left.x0, height: 24, ellipsis: true }); // CAD: text size and place on the sheet, points
  });
  plateSheets.forEach((s, i) => drawViews(s, plateNotesOn[i]!));
  for (let k = 0; k < lists; k++) { next(""); drawSolidList(doc, groups, solidOn, per, k); }
  solidSheets.forEach((s, i) => drawViews(s, solidNotesOn[i]!));
  doc.end();
  await done;
  return new Uint8Array(Buffer.concat(parts));
}
