// R68 (chunk 5e; design-standards R68, prep.md): every door through its swing and
// every drawer through its travel, sampled against the interference engine. A
// moving group is placed at each sample and every one of its solids and the
// bought bodies that move with it is tried against every part and every bought
// body that stays put (QA 2026-12-09, M17). Touching is fine; an overlap over the
// engine's limits is a clash.
import { worldBox, type Box, type ItemPart, type Part, type Placement, type Vec3 } from "@gerarden-cad/core/part";
import { boxPoly, planesOf, vertices } from "./convex.ts";
import { boxPiece, near, overlap, OVERLAP_IN3, PENETRATION_IN, TOUCH_IN } from "./interference.ts";
import { isSolid, pieces, type Piece, type Solid } from "./shape.ts";

/** One thing that moves: its solids, the bought bodies that move with it, and where it is at sample t. */
export interface Mover {
  name: string;
  solids: Solid[];
  /**
   * Bought bodies that move with it (a drawer's box and handle; a door's glass, handle, magnet and its hinges' door halves),
   * each with its item's id: a body is never tried against the other bodies of its own item (a hinge's door half turns on
   * the pin of its own frame half), and `what` says what it is in a clash ("box ", "handle ").
   */
  bodies: { name: string; box: Box; item?: string; what?: string }[];
  /**
   * Bought items that stay put but are not tried against this mover: a door's own hinges, the pivot it turns on. Their bodies are
   * boxes standing in for round barrels, so a door turning about the pin's centre grazes their corners; the hinge's place is
   * R52's and R3's to check. Every other item is in the way like any part.
   */
  pivots?: string[];
  /** World point at sample t. */
  move: (t: number) => (p: Vec3) => Vec3;
  /** Direction-only part of the move (rotation), for placement axes. */
  turn: (t: number) => (v: Vec3) => Vec3;
  samples: number[];
  /** How a sample reads: "at 45 degrees", "6 in out". */
  at: (t: number) => string;
}

export interface TravelClash { mover: string; at: string; other: string; what: string; volume: number; depth: number }

const moved = (p: Solid, f: (q: Vec3) => Vec3, r: (v: Vec3) => Vec3): Solid => {
  const place: Placement = { o: f(p.place.o), x: r(p.place.x), y: r(p.place.y) };
  return { ...p, place } as Solid;
};
/** A box body moved and turned: every face's normal turned and every corner moved, so a door's bodies swing with it. */
const movedBox = (b: Box, f: (q: Vec3) => Vec3, r: (v: Vec3) => Vec3): { box: Box; piece: Piece } => {
  const src = boxPoly(b);
  const poly = { faces: src.faces.map((fc) => ({ n: r(fc.n), pts: fc.pts.map(f) })) };
  const vs = vertices(poly);
  const lo = [0, 1, 2].map((i) => Math.min(...vs.map((q) => q[i]!))), hi = [0, 1, 2].map((i) => Math.max(...vs.map((q) => q[i]!)));
  return { box: [lo[0]!, hi[0]!, lo[1]!, hi[1]!, lo[2]!, hi[2]!], piece: { poly, planes: planesOf(poly) } };
};
const unionOf = (bs: Box[]): Box => [Math.min(...bs.map((b) => b[0])), Math.max(...bs.map((b) => b[1])), Math.min(...bs.map((b) => b[2])),
  Math.max(...bs.map((b) => b[3])), Math.min(...bs.map((b) => b[4])), Math.max(...bs.map((b) => b[5]))];

/** The first clash of each mover along its travel (none: it runs clear). */
export function travel(parts: Part[], movers: Mover[]): TravelClash[] {
  const solids = parts.filter(isSolid);
  const cache = new Map<string, { box: Box; pieces: Piece[] }>();
  const fixedOf = (p: Solid) => { let c = cache.get(p.id); if (!c) { c = { box: worldBox(p), pieces: pieces(p) }; cache.set(p.id, c); } return c; };
  // Every bought body (M17): those that do not move with a mover stand in its way like any part.
  const allBodies = parts.filter((p): p is ItemPart => p.shape === "item")
    .flatMap((p) => (p.bodies ?? []).map((b) => ({ item: p.id, name: b.name, box: b.box, piece: boxPiece(b.box) })));
  const key = (item: string | undefined, name: string) => `${item ?? ""}|${name}`;
  const out: TravelClash[] = [];
  for (const m of movers) {
    const mine = new Set(m.solids.map((p) => p.id));
    const goes = new Set(m.bodies.map((b) => key(b.item, b.name))), pivots = new Set(m.pivots ?? []);
    const fixed: { name: string; item?: string; box: Box; pieces: Piece[] }[] = [
      ...solids.filter((p) => !mine.has(p.id)).map((p) => ({ name: p.name, ...fixedOf(p) })),
      ...allBodies.filter((b) => !goes.has(key(b.item, b.name)) && !pivots.has(b.item)).map((b) => ({ name: b.name, item: b.item, box: b.box, pieces: [b.piece] })),
    ];
    let found: TravelClash | undefined;
    for (const t of m.samples) {
      const f = m.move(t), r = m.turn(t);
      const here: { name: string; what: string; item?: string; box: Box; readonly pieces: Piece[] }[] = m.solids.map((p) => {
        const q = moved(p, f, r);
        let made: Piece[] | undefined; // most samples have nothing near most parts
        return { name: p.name, what: "", box: worldBox(q), get pieces() { return made ??= pieces(q); } };
      });
      for (const b of m.bodies) {
        const mb = movedBox(b.box, f, r);
        here.push({ name: b.name, what: b.what ?? "box ", ...(b.item ? { item: b.item } : {}), box: mb.box, pieces: [mb.piece] });
      }
      const all = unionOf(here.map((h) => h.box));
      let worst: TravelClash | undefined;
      for (const fx of fixed) {
        if (!near(fx.box, all, TOUCH_IN)) continue;
        for (const h of here) {
          if (fx.item !== undefined && fx.item === h.item) continue;
          if (!near(fx.box, h.box, TOUCH_IN)) continue;
          let volume = 0, depth = 0;
          for (const a of h.pieces) for (const b of fx.pieces) { const o = overlap(a, b); volume += o.volume; depth = Math.max(depth, o.depth); }
          if ((volume > OVERLAP_IN3 || depth > PENETRATION_IN) && (!worst || volume > worst.volume)) worst = { mover: m.name, at: m.at(t), other: fx.name, what: h.what, volume, depth };
        }
      }
      if (worst) { found = worst; break; }
    }
    if (found) out.push(found);
  }
  return out;
}

/** A turn about a vertical axis through (px, py) by `deg` degrees (positive: counter-clockwise seen from above). */
export function aboutZ(px: number, py: number, deg: number): { move: (p: Vec3) => Vec3; turn: (v: Vec3) => Vec3 } {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const turn = (v: Vec3): Vec3 => [v[0] * c - v[1] * s, v[0] * s + v[1] * c, v[2]];
  return { turn, move: (p) => { const q = turn([p[0] - px, p[1] - py, p[2]]); return [q[0] + px, q[1] + py, q[2]]; } };
}
