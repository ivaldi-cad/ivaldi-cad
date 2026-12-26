// The part model (HANDOFF 4.1). A design is a list of parts; every part is
// made from one stock entry, placed by a rigid frame, and carries what the
// shop needs: name, assembly, finish, process and who orders it.
//
// Local frames (Z up in the world, R83):
//   linear (tube, angle, strap): x along the length [0, L]; tube y in [0, w],
//     z in [0, h]; angle legs along +y (a) and +z (b) from the corner at the origin.
//   sheet: outline in local x [0, w], y [0, h]; thickness z [0, t].
//   board (wood): x along the length, y across the width, z through the thickness.
//   panel (wood, glued up from boards): outline in local x [0, w], y [0, h]; thickness z [0, t].
//   item (bought hardware): no geometry, a quantity.
import { stock, sectionArea, sectionCentroid, sectionRects, type Orderer, type Stock } from "./stock.ts";
import { v } from "./constants.ts";
import { outlineArea, type Outline } from "./outlines.ts";
import type { FlatPattern } from "./flat.ts";
import { foldedPoints, type SheetGeom } from "./sheet.ts";
import { Refusal } from "./refusal.ts";

export type Vec3 = readonly [number, number, number];
export interface Placement { o: Vec3; x: Vec3; y: Vec3 }
export type Box = readonly [number, number, number, number, number, number]; // x0 x1 y0 y1 z0 z1
export type Face = "+y" | "-y" | "+z" | "-z";

export type Finish = "gold-satin" | "black-matte" | "raw-permalac" | "powder-coat" | "raw" | "pine-raw" | "stain per job";

/**
 * Each finish as a customer reads it. Gold from the shop's bed notes ("Gerarden
 * gold powder coat, satin", Codey's beds 11/17); clear coat from the Client E
 * approval sets ("hot-rolled, satin clear coat"); no product brands (HANDOFF 4.5b).
 */
export const FINISH_WORDS: Record<Finish, string> = {
  "gold-satin": "Gerarden gold powder coat, satin",
  "black-matte": "black powder coat, matte",
  "raw-permalac": "hot-rolled steel, satin clear coat",
  // A powder coat in a colour named per job (the part's color); Dave 2026-12-11, Client W's red table.
  "powder-coat": "powder coat",
  raw: "raw steel",
  "pine-raw": "raw pine",
  "stain per job": "stained to match",
};
/**
 * Board pattern in a wood panel (beds.md "Ask per job"; R48, R20). "vertical"
 * runs along the panel's local y; "lengthwise" along its local x (tops, R48:
 * grain along the length of the top).
 */
export type Grain = "chevron" | "diagonal" | "vertical" | "lengthwise";
export type Process = "saw" | "laser" | "hand cut" | "wood shop" | "bought" | "bought panel";

export type EndCut = { angle: 90 } | { angle: 45; long: Face };

/**
 * A hole in one face of a linear part: tapped for a thread, or a plain hole of diameter d drilled for a grommet a wire passes
 * through (R63). at: along the part's length; across: across the face, both in the part's local frame.
 */
export type Feature = { kind: "tapped hole"; thread: string; face: Face; at: number; across: number }
  | { kind: "grommet hole"; d: number; face: Face; at: number; across: number }
  /**
   * A notch cut into one face across the part's whole width: from `at` along its length for `length`, `depth` deep
   * into the section from that face (a conference stringer notched over a mounting plate, tables.md, Brandon 2026-12-10).
   */
  | { kind: "notch"; face: Face; at: number; length: number; depth: number };

