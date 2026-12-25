// The view sheets of a case good (a console first), laid out and dimensioned
// as on the shop's Fusion set of Client D's Mae media console r7 (golden,
// goldens/drawings/):
//   sheet 2: the front at one scale (1:5 there): the top's width above; the
//            overall height and the legs' height (floor to the underside of
//            the top) on the left; the frame width (outside the legs) and,
//            one row lower, the width of each different bay below (a door's
//            width, an open bay's opening, a drawer face's width; equal bays
//            once, the right-hand one); on the right the bottom rail's height
//            off the floor and, for each different door or drawer bay, its
//            box or face heights and the door's height;
//   sheet 3: the right side at the sheet's scale (the top's depth and
//            thickness, the frame depth, the side rail's height off the
//            floor) and the back at the largest scale that fits beside it
//            (1:6 there): the backer's height and width and a cord hole's
//            diameter on a leader.
// Never a dimension to a shelf (R78: the Client A hutch's wrong "44"): shelf
// heights are in the notes. Hinges, handles and the drawer boxes are bought
// items; they are drawn as the boxes of their bodies.
import { fractionWithDecimal, toWorld, type ItemPart, type Part, type SheetPart } from "@gerarden-cad/core";
import { boxOf, type Built } from "@gerarden-cad/brep";
import { makeBox, type Shape3D } from "replicad";
import { DIM, numberSpan, sides, type Dim, type Leader } from "./dims.ts";
import { VIEW_AREA, type ViewSheet } from "./beds.ts";
import { SCALES, at, boxInView, project, ptPerInch, type Box2, type Placed, type ViewDir } from "./views.ts";

const OFF = DIM.off;
/** Room a dimension's text takes beside its line, for spacing the views apart. */
const TEXT_ROOM = 24;

interface Seen { role: string; box: Box2 }

/** The solids and the bought items' bodies (as boxes), each with its role. */
export interface CaseShapes { built: Built[]; items: { role: string; box: [number, number, number, number, number, number]; shape: Shape3D }[] }

export function caseShapes(built: Built[], parts: Part[]): CaseShapes {
  const items = parts.filter((p): p is ItemPart => p.shape === "item").flatMap((p) => (p.bodies ?? []).map((b) => ({
    role: p.role, box: [...b.box] as [number, number, number, number, number, number],
    shape: makeBox([b.box[0], b.box[2], b.box[4]], [b.box[1], b.box[3], b.box[5]]),
  })));
  return { built, items };
}

const allShapes = (c: CaseShapes) => [...c.built.map((b) => b.shape), ...c.items.map((i) => i.shape)];
const seen = (c: CaseShapes, dir: ViewDir): Seen[] => [
  ...c.built.map((b) => ({ role: b.part.role, box: boxInView(dir, boxOf(b.shape)) })),
  ...c.items.map((i) => ({ role: i.role, box: boxInView(dir, i.box) })),
];
const union = (ps: Seen[]): Box2 => ({ u0: Math.min(...ps.map((q) => q.box.u0)), u1: Math.max(...ps.map((q) => q.box.u1)), v0: Math.min(...ps.map((q) => q.box.v0)), v1: Math.max(...ps.map((q) => q.box.v1)) });
export const pick = (ps: Seen[], test: (role: string) => boolean, what: string): Box2 => {
  const xs = ps.filter((q) => test(q.role));
  if (!xs.length) throw new Error(`the drawing found no ${what}`);
  return union(xs);
};
const same = (x: number) => x.toFixed(4); // CAD: the last place a size is printed to

/** The largest standard scale at which the front takes at most 85% of the sheet's width and 75% of the height above the title block (Client D's: 1:5). */
export function caseScale(front: Box2): number {
  const W = VIEW_AREA.x1 - VIEW_AREA.x0, H = VIEW_AREA.y1 - VIEW_AREA.y0;
  const n = SCALES.find((k) => (front.u1 - front.u0) * ptPerInch(k) <= 0.85 * W && (front.v1 - front.v0) * ptPerInch(k) <= 0.75 * H);
  if (n === undefined) throw new Error("the front view does not fit the sheet at any standard scale");
  return n;
}

/** A bay as the front shows it: its opening between stiles and what fills it. */
interface Bay { u0: number; u1: number; kind: "door" | "drawers" | "open"; width: Box2; heights: Box2[]; total?: Box2 }

