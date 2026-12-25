// Shop lists (HANDOFF 4.5c): the cut list per piece, the saw cut list across a
// whole job (steel only, as examples/scripts/shop-drawings/saw_cutlist.py makes
// it today), the steel list for Kyle and Tone and the buy list for Brandon (R80).
// All made from the part list through core's cutList, nothing else.
import { csvCell } from "./csvcell.ts";
import { modelledOf, solidSizes, type ShopSolid } from "./solids.ts";
import {
  CUT_ORDER, cutList, feet, fraction, fractionWithDecimal, howMade, nearestStep, planeFrame, planSticks, SOLID_MATERIALS, walk, sawnLength as sawn, STOCK, stickLength, toSixteenths, v,
  type CutList, type Design, type Part, type SteelLine,
  stockWeight, weightText,
} from "@gerarden-cad/core";
import { asSize } from "@gerarden-cad/core/rules/words";

// The stick plan lives in core, so the price buys the sticks this list pulls (QA M11).
export { planSticks };

export interface Piece { design: Design; parts: Part[]; qty?: number; /** Name in the saw list's [..] tags, e.g. "Queens". */ tag?: string; /** Its modelled solids and bought parts, for a design that has any (step 2.8d). */ solids?: readonly ShopSolid[] }

export interface SawRow { qty: number; length: number; lengthText: string; cut: string; where: string; tags: string }
/** stick: the stock length each cut comes from (0: one blank per cut, its length not given, so no drop). solid: a modelled one, at its finished size. */
export interface SawMember { member: string; pcs: number; rows: SawRow[]; stick: number; stickLabel: string; sticks: number[][]; solid?: true }
/** notHere: the solids we make that are neither sawn as listed nor cut on the laser, with why (step 2.8f). piece: which of several it is in. */
export interface SawList { members: SawMember[]; total: number; notHere: { name: string; why: string; piece?: string }[] }

const qtyOf = (p: Piece) => p.qty ?? p.design.qty;
const tagOf = (p: Piece) => p.tag ?? p.design.item;

export function drop(s: number[], stick: number, kerf = v("SAW_KERF")): number {
  return Math.max(0, toSixteenths(stick - s.reduce((n, y) => n + y, 0) - kerf * s.length) / 16);
}

/**
 * What a solid is sawn from, as far as its design says it, or why that is not known (step 2.8f). Only two ways of making one
 * leave no doubt (core howMade): turned all the way round one line, from round bar, and a square cornered block with only cuts
 * after it. Wood is asked the same. No stock size is picked: the list gives the finished size, and says so.
 * shortcut: only a solid that stands square to the piece; work out the size along its own sides when one at an angle is to be sawn.
 */
export function sawnFrom(design: Design, { line: { name, material, box } }: ShopSolid): Pick<SteelLine, "member" | "length"> | string {
  if (!SOLID_MATERIALS.has(material)) return `it is ${material}, and the design does not say what that is cut from`;
  const { drawn } = walk(design), steel = drawn.map((s) => (s.name === name ? { ...s, material: "steel" } : s)), how = howMade(name, steel);
  const step = drawn.find((s) => s.name === name)!, sketch = "sketch" in step && drawn.find((s) => s.name === step.sketch);
  if (how === "not known" || !sketch || sketch.kind !== "sketch" || !box) return "the design does not say what it is cut from: it is not a square cornered block with cuts in it, nor turned all the way round one line";
  const size = [0, 2, 4].map((i) => box[i + 1]! - box[i]!); // CAD: a box is x0 x1 y0 y1 z0 z1
  const label = `${material[0]!.toUpperCase()}${material.slice(1)}`;
  if (step.kind === "revolve") {
    const along = planeFrame(sketch.plane, [0, 0, 0], 0)[step.axis].findIndex((x) => Math.abs(x) > 0.5); // CAD: which way a unit axis points
    return { member: `${label} round, ${fractionWithDecimal(size[(along + 1) % 3]!)} across`, length: size[along]! }; // CAD: the next of the three axes
  }
  // A rectangle drawn at an angle in its sketch has a box bigger than itself.
  const used = Object.values(sketch.items).flatMap((i) => ("line" in i && !i.construction ? [i.line.map((p) => sketch.points[p]!)] : []));
  if (!used.every(([a, b]) => a!.some((x, i) => Math.abs(x - b![i]!) < 1e-6))) return "it stands at an angle to the piece, so its own size is not worked out"; // CAD: the same place, inches
  const [t, w, length] = size.sort((a, b) => a - b) as [number, number, number];
  return { member: `${label}, ${fractionWithDecimal(t)} x ${fractionWithDecimal(w)}`, length };
}