interface Base {
  id: string;
  name: string;
  role: string;
  assembly: string;
  stock: string;
  finish: Finish;
  /** The powder coat's colour by name, with finish "powder-coat" (for example "red"). */
  color?: string;
  process: Process;
  orderedBy: Orderer;
  /** Cut-list "where it goes", shared by parts that read as one line. */
  where: string;
}
export interface LinearPart extends Base { shape: "linear"; length: number; place: Placement; ends: readonly [EndCut, EndCut]; features: Feature[] }
export interface SheetPart extends Base {
  shape: "sheet"; w: number; h: number; r: number; place: Placement;
  /** The part name on the laser file, as Kyle receives it ("Std Bed Plate Side Rail"). */
  laser: string;
  holes: { x: number; y: number; d: number }[];
  /** Half-round relief notches centred on an edge. */
  notches: { x: number; y: number; r: number }[];
  /**
   * Rounded slots cut through the sheet (a backer's cable slot, Client A 15): each centred at x, y, w along local x by h along
   * local y, its corners of radius r (2r at most the smaller of w and h).
   */
  slots?: { x: number; y: number; w: number; h: number; r: number }[];
  /**
   * An exact outline that is not a round-cornered rectangle (a shop standard
   * part, outlines.ts, or a drawn plate's chamfers and notches, drawn.ts). When
   * set, w and h are its size, r and notches are empty and the outline carries
   * its edge; round holes and slots may still be given (a drawn plate's), and
   * are cut inside it as on any sheet.
   */
  outline?: Outline;
  /**
   * Expanded mesh only (R72, R49b): the local axis the long way of the diamonds runs along. The
   * diamonds always run tall (HANDOFF 4.1), so this axis must be vertical in the world.
   */
  diamonds?: "x" | "y";
  /**
   * A strip cut flat (w x h, plain, as the laser and the cut list see it) and then rolled or bent
   * to shape (the conference pedestal's side wraps, band.ts): the finished part is `outline` in the
   * local x-y plane, `depth` deep along local z. The mesh, box and overlap check use this shape.
   */
  formed?: { outline: Outline; depth: number };
  /** Built flange data. The plate dimensions and placement still describe the base in the folded part's frame. */
  sheetMetal?: { readonly flat: FlatPattern; readonly geom: SheetGeom; readonly bendNote: string };
}
export interface BoardPart extends Base { shape: "board"; length: number; place: Placement }
export interface PanelPart extends Base { shape: "panel"; w: number; h: number; place: Placement; grain: Grain; mirrored: boolean }
/**
 * A body of a bought item shown for fit (a hinge's door half, frame half and bushing; a catch magnet),
 * as its world box. Items are not sawn, cut or weighed from these; they place the item for the
 * drawings and the golden comparison. `what` names the body within the item. "bolt", "bolt head", "nut", "pin" and "magnet"
 * are round bodies along an axis, which the checks of a solid read as round bars: the box is as wide both ways across the axis
 * as the corners or the washer, whichever is wider.
 */
export interface ItemBody { name: string; what: string; box: Box }
export interface ItemPart extends Base { shape: "item"; qty: number; bodies?: ItemBody[] }
export type Part = LinearPart | SheetPart | BoardPart | PanelPart | ItemPart;

// ---- frames
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function placement(o: Vec3, x: Vec3, y: Vec3): Placement {
  if (Math.abs(dot(x, x) - 1) > 1e-9 || Math.abs(dot(y, y) - 1) > 1e-9 || Math.abs(dot(x, y)) > 1e-9) {
    throw new Error("placement axes must be unit length and square to each other");
  }
  return { o, x, y };
}

export function toWorld(p: Placement, l: Vec3): Vec3 {
  const z = cross(p.x, p.y);
  return [0, 1, 2].map((i) => p.o[i]! + l[0] * p.x[i]! + l[1] * p.y[i]! + l[2] * z[i]!) as unknown as Vec3;
}

/** The local face whose outward normal points along a world direction. */
export function faceToward(p: Placement, world: Vec3): Face {
  const z = cross(p.x, p.y);
  const dy = dot(p.y, world), dz = dot(z, world);
  if (Math.abs(dy) > 0.99) return dy > 0 ? "+y" : "-y";
  if (Math.abs(dz) > 0.99) return dz > 0 ? "+z" : "-z";
  throw new Error("direction is not square to the part");
}

