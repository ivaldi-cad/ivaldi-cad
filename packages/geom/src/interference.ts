// Interference and the connection graph (HANDOFF 4.3).
//   Interference: two parts may touch but not overlap. A pair fails when the
//     shared volume is over 0.001 in3 or one goes into the other more than
//     0.002" (mitred welds in floating point leave tiny overlaps).
//   Connection graph: two parts are joined when they touch (within 0.002").
//     Steel is welded or bolted, so any touch joins it. A loose board (a bed
//     slat) is held only by what it sits on: its touches count only where
//     they bear, flat and level, one part on the other. A piece with more
//     than one island has a part, or a group, floating.
//   Bought items with bodies (glass, drawer boxes, hinges, handles, magnets)
//     are in the overlap check too (QA 2026-12-09, M17), each item as one
//     thing; they are not in the connection graph. A bolt body in a sheet's own
//     hole, the one it threads into, is not a clash with that sheet (inOwnHole).
import { cross, toWorld, worldBox, type Box, type ItemBody, type ItemPart, type Part, type Vec3 } from "@gerarden-cad/core/part";
import type { SolidPart } from "@gerarden-cad/core/solids";
import { stock } from "@gerarden-cad/core/stock";
import { boxPoly, clipAll, dot, planesOf, vertices, volume, extent, type Plane } from "./convex.ts";
import { isSolid, pieces, type Piece, type Solid } from "./shape.ts";

export const OVERLAP_IN3 = 0.001;
export const PENETRATION_IN = 0.002;
export const TOUCH_IN = 0.002;

export interface Overlap { volume: number; depth: number }
export interface Clash extends Overlap { a: string; b: string }

/** Shared volume of two convex pieces and how far one goes into the other. */
export function overlap(a: Piece, b: Piece, corners?: Vec3[]): Overlap {
  const o = clipAll(a.poly, b.planes, 0, corners);
  if (o.faces.length < 4) return { volume: 0, depth: 0 };
  const vol = volume(o);
  if (vol <= 0) return { volume: 0, depth: 0 };
  let depth = Infinity;
  const at = vertices(o);
  for (const pl of [...a.planes, ...b.planes]) depth = Math.min(depth, extent(at, pl.n));
  return { volume: vol, depth };
}

export type Contact = "none" | "touch" | "bears";

/** How two pieces meet: not at all, touching (within `gap`), or bearing level, one on the other. */
export function contact(a: Piece, b: Piece, gap = TOUCH_IN, corners?: Vec3[]): Contact {
  const slab = clipAll(a.poly, b.planes, gap, corners);
  if (slab.faces.length < 4) return "none";
  const [x0, x1, y0, y1, z0, z1] = boxOf(vertices(slab)) as [number, number, number, number, number, number];
  return meetsAs(x1 - x0, y1 - y0, z1 - z0, gap);
}
const meetsAs = (x: number, y: number, z: number, gap: number): Contact => z <= 2 * gap + 1e-9 && x > 2 * gap && y > 2 * gap ? "bears" : "touch";
/** contact() for a piece by its box and one by its ends, both of them square boxes, as most steel in a case is: what is left between the ends, without cutting anything. */
function boxContact(box: readonly number[], ends: readonly number[], gap = TOUCH_IN): Contact {
  const [x, y, z] = [0, 1, 2].map((i) => Math.min(box[2 * i + 1]!, ends[2 * i + 1]! + gap) - Math.max(box[2 * i]!, ends[2 * i]! - gap)) as [number, number, number]; // CAD: places in a box
  return Math.min(x, y, z) <= 1e-9 ? "none" : meetsAs(x, y, z, gap); // CAD: what clip() cuts to
}
/**
 * Whether contact() is sure to say "touch", by the corners alone, as at most mitres and tube ends of a case: what the two share
 * reaches from one corner to another well over the height that counts as level. A corner of a counts when it is well inside b with
 * the gap round it, and one of b when it is in or on a: a point just inside a is then beside it, if a is blunt.
 */