function bays(ps: Seen[]): Bay[] {
  const stiles = ps.filter((q) => /^face\.stile\./.test(q.role)).sort((a, b) => a.box.u0 - b.box.u0);
  const out: Bay[] = [];
  for (let i = 0; i + 1 < stiles.length; i++) {
    const u0 = stiles[i]!.box.u1, u1 = stiles[i + 1]!.box.u0, mid = (u0 + u1) / 2;
    const inside = (b: Box2) => b.u0 < mid && b.u1 > mid;
    const tubes = ps.filter((q) => /^door\.[^.]+\.tube\./.test(q.role) && inside(q.box));
    if (tubes.length) {
      const d = tubes[0]!.role.split(".")[1]!;
      const boxes = [...new Set(ps.filter((q) => q.role.startsWith(`door.${d}.box`) && /\.frame\./.test(q.role)).map((q) => q.role.split(".")[2]!))];
      const heights = boxes.map((k) => pick(ps, (r) => r.startsWith(`door.${d}.${k}.frame.`), `door ${d} ${k}`)).sort((a, b) => a.v0 - b.v0);
      const total = pick(ps, (r) => r.startsWith(`door.${d}.tube.`), `door ${d}`);
      out.push({ u0, u1, kind: "door", width: total, heights, total });
      continue;
    }
    const faces = ps.filter((q) => /^drawer\.[^.]+\.face\.frame\./.test(q.role) && inside(q.box));
    if (faces.length) {
      const rows = [...new Set(faces.map((q) => q.role.split(".")[1]!))];
      const heights = rows.map((r) => pick(ps, (x) => x.startsWith(`drawer.${r}.face.frame.`), `drawer ${r}`)).sort((a, b) => a.v0 - b.v0);
      out.push({ u0, u1, kind: "drawers", width: union(faces), heights });
      continue;
    }
    out.push({ u0, u1, kind: "open", width: { u0, u1, v0: 0, v1: 0 }, heights: [] });
  }
  return out;
}

/** What makes two bays draw the same: equal bays are dimensioned once. */
const sameKey = (b: Bay) => [b.kind, same(b.width.u1 - b.width.u0), ...b.heights.map((h) => same(h.v1 - h.v0)), b.total ? same(b.total.v1 - b.total.v0) : 0].join("|");

/** Dimensions, in view inches before placing: [u or v of a, of b] along the axis, the line's offset rule, and the value. */
export type Rel = { axis: "h" | "v"; a: [number, number]; b: [number, number]; at: (P: Placed) => number; clear?: Dim["clear"] };
export const toDim = (P: Placed, r: Rel): Dim => {
  const a = at(P, r.a[0], r.a[1]), b = at(P, r.b[0], r.b[1]);
  return { a, b, axis: r.axis, at: r.at(P), value: r.axis === "h" ? Math.abs(r.b[0] - r.a[0]) : Math.abs(r.b[1] - r.a[1]), clear: r.clear };
};
/** How far the dimensions reach past a view's box, in points: [left, right, below, above]. */
export function reach(P: Placed, box: Box2, rels: Rel[]): [number, number, number, number] {
  const [x0, y0] = at(P, box.u0, box.v0), [x1, y1] = at(P, box.u1, box.v1);
  let l = 0, r = 0, d = 0, u = 0;
  for (const q of rels) {
    const a = q.at(P);
    if (q.axis === "v") {
      l = Math.max(l, x0 - a + TEXT_ROOM); r = Math.max(r, a - x1 + Math.max(TEXT_ROOM, sides(toDim(P, q).value)[1]));
      if (q.clear) { const [lo, hi] = numberSpan(toDim(P, q)); d = Math.max(d, y0 - lo); u = Math.max(u, hi - y1); }
    } else { d = Math.max(d, y0 - a + DIM.size); u = Math.max(u, a - y1 + DIM.size); }
  }
  return [l, r, d, u];
}

