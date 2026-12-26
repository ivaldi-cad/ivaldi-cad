// The view sheets of a case good (a console first), laid out and dimensioned
// as on the shop's Fusion set of Client D's Mae media console r7 (golden,
// goldens/drawings/):
//   sheet 2: the front at one scale (1:5 there): the top's width above; the
//            overall height (floor to the top of everything) and the legs'
//            height on the left; the frame width (outside the legs) and,
//            one row lower, the width of each different bay below (a door's
//            width, an open bay's opening, a drawer face's width; equal bays
//            once, the right-hand one); on the right the bottom rail's height
//            off the floor and, for each different door or drawer bay, its
//            box or face heights and the door's height, once where two bays
//            have them between the same levels; over a hutch or a
//            wall unit its posts' width, a wall unit's bays and, where it is
//            the widest, the overall width, with the top's width under the
//            view; on the left its mid rail, its posts' and the overall height;
//   sheet 3: the right side at the sheet's scale (the top's depth and
//            thickness, the frame depth, the side rail's height off the
//            floor; the posts' depth of a hutch or a wall unit; the overall
//            depth where it is more than the top's) and the back at the largest scale that fits beside it
//            (1:6 there): the backer's height and width and a cord hole's
//            diameter on a leader.
// Never a dimension to a shelf (R78: the Client A hutch's wrong "44"): shelf
// heights are in the notes. Hinges, handles and the drawer boxes are bought
// items; they are drawn as the boxes of their bodies.
import { caseGoods, dimensionSize, fractionWithDecimal, toWorld, type ItemPart, type Part, type SheetPart } from "@gerarden-cad/core";
import { boxOf, type Built } from "@gerarden-cad/brep";
import { makeBox, type Shape3D } from "replicad";
import { clearNumbers } from "./clear.ts";
import { DIM, numberSpan, sides, type Dim, type Leader } from "./dims.ts";
import { VIEW_AREA, type ViewSheet } from "./beds.ts";
import { SCALES, at, boxInView, noScale, ptPerInch, type Box2, type Placed, type ViewDir, type ViewLines } from "./views.ts";
import { isSolidRole, whole } from "./whole.ts";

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

/** All the piece's own parts with these roles, bought ones and solids left out: whole.ts adds the size with the solids. */
const own = (c: CaseShapes, dir: ViewDir, role = /./) => union(c.built.filter((b) => !isSolidRole(b.part.role) && role.test(b.part.role)).map((b) => ({ role: b.part.role, box: boxInView(dir, boxOf(b.shape)) })));
/** The floor, or what a standing hutch stands on (its bolts go through that): under 0 where a part is let down there, as the notes count it. A case on casters counts them (core). */
const floorOf = (all: Box2) => Math.min(0, all.v0);
/** The posts of the hutch on the top or the wall unit behind the case, if there is one. */
const postsOf = (ps: Seen[]): Box2 | undefined => {
  const posts = ps.filter((q) => /^(hutch|wall)\.post\./.test(q.role));
  return posts.length ? union(posts) : undefined;
};
/** Whether the whole piece is no wider on paper than this part of it. */
const alike = (all: Box2, b: Box2) => dimensionSize(all.u1 - all.u0) === dimensionSize(b.u1 - b.u0);

