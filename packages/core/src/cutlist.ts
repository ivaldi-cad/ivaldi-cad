// Cut list per R64 and case-goods-common section 8: steel by member size,
// grouped by cut angle (45/45, then 45/90, then 90/90; PLAN question 5 picks
// three groups), longest first, long-point lengths to 1/16 with the model
// decimal in brackets where it is not exact. Then laser sheet parts, wood and
// hardware. Straps get their own section after the laser parts (R36: they are
// cut from the 58" strap blank, not sawn from sticks). The cut list is made
// from the part list and nothing else.
import { cutCode, weight, type Part, type LinearPart, type SheetPart, type BoardPart, type PanelPart, type ItemPart } from "./part.ts";
import { stock, type ItemStock, type Stock } from "./stock.ts";
import { decimal, fractionWithDecimal, fraction, nearestStep, settled, toSixteenths } from "./units.ts";
import { v } from "./constants.ts";
import type { FlatPattern } from "./flat.ts";
import type { DrawnStep } from "./drawn.ts";
import { profileOf } from "./profile.ts";
import { materialOf, solidsWeight, solidsWith, type SolidPart } from "./solids.ts";

/** Every line names the parts it counts (ids), so the app can show them. */
export interface SteelLine { ids: string[]; qty: number; member: string; length: number; lengthText: string; cut: string; where: string }
export interface LaserLine { ids: string[]; qty: number; material: string; w: number; h: number; sizeText: string; holes: number; where: string }
export interface WoodLine { ids: string[]; qty: number; part: string; sizeText: string; length: number; where: string }
export interface ItemLine { ids: string[]; qty: number; item: string; orderedBy: string; where: string }
/** Expanded mesh, cut by hand from a sheet (R72): never a laser line, never a DXF. */
export interface MeshLine { ids: string[]; qty: number; sheet: string; w: number; h: number; sizeText: string; where: string }
/** A drawer box as Brandon orders it (R53, R64): "(x1) 34.34w x 12d x 5h", the width to two decimals (KNOWN-DIFFERENCES, Brandon 2 Dec). */
export interface BoxLine { ids: string[]; qty: number; size: string; line: string; orderedBy: string; where: string }
/**
 * R64's sections: steel by member, straps, slide plate lengths, laser parts, mesh by hand, wood with grain, drawer boxes, hardware.
 * Slide plates (saw cut from the Blum mount blank, R16) are not straps, and drawer boxes are not hardware.
 */
export interface CutList { steel: SteelLine[]; laser: LaserLine[]; straps: SteelLine[]; slidePlates: SteelLine[]; mesh: MeshLine[]; wood: WoodLine[]; drawerBoxes: BoxLine[]; hardware: ItemLine[];
  /** The modelled solids, one line each, two alike as well: the same volume does not make two of them one part. Left out when there are none.
   * A part bought with its supplier's file is among them for its weight, marked as bought: its line on the list is under hardware. */
  solids?: SolidPart[]; weightLb: number }

export const CUT_ORDER = ["45/45", "45/90", "90/90"];

/** Bigger members first: tubes by section size, then channel, then angle, then strap. */
export function memberRank(s: Stock): number[] {
  if (s.kind === "tube") return [0, -s.w * s.h, -s.w];
  if (s.kind === "channel") return [1, -s.w * s.h];
  if (s.kind === "angle") return [2, -s.a * s.b];
  if (s.kind === "strap") return [3, -s.w];
  return [4];
}
export const cmp = (a: number[], b: number[]) => { for (let i = 0; i < Math.max(a.length, b.length); i++) { const d = (a[i] ?? 0) - (b[i] ?? 0); if (d) return d; } return 0; };

export function cutList(parts: Part[]): CutList {
  const linear = parts.filter((x): x is LinearPart => x.shape === "linear");
  const isStrap = (p: LinearPart) => stock(p.stock).kind === "strap";
  const isPlate = (p: LinearPart) => p.stock.startsWith("slide plate");
  const solids = solidsWith(parts).map(({ check: _, ...line }) => line);
  const { hardware, ...others } = rest(parts);
  return {
    steel: steelLines(linear.filter((p) => !isStrap(p))),
    ...others, hardware: [...hardware, ...boughtLines(solids)],
    straps: steelLines(linear.filter((p) => isStrap(p) && !isPlate(p))),
    slidePlates: steelLines(linear.filter(isPlate)),
    ...(solids.length ? { solids } : {}),
    weightLb: parts.reduce((n, p) => n + weight(p), 0) + solidsWeight(solids),
  };
}