/** The saw cut list across every piece of a job: steel members, then straps from their blanks, then slide plates (R64), then the modelled solids that are sawn. */
export function sawList(pieces: Piece[]): SawList {
  // kind 0: sawn steel on 24 ft sticks; 1: straps on the strap blank; 2: slide plates, one to a Blum mount blank (R16); 3: modelled solids.
  type Acc = { member: string; kind: 0 | 1 | 2 | 3; order: number; rows: Map<string, SawRow & { counts: Map<string, number> }> }; // CAD: the kinds above
  const members = new Map<string, Acc>();
  const notHere: SawList["notHere"] = [];
  let order = 0;
  for (const pc of pieces) {
    const cl = cutList(pc.parts);
    // A drawn member keeps its exact length and a row of its own for it, as the cut list has it; a template's is cut to 1/16.
    const drawn = new Set(pc.parts.filter((p) => p.role.startsWith("drawn.")).map((p) => p.id));
    const add = (lines: SteelLine[], kind: Acc["kind"]) => {
      for (const l of lines) {
        let m = members.get(l.member);
        if (!m) members.set(l.member, m = { member: l.member, kind, order: order++, rows: new Map() });
        const length = drawn.has(l.ids[0]!) ? nearestStep(l.length, 1e5) / 1e5 : sawn(l.length); // CAD: far under what a saw can cut
        const key = `${l.cut}|${length}`;
        const n = l.qty * qtyOf(pc);
        let r = m.rows.get(key);
        if (!r) m.rows.set(key, r = { qty: 0, length, lengthText: fractionWithDecimal(length), cut: l.cut, where: l.where, tags: "", counts: new Map() });
        else if (!r.where.split("; ").includes(l.where)) r.where += `; ${l.where}`;
        r.qty += n;
        r.counts.set(tagOf(pc), (r.counts.get(tagOf(pc)) ?? 0) + n);
      }
    };
    add(cl.steel, 0);
    add(cl.straps, 1);
    add(cl.slidePlates, 2);
    for (const s of modelledOf(pc.solids)) {
      if (s.flat) continue; // the laser cuts it
      const from = sawnFrom(pc.design, s), { id, name } = s.line;
      if (typeof from === "string") { notHere.push({ name, why: from, ...(pieces.length > 1 ? { piece: tagOf(pc) } : {}) }); continue; }
      drawn.add(id);
      add([{ ...from, ids: [id], qty: 1, lengthText: "", cut: "90/90", where: name }], 3); // CAD: both ends square, and the kind above
    }
  }
  const out: SawMember[] = [...members.values()].sort((a, b) => a.kind - b.kind || a.order - b.order).map((m) => {
    const rows = [...m.rows.values()]
      .sort((a, b) => CUT_ORDER.indexOf(a.cut) - CUT_ORDER.indexOf(b.cut) || b.length - a.length)
      .map(({ counts, ...r }) => ({ ...r, tags: [...counts].map(([t, n]) => `${t} ${n}`).join(", ") }));
    const cuts = rows.flatMap((r) => Array<number>(r.qty).fill(r.length));
    // A slide plate's blank is tapped for its slide, so each plate is cut from its own blank (R16). The blank's length is not
    // in the house docs (18, 20, 24 or 26), so stick is 0: no drop is worked out.
    if (m.kind === 2) return { member: m.member, pcs: cuts.length, rows, stick: 0, stickLabel: "Blum mount blank, one per plate", sticks: cuts.map((c) => [c]) };
    if (m.kind === 3) return { member: m.member, pcs: cuts.length, rows, stick: 0, stickLabel: "finished size, stock not picked", sticks: cuts.map((c) => [c]), solid: true }; // CAD: the kind above
    // Each member on the stick its stock is bought in (channel on 20 ft, tube and angle on 24 ft, straps on the blank).
    const st = [...STOCK.values()].find((x) => x.label === m.member);
    const stick = st ? stickLength(st) : m.kind === 1 ? v("STRAP_BLANK") : v("STICK_LENGTH");
    return { member: m.member, pcs: cuts.length, rows, stick, stickLabel: m.kind === 1 ? `${fraction(stick)}" strap blank` : `${feet(stick)}' stick`, sticks: planSticks(cuts, stick) };
  });
  return { members: out, total: out.reduce((n, m) => n + m.pcs, 0), notHere };
}