/** Sheet 2: the front. */
export function caseFrontSheet(c: CaseShapes): ViewSheet {
  const lines = project(allShapes(c), "front");
  const n = caseScale(lines.box);
  const s = ptPerInch(n);
  const ps = seen(c, "front");
  const top = pick(ps, (r) => r.startsWith("top.slab"), "top");
  const legs = pick(ps, (r) => /^frame\.leg\.F/.test(r), "front legs");
  const rail = pick(ps, (r) => r === "face.rail.bottom", "bottom face rail");
  const floor = lines.box.v0;
  const rels: Rel[] = [
    { axis: "h", a: [top.u0, top.v1], b: [top.u1, top.v1], at: (P) => at(P, 0, top.v1)[1] + OFF },
    { axis: "v", a: [top.u0, floor], b: [top.u0, top.v1], at: (P) => at(P, top.u0, 0)[0] - 3 * OFF },
    { axis: "v", a: [legs.u0, floor], b: [legs.u0, top.v0], at: (P) => at(P, legs.u0, 0)[0] - 2 * OFF },
    { axis: "h", a: [legs.u0, floor], b: [legs.u1, floor], at: (P) => at(P, 0, floor)[1] - OFF },
  ];
  // As on the side, give the height under the rail only when it stands off the floor.
  if (rail.v0 - floor > 1e-6) rels.push({ axis: "v", a: [legs.u1, floor], b: [legs.u1, rail.v0], at: (P) => at(P, legs.u1, 0)[0] + 2 * OFF }); // CAD: contact tolerance
  // Each different bay once, the right-hand one of equal bays: its width one row under the frame width, its heights in columns on the right.
  const done = new Set<string>();
  let col = 0;
  for (const b of [...bays(ps)].reverse()) {
    const k = sameKey(b);
    if (done.has(k)) continue;
    done.add(k);
    const w = b.width, wv = b.kind === "open" ? floor : w.v0;
    const u0 = b.kind === "open" ? b.u0 : w.u0, u1 = b.kind === "open" ? b.u1 : w.u1;
    const fromV = b.kind === "open" ? pick(ps, (r) => r === "face.rail.bottom", "bottom face rail").v1 : wv;
    rels.push({ axis: "h", a: [u0, fromV], b: [u1, fromV], at: (P) => at(P, 0, floor)[1] - 2 * OFF });
    if (!b.heights.length) continue;
    const c0 = col;
    for (const h of b.heights) rels.push({ axis: "v", a: [h.u1, h.v0], b: [h.u1, h.v1], at: (P) => at(P, legs.u1, 0)[0] + (2 + 2 * c0) * OFF });
    col++;
    if (b.total) { const t = b.total, c1 = col; rels.push({ axis: "v", a: [t.u1, t.v0], b: [t.u1, t.v1], at: (P) => at(P, legs.u1, 0)[0] + (2 + 2 * c1) * OFF }); col++; }
  }
  // Centred across the sheet by the view, and up and down with its dimensions (as Client D's sheet sits).
  const cx = (VIEW_AREA.x0 + VIEW_AREA.x1) / 2, cy = (VIEW_AREA.y0 + VIEW_AREA.y1) / 2;
  const P0: Placed = { x: cx - s * (lines.box.u0 + lines.box.u1) / 2, y: 0, s };
  const [, , below, above] = reach({ ...P0, y: 0 }, lines.box, rels);
  const h = s * (lines.box.v1 - lines.box.v0);
  const P: Placed = { ...P0, y: cy - (h + above - below) / 2 - s * lines.box.v0 };
  return { views: [{ lines, place: P }], dims: rels.map((r) => toDim(P, r)), scale: `1:${n}` };
}

/**
 * Sheet 2 of a bar (case.bar@1), as Client C's wet bar v8 set (goldens/drawings/): the top's width on top and, a row
 * under it, each appliance bay's opening (leg or stile to stile); the overall height and the frame's height (floor to the
 * top's underside) on the left; the top's thickness on the right; under the view each door's width, beside each door its
 * height; a drawer bay's face widths under the view and their heights on the right; an open bay on a bottom rail its
 * opening under the view. Every appliance bay is dimensioned, as hers.
 */