/** The largest standard scale at which the front takes at most 85% of the sheet's width and 75% of the height above the title block (Client D's: 1:5). */
export function caseScale(front: Box2): number {
  const W = VIEW_AREA.x1 - VIEW_AREA.x0, H = VIEW_AREA.y1 - VIEW_AREA.y0;
  const n = SCALES.find((k) => (front.u1 - front.u0) * ptPerInch(k) <= 0.85 * W && (front.v1 - front.v0) * ptPerInch(k) <= 0.75 * H);
  if (n === undefined) throw noScale("The front does");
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
const sameKey = (b: Bay) => [b.kind, dimensionSize(b.width.u1 - b.width.u0), ...b.heights.map((h) => dimensionSize(h.v1 - h.v0)), b.total ? dimensionSize(b.total.v1 - b.total.v0) : ""].join("|");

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

/** A front with its sizes, centred across the sheet by the view, and up and down with its sizes (as Client D's sheet sits). */
function frontSheet(lines: ViewLines, rels: Rel[]): ViewSheet {
  const W = VIEW_AREA.x1 - VIEW_AREA.x0, H = VIEW_AREA.y1 - VIEW_AREA.y0, b = lines.box, usual = caseScale(b);
  const at1 = (n: number) => {
    const s = ptPerInch(n), P0: Placed = { x: (VIEW_AREA.x0 + VIEW_AREA.x1) / 2 - s * (b.u0 + b.u1) / 2, y: 0, s }; // CAD: midpoints
    const [l, r, below, above] = reach(P0, b, rels), w = s * (b.u1 - b.u0), h = s * (b.v1 - b.v0);
    const y = (VIEW_AREA.y0 + VIEW_AREA.y1) / 2 - (h + above - below) / 2 - s * b.v0; // CAD: midpoints
    return { n, P: { ...P0, y }, fits: h + above + below <= H && w + 2 * Math.max(l, r) <= W };
  };
  // At the next scale where the sizes round the view take more room than the sheet has, first those with room for them as laid
  // out; the smallest of all only where no other has a clear place for every size.
  for (const { n, P } of SCALES.filter((k) => k >= usual).map(at1).sort((p, q) => Number(p.n === SCALES.at(-1)) - Number(q.n === SCALES.at(-1)) || Number(q.fits) - Number(p.fits))) {
    const sheet = clearNumbers({ views: [{ lines, place: P }], dims: rels.map((r) => toDim(P, r)), scale: `1:${n}` }, VIEW_AREA);
    if (sheet) return sheet;
  }
  throw noScale("The front does");
}

/** Sheet 2: the front. */
export function caseFrontSheet(c: CaseShapes): ViewSheet {
  const lines = whole(c.built, "front", c.items.map((i) => i.shape));
  const ps = seen(c, "front");
  const top = pick(ps, (r) => r.startsWith("top.slab"), "top");
  const legs = pick(ps, (r) => /^frame\.leg\./.test(r), "legs");
  const rail = pick(ps, (r) => r === "face.rail.bottom", "bottom face rail");
  const all = own(c, "front"), floor = floorOf(all), posts = postsOf(ps), high = posts ? own(c, "front", caseGoods.CASE_ONLY).v1 : all.v1;
  const under = (row: number) => (P: Placed) => at(P, 0, floor)[1] - row * OFF, left = (row: number) => (P: Placed) => at(P, top.u0, 0)[0] - row * OFF;
  const rels: Rel[] = [
    // Something stands over the top: the top's width goes under the case, and the posts', on the legs' lines, stands for the frame's.
    posts ? { axis: "h", a: [top.u0, top.v0], b: [top.u1, top.v0], at: under(2) }
      : { axis: "h", a: [top.u0, top.v1], b: [top.u1, top.v1], at: (P) => at(P, 0, top.v1)[1] + OFF },
    { axis: "v", a: [top.u0, floor], b: [top.u0, high], at: left(3) },
    { axis: "v", a: [legs.u0, floor], b: [legs.u0, legs.v1], at: (P) => at(P, legs.u0, 0)[0] - 2 * OFF },
    ...(posts ? upperSizes(ps, posts, all, top, left) : [{ axis: "h", a: [legs.u0, floor], b: [legs.u1, floor], at: under(1) } as Rel]),
  ];
  // As on the side, give the height under the rail only when it stands off the floor.
  if (rail.v0 - floor > 1e-6) rels.push({ axis: "v", a: [legs.u1, floor], b: [legs.u1, rail.v0], at: (P) => at(P, legs.u1, 0)[0] + 2 * OFF }); // CAD: contact tolerance
  // Each different bay once, the right-hand one of equal bays: its width one row under the frame width, its heights in columns on the right.
  const done = new Set<string>(), given = new Set<string>();
  let col = 0, pitch = 2 * OFF; // from one column to the next: more where a number has its exact size after it
  const upright = (h: Box2, n: number): Rel => {
    const [l, r] = sides(h.v1 - h.v0);
    pitch = Math.max(pitch, l + r + DIM.padX);
    return { axis: "v", a: [h.u1, h.v0], b: [h.u1, h.v1], at: (P) => at(P, legs.u1, 0)[0] + 2 * OFF + n * pitch };
  };
  for (const b of [...bays(ps)].reverse()) {
    const k = sameKey(b);
    if (done.has(k)) continue;
    done.add(k);
    const w = b.width, wv = b.kind === "open" ? floor : w.v0;
    const u0 = b.kind === "open" ? b.u0 : w.u0, u1 = b.kind === "open" ? b.u1 : w.u1;
    const fromV = b.kind === "open" ? pick(ps, (r) => r === "face.rail.bottom", "bottom face rail").v1 : wv;
    rels.push({ axis: "h", a: [u0, fromV], b: [u1, fromV], at: under(posts ? 1 : 2) });
    // Heights between the same levels as another bay's are given once, there.
    const levels = [...b.heights, ...(b.total ? [b.total] : [])].map((h) => `${dimensionSize(h.v0)} to ${dimensionSize(h.v1)}`).join("|");
    if (!b.heights.length || given.has(levels)) continue;
    given.add(levels);
    const c0 = col++;
    rels.push(...b.heights.map((h) => upright(h, c0)));
    if (b.total) rels.push(upright(b.total, col++));
  }
  return frontSheet(lines, rels);
}

/**
 * The sizes of a hutch or a wall unit on the front. Over the view, a row each: a wall unit's bays (equal ones once, the
 * right-hand one, as the case's), the posts' width, and the overall width where neither the posts nor the top is the widest.
 * On the left, past the case's own heights: a wall unit's mid rail (its underside, the top of its door openings), the posts'
 * height, and the overall height where a top or a crown is on them.
 */
function upperSizes(ps: Seen[], posts: Box2, all: Box2, top: Box2, left: (row: number) => Rel["at"]): Rel[] {
  let over = 0, out = 3; // CAD: rows of sizes, the case's own heights take three
  const across = (u0: number, u1: number, row: number): Rel => ({ axis: "h", a: [u0, all.v1], b: [u1, all.v1], at: (P) => at(P, 0, all.v1)[1] + row * OFF });
  const up = (v: number): Rel => ({ axis: "v", a: [posts.u0, floorOf(all)], b: [posts.u0, v], at: left(++out) });
  const stiles = ps.filter((q) => /^wall\.(stile\.[LR]|divider\.\d+)$/.test(q.role)).map((q) => q.box).sort((a, b) => a.u0 - b.u0);
  const bays = new Map(stiles.slice(1).map((q, i) => [dimensionSize(q.u0 - stiles[i]!.u1), [stiles[i]!.u1, q.u0] as const]));
  if (stiles.length) over++;
  const mid = ps.find((q) => q.role === "wall.rail.mid.front");
  return [
    ...[...bays.values()].map(([u0, u1]) => across(u0, u1, over)),
    across(posts.u0, posts.u1, ++over),
    ...(alike(all, posts) || alike(all, top) ? [] : [across(all.u0, all.u1, ++over)]),
    ...(mid ? [up(mid.box.v0)] : []), up(posts.v1), ...(dimensionSize(all.v1) === dimensionSize(posts.v1) ? [] : [up(all.v1)]),
  ];
}

/**
 * Sheet 2 of a bar (case.bar@1), as Client C's wet bar v8 set (goldens/drawings/): the top's width on top and, a row
 * under it, each appliance bay's opening (leg or stile to stile); the overall height and the frame's height (floor to the
 * top of the legs) on the left; the top's thickness on the right; under the view each door's width, beside each door its
 * height; a drawer bay's face widths under the view and their heights on the right; an open bay on a bottom rail its
 * opening under the view. Every appliance bay is dimensioned, as hers.
 */
export function barFrontSheet(c: CaseShapes): ViewSheet {
  const lines = whole(c.built, "front", c.items.map((i) => i.shape));
  const ps = seen(c, "front");
  const top = pick(ps, (r) => r.startsWith("top.slab"), "top");
  const legs = pick(ps, (r) => /^frame\.leg\./.test(r), "legs");
  const all = own(c, "front"), floor = floorOf(all);
  const rels: Rel[] = [
    { axis: "h", a: [top.u0, top.v1], b: [top.u1, top.v1], at: (P) => at(P, 0, top.v1)[1] + 2 * OFF },
    { axis: "v", a: [top.u0, floor], b: [top.u0, all.v1], at: (P) => at(P, Math.min(top.u0, legs.u0), 0)[0] - 3 * OFF },
    { axis: "v", a: [legs.u0, floor], b: [legs.u0, legs.v1], at: (P) => at(P, Math.min(top.u0, legs.u0), 0)[0] - 2 * OFF },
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
  return frontSheet(lines, rels);
}

/**
 * The notes on the view sheets: the piece, its overall size and how many to
 * build (as the bed sets start), then the template's own notes.
 */
export function caseNotes(item: string, qty: number, built: Built[], notes: string[]): string[] {
  const bs = built.map((b) => boxOf(b.shape));
  const span = (i: number) => Math.max(...bs.map((b) => b[i + 1]!)) - Math.min(...bs.map((b) => b[i]!));
  const high = Math.max(...bs.map((b) => b[5])) - Math.min(0, ...bs.map((b) => b[4])); // CAD: a box's ends, by index. The casters under a case are bought, and count
  return [`${item}: ${fractionWithDecimal(span(0))} W x ${fractionWithDecimal(span(2))} D x ${fractionWithDecimal(high)} H overall. BUILD QTY ${qty}.`, ...notes];
}

/**
 * Sheet 3: the right side at the front's scale, standing on the front sheet's floor line (Client D's is within 6 pt of his
 * sheet 2's), and the back at the largest scale that fits beside it, its middle level with the side's (as his).
 */
export function caseSideBackSheet(c: CaseShapes, parts: Part[], front: ViewSheet, n = Number(front.scale.slice(2))): ViewSheet & { backScale: string } {
  const fv = front.views[0]!, bodies = c.items.map((i) => i.shape);
  const side = whole(c.built, "right", bodies), back = whole(c.built, "back", bodies);
  const W = VIEW_AREA.x1 - VIEW_AREA.x0, H = VIEW_AREA.y1 - VIEW_AREA.y0;
  const s = ptPerInch(n);
  // The back at the smallest scale of all only once the side is next to it: before that both go down a scale.
  const m = SCALES.filter((k) => k >= n && (k !== SCALES.at(-1) || n >= SCALES.at(-2)!)).find((k) => (side.box.u1 - side.box.u0) * s + (back.box.u1 - back.box.u0) * ptPerInch(k) <= 0.9 * W && (back.box.v1 - back.box.v0) * ptPerInch(k) <= 0.75 * H);
  const smaller = () => {
    const next = SCALES.find((k) => k > n);
    if (!next) throw noScale("The side and back views do");
    return caseSideBackSheet(c, parts, front, next);
  };
  if (m === undefined) return smaller();
  const t = ptPerInch(m);

  const ps = seen(c, "right"), pb = seen(c, "back");
  const top = pick(ps, (r) => r.startsWith("top.slab"), "top");
  const legs = pick(ps, (r) => /^frame\.leg\.(FR|BR)$/.test(r), "right legs");
  const srail = pick(ps, (r) => /^side\.rail\.R\.bottom$/.test(r), "right side bottom rail");
  const all = own(c, "right"), floor = floorOf(all), posts = postsOf(ps);
  // A wall unit stands behind the case: the small heights go in front of it. A hutch stands over the top, whose depth goes under.
  const behind = ps.some((q) => q.role.startsWith("wall.post.")), over = posts !== undefined && !behind;
  const beside = (b: Box2, v0: number, v1: number): Rel => ({ axis: "v", a: [behind ? b.u0 : b.u1, v0], b: [behind ? b.u0 : b.u1, v1], at: (P) => (behind ? at(P, b.u0, 0)[0] - OFF : at(P, b.u1, 0)[0] + OFF) });
  const under = (b: Box2, v: number, row: number): Rel => ({ axis: "h", a: [b.u0, v], b: [b.u1, v], at: (P) => at(P, 0, floor)[1] - row * OFF });
  const sideRels: Rel[] = [
    over ? under(top, top.v0, 2) : { axis: "h", a: [top.u0, top.v1], b: [top.u1, top.v1], at: (P) => at(P, 0, top.v1)[1] + OFF },
    beside(top, top.v0, top.v1),
    under(legs, floor, 1),
    // The side rail's height off the floor; none when it sits on the floor (a bar with no toe, Client C v8).
    ...(srail.v0 - floor > 1e-6 ? [beside(legs, floor, srail.v0)] : []),
    ...(posts ? [{ axis: "h", a: [posts.u0, all.v1], b: [posts.u1, all.v1], at: (P) => at(P, 0, all.v1)[1] + OFF } as Rel] : []),
    ...(alike(all, top) ? [] : [under(all, floor, 2)]),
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
  const sheet = clearNumbers({
    views: [{ lines: side, place: PS }, { lines: back, place: PB }],
    dims: [...sideRels.map((r) => toDim(PS, r)), ...backRels.map((r) => toDim(PB, r))],
    leaders, scale: `1:${n}`,
  }, VIEW_AREA);
  return sheet ? { ...sheet, backScale: `1:${m}` } : smaller();
}
