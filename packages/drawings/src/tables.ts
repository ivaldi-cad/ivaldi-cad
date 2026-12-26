// The view sheets of the standard conference table (table.conference@1, DECISIONS 2026-12-09):
//   sheet 2: the whole table from the front; the top's length and the height, the subframe's length,
//            the archway's length and how high its ends stand, and the clear span between the pedestals;
//   sheet 3: the table from the end, beside the base seen from above with the top off; the top's width,
//            the pedestal's width and height, the subframe's length and width, and where the stringers sit.
// The threaded hex feet are bought: they are in the parts list, not drawn; the floor is Z = 0, or the foot of a part let down under it.
import { EPS, fractionWithDecimal, tableConference } from "@gerarden-cad/core";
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
  if (!p) throw new Error(`no part with role ${role}`);
  return p.box;
};

/** Sheet 2: the whole table from the front. */
export function tableFrontSheet(built: Built[], past = 0): ViewSheet {
  const dir: ViewDir = "front";
  const lines = whole(built, dir);
  const n = pickScale([lines.box], past);
  const [P] = layout([lines.box], n);
  const pt = (u: number, v: number) => at(P!, u, v);
  const ps = seen(built, dir), { floor, high } = standing(built);
  const top = one(ps, "top.slab"), sub = span(built, dir, tableConference.CHANNELS), arch = one(ps, "archway.front");
  const in1 = one(ps, "pedestal.1.face.inner"), in2 = one(ps, "pedestal.2.face.inner");
  const dims: Dim[] = [
    { a: pt(top.u0, top.v1), b: pt(top.u1, top.v1), axis: "h", at: pt(0, top.v1)[1] + 2 * DIM.off, value: top.u1 - top.u0 },
    { a: pt(sub.u0, sub.v1), b: pt(sub.u1, sub.v1), axis: "h", at: pt(0, top.v1)[1] + DIM.off, value: sub.u1 - sub.u0 },
    { a: pt(top.u0, floor), b: pt(top.u0, high), axis: "v", at: pt(top.u0, 0)[0] - DIM.off, value: high - floor },
    { a: pt(arch.u0, arch.v0), b: pt(arch.u1, arch.v0), axis: "h", at: pt(0, arch.v0)[1] - DIM.off, value: arch.u1 - arch.u0 },
    // How high the archway's ends stand, off the right end, clear of its length.
    { a: pt(arch.u1, floor), b: pt(arch.u1, arch.v0), axis: "v", at: pt(top.u1, 0)[0] + DIM.off, value: arch.v0 - floor },
    { a: pt(in1.u1, floor), b: pt(in2.u0, floor), axis: "h", at: pt(0, floor)[1] - DIM.off, value: in2.u0 - in1.u1 },
  ];
  return clearNumbers({ views: [{ lines, place: P! }], dims: sizes(dims), scale: `1:${n}` }, VIEW_AREA) ?? tableFrontSheet(built, n);
}

/** Sheet 3: the table from the end, and the base from above with the top off. */
export function tableEndSheet(built: Built[], past = 0): ViewSheet {
  // What stands on the top goes off with it, or it would hide the base.
  const under = Math.min(...built.filter((b) => b.part.role.startsWith("top.")).map((b) => boxOf(b.shape)[4])); // CAD: a box is x0 x1 y0 y1 z0 z1
  const base = built.filter((b) => !b.part.role.startsWith("top.") && !(isSolidRole(b.part.role) && boxOf(b.shape)[4] > under - EPS)); // CAD: as above
  const end = whole(built, "right"), plan = project(base.map((b) => b.shape), "top");
  const n = pickScale([end.box, plan.box], past);
  const [E, T] = layout([end.box, plan.box], n);
  const pe = (u: number, v: number) => at(E!, u, v), pp = (u: number, v: number) => at(T!, u, v);
  const es = seen(built, "right"), ts = seen(base, "top"), { floor } = standing(built);
  const top = one(es, "top.slab"), face = one(es, "pedestal.1.face.outer");
  const front = one(ts, "subframe.channel.front"), back = one(ts, "subframe.channel.back");
  const sf = one(ts, "subframe.stringer.front"), sb = one(ts, "subframe.stringer.back");
  const u = (sf.u0 + sf.u1) / 2;
  // The plan has the front at the top (toView), so work with the gap between two parts whichever is above.
  const gap = (a: Box2, b: Box2): [number, number] => (a.v1 <= b.v0 ? [a.v1, b.v0] : [b.v1, a.v0]);
  const g1 = gap(front, sf), g2 = gap(sb, back);
  const sub = span(base, "top", tableConference.CHANNELS);
  const dims: Dim[] = [
    { a: pe(top.u0, top.v1), b: pe(top.u1, top.v1), axis: "h", at: pe(0, top.v1)[1] + DIM.off, value: top.u1 - top.u0 },
    { a: pe(face.u0, floor), b: pe(face.u1, floor), axis: "h", at: pe(0, floor)[1] - DIM.off, value: face.u1 - face.u0 },
    { a: pe(face.u0, floor), b: pe(face.u0, face.v1), axis: "v", at: pe(face.u0, 0)[0] - DIM.off, value: face.v1 - floor },
    { a: pp(sub.u0, sub.v0), b: pp(sub.u1, sub.v0), axis: "h", at: pp(0, Math.min(...ts.map((q) => q.box.v0)))[1] - DIM.off, value: sub.u1 - sub.u0 },
    { a: pp(sub.u0, sub.v0), b: pp(sub.u0, sub.v1), axis: "v", at: pp(sub.u0, 0)[0] - DIM.off, value: sub.v1 - sub.v0 },
    { a: pp(u, g1[0]), b: pp(u, g1[1]), axis: "v", at: pp(u, 0)[0], value: g1[1] - g1[0] },
    { a: pp(u, g2[0]), b: pp(u, g2[1]), axis: "v", at: pp(u, 0)[0], value: g2[1] - g2[0] },
  ];
  return clearNumbers({ views: [{ lines: end, place: E! }, { lines: plan, place: T! }], dims: sizes(dims), scale: `1:${n}` }, VIEW_AREA) ?? tableEndSheet(built, n);
}

/** The notes: the table, its overall size and how many to build, then the template's notes. */
export function tableNotes(item: string, qty: number, built: Built[], notes: string[]): string[][] {
  const bs = built.map((b) => boxOf(b.shape));
  const span = (i: number) => Math.max(...bs.map((b) => b[i + 1]!)) - Math.min(...bs.map((b) => b[i]!));
  const first = `${item}: ${fractionWithDecimal(span(0))} L x ${fractionWithDecimal(span(2))} W x ${fractionWithDecimal(Math.max(...bs.map((b) => b[5])) - floorOf(built))} H overall. BUILD QTY ${qty}.`;
  const feet = "Threaded hex feet are bought (parts list), not drawn: the floor is under their 1/4 pads.";
  return [[first, ...notes, feet], [first, feet, "Cut list on sheet 4."]];
}