export function barFrontSheet(c: CaseShapes): ViewSheet {
  const lines = project(allShapes(c), "front");
  const n = caseScale(lines.box);
  const s = ptPerInch(n);
  const ps = seen(c, "front");
  const top = pick(ps, (r) => r.startsWith("top.slab"), "top");
  const legs = pick(ps, (r) => /^frame\.leg\.F/.test(r), "front legs");
  const floor = lines.box.v0;
  const rels: Rel[] = [
    { axis: "h", a: [top.u0, top.v1], b: [top.u1, top.v1], at: (P) => at(P, 0, top.v1)[1] + 2 * OFF },
    { axis: "v", a: [top.u0, floor], b: [top.u0, top.v1], at: (P) => at(P, Math.min(top.u0, legs.u0), 0)[0] - 3 * OFF },
    { axis: "v", a: [legs.u0, floor], b: [legs.u0, top.v0], at: (P) => at(P, Math.min(top.u0, legs.u0), 0)[0] - 2 * OFF },
    { axis: "v", a: [top.u1, top.v0], b: [top.u1, top.v1], at: (P) => at(P, Math.max(top.u1, legs.u1), 0)[0] + OFF },
  ];
  // The bays between the front legs and the face stiles.
  const posts = ps.filter((q) => /^frame\.leg\.F[LR]$/.test(q.role) || /^face\.stile\./.test(q.role)).sort((a, b) => a.box.u0 - b.box.u0);
  let col = 0;
  for (let i = 0; i + 1 < posts.length; i++) {
    const u0 = posts[i]!.box.u1, u1 = posts[i + 1]!.box.u0, mid = (u0 + u1) / 2;
    // Where the end stile butts against the leg there is no bay between them.
    if (u1 - u0 <= 1e-6) continue; // CAD: same contact tolerance as the side rail
    const inside = (b: Box2) => b.u0 < mid && b.u1 > mid;
    const door = ps.find((q) => /^door\.[^.]+\.tube\./.test(q.role) && inside(q.box));
    if (door) {
      const d = door.role.split(".")[1]!;
      const t = pick(ps, (r) => r.startsWith(`door.${d}.tube.`), `door ${d}`);
      rels.push({ axis: "h", a: [t.u0, t.v0], b: [t.u1, t.v0], at: (P) => at(P, 0, floor)[1] - OFF });
      rels.push({ axis: "v", a: [t.u1, t.v0], b: [t.u1, t.v1], at: (P) => at(P, t.u1, 0)[0] + OFF });
      continue;
    }
    const faces = ps.filter((q) => /^drawer\.[^.]+\.face\.frame\./.test(q.role) && inside(q.box));
    if (faces.length) {
      const w = union(faces);
      rels.push({ axis: "h", a: [w.u0, w.v0], b: [w.u1, w.v0], at: (P) => at(P, 0, floor)[1] - OFF });
      const c0 = col++;
      for (const r of [...new Set(faces.map((q) => q.role.split(".")[1]!))]) {
        const h = pick(ps, (x) => x.startsWith(`drawer.${r}.face.frame.`), `drawer ${r}`);
        rels.push({ axis: "v", a: [h.u1, h.v0], b: [h.u1, h.v1], at: (P) => at(P, Math.max(top.u1, legs.u1), 0)[0] + (3 + 2 * c0) * OFF });
      }
      continue;
    }
    const rail = ps.find((q) => /^face\.rail\.bottom/.test(q.role) && inside(q.box));
    // An appliance bay (no bottom rail): its opening above the view, under the top's width; an open bay on a rail, below.
    if (!rail) rels.push({ axis: "h", a: [u0, top.v1], b: [u1, top.v1], at: (P) => at(P, 0, top.v1)[1] + OFF });
    else rels.push({ axis: "h", a: [u0, rail.box.v1], b: [u1, rail.box.v1], at: (P) => at(P, 0, floor)[1] - OFF });
  }
  const cx = (VIEW_AREA.x0 + VIEW_AREA.x1) / 2, cy = (VIEW_AREA.y0 + VIEW_AREA.y1) / 2;
  const P0: Placed = { x: cx - s * (lines.box.u0 + lines.box.u1) / 2, y: 0, s };
  const [, , below, above] = reach({ ...P0, y: 0 }, lines.box, rels);
  const h = s * (lines.box.v1 - lines.box.v0);
  const P: Placed = { ...P0, y: cy - (h + above - below) / 2 - s * lines.box.v0 };
  return { views: [{ lines, place: P }], dims: rels.map((r) => toDim(P, r)), scale: `1:${n}` };
}

/**
 * The notes on the view sheets: the piece, its overall size and how many to
 * build (as the bed sets start), then the template's own notes.
 */
export function caseNotes(item: string, qty: number, built: Built[], notes: string[]): string[] {
  const bs = built.map((b) => boxOf(b.shape));
  const span = (i: number) => Math.max(...bs.map((b) => b[i + 1]!)) - Math.min(...bs.map((b) => b[i]!));
  return [`${item}: ${fractionWithDecimal(span(0))} W x ${fractionWithDecimal(span(2))} D x ${fractionWithDecimal(span(4))} H overall. BUILD QTY ${qty}.`, ...notes];
}

/**
 * Sheet 3: the right side at the front's scale, standing on the front sheet's floor line (Client D's is within 6 pt of his
 * sheet 2's), and the back at the largest scale that fits beside it, its middle level with the side's (as his).
 */
