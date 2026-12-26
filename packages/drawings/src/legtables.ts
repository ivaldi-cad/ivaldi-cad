// The view sheets of the leg tables (table.leg@1: coffee, end and sofa tables; WORKLIST A9, Claude's call on the
// layout, DECISIONS 2026-12-12). They size what the model already has; nothing here decides construction.
//   sheet 2: the table from the front: the top's length, the overall height, the frame's length, the clear span
//            between the legs, how high the top's underside stands, the low shelf's height and the spine stretcher's where there is one;
//   sheet 3: the table from the end, beside the base seen from above with the top off: the top's width, the frame's
//            width and height, and the frame's length and width in plan.
// The floor is Z = 0, or the foot of a part let down under it.
import { EPS, fractionWithDecimal, tableLeg } from "@gerarden-cad/core";
import { boxOf, type Built } from "@gerarden-cad/brep";
import { clearNumbers } from "./clear.ts";
import { DIM, type Dim } from "./dims.ts";
import { layout, pickScale, VIEW_AREA, type ViewSheet } from "./beds.ts";
import { at, boxInView, project, type Box2, type ViewDir } from "./views.ts";
import { floorOf, isSolidRole, span, standing, whole } from "./whole.ts";

/** Two parts that touch, or that a move by hand has put past each other, have no size between them. */
const sizes = (dims: Dim[]) => dims.filter((d) => d.value > EPS);
interface Seen { role: string; box: Box2 }
const seen = (built: Built[], dir: ViewDir): Seen[] => built.map((b) => ({ role: b.part.role, box: boxInView(dir, boxOf(b.shape)) }));
const one = (ps: Seen[], role: string): Box2 => {
  const p = ps.find((q) => q.role === role);
  if (!p) throw new Error(`the leg table's drawing found no part with role ${role}`);
  return p.box;
};
/** The box around every part whose role starts with one of these. */
const around = (ps: Seen[], ...pre: string[]): Box2 => {
  const bs = ps.filter((q) => pre.some((p) => q.role.startsWith(p))).map((q) => q.box);
  if (!bs.length) throw new Error(`the leg table's drawing found no ${pre.join(" or ")}`);
  return { u0: Math.min(...bs.map((b) => b.u0)), u1: Math.max(...bs.map((b) => b.u1)), v0: Math.min(...bs.map((b) => b.v0)), v1: Math.max(...bs.map((b) => b.v1)) };
};
// Drawn parts only: bought items (screws, plugs) have no solid.
const solid = (built: Built[]) => built.filter((b) => b.shape);

/** Sheet 2: the whole table from the front. */
export function legTableFrontSheet(all: Built[], past = 0): ViewSheet {
  const built = solid(all);
  const dir: ViewDir = "front";
  const lines = whole(built, dir);
  const n = pickScale([lines.box], past);
  const [P] = layout([lines.box], n);
  const pt = (u: number, v: number) => at(P!, u, v);
  const ps = seen(built, dir), { floor, high } = standing(built);
  const top = one(ps, "top.slab"), frame = around(ps, "frame.leg."), rails = span(built, dir, tableLeg.RAILS), fl = one(ps, "frame.leg.FL"), fr = one(ps, "frame.leg.FR");
  const [l, r] = fl.u0 < fr.u0 ? [fl, fr] : [fr, fl];
  const dims: Dim[] = [
    { a: pt(top.u0, top.v1), b: pt(top.u1, top.v1), axis: "h", at: pt(0, top.v1)[1] + 2 * DIM.off, value: top.u1 - top.u0 },
    { a: pt(rails.u0, frame.v1), b: pt(rails.u1, frame.v1), axis: "h", at: pt(0, top.v1)[1] + DIM.off, value: rails.u1 - rails.u0 },
    { a: pt(top.u0, floor), b: pt(top.u0, high), axis: "v", at: pt(Math.min(top.u0, frame.u0), 0)[0] - 2 * DIM.off, value: high - floor },
    { a: pt(frame.u0, floor), b: pt(frame.u0, top.v0), axis: "v", at: pt(Math.min(top.u0, frame.u0), 0)[0] - DIM.off, value: top.v0 - floor },
    { a: pt(l.u1, floor), b: pt(r.u0, floor), axis: "h", at: pt(0, floor)[1] - DIM.off, value: r.u0 - l.u1 },
  ];
  // The low shelf, where there is one: how high its top stands, off the right end.
  const shelf = ps.find((q) => q.role === "shelf.low");
  if (shelf) dims.push({ a: pt(frame.u1, floor), b: pt(frame.u1, shelf.box.v1), axis: "v", at: pt(Math.max(top.u1, frame.u1), 0)[0] + DIM.off, value: shelf.box.v1 - floor });
  // The sofa table's spine stretcher: how high it stands off the floor (its underside, as its note says it), off the right end.
  const spine = ps.find((q) => q.role === "stretcher.spine");
  if (spine && spine.box.v0 - floor > EPS) dims.push({ a: pt(frame.u1, floor), b: pt(frame.u1, spine.box.v0), axis: "v", at: pt(Math.max(top.u1, frame.u1), 0)[0] + DIM.off, value: spine.box.v0 - floor });
  return clearNumbers({ views: [{ lines, place: P! }], dims: sizes(dims), scale: `1:${n}` }, VIEW_AREA) ?? legTableFrontSheet(all, n);
}