/** Local envelope of a part (before end cuts). A bent sheet's is its base plate, as drawn and weighed; worldBox is folded. */
export function localSize(part: Exclude<Part, ItemPart>): Vec3 {
  const s = stock(part.stock);
  switch (part.shape) {
    case "linear":
      if (s.kind === "tube") return [part.length, s.w, s.h];
      if (s.kind === "angle") return [part.length, s.a, s.b];
      if (s.kind === "channel") return [part.length, s.w, s.h];
      if (s.kind === "strap") return [part.length, s.w, s.t];
      throw new Error(`${part.name}: linear part on ${s.kind} stock`);
    case "sheet":
      if (s.kind !== "sheet") throw new Error(`${part.name}: sheet part on ${s.kind} stock`);
      return part.formed ? [part.formed.outline.w, part.formed.outline.h, part.formed.depth] : [part.w, part.h, s.t];
    case "board":
      if (s.kind !== "wood") throw new Error(`${part.name}: board on ${s.kind} stock`);
      return [part.length, s.w, s.t];
    case "panel":
      if (s.kind !== "wood") throw new Error(`${part.name}: panel on ${s.kind} stock`);
      return [part.w, part.h, s.t];
  }
}

/**
 * The furthest points of a part in its own frame. A linear part's are its section's corners, each as long as the 45 ends
 * leave that fibre: the box of the uncut tube is longer than the part once it is leaned (E09). A bent sheet's are its
 * folded shape's (sheet.ts).
 */
function corners(part: Exclude<Part, ItemPart>): Vec3[] {
  if (part.shape === "sheet" && part.sheetMetal) return foldedPoints(part.sheetMetal.geom);
  const [a, b, c] = localSize(part), out: Vec3[] = [];
  // Plain loops, no list for each step: a case asks this of its parts thousands of times (step 2.12).
  if (part.shape !== "linear") {
    for (const x of [0, a]) for (const y of [0, b]) out.push([x, y, 0], [x, y, c]);
    return out;
  }
  const lost = (e: EndCut, y: number, z: number) => e.angle === 90 ? 0 : { "-y": y, "+y": b - y, "-z": z, "+z": c - z }[e.long];
  const [e0, e1] = part.ends;
  for (const [y0, y1, z0, z1] of sectionRects(stock(part.stock))) for (let k = 0; k < 4; k++) { // CAD: corners of a rectangle
    const y = k < 2 ? y0 : y1, z = k % 2 ? z1 : z0; // CAD: the order of its corners
    out.push([lost(e0, y, z), y, z], [a - lost(e1, y, z), y, z]);
  }
  return out;
}

/** World bounding box of the part as made: as cut, and folded where it is bent. */
export function worldBox(part: Exclude<Part, ItemPart>): Box {
  // One pass, the arithmetic of toWorld: the sink place searches ask this of every part, thousands of times (step 2.33).
  const { o, x, y } = part.place, z = cross(x, y);
  const box: [number, number, number, number, number, number] = [Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity];
  for (const [a, b, c] of corners(part)) {
    for (let i = 0; i < 3; i++) { // CAD: x, y, z
      const at = o[i]! + a * x[i]! + b * y[i]! + c * z[i]!;
      box[2 * i] = Math.min(box[2 * i]!, at);
      box[2 * i + 1] = Math.max(box[2 * i + 1]!, at);
    }
  }
  return box;
}

/** "45/45", "45/90" or "90/90". */
export function cutCode(p: LinearPart): string {
  const a = p.ends.map((e) => e.angle).sort((x, y) => x - y);
  return `${a[0]}/${a[1]}`;
}

function density(s: Stock): number {
  return s.kind === "wood" ? s.density : v("STEEL_DENSITY");
}

/**
 * What a weight covers (QA 2026-12-09, M17). Bought items (glass, drawer boxes, slides, hinges, handles, magnets, bolts, plugs)
 * have no sourced weight, so none is guessed: every total is the steel and the wood, and says so wherever it is shown.
 */