export function caseSideBackSheet(c: CaseShapes, parts: Part[], front: ViewSheet): ViewSheet & { backScale: string } {
  const n = Number(front.scale.slice(2));
  const fv = front.views[0]!;
  const side = project(allShapes(c), "right"), back = project(allShapes(c), "back");
  const W = VIEW_AREA.x1 - VIEW_AREA.x0, H = VIEW_AREA.y1 - VIEW_AREA.y0;
  const s = ptPerInch(n);
  const m = SCALES.filter((k) => k >= n).find((k) => (side.box.u1 - side.box.u0) * s + (back.box.u1 - back.box.u0) * ptPerInch(k) <= 0.9 * W && (back.box.v1 - back.box.v0) * ptPerInch(k) <= 0.75 * H);
  if (m === undefined) throw new Error("the side and back views do not fit the sheet at any standard scale");
  const t = ptPerInch(m);

  const ps = seen(c, "right"), pb = seen(c, "back");
  const top = pick(ps, (r) => r.startsWith("top.slab"), "top");
  const legs = pick(ps, (r) => /^frame\.leg\.(FR|BR)$/.test(r), "right legs");
  const srail = pick(ps, (r) => /^side\.rail\.R\.bottom$/.test(r), "right side bottom rail");
  const floor = side.box.v0;
  const sideRels: Rel[] = [
    { axis: "h", a: [top.u0, top.v1], b: [top.u1, top.v1], at: (P) => at(P, 0, top.v1)[1] + OFF },
    { axis: "v", a: [top.u1, top.v0], b: [top.u1, top.v1], at: (P) => at(P, top.u1, 0)[0] + OFF },
    { axis: "h", a: [legs.u0, floor], b: [legs.u1, floor], at: (P) => at(P, 0, floor)[1] - OFF },
    // The side rail's height off the floor; none when it sits on the floor (a bar with no toe, Client C v8).
    ...(srail.v0 - floor > 1e-6 ? [{ axis: "v", a: [legs.u1, floor], b: [legs.u1, srail.v0], at: (P: Placed) => at(P, legs.u1, 0)[0] + OFF } as Rel] : []),
  ];
  const backRels: Rel[] = [];
  const leaders: Leader[] = [];
  const backer = pb.find((q) => q.role === "back.backer");
  if (backer) {
    const b = backer.box;
    // As Client D's: the height one offset left of the view, the width under the view.
    backRels.push({ axis: "v", a: [b.u0, b.v0], b: [b.u0, b.v1], at: (P) => at(P, back.box.u0, 0)[0] - OFF });
    backRels.push({ axis: "h", a: [b.u0, b.v0], b: [b.u1, b.v0], at: (P) => at(P, 0, back.box.v0)[1] - OFF });
  }
  // Side by side, equal room between and around them with their dimensions.
  const probe = (box: Box2, k: number, rels: Rel[]) => reach({ x: -k * box.u0, y: -k * box.v0, s: k }, box, rels);
  const rs = probe(side.box, s, sideRels), rb = probe(back.box, t, backRels);
  const ws = s * (side.box.u1 - side.box.u0) + rs[0] + rs[1], wb = t * (back.box.u1 - back.box.u0) + rb[0] + rb[1];
  const gap = (W - ws - wb) / 3;
  const floorY = fv.place.y + fv.place.s * fv.lines.box.v0;
  const PS: Placed = { x: VIEW_AREA.x0 + gap + rs[0] - s * side.box.u0, y: floorY - s * side.box.v0, s };
  const mid = floorY + s * (side.box.v1 - side.box.v0) / 2;
  const PB: Placed = { x: VIEW_AREA.x0 + 2 * gap + ws + rb[0] - t * back.box.u0, y: mid - t * (back.box.v0 + back.box.v1) / 2, s: t };
  // A cord hole's diameter on a leader: the cord hole nearest the middle of the backer, from its edge up and to the right.
  // Only a cord hole (2", R62): the 3/16 screw holes are not called out, as on Client D's.
  const bk = parts.find((p): p is SheetPart => p.shape === "sheet" && p.role === "back.backer");
  const cords = bk ? bk.holes.filter((h) => h.d >= 1) : [];
  if (bk && cords.length) {
    const cord = [...cords].sort((a, b) => Math.abs(a.x - bk.w / 2) - Math.abs(b.x - bk.w / 2))[0]!;
    const w = toWorld(bk.place, [cord.x, cord.y, 0]);
    const [u, v] = [-w[0], w[2]];
    const r = cord.d / 2, k = Math.SQRT1_2;
    const from = at(PB, u + r * k, v + r * k);
    leaders.push({ from, to: [from[0] + 53, from[1] + 68], text: `Ø${fractionWithDecimal(cord.d)}` });
  }
  return {
    views: [{ lines: side, place: PS }, { lines: back, place: PB }],
    dims: [...sideRels.map((r) => toDim(PS, r)), ...backRels.map((r) => toDim(PB, r))],
    leaders, scale: `1:${n}`, backScale: `1:${m}`,
  };
}