function onlyTouches(a: Piece, b: Piece, gap = TOUCH_IN): boolean {
  let low = Infinity, high = -Infinity;
  const within = (corners: readonly Vec3[], planes: readonly Plane[], by: number) => {
    for (const q of corners) if (planes.every(({ n, d }) => dot(n, q) <= d + by)) { low = Math.min(low, q[2]); high = Math.max(high, q[2]); }
  };
  within(cornersOf(a), b.planes, gap / 2);
  if (high - low <= 4 * gap) within(cornersOf(b), a.planes, 1e-8); // CAD: twice what still counts as level; a hair of arithmetic
  return high - low > 4 * gap; // CAD: twice what still counts as level
}

/**
 * Whether a piece has no corner so sharp that a point within a hair of all its faces can still lie far past it, as at a needle's
 * tip. From any point on such a piece half the gap towards its middle is well inside it, a hundred times what clip() cuts to.
 */
function isBlunt(p: Piece, gap = TOUCH_IN): boolean {
  const corners = cornersOf(p), middle = [0, 1, 2].map((i) => corners.reduce((s, q) => s + q[i]!, 0) / corners.length) as unknown as Vec3; // CAD: three axes
  const deep = Math.min(...p.planes.map(({ n, d }) => d - dot(n, middle))), far = Math.max(...corners.map((q) => Math.hypot(q[0] - middle[0], q[1] - middle[1], q[2] - middle[2])));
  return deep * gap / 2 > 1.2e-7 * far; // CAD: half the gap; a hundred times what clip() cuts to, and the hair onlyTouches() gives
}

/** Which axis a face is exactly square to, 0, 1 or 2, or -1: a turn of 1e-9 still leaves n[i] at 1, one of 3 degrees about Z a hair under it. */
const squareTo = (n: Vec3) => [0, 1, 2].findIndex((i) => Math.abs(n[i]!) === 1 && n[(i + 1) % 3] === 0 && n[(i + 2) % 3] === 0); // CAD: three axes
/**
 * Where a piece ends along X, Y and Z, by its own faces that are exactly square to them; open where it has none. A face a hair
 * off is not taken: along its length it stands somewhere else, the further out the more.
 */
function squareEnds(planes: readonly Plane[]): number[] {
  const e = [-Infinity, Infinity, -Infinity, Infinity, -Infinity, Infinity]; // laid out as a box: x0 x1 y0 y1 z0 z1
  for (const { n, d } of planes) {
    const i = squareTo(n);
    if (i < 0) continue;
    if (n[i]! > 0) e[2 * i + 1] = Math.min(e[2 * i + 1]!, d); // CAD: places in a box
    else e[2 * i] = Math.max(e[2 * i]!, -d); // CAD: places in a box
  }
  return e;
}
/** Whether a box is outside those ends, or outside another box, on one side at least, each moved out by so much: the two then share nothing. */
const outside = (box: readonly number[], ends: readonly number[], by: number) =>
  box[1]! <= ends[0]! - by || box[0]! >= ends[1]! + by || box[3]! <= ends[2]! - by || box[2]! >= ends[3]! + by || box[5]! <= ends[4]! - by || box[4]! >= ends[5]! + by; // CAD: places in a box
/** Whether contact() could say "bears": not where those faces leave a strip too narrow, as two upright sheets side by side do. */
const mayBear = (box: readonly number[], ends: readonly number[], gap = TOUCH_IN) => [0, 1].every((i) =>
  Math.min(box[2 * i + 1]!, ends[2 * i + 1]! + gap) - Math.max(box[2 * i]!, ends[2 * i]! - gap) > 2 * gap - 1e-6); // CAD: places in a box; a hair to the safe side: a pair in doubt is worked out