/** One line for the bought parts from one file with one material and one weight, with their count; any that differ are lines of their own. */
function boughtLines(solids: readonly SolidPart[]): ItemLine[] {
  const lines = new Map<string, ItemLine>(), { orderedBy } = stock("caster weibida 3") as ItemStock; // whoever orders the casters orders these
  for (const { id, name, bought, material, weightLb, box, notChecked } of solids) {
    if (!bought) continue;
    const key = JSON.stringify([bought.sha256, bought.unit, material, weightLb]), line = lines.get(key);
    if (line) { line.qty++; line.ids.push(id); line.where += `, ${name}`; continue; }
    // A material whose weight nobody has worked out yet (the page asks the server) says nothing of the weight.
    const lb = weightLb !== null ? `${decimal(weightLb)} lb each` : material !== "not known" && !box && !notChecked ? "" : "weight not known";
    lines.set(key, { ids: [id], qty: 1, item: [bought.name, material === "not known" ? "" : material, lb].filter(Boolean).join(", "), orderedBy, where: name });
  }
  return [...lines.values()];
}

const METALS: ReadonlySet<string> = new Set(["steel", "stainless steel", "aluminum", "brass"]);
/**
 * How a solid is made, said only where its steps leave no doubt: "turned" when every step turns a sketch all the way round
 * one and the same line, "machined from a block" when it starts as a square cornered block and every later step only takes
 * metal away. Anything else, and any wood, is "not known": a part with something joined on may as well be welded.
 */
export function howMade(name: string, drawn: readonly DrawnStep[]): string {
  const [first, ...later] = drawn.filter((s) => !s.off && s.kind !== "sketch" && (s.name === name || ("into" in s && s.into === name)));
  const sketchOf = (s: { sketch: string }) => { const k = drawn.find((d) => d.name === s.sketch); return k?.kind === "sketch" ? k : undefined; };
  if (!first || !METALS.has(materialOf(first))) return "not known";
  if (first.kind === "revolve") {
    const line = (s: DrawnStep) => { const k = s.kind === "revolve" && (s.angle ?? 360) === 360 && sketchOf(s); return k ? JSON.stringify([k.plane, k.at, (s as { axis: string }).axis]) : ""; }; // CAD: degrees, all the way round
    return line(first) && later.every((s) => line(s) === line(first)) ? "turned" : "not known";
  }
  if (first.kind !== "extrude") return "not known";
  const sketch = sketchOf(first), sides = sketch ? profileOf(sketch).outline.outer : [];
  const way = sides.map((e) => { const [x, y] = [e.b[0] - e.a[0], e.b[1] - e.a[1]], l = Math.hypot(x, y); return [x / l, y / l] as const; });
  const square = sides.length === 4 && sides.every((e) => e.kind === "line") && way.every(([x, y], i) => { const [u, w] = way[(i + 1) % 4]!; return Math.abs(x * u + y * w) < 1e-9; }); // CAD: a block has four sides, square to 1e-9
  const takesAway = (s: DrawnStep) => s.kind === "hole" || s.kind === "chamfer" || s.kind === "fillet" || ((s.kind === "extrude" || s.kind === "revolve" || s.kind === "combine") && s.op === "cut");
  return square && later.every(takesAway) ? "machined from a block" : "not known";
}

/**
 * The stick plan, as saw_cutlist.py plan(): first fit, longest first, each cut on the first
 * stick it fits with one kerf per cut already on it. The saw list (shop) and the steel bought
 * for a design both use this one, so the sticks bought are the sticks Kyle pulls.
 */
export function planSticks(cuts: number[], stick: number, kerf = v("SAW_KERF")): number[][] {
  const sticks: number[][] = [];
  for (const c of [...cuts].sort((a, b) => b - a)) {
    if (c > stick + 1e-9) throw new Error(`a ${fraction(c)} cut is longer than the ${fraction(stick)} stock`);
    const s = sticks.find((x) => x.reduce((n, y) => n + y, 0) + kerf * x.length + c <= stick + 1e-9);
    if (s) s.push(c); else sticks.push([c]);
  }
  return sticks;
}