/** The heading over the stock to pull: the shop's own stick and kerf. */
export const stockHeading = (): string => `${feet(v("STICK_LENGTH"))}' sticks unless noted, ${asSize(v("SAW_KERF"))}" kerf, longest cuts first`;

/** What the printed list says of its solids: none when it has none. */
export const sawSolidWords = (s: SawList): string[] => [
  ...(s.members.some((m) => m.solid) ? ["Modelled parts are listed at their finished size: pick the stock, and leave what the work on it needs."] : []),
  ...s.notHere.map(({ name, why, piece }) => `Not on this list: ${name}${piece ? ` [${piece}]` : ""}, as ${why}.`),
];

/** "3 @ 80-5/8, 1 @ 44  drop 1-5/8", as the shop's stick plan reads. */
export function stickText(s: number[], stick: number): string {
  const sizes = [...new Set(s)].sort((a, b) => b - a);
  const cuts = sizes.map((l) => `${s.filter((x) => x === l).length} @ ${fractionWithDecimal(l)}`).join(", ");
  // stick 0: a blank whose length the docs do not give (a slide plate's), so no drop.
  return stick ? `${cuts}  drop ${fraction(drop(s, stick))}` : cuts;
}

// ---- CSV ------------------------------------------------------------------

export const csv = (rows: (string | number)[][]) => rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";

export function sawListCSV(s: SawList): string {
  const rows: (string | number)[][] = [["Member", "Qty", "Length", "Length (in)", "Cut", "Where it goes", "Pieces"]];
  for (const m of s.members) for (const r of m.rows) rows.push([m.member, r.qty, r.lengthText, r.length, r.cut, r.where, r.tags]);
  rows.push([], ["Member", "Stock", "Sticks", "Stick plan"]);
  for (const m of s.members) rows.push([m.member, m.stickLabel, m.sticks.length, m.sticks.map((x, i) => `#${i + 1}: ${stickText(x, m.stick)}`).join(" | ")]);
  rows.push([], ["Total pieces", s.total], ...sawSolidWords(s).map((t) => [t]));
  return csv(rows);
}

/**
 * What a piece with a solid or a bought part weighs, for its cut list and its title block: in full as the cutlist command
 * says it, and short for the title block's cell. What nobody can weigh is never 0.
 */
export function solidWeight(c: CutList): { full: string; short: string } {
  const none = (c.solids ?? []).filter((s) => s.weightLb === null).length, full = weightText(c.weightLb, c.solids);
  return { full, short: !none ? full : c.weightLb > 0 ? `${full.split(" for the parts")[0]}, ${none} not weighed` : "weight not known" };
}