/** Whether a piece stands straight up, each face exactly upright or exactly level: what two such pieces share is then as high as their heights share, all over. */
const upright = (p: Piece) => p.planes.every(({ n }) => n[2] === 0 || squareTo(n) === 2);
/** Whether two upright pieces share more height than counts as level, so that contact() cannot say "bears". */
const sharesHeight = (box: readonly number[], ends: readonly number[], gap = TOUCH_IN) =>
  Math.min(box[5]!, ends[5]! + gap) - Math.max(box[4]!, ends[4]! - gap) > 2 * gap + 1e-6; // CAD: places in a box; a hair to the safe side

/** Whether a piece is a box square to X, Y and Z: six faces, each exactly so. */
const isBox = (p: Piece, ends: readonly number[]) => p.planes.length === 6 && ends.every(Number.isFinite); // CAD: faces of a box

/** pieces: made when first asked for, as a part whose pairs are all known needs none. */
interface Item { part: Solid; box: number[]; readonly pieces: Piece[] }
/** A bought item that has a body (glass, a drawer box, a hinge, a handle, a catch magnet): its bodies as boxes, one piece each. */
interface Bought { part: ItemPart; box: number[]; pieces: Piece[] }

function prepare(parts: Part[]): Item[] {
  return parts.filter(isSolid).map((part) => {
    let made: Piece[] | undefined;
    return { part, box: [...worldBox(part)], get pieces() { return made ??= pieces(part); } };
  });
}

/** A world box as one convex piece. */
export function boxPiece(b: Box): Piece {
  const poly = boxPoly(b);
  return { poly, planes: planesOf(poly) };
}
const unionBox = (bs: readonly Box[]): number[] => [0, 1, 2, 3, 4, 5].map((i) => (i % 2 ? Math.max(...bs.map((b) => b[i]!)) : Math.min(...bs.map((b) => b[i]!))));

/**
 * The bought items that have bodies (QA 2026-12-09, M17). Each item's bodies are one thing: they are never tried against each
 * other (a hinge's pin stands inside its own barrel, a drawer box's bottom inside its sides), only against every other part and item.
 */
export function boughtBodies(parts: Part[]): Bought[] {
  return parts.filter((p): p is ItemPart => p.shape === "item" && (p.bodies?.length ?? 0) > 0)
    .map((part) => ({ part, box: unionBox(part.bodies!.map((b) => b.box)), pieces: part.bodies!.map((b) => boxPiece(b.box)) }));
}

/**
 * A bolt in its own hole: a body that is a bolt, its axis square to a sheet and on one of the sheet's hole centres, running
 * through the sheet's thickness, no wider than the hole plus 1/16 (a tapped hole's drill is under the bolt by its thread: the 5/16-18
 * tie bolt in its 0.257 tap drill, Client A's standing hutch). A sheet's pieces leave its holes in, so without this the bolt it
 * threads into would read as a clash.
 */
function inOwnHole(body: ItemBody, s: Part): boolean {
  if (body.what !== "bolt" || s.shape !== "sheet" || !s.holes.length) return false;
  const st = stock(s.stock), t = st.kind === "sheet" ? st.t : NaN;
  const n = cross(s.place.x, s.place.y), ax = [0, 1, 2].find((i) => Math.abs(Math.abs(n[i]!) - 1) < 1e-9);
  if (ax === undefined) return false;
  const b = body.box, across = [0, 1, 2].filter((i) => i !== ax);
  return s.holes.some((h) => {
    const c0 = toWorld(s.place, [h.x, h.y, 0]), c1 = toWorld(s.place, [h.x, h.y, t]);
    const on = across.every((i) => Math.abs((b[2 * i]! + b[2 * i + 1]!) / 2 - c0[i]!) < TOUCH_IN && b[2 * i + 1]! - b[2 * i]! <= h.d + 0.0625 + 1e-9);
    return on && b[2 * ax]! <= Math.min(c0[ax]!, c1[ax]!) + TOUCH_IN && b[2 * ax + 1]! >= Math.max(c0[ax]!, c1[ax]!) - TOUCH_IN;
  });
}