/** The length the saw cuts: the cut list's sixteenth. */
export const sawnLength = (l: number) => toSixteenths(l) / 16;

// A template's parts say "where it goes", and that splits its lines. A drawn part's "where" is its own name, which no other
// drawn part has, so alike drawn parts are one line with every name on it (E19); what still tells two pieces apart is said here.
const isDrawn = (p: Part) => p.role.startsWith("drawn.");
function alike(p: LinearPart | SheetPart | PanelPart): string {
  if (!isDrawn(p)) return p.where;
  // A sketched plain rectangle (four lines, every corner a corner of its box) is the same plate as one drawn as a form.
  const o = p.shape === "sheet" ? p.outline : undefined;
  const plain = p.shape === "sheet" && o?.outer.length === 4 && !o.holes.length && o.outer.every((e) => e.kind === "line" && [r5(0), r5(p.w)].includes(r5(e.a[0])) && [r5(0), r5(p.h)].includes(r5(e.a[1]))); // CAD: a rectangle has four sides
  const piece = p.shape === "linear" ? endsKey(p) : p.shape === "sheet" ? [p.r, p.notches, p.diamonds, ...(!o || plain ? [] : [o.outer, o.holes])] : null;
  return JSON.stringify(["drawn", p.finish, p.color, piece], (_k, x) => typeof x === "number" ? r5(x) : x);
}
// A drawn size is not rounded to a sixteenth first: two drawn parts share a line only at the same real size (E19).
const lineSize = (p: Part, x: number) => (isDrawn(p) ? r5(x) : toSixteenths(x));
const named = (line: { where: string }, p: Part) => { if (isDrawn(p)) line.where += `, ${p.where}`; };

/**
 * A drawn stick's ends, the same for two that are one piece rolled or turned end for end. The cut code alone calls a
 * trapezoid and a parallelogram both 45/45.
 */
function endsKey(p: LinearPart): string {
  const s = stock(p.stock);
  const faces = ["-y", "-z", "+y", "+z"];
  const rolls = s.kind === "tube" && s.w === s.h ? [0, 1, 2, 3] : s.kind === "tube" || s.kind === "strap" ? [0, 2] : [0]; // CAD: a square stick reads the same a quarter turn round, another a half turn
  // How a face moves when the stick is turned end for end; an angle with unequal legs cannot be.
  const turned = s.kind !== "angle" ? (f: number) => (f % 2 ? f : f ^ 2) : s.a === s.b ? (f: number) => f ^ 1 : undefined;
  const ends = p.ends.map((e) => (e.angle === 45 ? faces.indexOf(e.long) : -1)); // CAD: a mitre is 45
  return rolls.flatMap((r) => {
    const [a, b] = ends.map((f) => (f < 0 ? f : (f + r) % 4)) as [number, number]; // CAD: a stick has four faces
    return turned ? [`${a},${b}`, `${b < 0 ? b : turned(b)},${a < 0 ? a : turned(a)}`] : [`${a},${b}`];
  }).sort()[0]!;
}

function steelLines(linear: LinearPart[]): SteelLine[] {
  const steel = new Map<string, SteelLine & { rank: number[] }>();
  for (const p of linear) {
    const s = stock(p.stock);
    const cut = cutCode(p);
    const key = [s.id, cut, lineSize(p, p.length), alike(p)].join("|");
    const line = steel.get(key);
    if (line) { line.qty++; line.ids.push(p.id); named(line, p); }
    else steel.set(key, { ids: [p.id], qty: 1, member: s.label, length: p.length, lengthText: fractionWithDecimal(p.length), cut, where: p.where, rank: memberRank(s) });
  }
  return [...steel.values()]
    .sort((a, b) => cmp(a.rank, b.rank) || CUT_ORDER.indexOf(a.cut) - CUT_ORDER.indexOf(b.cut) || b.length - a.length)
    .map(({ rank: _r, ...l }) => l);
}

