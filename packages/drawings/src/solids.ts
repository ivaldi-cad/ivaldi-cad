// Step 2.8d: a modelled solid on the shop drawing set. One sheet per solid: the front, the right side and the top, each in line
// with the front as a third angle drawing has them, its overall sizes, what it is made of and how many. Solids that are the same
// piece the same way round share a sheet. A list of them all, with the sheet of each, comes first.
import type PDFDocument from "pdfkit";
import { Refusal } from "@gerarden-cad/core";
import { boxOf, volumeOf, type Built } from "@gerarden-cad/brep";
import { modelledOf, solidSizes, type Shape, type ShopSolid } from "@gerarden-cad/shop";
import { VIEW_AREA, type ViewSheet } from "./beds.ts";
import { clearNumbers } from "./clear.ts";
import { DIM, sides } from "./dims.ts";
import { holeNotes } from "./holes.ts";
import { PAGE_H } from "./sheet.ts";
import { at, noScale, project, ptPerInch, SCALES, type Placed } from "./views.ts";

type Doc = InstanceType<typeof PDFDocument>;

/** The same piece the same way round: laid on each other, all of one is all of the other. When the kernel cannot tell, they are two. */
function same(a: ShopSolid, b: ShopSolid): boolean {
  if (a.line.material !== b.line.material) return false;
  const [s, t] = [a.shapes[0]!, b.shapes[0]!], [p, q] = [boxOf(s), boxOf(t)], v = volumeOf(s), slack = 1e-6 + 1e-8 * v; // CAD: cubic inches, and a share of the volume
  if (Math.abs(volumeOf(t) - v) > slack || [0, 2, 4].some((i) => Math.abs(p[i + 1]! - p[i]! - (q[i + 1]! - q[i]!)) > 1e-5)) return false; // CAD: a box is x0 x1 y0 y1 z0 z1, inches
  try {
    const shared = s.clone().intersect(t.clone().translate(p[0] - q[0], p[2] - q[2], p[4] - q[4]) as Shape); // CAD: the low corner of a box
    return shared.solids.length > 0 && Math.abs(volumeOf(shared) - v) <= slack;
  } catch { return false; }
}

/** The solids we make, each group on one sheet. */
export function solidGroups(solids: readonly ShopSolid[]): ShopSolid[][] {
  const groups: ShopSolid[][] = [];
  for (const s of modelledOf(solids)) { const g = groups.find(([x]) => same(x!, s)); if (g) g.push(s); else groups.push([s]); }
  return groups;
}

const ROOM = { name: 22, edge: 30 }; // CAD: points under a view for its name, and round the three together

/**
 * One solid's sheet.
 * shortcut: overall sizes, and the drilled holes in words, never larger than life; say where each hole is when the shop makes one from its sheet and not from its STEP file.
 */
export function solidSheet([s]: readonly ShopSolid[]): ViewSheet {
  return threeViews([s!.shapes[0]!], () => new Refusal(`"${s!.line.name}" does not fit a drawing sheet at any standard scale, even 1:${SCALES.at(-1)}; model it in smaller pieces.`));
}

/** The whole of a design that is drawn only, its plates, members and solids where they stand. */
export const wholeSheet = (built: readonly Built[]): ViewSheet => threeViews(built.map((b) => b.shape), () => noScale("The whole piece does"));

