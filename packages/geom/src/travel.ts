// R68 (chunk 5e; design-standards R68, prep.md): every door through its swing and
// every drawer through its travel, sampled against the interference engine. A
// moving group is placed at each sample and every one of its solids and the
// bought bodies that move with it is tried against every part and every bought
// body that stays put (QA 2026-12-09, M17). Touching is fine; an overlap over the
// engine's limits is a clash.
import { worldBox, type Box, type ItemPart, type Part, type Placement, type Vec3 } from "@gerarden-cad/core/part";
import { boxPoly, planesOf } from "./convex.ts";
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

export interface TravelClash { mover: string; at: string; other: string; what: string; volume: number; depth: number;
  /** The ids of the parts it is about: all that moves, and the one in the way. */
  about: string[] }

const moved = (p: Solid, f: (q: Vec3) => Vec3, r: (v: Vec3) => Vec3): Solid => {
  const place: Placement = { o: f(p.place.o), x: r(p.place.x), y: r(p.place.y) };
  return { ...p, place } as Solid;
};
/** A part by its box, its pieces made when something is near it: most have nothing near at most steps. */
function cutWhenNear(name: string, p: Solid): { name: string; box: Box; readonly pieces: Piece[] } {
  let made: Piece[] | undefined;
  return { name, box: worldBox(p), get pieces() { return made ??= pieces(p); } };
}
/** A box body moved and turned: every face's normal turned and every corner moved, so a door's bodies swing with it. Its faces are made when something is near it: at most steps nothing is. */
const movedBox = (b: Box, f: (q: Vec3) => Vec3, r: (v: Vec3) => Vec3): { box: Box; readonly pieces: Piece[] } => {
  const box: [number, number, number, number, number, number] = [Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity];
  for (const x of [b[0], b[1]]) for (const y of [b[2], b[3]]) for (const z of [b[4], b[5]]) f([x, y, z]).forEach((at, i) => { // CAD: places in a box
    box[2 * i] = Math.min(box[2 * i]!, at); // CAD: places in a box
    box[2 * i + 1] = Math.max(box[2 * i + 1]!, at); // CAD: places in a box
  });
  let made: Piece[] | undefined;
  return { box, get pieces() {
    if (!made) { const poly = { faces: boxPoly(b).faces.map((fc) => ({ n: r(fc.n), pts: fc.pts.map(f) })) }; made = [{ poly, planes: planesOf(poly) }]; }
    return made;
  } };
};
const unionOf = (bs: Box[]): Box => [Math.min(...bs.map((b) => b[0])), Math.max(...bs.map((b) => b[1])), Math.min(...bs.map((b) => b[2])),
  Math.max(...bs.map((b) => b[3])), Math.min(...bs.map((b) => b[4])), Math.max(...bs.map((b) => b[5]))];

/** The first clash of each mover along its travel (none: it runs clear). */
export function travel(parts: Part[], movers: Mover[]): TravelClash[] {
  const solids = parts.filter(isSolid);
  const placed = new Map(solids.map((p) => [p.id, cutWhenNear(p.name, p)]));
  // Every bought body (M17): those that do not move with a mover stand in its way like any part.
  const allBodies = parts.filter((p): p is ItemPart => p.shape === "item")
    .flatMap((p) => (p.bodies ?? []).map((b) => ({ item: p.id, name: b.name, box: b.box, piece: boxPiece(b.box) })));
  const key = (item: string | undefined, name: string) => `${item ?? ""}|${name}`;
  const out: TravelClash[] = [];
  for (const m of movers) {
    const mine = new Set(m.solids.map((p) => p.id));
    const goes = new Set(m.bodies.map((b) => key(b.item, b.name))), pivots = new Set(m.pivots ?? []);
    const fixed: { name: string; id: string; item?: string; box: Box; readonly pieces: Piece[] }[] = [
      ...solids.filter((p) => !mine.has(p.id)).map((p) => Object.assign(placed.get(p.id)!, { id: p.id })),
      ...allBodies.filter((b) => !goes.has(key(b.item, b.name)) && !pivots.has(b.item)).map((b) => ({ name: b.name, id: b.item, item: b.item, box: b.box, pieces: [b.piece] })),
    ];
    let found: TravelClash | undefined;
    for (const t of m.samples) {
      const f = m.move(t), r = m.turn(t);
      const here: { name: string; what: string; item?: string; box: Box; readonly pieces: Piece[] }[] = m.solids.map((p) => Object.assign(cutWhenNear(p.name, moved(p, f, r)), { what: "" }));
      for (const b of m.bodies) {
        here.push(Object.assign(movedBox(b.box, f, r), { name: b.name, what: b.what ?? "box ", ...(b.item ? { item: b.item } : {}) }));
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
          if ((volume > OVERLAP_IN3 || depth > PENETRATION_IN) && (!worst || volume > worst.volume)) worst = { mover: m.name, at: m.at(t), other: fx.name, what: h.what, volume, depth, about: [...mine, fx.id] };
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
