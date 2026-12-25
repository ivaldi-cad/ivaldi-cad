// The view sheets of a picket bed, laid out and dimensioned as on the shop's
// Fusion drawings of Codey's beds (11/17/2026):
//   sheet 2: the whole bed seen from the head end and from the foot end, side
//            by side at one scale (1:12 there), so what is behind shows through
//            (the footboard between the headboard pickets, the headboard above
//            the footboard); overall width and height of each board, and on
//            the headboard the clear space between pickets, the picket length
//            and the clear height under the bottom rail; on the footboard its
//            picket length;
//   sheet 3: the whole bed from the side, headboard on the left (1:8 there);
//            overall length, headboard and footboard heights, and the clear
//            height under the side rails.
import type PDFDocument from "pdfkit";
import { fractionWithDecimal } from "@gerarden-cad/core";
import { boxOf, type Built } from "@gerarden-cad/brep";
import { clearNumbers } from "./clear.ts";
import { fitsAcross, DIM, dimText, drawDim, drawLeader, type Dim, type Leader } from "./dims.ts";
import { FRAME, PAGE_H, TITLE_BLOCK } from "./sheet.ts";
import { SCALES, at, boxInView, drawView, noScale, ptPerInch, type Box2, type Placed, type ViewDir, type ViewLines } from "./views.ts";
import { whole } from "./whole.ts";

type Doc = InstanceType<typeof PDFDocument>;

/** Space for the views: inside the frame, above the title block. */
export const VIEW_AREA = { x0: FRAME.x0, x1: FRAME.x1, y0: TITLE_BLOCK.y1, y1: FRAME.y1 };

/**
 * The largest standard scale at which the views, side by side, take at most
 * 85% of the sheet's width and the tallest at most 75% of the height above the
 * title block. This gives Fusion's own picks for Codey's beds (king 1:12 and 1:8,
 * queen 1:10 and 1:8). A sheet whose sizes find no room at that scale asks for the next one, past it.
 */
export function pickScale(views: Box2[], past = 0): number {
  const w = views.reduce((s, b) => s + b.u1 - b.u0, 0);
  const h = Math.max(...views.map((b) => b.v1 - b.v0));
  const W = VIEW_AREA.x1 - VIEW_AREA.x0, H = VIEW_AREA.y1 - VIEW_AREA.y0;
  const n = SCALES.find((k) => k > past && w * ptPerInch(k) <= 0.85 * W && h * ptPerInch(k) <= 0.75 * H);
  if (n === undefined) throw noScale("The views do");
  return n;
}

/** Views side by side with equal space between, standing on one line, centred up and down. */
export function layout(views: Box2[], n: number): Placed[] {
  const s = ptPerInch(n);
  const W = VIEW_AREA.x1 - VIEW_AREA.x0;
  const space = (W - views.reduce((t, b) => t + s * (b.u1 - b.u0), 0)) / (views.length + 1);
  const h = Math.max(...views.map((b) => b.v1 - b.v0)) * s;
  const floor = (VIEW_AREA.y0 + VIEW_AREA.y1) / 2 - h / 2;
  let x = VIEW_AREA.x0 + space;
  return views.map((b) => {
    const p = { x: x - s * b.u0, y: floor - s * b.v0, s };
    x += s * (b.u1 - b.u0) + space;
    return p;
  });
}

export interface Seen { role: string; box: Box2 }
export const seen = (built: Built[], dir: ViewDir): Seen[] => built.map((b) => ({ role: b.part.role, box: boxInView(dir, boxOf(b.shape)) }));
export const one = (ps: Seen[], role: string): Seen => {
  const p = ps.find((q) => q.role === role);
  if (!p) throw new Error(`no part with role ${role}`);
  return p;
};
/** Leftmost and rightmost of the parts whose role starts with this. */
const ends = (ps: Seen[], prefix: string): [Seen, Seen] => {
  const xs = ps.filter((q) => q.role.startsWith(prefix)).sort((a, b) => a.box.u0 - b.box.u0);
  if (xs.length === 0) throw new Error(`no parts with role ${prefix}*`);
  return [xs[0]!, xs[xs.length - 1]!];
};

/** A name centred on a point: a plate's, or which way a view looks. */
export interface Label { at: [number, number]; text: string }

/** shop: only the shop's set has this sheet; a customer's approval set leaves it out. */
export interface ViewSheet { views: { lines: ViewLines; place: Placed }[]; dims: Dim[]; scale: string; leaders?: Leader[]; labels?: Label[]; shop?: true }

export function drawViewSheet(doc: Doc, s: ViewSheet): void {
  for (const v of s.views) drawView(doc, v.lines, v.place);
  for (const d of s.dims) drawDim(doc, d);
  for (const l of s.leaders ?? []) drawLeader(doc, l);
  if (s.labels) drawLabels(doc, s.labels);
}

function drawLabels(doc: Doc, labels: Label[]): void {
  doc.save().fillColor("#000000").font("Helvetica-Bold").fontSize(DIM.size);
  for (const l of labels) doc.text(l.text, l.at[0] - doc.widthOfString(l.text) / 2, PAGE_H - l.at[1], { lineBreak: false });
  doc.restore();
}

const sub = (built: Built[], prefix: string) => built.filter((b) => b.part.role.startsWith(prefix + "."));