/** The front, the right side and the top with the overall sizes, at the largest standard scale at which all of it finds room. */
function threeViews(shapes: readonly Shape[], none: () => Refusal): ViewSheet {
  const boxes = shapes.map((s) => boxOf(s)), low = (i: number) => Math.min(...boxes.map((b) => b[i]!)), high = (i: number) => Math.max(...boxes.map((b) => b[i]!));
  const [x0, x1, y0, y1, z0, z1] = [low(0), high(1), low(2), high(3), low(4), high(5)], [w, d, h] = [x1 - x0, y1 - y0, z1 - z0]; // CAD: a box is x0 x1 y0 y1 z0 z1
  // The set's own plan has the front at the top (views.ts), so the solid is turned half round to have it at the bottom, over the front view.
  const [front, right, top] = [project([...shapes], "front"), project([...shapes], "right"), project(shapes.map((s) => s.clone().rotate(180, [0, 0, 0], [0, 0, 1])), "top")]; // CAD: half a turn about Z
  const left = Math.max(DIM.off, sides(h)[1], sides(d)[1]) + 2 * DIM.size, gap = DIM.off + 2 * DIM.size + ROOM.name; // CAD: room for the sizes, points
  const W = VIEW_AREA.x1 - VIEW_AREA.x0 - 2 * ROOM.edge, H = VIEW_AREA.y1 - VIEW_AREA.y0 - 2 * ROOM.edge;
  const fits = SCALES.filter((k) => left + (w + d) * ptPerInch(k) + gap <= W && (h + d) * ptPerInch(k) + 2 * gap <= H); // CAD: a gap between the two rows, and one over them
  for (const n of fits) {
    const k = ptPerInch(n), x = VIEW_AREA.x0 + ROOM.edge + left + (W - left - gap - (w + d) * k) / 2, y = VIEW_AREA.y0 + ROOM.edge + ROOM.name + (H - 2 * gap - (h + d) * k) / 2; // CAD: midpoints
    const F: Placed = { x: x - k * x0, y: y - k * z0, s: k }, R: Placed = { x: x + k * w + gap - k * y0, y: F.y, s: k }, T: Placed = { x: F.x, y: y + k * h + gap - k * y0, s: k };
    const mid = (p: Placed, a: number, b: number, low: number): [number, number] => [at(p, (a + b) / 2, 0)[0], at(p, 0, low)[1] - 6]; // CAD: a midpoint, and points under the view
    const sheet = clearNumbers({
      views: [{ lines: front, place: F }, { lines: right, place: R }, { lines: top, place: T }], scale: `1:${n}`,
      dims: [
        { a: at(F, x0, z0), b: at(F, x0, z1), axis: "v", at: x - left + DIM.size, value: h },
        { a: at(T, x0, y0), b: at(T, x0, y1), axis: "v", at: x - left + DIM.size, value: d },
        { a: at(T, x0, y1), b: at(T, x1, y1), axis: "h", at: at(T, x0, y1)[1] + DIM.off, value: w },
      ],
      labels: [{ at: mid(F, x0, x1, z0), text: "FRONT" }, { at: mid(R, y0, y1, z0), text: "RIGHT" }, { at: mid(T, x0, x1, y0), text: "TOP" }],
    }, VIEW_AREA);
    if (sheet) return sheet;
  }
  throw none();
}

const lb = ({ line: s }: ShopSolid) => (s.weightLb === null ? `weight not known: ${s.why}` : `${s.weightLb.toFixed(2)} lb`); // CAD: a solid is weighed to 0.01 lb
const names = (g: readonly ShopSolid[]) => g.map((s) => s.line.name).join(", ");

export function solidNotes(g: readonly ShopSolid[], qty: number, per: string): string[] {
  const s = g[0]!, [w, d, h] = solidSizes(s.line), holes = holeNotes(g);
  return [
    `${names(g)}: ${s.line.material}, ${w} W x ${d} D x ${h} H overall, ${lb(s)}${g.length > 1 ? " each" : ""}. QTY ${g.length} PER ${per}, BUILD ${g.length * qty}.`,
    ...(s.flat || s.line.made === "not known" ? [] : [`How it is made: ${s.line.made}.`]),
    s.flat ? `Cut on the laser from ${s.flat.label}: its outline is in the Laser folder.` : `Not in the laser files: ${s.notFlat}.`,
    ...holes,
    holes.length ? "Overall sizes and drilled holes only. Take every other size, and where each hole is, from the STEP file in Exports." : "Overall sizes only. Take every other size from the STEP file in Exports.",
  ];
}

const HEAD = ["Qty", "Part", "Overall size", "Material", "Weight each", "How it is made", "Sheet"], AT = [60, 95, 400, 610, 730, 850, 1110, 1165], ROW = 16; // CAD: places on the sheet, points
/** How many groups one sheet of the list holds, above the title block. */
export const LISTED = 30; // CAD: rows on the sheet

/** The list of the modelled parts, part `page` of it. sheet: the sheet of each group. */
export function drawSolidList(doc: Doc, groups: readonly (readonly ShopSolid[])[], sheet: readonly number[], per: string, page: number): void {
  const row = (cells: string[], y: number) => cells.forEach((c, i) => doc.text(c, AT[i]!, PAGE_H - y, { width: AT[i + 1]! - AT[i]! - 6, height: 9, ellipsis: true })); // CAD: a line high, points
  let y = VIEW_AREA.y1 - 24; // CAD: under the frame, points
  doc.save().fillColor("#000000").strokeColor("#9C9C9C").lineWidth(0.4).font("Helvetica-Bold").fontSize(9).text(`MODELLED PARTS, PER ${per}${page ? ", continued" : ""}`, AT[0]!, PAGE_H - y); // CAD: text size, points
  row(HEAD, y -= ROW);
  doc.font("Helvetica").fontSize(8.4); // CAD: text size, points
  groups.slice(page * LISTED, (page + 1) * LISTED).forEach((g, i) => {
    const { line } = g[0]!;
    doc.moveTo(AT[0]!, PAGE_H - y + 11).lineTo(AT.at(-1)!, PAGE_H - y + 11).stroke(); // CAD: the rule under a row, points
    row([String(g.length), names(g), solidSizes(line).join(" x "), line.material, line.weightLb === null ? "not known" : `${line.weightLb.toFixed(2)} lb`, g[0]!.flat ? `laser, ${g[0]!.flat.label}` : line.made, String(sheet[page * LISTED + i])], y -= ROW); // CAD: as above
  });
  doc.restore();
}