const cornersOf = (p: Piece) => p.corners ?? vertices(p.poly);
/** A piece's world box, worked out once. */
const boxes = new WeakMap<Piece, number[]>();
function pieceBox(p: Piece): number[] {
  let b = boxes.get(p);
  if (!b) boxes.set(p, b = boxOf(cornersOf(p)));
  return b;
}
function boxOf(corners: readonly Vec3[]): number[] {
  const b = [Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity];
  for (const q of corners) for (let i = 0; i < 3; i++) { b[2 * i] = Math.min(b[2 * i]!, q[i]!); b[2 * i + 1] = Math.max(b[2 * i + 1]!, q[i]!); }
  return b;
}

const overlapOf = (as: Piece[], bs: Piece[]) => {
  let volume = 0, depth = 0;
  for (const pa of as) for (const pb of bs) { if (!near(pieceBox(pa), pieceBox(pb), TOUCH_IN)) continue; const o = overlap(pa, pb); volume += o.volume; depth = Math.max(depth, o.depth); }
  return { volume, depth };
};

export const near = (a: readonly number[], b: readonly number[], gap: number) =>
  a[0]! <= b[1]! + gap && b[0]! <= a[1]! + gap && a[2]! <= b[3]! + gap && b[2]! <= a[3]! + gap && a[4]! <= b[5]! + gap && b[4]! <= a[5]! + gap;

export interface Report {
  /** Pairs over the limits. */
  clashes: Clash[];
  /** The worst overlap found, whether or not it is over the limits. */
  worst: Clash | null;
  /** Pairs of parts that touch, and whether one bears on the other. */
  joints: { a: string; b: string; bears: boolean }[];
  /** Groups of part ids that touch each other and nothing else; one group means nothing floats. */
  islands: string[][];
  /** Bought items whose bodies were tried in the overlap check (M17). */
  bought: number;
}

/**
 * Pairs already worked out (speed, UI step 5, 12 Dec 2026). The app rebuilds the piece at every change of a setting, and
 * most parts come out the same. A pair's overlap and touch depend only on the two parts' convex pieces, and those only on
 * what each part says of itself and its stock's sizes. So a pair is kept by exactly that, each part's named by a number: a
 * part that differs in anything but its labels is worked out again, and one that only changed its finish or name is not.
 * A field not known here counts as shape, so a new one can cost time and never a wrong answer. Forgotten all at
 * once when it grows past PAIRS_KEPT pairs or KEYS_KEPT characters of shapes, so it holds a few designs' worth at most.
 */
interface PairResult { volume: number; depth: number; touch: boolean; bears: boolean }
const PAIRS_KEPT = 200_000;
const KEYS_KEPT = 40_000_000;
const known = new Map<string, number>();
let keyChars = 0;
const pairs = new Map<string, PairResult>();
let used = { workedOut: 0, reused: 0 };
/** Forget every pair worked out (the tests start from nothing with it). */
export function forgetPairs(): void { known.clear(); pairs.clear(); keyChars = 0; }
/** How many pairs of parts the last check worked out and how many it reused. */
export function pairsUsed(): { workedOut: number; reused: number } { return { ...used }; }
const LABELS = { id: 0, name: 0, role: 0, assembly: 0, finish: 0, color: 0, process: 0, orderedBy: 0, where: 0, laser: 0 }; // what a part is called and who makes it
function partKey({ part }: Item): number {
  const words = JSON.stringify([{ ...part, ...LABELS }, stock(part.stock)]);
  let k = known.get(words);
  if (k === undefined) { k = known.size; known.set(words, k); keyChars += words.length; }
  return k;
}