/** Sheet 3: the table from the end, and the base from above with the top off. */
export function legTableEndSheet(all: Built[], past = 0): ViewSheet {
  const built = solid(all);
  // What stands on the top goes off with it, or it would hide the base.
  const under = Math.min(...built.filter((b) => b.part.role.startsWith("top.")).map((b) => boxOf(b.shape)[4])); // CAD: a box is x0 x1 y0 y1 z0 z1
  const base = built.filter((b) => !b.part.role.startsWith("top.") && !(isSolidRole(b.part.role) && boxOf(b.shape)[4] > under - EPS)); // CAD: as above
  const end = whole(built, "right"), plan = project(base.map((b) => b.shape), "top");
  const n = pickScale([end.box, plan.box], past);
  const [E, T] = layout([end.box, plan.box], n);
  const pe = (u: number, v: number) => at(E!, u, v), pp = (u: number, v: number) => at(T!, u, v);
  const es = seen(built, "right"), ts = seen(base, "top"), { floor } = standing(built);
  const top = one(es, "top.slab"), frame = span(built, "right", tableLeg.RAILS), pf = span(built, "top", tableLeg.RAILS);
  // The near front leg, FR, by itself: the note's length of a leg.
  const leg = boxInView("right", tableLeg.legsOf(built.map((b) => b.part))[1]!);
  const dims: Dim[] = [
    { a: pe(top.u0, top.v1), b: pe(top.u1, top.v1), axis: "h", at: pe(0, top.v1)[1] + DIM.off, value: top.u1 - top.u0 },
    { a: pe(frame.u0, floor), b: pe(frame.u1, floor), axis: "h", at: pe(0, floor)[1] - DIM.off, value: frame.u1 - frame.u0 },
    { a: pe(leg.u0, leg.v0), b: pe(leg.u0, leg.v1), axis: "v", at: pe(Math.min(top.u0, leg.u0), 0)[0] - DIM.off, value: leg.v1 - leg.v0 },
    { a: pp(pf.u0, pf.v0), b: pp(pf.u1, pf.v0), axis: "h", at: pp(0, Math.min(...ts.map((q) => q.box.v0)))[1] - DIM.off, value: pf.u1 - pf.u0 },
    { a: pp(pf.u0, pf.v0), b: pp(pf.u0, pf.v1), axis: "v", at: pp(pf.u0, 0)[0] - DIM.off, value: pf.v1 - pf.v0 },
  ];
  return clearNumbers({ views: [{ lines: end, place: E! }, { lines: plan, place: T! }], dims: sizes(dims), scale: `1:${n}` }, VIEW_AREA) ?? legTableEndSheet(all, n);
}

/** The notes: the table, its overall size and how many to build, then the template's notes. */
export function legTableNotes(item: string, qty: number, all: Built[], notes: string[]): string[][] {
  const bs = solid(all).map((b) => boxOf(b.shape));
  // A box is [x0, x1, y0, y1, z0, z1].
  const span = (k: number) => Math.max(...bs.map((b) => b[2 * k + 1]!)) - Math.min(...bs.map((b) => b[2 * k]!));
  const first = `${item}: ${fractionWithDecimal(span(0))} L x ${fractionWithDecimal(span(1))} W x ${fractionWithDecimal(Math.max(...bs.map((b) => b[5]!)) - floorOf(all))} H overall. BUILD QTY ${qty}.`;
  return [[first, ...notes], [first, "Cut list on sheet 4."]];
}
