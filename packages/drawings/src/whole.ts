// Step 2.8f: the solids a design was modelled with, and its bought parts with a shape, in the views of the whole piece. This is
// the one place that hands them to every kind of set: they go in the list of built shapes with the parts, so a view of the
// piece draws them where they stand, hides them behind a part and hides a part behind them, and the sizes of the whole count them.
import { dimensionSize, spanOf, type ItemPart } from "@gerarden-cad/core";
import { boxOf, type Built } from "@gerarden-cad/brep";
import type { ShopSolid } from "@gerarden-cad/shop";
import { boxInView, project, type Box2, type ViewDir, type ViewLines } from "./views.ts";

const ROLE = "modelled."; // no template's role starts so
export const isSolidRole = (role: string) => role.startsWith(ROLE);
const added = (b: Built) => isSolidRole(b.part.role);

/** The solids as built shapes, to go after a piece's own. */
export const builtSolids = (solids: readonly ShopSolid[] = []): Built[] => solids.flatMap(({ line, shapes }) => shapes.map((shape): Built => ({
  part: { id: line.id, role: ROLE + line.name, name: line.name, assembly: line.assembly, stock: line.material, shape: "item", qty: 1 } as unknown as ItemPart as unknown as Built["part"], shape,
})));

/** The box round the parts with these roles, seen this way: measured as their note measures them (step 2.44i). */
export const span = (built: readonly Built[], dir: ViewDir, role: RegExp): Box2 => boxInView(dir, spanOf(built.map((b) => b.part), role));

/** The floor these stand on: 0, or under it the foot of a part let down there, as the notes count it (step 2.44i). */
export const floorOf = (built: readonly Built[]) => Math.min(0, ...built.map((b) => boxOf(b.shape)[4])); // CAD: a box is x0 x1 y0 y1 z0 z1
/** The floor and the top of the piece without its solids, which its own sizes are taken from. */
export function standing(built: readonly Built[]): { floor: number; high: number } {
  const own = built.filter((b) => !added(b));
  return { floor: floorOf(own), high: Math.max(...own.map((b) => boxOf(b.shape)[5])) }; // CAD: as above
}

/** The outside size of what is built, X, Y and Z. */
export function outside(built: readonly Built[]): [number, number, number] {
  const bs = built.map((b) => boxOf(b.shape)), low = (i: number) => Math.min(...bs.map((b) => b[i]!)), high = (i: number) => Math.max(...bs.map((b) => b[i]!));
  return [high(1) - low(0), high(3) - low(2), high(5) - low(4)]; // CAD: a box is x0 x1 y0 y1 z0 z1
}

const union = (bs: readonly Box2[]): Box2 => ({ u0: Math.min(...bs.map((b) => b.u0)), v0: Math.min(...bs.map((b) => b.v0)), u1: Math.max(...bs.map((b) => b.u1)), v1: Math.max(...bs.map((b) => b.v1)) });

/**
 * A view of the whole piece. more: what is drawn with it and is no part of its size (the bodies of a case's handles). own: the
 * piece without its solids, which its own sizes are taken on. Where the solids make it bigger the view gives the whole size too.
 */
export function whole(built: readonly Built[], dir: ViewDir, more: readonly Built["shape"][] = []): ViewLines & { own: Box2 } {
  const lines = project([...built.map((b) => b.shape), ...more], dir), seen = (bs: readonly Built[]) => bs.map((b) => boxInView(dir, boxOf(b.shape)));
  const solids = built.filter(added), rest = built.filter((b) => !added(b));
  if (!solids.length || !rest.length) return { ...lines, own: lines.box };
  const own = union(seen(rest)), boxes = [...seen(rest), ...seen(solids)], all = union(boxes), up = dir !== "top";
  // A piece on bought feet or casters is measured from the floor.
  if (up) own.v0 = Math.min(0, own.v0);
  const floor = up ? Math.min(0, all.v0) : all.v0, more_ = (a: number, b: number) => dimensionSize(a) !== dimensionSize(b);
  // Each end is on the part that reaches furthest, so the size's lines start from it.
  const at = (k: keyof Box2) => boxes.find((b) => b[k] === all[k])!;
  const overall: NonNullable<ViewLines["overall"]> = [
    ...(more_(all.u1 - all.u0, own.u1 - own.u0) ? [{ axis: "h" as const, a: [all.u0, at("u0").v1] as [number, number], b: [all.u1, at("u1").v1] as [number, number] }] : []),
    ...(more_(all.v1 - floor, own.v1 - own.v0) ? [{ axis: "v" as const, a: [at("v0").u0, floor] as [number, number], b: [at("v1").u0, all.v1] as [number, number] }] : []),
  ];
  return { ...lines, own, ...(overall.length ? { overall } : {}) };
}