/** One pair of parts whose boxes are near: their shared volume, how far one goes into the other, and how they touch. */
function workOut(A: Item, B: Item): PairResult {
  const r: PairResult = { volume: 0, depth: 0, touch: false, bears: false };
  // Only the pieces near the other part, and only pairs whose own boxes are near: pieces farther apart than the touch
  // gap neither overlap nor touch, so this gives the same answer as every pair (a laser outline is hundreds of prisms).
  const by = (ps: Piece[], other: number[]) => ps.filter((p) => near(pieceBox(p), other, TOUCH_IN));
  const as = by(A.pieces, B.box), bs = by(B.pieces, A.box).map((p): { p: Piece; box: number[]; ends?: number[]; upright?: boolean } => ({ p, box: pieceBox(p) }));
  // Two parts that only meet share nothing, so once they touch, and bear or cannot, the rest of their pieces add nothing.
  const apart = outside(A.box, B.box, 0);
  // So their order is free then. Of an outline's triangles the last are its body and the first its clipped corners, and two sheets
  // meet on their bodies: from the last on, a curved table's sheets are done after a few pairs and not after thousands.
  if (apart) { as.reverse(); bs.reverse(); }
  let flat: boolean | undefined;
  const cannotBear = () => flat ??= ![...new Set(bs.map((b) => b.p.flats ?? b.p.planes))].some((faces) => mayBear(A.box, squareEnds(faces)));
  for (const pa of as) {
    const box = pieceBox(pa);
    let corners: Vec3[] | undefined, square: boolean | undefined, stands: boolean | undefined, blunt: boolean | undefined;
    for (const b of bs) {
      if (!near(box, b.box, TOUCH_IN) || outside(box, b.ends ??= squareEnds(b.p.planes), TOUCH_IN)) continue;
      if (!apart && !outside(box, b.box, 0)) {
        const o = overlap(pa, b.p, corners ??= cornersOf(pa));
        r.volume += o.volume;
        r.depth = Math.max(r.depth, o.depth);
      }
      // They meet as soon as one pair of pieces does; after that only a pair that may bear can add to it (step 2.11).
      if (r.touch && (r.bears || !mayBear(box, b.ends) || (sharesHeight(box, b.ends) && (stands ??= upright(pa)) && (b.upright ??= upright(b.p))))) continue;
      square ??= isBox(pa, squareEnds(pa.planes));
      const k = square && isBox(b.p, b.ends) ? boxContact(box, b.ends) : (blunt ??= isBlunt(pa)) && onlyTouches(pa, b.p) ? "touch" : contact(pa, b.p, TOUCH_IN, corners ??= cornersOf(pa));
      if (k !== "none") r.touch = true;
      if (k === "bears") r.bears = true;
      if (apart && r.touch && (r.bears || cannotBear())) return r;
    }
  }
  return r;
}

/**
 * How two parts meet, as the checks count it: touching, within 0.002 (joined, so neither floats), and clashing, over the
 * overlap limits (check 4.3). For one pair at a time, as the sketch asks of a plate on a face (D1 review R2 and R5).
 */
export function meet(a: Solid, b: Solid): { touch: boolean; clash: boolean } {
  const [A, B] = prepare([a, b]) as [Item, Item];
  if (!near(A.box, B.box, TOUCH_IN)) return { touch: false, clash: false };
  const r = workOut(A, B);
  return { touch: r.touch, clash: r.volume > OVERLAP_IN3 || r.depth > PENETRATION_IN };
}

