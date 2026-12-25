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
import { cross, toWorld, worldBox, type Box, type ItemBody, type ItemPart, type Part } from "@gerarden-cad/core/part";
import type { SolidPart } from "@gerarden-cad/core/solids";
import { stock } from "@gerarden-cad/core/stock";
import { boxPoly, clipAll, planesOf, volume, width } from "./convex.ts";
import { isSolid, pieces, type Piece, type Solid } from "./shape.ts";

export const OVERLAP_IN3 = 0.001;
export const PENETRATION_IN = 0.002;
export const TOUCH_IN = 0.002;

export interface Overlap { volume: number; depth: number }
export interface Clash extends Overlap { a: string; b: string }

/** Shared volume of two convex pieces and how far one goes into the other. */
export function overlap(a: Piece, b: Piece): Overlap {
  const o = clipAll(a.poly, b.planes);
  if (o.faces.length < 4) return { volume: 0, depth: 0 };
  const vol = volume(o);
  if (vol <= 0) return { volume: 0, depth: 0 };
  let depth = Infinity;
  for (const pl of [...a.planes, ...b.planes]) depth = Math.min(depth, width(o, pl.n));
  return { volume: vol, depth };
}

export type Contact = "none" | "touch" | "bears";

/** How two pieces meet: not at all, touching (within `gap`), or bearing level, one on the other. */
export function contact(a: Piece, b: Piece, gap = TOUCH_IN): Contact {
  const slab = clipAll(a.poly, b.planes, gap);
  if (slab.faces.length < 4) return "none";
  const level = width(slab, [0, 0, 1]) <= 2 * gap + 1e-9 && width(slab, [1, 0, 0]) > 2 * gap && width(slab, [0, 1, 0]) > 2 * gap;
  return level ? "bears" : "touch";
}

/** Whether contact() could say "bears": not where b's own upright faces leave a strip of a too narrow, as two upright sheets side by side do. */
function mayBear(a: Piece, b: Piece, gap = TOUCH_IN): boolean {
  const box = pieceBox(a);
  return [0, 1].every((i) => {
    let lo = box[2 * i]!, hi = box[2 * i + 1]!;
    for (const { n, d } of b.planes) if (Math.abs(n[1 - i]!) < 1e-9 && Math.abs(n[2]) < 1e-9) { if (n[i]! > 0) hi = Math.min(hi, d + gap); else lo = Math.max(lo, -d - gap); } // CAD: square to an axis, bar rounding
    return hi - lo > 2 * gap - 1e-6; // CAD: a hair to the safe side: a pair in doubt is worked out
  });
}

interface Item { part: Solid; box: number[]; pieces: Piece[] }
/** A bought item that has a body (glass, a drawer box, a hinge, a handle, a catch magnet): its bodies as boxes, one piece each. */
interface Bought { part: ItemPart; box: number[]; pieces: Piece[] }

function prepare(parts: Part[]): Item[] {
  return parts.filter(isSolid).map((part) => ({ part, box: [...worldBox(part)], pieces: pieces(part) }));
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

/** A piece's world box, worked out once. */
const boxes = new WeakMap<Piece, number[]>();
function pieceBox(p: Piece): number[] {
  let b = boxes.get(p);
  if (!b) {
    b = [Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity];
    for (const f of p.poly.faces) for (const q of f.pts) for (let i = 0; i < 3; i++) { b[2 * i] = Math.min(b[2 * i]!, q[i]!); b[2 * i + 1] = Math.max(b[2 * i + 1]!, q[i]!); }
    boxes.set(p, b);
  }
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
 * most parts come out the same. A pair's overlap and touch depend only on the two parts' convex pieces (every corner of
 * every face) and their boxes, so a pair is kept by exactly those, each part's named by a number: a part whose shape or
 * place differs in any corner is worked out again, and one that only changed its finish or name is not. Forgotten all at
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
function partKey(x: Item): number {
  const words = JSON.stringify([x.box, x.pieces.map((p) => p.poly.faces)]);
  let k = known.get(words);
  if (k === undefined) { k = known.size; known.set(words, k); keyChars += words.length; }
  return k;
}

/** One pair of parts whose boxes are near: their shared volume, how far one goes into the other, and how they touch. */
function workOut(A: Item, B: Item): PairResult {
  const r: PairResult = { volume: 0, depth: 0, touch: false, bears: false };
  // Only the pieces near the other part, and only pairs whose own boxes are near: pieces farther apart than the touch
  // gap neither overlap nor touch, so this gives the same answer as every pair (a laser outline is hundreds of prisms).
  const as = A.pieces.filter((p) => near(pieceBox(p), B.box, TOUCH_IN)), bs = B.pieces.filter((p) => near(pieceBox(p), A.box, TOUCH_IN));
  for (const pa of as) for (const pb of bs) {
    if (!near(pieceBox(pa), pieceBox(pb), TOUCH_IN)) continue;
    const o = overlap(pa, pb);
    r.volume += o.volume;
    r.depth = Math.max(r.depth, o.depth);
    // They meet as soon as one pair of pieces does; after that only a pair that may bear can add to it (step 2.11).
    if (r.touch && (r.bears || !mayBear(pa, pb))) continue;
    const k = contact(pa, pb);
    if (k !== "none") r.touch = true;
    if (k === "bears") r.bears = true;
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