export const WEIGHT_COVERS = "steel and wood only";
export const WEIGHT_NOTE = `${WEIGHT_COVERS}: bought items (glass, drawer boxes, slides, hinges, handles, magnets, bolts, plugs) have no sourced weight yet and are not counted`;
/** Whether weight() knows a part's weight: steel and wood yes, a bought item no (it has no sourced weight). */
export const isWeighed = (part: Part): boolean => part.shape !== "item";

/** For whoever cannot take a folded plate yet (drawings, pictures, partFaces): its flat cannot stand in for it. */
export function requireFoldedGeometry(parts: readonly Part[]): void {
  const bent = parts.find((p) => p.shape === "sheet" && p.sheetMetal);
  if (bent) throw new Refusal(`Folded geometry for ${bent.name} cannot be shown here yet. The shop files have it: folded in the STEP, GLB and STL, and flat in the laser DXF.`);
}

/** Weight in lb from the true section (sharp corners). A bought item counts 0: it has no sourced weight (see WEIGHT_NOTE). */
export function weight(part: Part): number {
  if (part.shape === "item") return 0; // no sourced weight: not counted, and every total says "steel and wood only"
  const s = stock(part.stock);
  if (part.shape === "linear") {
    const [, w, h] = localSize(part);
    // A 45 end shortens each fibre of the section by its distance from the
    // long-point face, so it removes area x (centroid distance from that face).
    const [cy, cz] = sectionCentroid(s);
    const depth: Record<Face, number> = { "-y": cy, "+y": w - cy, "-z": cz, "+z": h - cz };
    let lost = 0;
    for (const e of part.ends) if (e.angle === 45) lost += depth[e.long];
    // Each notch takes out the section's area inside its depth band, along its length (square-ended parts only so far).
    const band = (f: Extract<Feature, { kind: "notch" }>): [number, number, number, number] =>
      f.face === "-y" ? [0, f.depth, -Infinity, Infinity] : f.face === "+y" ? [w - f.depth, Infinity, -Infinity, Infinity]
        : f.face === "-z" ? [-Infinity, Infinity, 0, f.depth] : [-Infinity, Infinity, h - f.depth, Infinity];
    const notched = part.features.reduce((n, f) => {
      if (f.kind !== "notch") return n;
      const [y0, y1, z0, z1] = band(f);
      const a = sectionRects(s).reduce((m, r) => m + Math.max(0, Math.min(r[1], y1) - Math.max(r[0], y0)) * Math.max(0, Math.min(r[3], z1) - Math.max(r[2], z0)), 0);
      return n + a * f.length;
    }, 0);
    return (sectionArea(s) * (part.length - lost) - notched) * density(s);
  }
  if (part.shape === "sheet") {
    if (part.sheetMetal && s.kind === "sheet") return part.sheetMetal.flat.area * s.t * density(s);
    // The steel that is there: its outline, or its rectangle less the round corners and half-round notches, less its
    // holes and slots. A drawn plate's shaped outline (END-RESULT B9) keeps its round holes and slots as holes and slots.
    const cut = part.holes.reduce((n, o) => n + Math.PI * o.d ** 2 / 4, 0) + (part.slots ?? []).reduce((n, o) => n + o.w * o.h - (4 - Math.PI) * o.r ** 2, 0);
    const area = (part.outline ? outlineArea(part.outline) : part.w * part.h - (4 - Math.PI) * part.r ** 2 - part.notches.reduce((n, o) => n + Math.PI * o.r ** 2 / 2, 0)) - cut;
    // Expanded mesh is not solid sheet: it is weighed by its stock's pounds per square foot, over that same area (QA NEW-07).
    if (s.kind === "sheet" && s.lbPerSqFt !== undefined) return area / 144 * s.lbPerSqFt;
    const t = s.kind === "sheet" ? s.t : NaN;
    return area * t * density(s);
  }
  if (part.shape === "panel") return part.w * part.h * localSize(part)[2] * density(s);
  return sectionArea(s) * part.length * density(s);
}