/** Sheet 2: headboard and footboard. */
export function boardsSheet(built: Built[], past = 0): ViewSheet {
  const boards = [{ key: "headboard", dir: "front" as const }, { key: "footboard", dir: "back" as const }];
  const lines = boards.map((b) => whole(built, b.dir));
  const n = pickScale(lines.map((l) => l.box), past);
  const places = layout(lines.map((l) => l.box), n);
  const dims: Dim[] = [];
  const top = Math.max(...lines.map((l, i) => at(places[i]!, 0, l.box.v1)[1]));
  boards.forEach((b, i) => {
    const P = places[i]!;
    const ps = seen(sub(built, b.key), b.dir);
    // This board's own outline (the view also shows what is behind it), on the floor the bed stands on.
    const l = { u0: Math.min(...ps.map((q) => q.box.u0)), u1: Math.max(...ps.map((q) => q.box.u1)), v0: lines[i]!.own.v0, v1: Math.max(...ps.map((q) => q.box.v1)) };
    const pt = (u: number, v: number) => at(P, u, v);
    // Overall width above, overall height on the left.
    dims.push({ a: pt(l.u0, l.v1), b: pt(l.u1, l.v1), axis: "h", at: top + DIM.off, value: l.u1 - l.u0 });
    dims.push({ a: pt(l.u0, l.v0), b: pt(l.u0, l.v1), axis: "v", at: pt(l.u0, 0)[0] - DIM.off, value: l.v1 - l.v0 });
    const [postL] = ends(ps, `${b.key}.post.`);
    const [pick] = ends(ps, `${b.key}.picket.`);
    const top_ = one(ps, `${b.key}.top-rail`), bottom = one(ps, `${b.key}.bottom-rail`);
    // Picket length, beside the first picket.
    const pu = pt(pick.box.u0, 0)[0];
    dims.push({ a: pt(pick.box.u0, pick.box.v0), b: pt(pick.box.u0, pick.box.v1), axis: "v", at: pu + DIM.off, value: pick.box.v1 - pick.box.v0 });
    if (i === 0) {
      // Clear space between the post and the first picket, just under the top rail.
      const ty = pt(0, top_.box.v0)[1];
      const room: Dim = { a: pt(postL.box.u1, top_.box.v0), b: pt(pick.box.u0, top_.box.v0), axis: "h", at: ty - DIM.off, value: pick.box.u0 - postL.box.u1 };
      // A decimal alone cannot fit between the pickets. Give it a line above the overall width.
      // Other crowded sizes keep the fraction here and the exact size in the notes.
      if (dimText(room.value).whole.includes(".")) dims.push({ ...room, at: top + 2 * DIM.off });
      else dims.push(fitsAcross(room) ? room : { ...room, bare: true });
      // Clear height under the bottom rail, beside the post.
      dims.push({ a: pt(postL.box.u1, l.v0), b: pt(postL.box.u1, bottom.box.v0), axis: "v", at: pt(postL.box.u1, 0)[0] + DIM.off, value: bottom.box.v0 - l.v0 });
    }
  });
  return clearNumbers({ views: lines.map((l, i) => ({ lines: l, place: places[i]! })), dims, scale: `1:${n}` }, VIEW_AREA) ?? boardsSheet(built, n);
}

/** Sheet 3: the whole bed from the side, headboard on the left. */
export function sideSheet(built: Built[], past = 0): ViewSheet {
  const dir: ViewDir = "right";
  const lines = whole(built, dir);
  const n = pickScale([lines.box], past);
  const [P] = layout([lines.box], n) as [Placed];
  const l = lines.own, pt = (u: number, v: number) => at(P, u, v);
  const ps = seen(built, dir);
  const head = ps.filter((q) => q.role.startsWith("headboard.")), foot = ps.filter((q) => q.role.startsWith("footboard."));
  const hv = Math.max(...head.map((q) => q.box.v1)), fv = Math.max(...foot.map((q) => q.box.v1));
  const hu0 = Math.min(...head.map((q) => q.box.u0)), fu1 = Math.max(...foot.map((q) => q.box.u1));
  const fu0 = Math.min(...foot.map((q) => q.box.u0));
  const rail = Math.min(...ps.filter((q) => q.role.startsWith("side-rail.")).map((q) => q.box.v0));
  const dims: Dim[] = [
    { a: pt(l.u0, l.v0), b: pt(l.u1, l.v0), axis: "h", at: pt(0, lines.box.v0)[1] - DIM.off, value: l.u1 - l.u0 },
    { a: pt(hu0, l.v0), b: pt(hu0, hv), axis: "v", at: pt(hu0, 0)[0] - DIM.off, value: hv - l.v0 },
    { a: pt(fu1, l.v0), b: pt(fu1, fv), axis: "v", at: pt(fu1, 0)[0] + DIM.off, value: fv - l.v0 },
    { a: pt(fu0, l.v0), b: pt(fu0, rail), axis: "v", at: pt(fu0, 0)[0] - DIM.off, value: rail - l.v0 },
  ];
  return clearNumbers({ views: [{ lines, place: P }], dims, scale: `1:${n}` }, VIEW_AREA) ?? sideSheet(built, n);
}

/**
 * The notes on the view sheets: a first line with the piece, its overall size
 * and how many to build (Fusion's notes start the same way), then the
 * template's own notes about the build.
 */
export function bedNotes(item: string, qty: number, built: Built[], notes: string[]): string[] {
  const bs = built.map((b) => boxOf(b.shape));
  const span = (i: number) => Math.max(...bs.map((b) => b[i + 1]!)) - Math.min(...bs.map((b) => b[i]!));
  return [`${item}: ${fractionWithDecimal(span(0))} W x ${fractionWithDecimal(span(2))} L x ${fractionWithDecimal(span(4))} H overall. BUILD QTY ${qty}.`, ...notes];
}