/** One piece's cut list (R64 order) as a CSV with a section column. */
export function cutListCSV(c: CutList, solids: readonly ShopSolid[] = []): string {
  const rows: (string | number)[][] = [["Section", "Qty", "Member or part", "Size or length", "Cut", "Where it goes"]];
  for (const l of c.steel) rows.push(["Steel", l.qty, l.member, l.lengthText, l.cut, l.where]);
  for (const l of c.straps) rows.push(["Straps", l.qty, l.member, l.lengthText, l.cut, l.where]);
  for (const l of c.slidePlates) rows.push(["Slide plates", l.qty, l.member, l.lengthText, l.cut, l.where]);
  for (const l of c.laser) rows.push(["Laser", l.qty, l.material, l.sizeText, `${l.holes} holes`, l.where]);
  for (const l of c.wood) rows.push(["Wood", l.qty, l.part, l.sizeText, "", l.where]);
  for (const l of c.drawerBoxes) rows.push(["Drawer boxes", l.qty, l.size, "", "", `${l.where} (ordered by ${l.orderedBy})`]);
  for (const l of c.hardware) rows.push(["Hardware", l.qty, l.item, "", "", `${l.where} (ordered by ${l.orderedBy})`]);
  const laser = new Map(solids.map((s) => [s.line.name, s.flat?.label])), all = c.solids ?? [], made = all.filter((s) => !s.bought);
  for (const s of made) rows.push(["Modelled", 1, `${s.name}, ${s.material}`, solidSizes(s).join(" x "), laser.get(s.name) ? `laser, ${laser.get(s.name)}` : s.made === "not known" ? "" : s.made, s.weightLb === null ? `not weighed: ${s.why}` : `${s.weightLb.toFixed(2)} lb`]); // CAD: a design with a solid is weighed to 0.01 lb
  rows.push([], all.length ? ["Weight", solidWeight(c).full] : ["Weight (lb)", Math.round(stockWeight(c) * 10) / 10]);
  return csv(rows);
}

// ---- who orders what (R80) --------------------------------------------------

/** A solid's material is typed as anyone likes, so a metal is known by the word: "4140 steel". Anything else is Brandon's. */
const METAL = /\b(steel|stainless|alumin(i)?um|brass|bronze|copper|iron|titanium)\b/i;

export interface OrderRow { qty: number; what: string; size: string; pieces: string }
export interface OrderLists { kyleTone: OrderRow[]; brandon: OrderRow[]; electrician: OrderRow[] }

/**
 * The steel list for Kyle and Tone (sticks and strap blanks to pull, laser sheet,
 * their hardware) and the buy list for Brandon (wood and his hardware), per R80;
 * and the lights' parts for our electrician, who wires them (R63; Dave 2026-12-11).
 */
export function orderLists(pieces: Piece[]): OrderLists {
  const saw = sawList(pieces);
  const kyleTone: OrderRow[] = saw.members.filter((m) => !m.solid).map((m) => ({ qty: m.sticks.length, what: m.member, size: m.stickLabel, pieces: `${m.pcs} cuts` }));
  const brandon: OrderRow[] = [], electrician: OrderRow[] = [];
  const add = (list: OrderRow[], what: string, size: string, n: number, tag: string) => {
    const r = list.find((x) => x.what === what && x.size === size);
    if (r) { r.qty += n; r.pieces = r.pieces.includes(tag) ? r.pieces : `${r.pieces}, ${tag}`; }
    else list.push({ qty: n, what, size, pieces: tag });
  };
  for (const pc of pieces) {
    const cl = cutList(pc.parts), n = qtyOf(pc), t = tagOf(pc);
    for (const l of cl.laser) add(kyleTone, `${l.material} laser`, l.sizeText, l.qty * n, t);
    for (const l of cl.wood) add(brandon, l.part, l.sizeText, l.qty * n, t);
    for (const l of cl.drawerBoxes) add(l.orderedBy === "Brandon" ? brandon : kyleTone, "Drawer box, maple dovetail", l.size, l.qty * n, t);
    for (const l of cl.hardware) add(l.orderedBy === "Brandon" ? brandon : l.orderedBy === "Electrician" ? electrician : kyleTone, l.item, "", l.qty * n, t);
    // A solid we make: from a laser sheet, or from stock nobody has picked yet, so its finished size is said (R80: metal is Kyle and Tone's, the rest Brandon's).
    for (const s of modelledOf(pc.solids)) {
      if (s.flat) add(kyleTone, `${s.flat.label} laser`, `${fractionWithDecimal(s.flat.profile.long)} x ${fractionWithDecimal(s.flat.profile.short)}`, n, t);
      else add(METAL.test(s.line.material) ? kyleTone : brandon, `${s.line.material} for ${s.line.name}`, `${solidSizes(s.line).join(" x ")} finished`, n, t);
    }
  }
  return { kyleTone, brandon, electrician };
}

export const orderCSV = (rows: OrderRow[]) => csv([["Qty", "What", "Size", "For"], ...rows.map((r) => [r.qty, r.what, r.size, r.pieces])]);