export function analyse(parts: Part[], solids: readonly SolidPart[] = []): Report {
  const items = prepare(parts);
  if (pairs.size > PAIRS_KEPT || keyChars > KEYS_KEPT) forgetPairs();
  used = { workedOut: 0, reused: 0 };
  const keys = items.map(partKey);
  const clashes: Clash[] = [];
  const joints: Report["joints"] = [];
  let worst: Clash | null = null;
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const A = items[i]!, B = items[j]!;
      if (!near(A.box, B.box, TOUCH_IN)) continue;
      const key = `${keys[i]}|${keys[j]}`;
      let r = pairs.get(key);
      if (r) used.reused++;
      else {
        used.workedOut++;
        r = workOut(A, B);
        pairs.set(key, r);
      }
      const { volume: vol, depth, touch, bears } = r;
      const c: Clash = { a: A.part.id, b: B.part.id, volume: vol, depth };
      if (vol > 0 && (!worst || vol > worst.volume)) worst = c;
      if (vol > OVERLAP_IN3 || depth > PENETRATION_IN) clashes.push(c);
      if (touch) joints.push({ a: A.part.id, b: B.part.id, bears });
    }
  }
  // Bought bodies against every solid and every other bought item. Touching is fine (a handle on its face, glass on its flange,
  // a hinge beside its stile); going into anything is a clash. They stay out of the joints: "nothing floats" is about the steel
  // and wood, and an item is held by its own fixings.
  const bought = boughtBodies(parts);
  const tryPair = (a: { part: Part; box: number[]; pieces: Piece[] }, b: { part: Part; box: number[]; pieces: Piece[] }) => {
    if (!near(a.box, b.box, TOUCH_IN)) return;
    // A bolt body in the sheet's own hole it threads into is left out of this pair (inOwnHole); the item's other bodies are not.
    const own = a.part.shape === "item" ? a.part.bodies!.map((body) => inOwnHole(body, b.part)) : [];
    const o = overlapOf(a.pieces.filter((_, k) => !own[k]), b.pieces);
    const c: Clash = { a: a.part.id, b: b.part.id, volume: o.volume, depth: o.depth };
    if (o.volume > 0 && (!worst || o.volume > worst.volume)) worst = c;
    if (o.volume > OVERLAP_IN3 || o.depth > PENETRATION_IN) clashes.push(c);
  };
  for (let i = 0; i < bought.length; i++) {
    for (const s of items) tryPair(bought[i]!, s);
    for (let j = i + 1; j < bought.length; j++) tryPair(bought[i]!, bought[j]!);
  }
  // The modelled solids, by what the modeller found. One it has not looked at is in neither check, and the answer names it.
  const looked = solids.filter((s) => s.check), itemIds = new Set(parts.filter((p) => p.shape === "item").map((p) => p.id));
  for (const { a, b, volume, depth, touch, bears } of looked.flatMap((s) => s.check!.meets)) {
    const c: Clash = { a, b, volume, depth };
    if (volume > 0 && (!worst || volume > worst.volume)) worst = c;
    if (volume > OVERLAP_IN3 || depth > PENETRATION_IN) clashes.push(c);
    if (touch && !itemIds.has(b)) joints.push({ a, b, bears });
  }
  // Islands by union-find.
  const ids = [...items.map((x) => x.part.id), ...looked.map((s) => s.id)];
  const up = new Map(ids.map((id) => [id, id]));
  const root = (k: string): string => { let r = k; while (up.get(r) !== r) r = up.get(r)!; up.set(k, r); return r; };
  const loose = new Set(items.filter((x) => x.part.shape === "board").map((x) => x.part.id));
  for (const j of joints) if (j.bears || (!loose.has(j.a) && !loose.has(j.b))) up.set(root(j.a), root(j.b));
  const groups = new Map<string, string[]>();
  for (const id of ids) { const r = root(id); groups.set(r, [...(groups.get(r) ?? []), id]); }
  const islands = [...groups.values()].sort((a, b) => b.length - a.length);
  return { clashes, worst, joints, islands, bought: bought.length };
}

/** Of these groups, biggest first, the one the piece stands on: the lowest, and of those that stand level with it the biggest. */
export function standing(groups: readonly string[][], parts: readonly Part[], solids: readonly SolidPart[]): string[] | undefined {
  const low = new Map(solids.map((s) => [s.id, s.box?.[4] ?? Infinity])); // CAD: a box is x0 x1 y0 y1 z0 z1
  for (const p of parts.filter(isSolid)) low.set(p.id, worldBox(p)[4]); // CAD: z0 of a box
  const lows = groups.map((g) => Math.min(...g.map((id) => low.get(id)!))), floor = Math.min(...lows);
  return groups.find((_, i) => lows[i]! <= floor + TOUCH_IN);
}