/** To 1e-5 in: far under any size the shop draws (1/64 is 0.0156) and far over float noise. */
const r5 = (x: number) => String(nearestStep(x, 1e5) / 1e5);

/** A sheet part's holes and slots, to 1e-5 in: the same size with them in other places is another part, laser or mesh. */
function cutouts(p: SheetPart): string {
  const holes = p.holes.map((o) => [o.x, o.y, o.d].map(r5).join(",")).sort().join(";");
  return `${holes}|${(p.slots ?? []).map((o) => [o.x, o.y, o.w, o.h, o.r].map(r5).join(",")).sort().join(";")}`;
}

/** A drawer box's width, depth and height off its own bodies. The order and the drawers note both read them here. */
export function boxSize(p: ItemPart): [w: number, d: number, h: number] {
  const b = p.bodies ?? [];
  if (!b.length) throw new Error(`${p.name}: a drawer box with no bodies has no size to order`);
  const ext = (i: 0 | 2 | 4) => settled(Math.max(...b.map((q) => q.box[i + 1]!)) - Math.min(...b.map((q) => q.box[i])));
  return [ext(0), ext(2), ext(4)]; // CAD: a box is x0, x1, y0, y1, z0, z1
}
/** A size of a drawer box as Brandon orders it, to two decimals (R53, R64). */
export const orderedSize = (inches: number): number => nearestStep(inches, 100) / 100; // CAD: two decimals

function rest(parts: Part[]): Pick<CutList, "laser" | "mesh" | "wood" | "drawerBoxes" | "hardware"> {
  const handCut = (p: SheetPart) => { const s = stock(p.stock); return s.kind === "sheet" && s.handCut === true; };
  const mesh = new Map<string, MeshLine>();
  for (const p of parts.filter((x): x is SheetPart => x.shape === "sheet" && handCut(x))) {
    const s = stock(p.stock);
    const key = [s.id, lineSize(p, p.w), lineSize(p, p.h), cutouts(p), alike(p)].join("|");
    const line = mesh.get(key);
    if (line) { line.qty++; line.ids.push(p.id); named(line, p); }
    else mesh.set(key, { ids: [p.id], qty: 1, sheet: s.label, w: p.w, h: p.h, sizeText: `${fractionWithDecimal(p.w)} x ${fractionWithDecimal(p.h)}`, where: p.where });
  }
  const laser = new Map<string, LaserLine>();
  const bent: BentItem[] = [];
  for (const p of parts.filter((x): x is SheetPart => x.shape === "sheet" && !handCut(x))) {
    if (p.sheetMetal) {
      bent.push({ id: p.id, stock: p.stock, flat: p.sheetMetal.flat, where: p.where, ...(isDrawn(p) ? { alike: alike(p) } : {}) });
      continue;
    }
    const s = stock(p.stock);
    // One line per laser part: sizes and holes to 1e-5 in, as the laser pack groups its files, so float noise
    // (15.01875 and 15.018749999999997) is one part, and the same size with its holes in other places is two.
    const key = [s.id, r5(p.w), r5(p.h), cutouts(p), alike(p)].join("|");
    const line = laser.get(key);
    if (line) { line.qty++; line.ids.push(p.id); named(line, p); }
    else laser.set(key, { ids: [p.id], qty: 1, material: s.label, w: p.w, h: p.h, sizeText: `${fractionWithDecimal(p.w)} x ${fractionWithDecimal(p.h)}`, holes: p.holes.length, where: p.where });
  }

  const wood = new Map<string, WoodLine>();
  for (const p of parts.filter((x): x is BoardPart => x.shape === "board")) {
    const s = stock(p.stock);
    if (s.kind !== "wood") continue;
    const key = [s.id, toSixteenths(p.length), p.where].join("|");
    const line = wood.get(key);
    if (line) { line.qty++; line.ids.push(p.id); }
    else wood.set(key, { ids: [p.id], qty: 1, part: s.label, length: p.length, sizeText: `${fraction(s.w)} x ${fraction(s.t)} x ${fractionWithDecimal(p.length)}`, where: p.where });
  }
  for (const p of parts.filter((x): x is PanelPart => x.shape === "panel")) {
    const s = stock(p.stock);
    if (s.kind !== "wood") continue;
    const key = [s.id, "panel", lineSize(p, p.w), lineSize(p, p.h), p.grain, alike(p)].join("|");
    const line = wood.get(key);
    if (line) { line.qty++; line.ids.push(p.id); named(line, p); }
    else wood.set(key, { ids: [p.id], qty: 1, part: `${s.label} panel, ${p.grain}`, length: Math.max(p.w, p.h), sizeText: `${fractionWithDecimal(p.w)} x ${fractionWithDecimal(p.h)} x ${fraction(s.t)}`, where: p.where });
  }

  // Drawer boxes (R53, R64): W x D x H off the box's own bodies, to two decimals, one line per size.
  const boxes = new Map<string, BoxLine>();
  for (const p of parts.filter((x): x is ItemPart => x.shape === "item" && x.stock === "drawer box")) {
    const [w, d, h] = boxSize(p).map(orderedSize), size = `${w}w x ${d}d x ${h}h`;
    const line = boxes.get(`${size}|${p.where}`);
    if (line) { line.qty += p.qty; line.ids.push(p.id); }
    else boxes.set(`${size}|${p.where}`, { ids: [p.id], qty: p.qty, size, line: "", orderedBy: p.orderedBy, where: p.where });
  }
  for (const l of boxes.values()) l.line = `(x${l.qty}) ${l.size}`;

  const hardware = new Map<string, ItemLine>();
  for (const p of parts.filter((x): x is ItemPart => x.shape === "item" && x.stock !== "drawer box")) {
    // One line per item, name and where it goes: door handles and drawer handles are two lines.
    const key = [p.stock, p.name, p.where].join("\n");
    const line = hardware.get(key);
    if (line) { line.qty += p.qty; line.ids.push(p.id); }
    else hardware.set(key, { ids: [p.id], qty: p.qty, item: p.name, orderedBy: p.orderedBy, where: p.where });
  }

  return {
    laser: [...laser.values(), ...bentList(bent).lines.map((l) => ({ ...l, where: `${l.where} (bent)` }))],
    mesh: [...mesh.values()].sort((a, b) => b.w * b.h - a.w * a.h),
    wood: [...wood.values()].sort((a, b) => b.length - a.length),
    drawerBoxes: [...boxes.values()],
    hardware: [...hardware.values()],
  };
}

// ---- sheet metal (D7): a bent part is cut flat, so it is listed at its flat size and weighed by its flat's steel.
/** `alike`: a drawn part's, in place of "where" in what makes a line; the line then carries every name. */
export interface BentItem { id: string; stock: string; flat: FlatPattern; where: string; alike?: string }
export interface BentLine extends LaserLine { bends: number }

// Same cut and same folds: the outline and each bend line to 1e-5 in, with the outline's own id left out.
const shapeKey = (f: FlatPattern) => JSON.stringify([f.outline.outer, f.outline.holes, f.bends.map((b) => [b.edge, b.a, b.b, b.angle, b.way])], (_k, x) => typeof x === "number" ? r5(x) : x);

export function bentList(items: BentItem[]): { lines: BentLine[]; weightLb: number } {
  const lines = new Map<string, BentLine>();
  let weightLb = 0;
  for (const it of items) {
    const s = stock(it.stock);
    if (s.kind !== "sheet" || s.lbPerSqFt !== undefined) throw new Error(`${it.id}: ${it.stock} is not solid sheet stock`);
    weightLb += it.flat.area * s.t * v("STEEL_DENSITY");
    const key = [s.id, r5(it.flat.w), r5(it.flat.h), shapeKey(it.flat), it.alike ?? it.where].join("|");
    const line = lines.get(key);
    if (line) { line.qty++; line.ids.push(it.id); if (it.alike !== undefined) line.where += `, ${it.where}`; }
    else lines.set(key, { ids: [it.id], qty: 1, material: s.label, w: it.flat.w, h: it.flat.h, sizeText: `${fractionWithDecimal(it.flat.w)} x ${fractionWithDecimal(it.flat.h)}`, holes: it.flat.holeCount ?? 0, where: it.where, bends: it.flat.bends.length });
  }
  return { lines: [...lines.values()], weightLb };
}
