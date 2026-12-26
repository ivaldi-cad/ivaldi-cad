// Parts drawn from scratch (docs/END-RESULT.md, step 1). A drawn plate is a closed
// outline (a rectangle with round corners), its holes and slots, on one of the three
// sketch planes, made of a sheet or plate stock. The design file keeps it in "drawn",
// a list of steps replayed after the template and its overrides; it becomes a sheet
// part like any other, so the cut list, the weight, the laser files and the checks
// take it with nothing more. A plate may instead be made from a sketch (WORKLIST D2):
// its outline, round holes and place are the sketch's (profile.ts), and it goes down
// the same road as any plate with an outline.
import { nameText, Refusal } from "./design.ts";
import { EPS, FAR, FARTHEST, either, isObject, knownKeys, listed, nearOrigin, num, pastFarthest, planeFrame, readable, SMALLEST, type Said, type SketchPlane } from "./drawn-common.ts";
import { FINISH_WORDS, placement, type EndCut, type Finish, type Grain, type LinearPart, type PanelPart, type Placement, type SheetPart, type Vec3 } from "./part.ts";
import { checkOutline, pointInPolygon, segPoints, type Outline, type P2, type Seg } from "./outlines.ts";
import { sectionRects, STOCK, type Stock } from "./stock.ts";
import { decimal, fraction, fractionWithDecimal } from "./units.ts";
import { checkSketch, SKETCH_KEYS, type DrawnSketch } from "./sketch.ts";
import { BOUGHT_KEYS, checkBought, type DrawnBought } from "./bought.ts";
import { profileOf } from "./profile.ts";
import { GERARDEN } from "./rules/gerarden.ts";
import type { RuleSet } from "./rules/load.ts";
import bends from "./bends.json" with { type: "json" };
import { loadBendTable } from "./bend.ts";
import { flangePart } from "./flange-part.ts";
import { checkMaterials } from "./solids.ts";
import { onItsFace, type StandsOn } from "./sketch-face.ts";
import type { Flange } from "./sheet.ts";

export { planeFrame, type SketchPlane } from "./drawn-common.ts";
export * from "./from-file.ts";
export * from "./bought.ts";
export interface DrawnHole { x: number; y: number; d: number }
export interface DrawnSlot { x: number; y: number; w: number; h: number; r: number }
/**
 * A plate drawn on a plane. at: the plate's lower-left corner on the face you see when you look at that plane
 * (front from the front, top from above, side from the right); the thickness goes away from you. w along the
 * plane's across (X on front and top, Y on side), h along its up (Z on front and side, Y on top). Holes and
 * slots are placed from that same corner.
 */
export interface DrawnPlate {
  kind: "plate"; name: string; stock: string; plane: SketchPlane; at: [number, number, number];
  w: number; h: number; r?: number; holes?: DrawnHole[]; slots?: DrawnSlot[];
  finish?: Finish; color?: string; assembly?: string;
  /** Turned off (WORKLIST D6): kept in the file, makes no part. */
  off?: boolean;
  /** The thickness comes toward the viewer instead of going away, so the plate sits on the face it is drawn against. */
  toward?: boolean;
  /** The face of a solid it stands on and goes with (step 2.9g); it decides the place, "at" only says where it was drawn last. */
  on?: StandsOn;
  /** Each corner cut off at 45 degrees, this far along each edge (END-RESULT B9); instead of a corner radius. */
  chamfer?: number;
  /** Square notches cut into the edges (END-RESULT B9). */
  notches?: DrawnNotch[];
  /** A free outline (END-RESULT B9): the corners in order round the plate, each may be rounded; instead of r, chamfer and notches. */
  shape?: DrawnCorner[];
  /**
   * Which way the wood's boards run (END-RESULT B6), for a plate cut from wood: lengthwise along its width, vertical
   * along its height, or a chevron or diagonal pattern. Asked, never guessed: a wood plate without one is refused.
   */
  grain?: Grain;
}
export type Drawn = DrawnPlate | DrawnMember;
/** A plate made from a sketch (spec section 4): its outline, holes and place are the sketch's. */
export interface PlateFromSketch { kind: "plate"; name: string; stock: string; sketch: string; finish?: Finish; color?: string; assembly?: string; off?: boolean }
/**
 * A step of the drawn list: a part (a plate or a member), a plate made from a sketch, or a sketch (WORKLIST D2), which
 * makes no part of its own.
 */
export type DrawnStep = Drawn | PlateFromSketch | DrawnSketch | DrawnExtrude | DrawnRevolve | DrawnHoleStep | DrawnFlange | DrawnFillet | DrawnChamfer | DrawnCombine | DrawnShell | DrawnBought;
/**
 * Two modelled parts made into one (roadmap step 2.2). `into` is kept, under its own name; `tool` is used up. "join" adds the
 * tool, "cut" takes the tool's shape out of `into`, "intersect" keeps only what they share.
 */
export interface DrawnCombine { kind: "combine"; name: string; into: string; tool: string; op: "join" | "cut" | "intersect"; off?: boolean }
/** A bend added to an earlier plate. The developed flat is derived at build time. */
export interface DrawnFlange extends Flange { holes?: DrawnHole[]; slots?: DrawnSlot[]; kind: "flange"; name: string; plate: string; off?: boolean }
const publishedBends = loadBendTable(bends);
/**
 * A sketch pushed into a solid (WORKLIST C1, docs/superpowers/specs/2026-12-13-extrude-design.md section 3): `distance` inches
 * away from the viewer, toward, or half each way. "new" starts a modelled part; "join" and "cut" change the "new" extrude
 * named by `into`, which comes earlier. No part of its own yet: the server builds the solid (brep extrudeFeatures).
 */
export interface DrawnExtrude { kind: "extrude"; name: string; sketch: string; distance: number; way?: "away" | "toward" | "both"; op?: "new" | "join" | "cut"; into?: string; material?: string; off?: boolean }
/**
 * A sketch turned about one of its own axes (WORKLIST C2): "x" or "y" of the sketch, through its origin, `angle` degrees
 * (360 when left out). "new", "join" and "cut" are as for an extrude, and a join or cut may name a new extrude or revolve.
 */
export interface DrawnRevolve { kind: "revolve"; name: string; sketch: string; axis: "x" | "y"; angle?: number; op?: "new" | "join" | "cut"; into?: string; material?: string; off?: boolean }
/** Retain the seed and reflect the named sketch coordinate about at (inches). */
export interface HoleMirror { axis: "x" | "y"; at: number }
/** Drill the non-construction circles at their sketched centres and diameters, against the sketch normal or through the part. */
export interface DrawnHoleStep {
  kind: "hole"; name: string; sketch: string; into: string; depth: number | "through"; off?: boolean;
  mirror?: HoleMirror;
  /** One through circle on a box. Count includes the seed, step is in world inches in the sketch plane. */
  copies?: { row: { n: number; step: Vec3 } };
  /** A wider top on every hole of the step, one of the two, d across at the sketch's plane and going in from there (step 2.8g). */
  counterbore?: { d: number; depth: number };
  /** angle is that of the whole cone, in degrees: COUNTERSINK's own when left out. */
  countersink?: { d: number; angle?: number };
}
/** The inch flat head screw's countersink, and the narrowest and widest cutter there is a use for. */
export const COUNTERSINK = { angle: 82, least: 60, most: 120 } as const; // CAD: degrees
/** Dress the straight edges parallel to a world axis on an earlier modelled box. */
interface DrawnBoxEdges { name: string; into: string; edges: { straightAxis: "X" | "Y" | "Z" }; off?: boolean }
export interface DrawnFillet extends DrawnBoxEdges { kind: "fillet"; r: number }
export interface DrawnChamfer extends DrawnBoxEdges { kind: "chamfer"; d: number }
/** Open one world-axis end of a box. Its coordinate follows the extrusion on rebuild. */
export interface DrawnShell {
  kind: "shell"; name: string; into: string; off?: boolean;
  open: { axis: "X" | "Y" | "Z"; side: "min" | "max" };
  thickness: number;
}
/** Is this step a plate made from a sketch (it names one), rather than one drawn by the plate form? */
export const isFromSketch = (d: DrawnStep): d is PlateFromSketch => d.kind === "plate" && Object.hasOwn(d, "sketch");
/** Only the plates of a drawn list drawn by the plate form (the sketch and the plate sheet draw these), none made from a sketch. */
export const platesOf = (list: readonly DrawnStep[] | undefined): DrawnPlate[] => (list ?? []).filter((d): d is DrawnPlate => d.kind === "plate" && !isFromSketch(d));
/** Only the sketches of a drawn list. */
export const sketchesOf = (list: readonly DrawnStep[] | undefined): DrawnSketch[] => (list ?? []).filter((d): d is DrawnSketch => d.kind === "sketch");

/**
 * Every kind's size fields, listed once (WORKLIST D5, named sizes): the numbers a size name may stand in for. In a path,
 * [] is every entry of a list and {} every value of an object.
 */
export const SIZE_FIELDS: Readonly<Record<"plate" | "member" | "sketch", readonly string[]>> = {
  plate: ["at[]", "w", "h", "r", "chamfer", "holes[].x", "holes[].y", "holes[].d", "slots[].x", "slots[].y", "slots[].w", "slots[].h", "slots[].r", "notches[].at", "notches[].w", "notches[].depth", "shape[].x", "shape[].y", "shape[].r"],
  member: ["from[]", "to[]"],
  sketch: ["at[]", "locks{}.value"],
};

const GRAINS: Grain[] = ["lengthwise", "vertical", "chevron", "diagonal"];

// QA BUG-09: the keys each entry may have. Anything else is a misspelling (a "hole" for "holes" would send a plate to
// the laser without its holes), refused by name with the key it most likely means.
const PLATE_KEYS = ["kind", "name", "stock", "plane", "at", "w", "h", "r", "holes", "slots", "finish", "color", "assembly", "toward", "chamfer", "notches", "shape", "grain", "sketch", "on", "off"] as const;
const EXTRUDE_KEYS = ["kind", "name", "sketch", "distance", "way", "op", "into", "material", "off"] as const;
const REVOLVE_KEYS = ["kind", "name", "sketch", "axis", "angle", "op", "into", "material", "off"] as const;
const HOLE_STEP_KEYS = ["kind", "name", "sketch", "into", "depth", "off", "copies", "mirror", "counterbore", "countersink"] as const;
const COMBINE_KEYS = ["kind", "name", "into", "tool", "op", "off"] as const;
const BOX_EDGE_KEYS = ["kind", "name", "into", "edges", "off"] as const;
const SHELL_KEYS = ["kind", "name", "into", "open", "thickness", "off"] as const;
const FLANGE_KEYS = ["kind", "name", "plate", "edge", "height", "angle", "way", "from", "to", "holes", "slots", "off"] as const;
const MEMBER_KEYS = ["kind", "name", "stock", "from", "to", "turn", "finish", "color", "assembly", "ends", "off"] as const;
const HOLE_KEYS = ["x", "y", "d"] as const, SLOT_KEYS = ["x", "y", "w", "h", "r"] as const;
const NOTCH_KEYS = ["edge", "at", "w", "depth"] as const, CORNER_KEYS = ["x", "y", "r"] as const;
/** Words a person may write for a key on each kind of entry (QA F6; drawn-common.ts, Said). */
const PLATE_SAID: Said = {
  radius: ["r"], rad: ["r"], width: ["w"], wide: ["w"], height: ["h"], tall: ["h"], colour: ["color"], corners: ["shape"],
  hole: ["holes"], slot: ["slots"], notch: ["notches"], material: ["stock"], thickness: ["stock", "which sets its thickness"], thick: ["stock", "which sets its thickness"],
};
const MEMBER_SAID: Said = {
  end: ["ends"], mitre: ["ends"], mitres: ["ends"], miter: ["ends"], miters: ["ends"], turned: ["turn"], rotation: ["turn"], rotate: ["turn"], roll: ["turn"],
  colour: ["color"], material: ["stock"],
};
const HOLE_SAID: Said = { r: ["d", "its diameter"], radius: ["d", "its diameter"], diameter: ["d", "its diameter"], dia: ["d", "its diameter"], size: ["d", "its diameter"] };
const SLOT_SAID: Said = {
  long: ["w", "its length"], length: ["w", "its length"], wide: ["h", "its width"], width: ["h", "its width"], radius: ["r"], rad: ["r"],
};
const NOTCH_SAID: Said = { deep: ["depth"], wide: ["w"], width: ["w"] };
const CORNER_SAID: Said = { radius: ["r"], rad: ["r"] };
/** Every key a drawn plate, member or sketch may have, for a step whose kind is missing or wrong. */
const PART_KEYS = [...new Set<string>([...PLATE_KEYS, ...MEMBER_KEYS, ...SKETCH_KEYS, ...EXTRUDE_KEYS, ...REVOLVE_KEYS, ...HOLE_STEP_KEYS, ...FLANGE_KEYS, ...BOX_EDGE_KEYS, ...COMBINE_KEYS, ...SHELL_KEYS, ...BOUGHT_KEYS, "d"])];

/**
 * Checks the "drawn" list of a design file against a rule set (the laser sheet), Gerarden's by default; throws a Refusal
 * naming what is wrong and where. The timeline looks at one step, the last of the list it gives, those before it checked
 * already: `lips` is then every lip of the design, and those on that step's plate count for the size of its flat.
 * Gives the list back with every step that stands on a face in its place.
 */
export function checkDrawn(given: unknown, rules: RuleSet = GERARDEN, lips?: readonly DrawnStep[]): DrawnStep[] {
  if (!Array.isArray(given)) throw new Refusal(`"drawn" must be a list of drawn plates, members and sketches.`);
  const list = [...given] as unknown[], outlines = new Map();
  // QA CODE-07: names compared as the laser files are, without regard to case, so "Tab" and "tab" are refused here. A
  // sketch shares the name space (a plate made from it names it), so each name keeps the kind of step it came from.
  const names = new Map<string, { name: string; kind: DrawnStep["kind"] }>();
  // QA CODE-06: each kind counted on its own, so the first member is member 1 wherever it sits in the list.
  const count = { plate: 0, member: 0, sketch: 0, extrude: 0, revolve: 0, hole: 0, flange: 0, fillet: 0, chamfer: 0, combine: 0, shell: 0, bought: 0 };
  list.forEach((x, i) => {
    let d = x as Record<string, unknown>;
    const at = `Drawn part ${i + 1}`;
    if (!isObject(d)) throw new Refusal(`${at} must be an object.`);
    if (d.kind !== "plate" && d.kind !== "member" && d.kind !== "sketch" && d.kind !== "extrude" && d.kind !== "revolve" && d.kind !== "hole" && d.kind !== "flange" && d.kind !== "fillet" && d.kind !== "chamfer" && d.kind !== "combine" && d.kind !== "shell" && d.kind !== "bought") {
      // QA F7: a misspelt "kind" is named as any misspelt key is; a part with none is told what it can be.
      knownKeys(at, "it", d, PART_KEYS);
      if (d.kind === undefined || d.kind === null) throw new Refusal(`${at} has no kind; it is a "plate", a "member" or a "sketch".`);
      throw new Refusal(`${at}: plates, members and sketches can be drawn so far, not "${String(d.kind)}".`);
    }
    const kind = d.kind;
    const n = ++count[kind];
    if (typeof d.name !== "string" || d.name.trim() === "") {
      if (kind === "sketch") throw new Refusal(`Drawn sketch ${n} needs a name (a plate made from it names it).`);
      throw new Refusal(`Drawn ${kind} ${n} needs a name (it goes on the cut list${kind === "plate" ? " and the laser file" : ""}).`);
    }
    nameText(`Drawn ${kind} ${n} name`, d.name);
    const was = names.get(d.name.toLowerCase());
    if (was !== undefined) {
      // Between parts alone the laser and the cut list are what would mix them up; with a sketch, the plate that names it.
      const sketch = was.kind === "sketch" || kind === "sketch";
      if (was.name === d.name) throw new Refusal(sketch ? `Two steps of the drawn list are called "${d.name}"; give each its own name.` : `Two drawn parts are called "${d.name}"; give each its own name.`);
      throw new Refusal(sketch
        ? `Two steps of the drawn list are called "${was.name}" and "${d.name}"; a plate names its sketch by its name, and these read alike, so give each its own name.`
        : `Two drawn parts are called "${was.name}" and "${d.name}"; the laser and the cut list name them alike, so give each its own name.`);
    }
    names.set(d.name.toLowerCase(), { name: d.name, kind });
    const what = `"${d.name}"`;
    if (d.off !== undefined && typeof d.off !== "boolean") throw new Refusal(`${what}: "off" is yes or no (true or false).`);
    // A turned-off step builds nothing, so it is checked when it is turned on (a plate that names it says so, sketchBefore).
    if (d.off === true) return;
    if (kind === "sketch" || (kind === "plate" && !Object.hasOwn(d, "sketch"))) list[i] = d = onItsFace(d as unknown as DrawnPlate, list.slice(0, i) as DrawnStep[], outlines) as unknown as Record<string, unknown>;
    if (kind === "sketch") { checkSketch(what, d); return; }
    if (kind === "bought") { checkBought(what, d); return; }
    if (kind === "extrude" || kind === "revolve") { checkExtrude(what, d, list.slice(0, i) as DrawnStep[], list.slice(i + 1)); return; }
    if (kind === "hole") { checkHoleStep(what, d, list.slice(0, i) as DrawnStep[], list.slice(i + 1)); return; }
    if (kind === "combine") {
      knownKeys(what, "a combine", d, COMBINE_KEYS);
      if (d.op !== "join" && d.op !== "cut" && d.op !== "intersect") throw new Refusal(what + ': Combine requires "op" set to "join", "cut" or "intersect".');
      for (const key of ["into", "tool"]) {
        const part = (list.slice(0, i) as DrawnStep[]).find((s) => s.name === d[key]);
        if (!part || (part.kind !== "extrude" && part.kind !== "revolve") || (part.op ?? "new") !== "new" || part.off) {
          throw new Refusal(what + ': choose an earlier active new extrude or revolve for "' + key + '" (got ' + JSON.stringify(d[key]) + ').');
        }
      }
      if (d.into === d.tool) throw new Refusal(what + ": Combine needs two distinct parts.");
      return;
    }
    if (kind === "shell") {
      knownKeys(what, "a shell", d, SHELL_KEYS);
      const open = d.open;
      if (!isObject(open) || (open.axis !== "X" && open.axis !== "Y" && open.axis !== "Z") ||
          (open.side !== "min" && open.side !== "max")) throw new Refusal(`${what}: open needs one axis (X, Y or Z) and side (min or max).`);
      knownKeys(what, "its opening", open, ["axis", "side"]);
      if (!num(d.thickness)) throw new Refusal(`${what}: shell thickness must be a finite number in inches.`);
      const before = list.slice(0, i) as DrawnStep[];
      const target = before.find(s => s.name === d.into);
      if (target?.kind !== "extrude" || target.off || (target.op ?? "new") !== "new" ||
          before.some(s => !s.off && "into" in s && s.into === target.name)) {
        throw new Refusal(`${what}: choose an earlier active, unmodified new extrusion for the shell.`);
      }
      return;
    }
    if (kind === "fillet" || kind === "chamfer") { checkBoxEdges(what, kind, d, list.slice(0, i) as DrawnStep[]); return; }
    if (kind === "flange") { checkFlange(what, d, list.slice(0, i) as DrawnStep[], lips ? (i === list.length - 1 ? lips : []) : list.slice(i + 1), rules); return; }
    if (d.kind === "member") { checkMember(what, d); return; }
    knownKeys(what, "a drawn plate", d, PLATE_KEYS, PLATE_SAID);
    // The steps before it are checked; a plate made from a sketch finds its sketch among them.
    if (Object.hasOwn(d, "sketch")) { checkFromSketch(what, d, list.slice(0, i) as DrawnStep[], list.slice(i + 1), rules); return; }
    const s = plateStock(what, d.stock);
    if (s.kind !== "sheet" && s.kind !== "wood") throw new Refusal(`${what}: ${s.label} is not a sheet, plate or wood; a drawn plate is cut from one of those.`);
    // A wood plate (END-RESULT B6): a panel for the wood shop, a rectangle with its grain asked.
    if (s.kind === "wood") {
      if (!GRAINS.includes(d.grain as Grain)) throw new Refusal(`${what}: which way does the grain run? Lengthwise (along its width), vertical (along its height), chevron or diagonal${d.grain === undefined ? "" : `, not "${String(d.grain)}"`}.`);
      const extra = [["holes", d.holes], ["slots", d.slots], ["notches", d.notches], ["shape", d.shape]].filter(([, v]) => Array.isArray(v) ? v.length > 0 : v !== undefined).map(([k]) => k as string);
      if ((num(d.r) && (d.r as number) > EPS) || (num(d.chamfer) && (d.chamfer as number) > EPS)) extra.push("round or chamfered corners");
      if (extra.length) throw new Refusal(`${what}: a wood panel is drawn as a plain rectangle for now (the wood shop cuts it); take out its ${extra.join(", ")}.`);
    } else if (d.grain !== undefined) throw new Refusal(`${what}: grain is for wood; ${s.label} has none.`);
    if (d.plane !== "front" && d.plane !== "top" && d.plane !== "side") throw new Refusal(`${what}: draw it on the front, top or side, not "${String(d.plane)}".`);
    if (!Array.isArray(d.at) || d.at.length !== 3 || !d.at.every(num)) throw new Refusal(`${what}: "at" must be the corner's place as [x, y, z] inches.`);
    nearOrigin(what, "its corner", d.at as number[]);
    if (!num(d.w) || !num(d.h) || (d.w as number) <= 0 || (d.h as number) <= 0) throw new Refusal(`${what}: the width and height must be sizes above 0.`);
    const w = d.w as number, h = d.h as number;
    plateFits(what, s, w, h, rules);
    const r = d.r ?? 0;
    if (!num(r) || (r as number) < 0 || (r as number) > Math.min(w, h) / 2 + EPS) throw new Refusal(`${what}: the corner radius must be from 0 to half the smaller side (${decimal(Math.min(w, h) / 2)}).`);
    const c = d.chamfer ?? 0;
    if (!num(c) || (c as number) < 0 || (c as number) > Math.min(w, h) / 2 + EPS) throw new Refusal(`${what}: the chamfer must be from 0 to half the smaller side (${decimal(Math.min(w, h) / 2)}).`);
    if ((c as number) > EPS && (r as number) > EPS) throw new Refusal(`${what}: a plate's corners are round or chamfered, not both; set the corner radius or the chamfer to 0.`);
    if (d.toward !== undefined && typeof d.toward !== "boolean") throw new Refusal(`${what}: "toward" is yes or no (true or false).`);
    plateLooks(what, s, d);
    const { holes, slots } = checkCuts(what, d, (x0, x1, y0, y1) => x0 >= -EPS && y0 >= -EPS && x1 <= w + EPS && y1 <= h + EPS);
    // A free outline: its corners checked, and nothing that shapes a rectangle with it.
    if (d.shape !== undefined) {
      if ((r as number) > EPS || (c as number) > EPS || (Array.isArray(d.notches) && d.notches.length > 0)) throw new Refusal(`${what}: a plate drawn corner by corner is rounded at each corner; it takes no corner radius, chamfer or notches of its own.`);
      checkShape(what, d.shape, w, h);
    }
    // Notches: on an edge, clear of the corners (their radius or chamfer), not through the plate.
    const notches = d.notches ?? [];
    if (!Array.isArray(notches)) throw new Refusal(`${what}: "notches" must be a list.`);
    const k = Math.max(c as number, r as number);
    const boxes = (notches as Record<string, unknown>[]).map((o, j) => {
      if (!isObject(o)) throw new Refusal(`${what}: notch ${j + 1} must be an object (its edge, at, w and depth).`);
      knownKeys(what, `notch ${j + 1}`, o, NOTCH_KEYS, NOTCH_SAID);
      if (o.edge === undefined || o.edge === null) throw new Refusal(`${what}: notch ${j + 1} needs an edge: the bottom, right, top or left.`);
      if (!["bottom", "right", "top", "left"].includes(o.edge as string)) throw new Refusal(`${what}: notch ${j + 1} is cut into the bottom, right, top or left edge, not "${String(o.edge)}".`);
      if (![o.at, o.w, o.depth].every(num) || (o.w as number) <= 0 || (o.depth as number) <= 0) throw new Refusal(`${what}: notch ${j + 1} needs where it is along its edge (at), its width and its depth, its sizes above 0.`);
      const [e, a, nw, nd] = [o.edge as PlateEdge, o.at as number, o.w as number, o.depth as number];
      if (nw < SMALLEST - EPS || nd < SMALLEST - EPS) throw new Refusal(`${what}: notch ${j + 1} is too small to cut; a notch must be at least ${fraction(SMALLEST)} wide and ${fraction(SMALLEST)} deep.`);
      const len = e === "bottom" || e === "top" ? w : h, across = e === "bottom" || e === "top" ? h : w;
      if (a - nw / 2 < k - EPS || a + nw / 2 > len - k + EPS) throw new Refusal(`${what}: notch ${j + 1} runs ${k > EPS ? "into a corner" : "off the edge"}; along the ${e} edge it must sit from ${decimal(k)} to ${decimal(len - k)}.`);
      if (nd > across - EPS) throw new Refusal(`${what}: notch ${j + 1} is ${decimal(nd)} deep and would cut the plate in two (it is ${decimal(across)} across).`);
      // QA BUG-02: a notch the whole length of its edge leaves no edge: the plate is just smaller (or a knife edge). Only
      // with square corners (QA F5): between round or chamfered corners it leaves two ears, a U-shaped plate.
      if (k <= EPS && nw > len - EPS) throw new Refusal(`${what}: notch ${j + 1} takes the whole ${e} edge; draw the plate ${decimal(nd)} smaller instead.`);
      // Its box on the plate: x0, x1, y0, y1.
      return e === "bottom" ? [a - nw / 2, a + nw / 2, 0, nd] : e === "top" ? [a - nw / 2, a + nw / 2, h - nd, h]
        : e === "left" ? [0, nd, a - nw / 2, a + nw / 2] : [w - nd, w, a - nw / 2, a + nw / 2];
    });
    const meet = (p: number[], q: number[]) => p[0]! < q[1]! - EPS && q[0]! < p[1]! - EPS && p[2]! < q[3]! - EPS && q[2]! < p[3]! - EPS;
    // QA BUG-02: notches that touch, side by side or at a corner, leave a line cut twice or a piece that falls out.
    const touch = (p: number[], q: number[]) => p[0]! <= q[1]! + EPS && q[0]! <= p[1]! + EPS && p[2]! <= q[3]! + EPS && q[2]! <= p[3]! + EPS;
    for (let a = 0; a < boxes.length; a++) for (let b = a + 1; b < boxes.length; b++) {
      if (meet(boxes[a]!, boxes[b]!)) throw new Refusal(`${what}: notches ${a + 1} and ${b + 1} run into each other.`);
      if (touch(boxes[a]!, boxes[b]!)) throw new Refusal(`${what}: notches ${a + 1} and ${b + 1} touch; make them one notch, or leave steel between them.`);
    }
    (holes as DrawnHole[]).forEach((o, a) => boxes.forEach((b, j) => { if (meet(b, [o.x - o.d / 2, o.x + o.d / 2, o.y - o.d / 2, o.y + o.d / 2])) throw new Refusal(`${what}: hole ${a + 1} runs into notch ${j + 1}.`); }));
    (slots as DrawnSlot[]).forEach((o, a) => boxes.forEach((b, j) => { if (meet(b, [o.x - o.w / 2, o.x + o.w / 2, o.y - o.h / 2, o.y + o.h / 2])) throw new Refusal(`${what}: slot ${a + 1} runs into notch ${j + 1}.`); }));
    // QA BUG-01: every hole and slot inside the plate's real edge (its round or chamfered corners, notches or free
    // outline), not only its box: a hole the corner radius cuts away is refused here, never sent to the laser.
    if ((holes as unknown[]).length || (slots as unknown[]).length) {
      const poly = plateEdge(d as unknown as DrawnPlate).flatMap((g) => segPoints(g, 360));
      (holes as DrawnHole[]).forEach((o, k) => {
        if (!cutoutInside(poly, o.x, o.y, o.d / 2, o.d / 2, o.d / 2)) throw new Refusal(`${what}: hole ${k + 1} at ${decimal(o.x)}, ${decimal(o.y)} runs off the plate's edge.`);
      });
      (slots as DrawnSlot[]).forEach((o, k) => {
        if (!cutoutInside(poly, o.x, o.y, o.w / 2, o.h / 2, o.r)) throw new Refusal(`${what}: slot ${k + 1} at ${decimal(o.x)}, ${decimal(o.y)} runs off the plate's edge.`);
      });
    }
    checkOverlap(what, holes, slots);
  });
  checkMaterials(list as DrawnStep[]);
  return list as DrawnStep[];
}

/** A plate's stock by its id; one there is none of is refused in the plate form's words. */
function plateStock(what: string, stock: unknown): Stock {
  const s = typeof stock === "string" ? STOCK.get(stock) : undefined;
  if (!s) throw new Refusal(`${what}: there is no stock called "${String(stock)}". Pick a sheet or plate, such as "sheet 11ga" or "plate 1/4", or a wood, such as "walnut 3/4".`);
  return s;
}

/**
 * A plate's size, w by h, is one its maker can cut: at least 1/16 each side, and within the largest sheet the laser takes,
 * either way round (DECISIONS 2026-12-12), read from the rule set given. A wood panel and hand-cut expanded mesh (R72) have
 * no shop size yet: neither is decided (QA F8; the mesh sheet's size is Dave's to say); checkSides holds them. Throws a Refusal.
 */
export function plateFits(what: string, s: Stock, w: number, h: number, rules: RuleSet): void {
  if (w < SMALLEST - EPS || h < SMALLEST - EPS) throw new Refusal(`${what}: at ${decimal(w)} x ${decimal(h)} it is too small to cut; each side must be at least 1/16.`);
  const [sheetW, sheetL] = [rules.num("LASER_SHEET_W"), rules.num("LASER_SHEET_L")];
  if (s.kind === "sheet" && s.handCut !== true && !((w <= sheetW + EPS && h <= sheetL + EPS) || (w <= sheetL + EPS && h <= sheetW + EPS))) {
    throw new Refusal(`${what}: ${readable(w) && readable(h) ? `at ${fraction(w)} x ${fraction(h)} ` : ""}it will not fit the largest sheet the laser takes, ${sheetW} x ${sheetL} either way round; draw it in pieces that fit.`);
  }
}

/** How far each plate of a list reaches: its own width and height, or those of its sketch as solved. One that cannot be worked out is not here; checkDrawn says why. */
const sidesOf = (list: readonly DrawnStep[]) => list.flatMap((d) => {
  if (d.kind !== "plate") return [];
  try {
    const { w, h } = isFromSketch(d) ? profileOf(list.find((s): s is DrawnSketch => s.kind === "sketch" && s.name === d.sketch)!).outline : d;
    return [{ name: d.name, w, h }];
  } catch { return []; }
});

/**
 * No side of a plate is longer than FARTHEST (step 2.46g). Asked where a plate is made or changed, by a save, a command or the
 * plate editor, and never where a design is opened or built, so one saved with a longer panel before there was a limit is as good
 * as it was. `old` is the drawn list the change was made from, sizes worked out in both: a side past the limit there, and no longer
 * now, is let be. A plate is found there by its name, in any case; one renamed is one whose name is gone, each counted once.
 */
export function checkSides(old: readonly DrawnStep[], next: readonly DrawnStep[]): void {
  const low = (s: { name: string }) => s.name.toLowerCase(), names = new Set(next.map(low)), was = sidesOf(old);
  const gone = was.filter((o) => !names.has(low(o))).sort((a, b) => a.w * a.h - b.w * b.h); // the smallest that will do, so a longer one is left for a longer plate
  const longer = (now: number, then = 0) => now > FARTHEST && !(now <= then);
  for (const p of sidesOf(next)) {
    if (!longer(p.w) && !longer(p.h)) continue;
    const renamed = gone.findIndex((o) => !longer(p.w, o.w) && !longer(p.h, o.h));
    const mine = was.find((o) => low(o) === low(p)) ?? (renamed < 0 ? undefined : gone.splice(renamed, 1)[0]);
    for (const [side, now, then] of [["width", p.w, mine?.w], ["height", p.h, mine?.h]] as const) {
      if (longer(now, then)) throw new Refusal(`"${p.name}": its ${side} is ${readable(now) ? `${pastFarthest(now)} in` : "far too big"}; it must be ${FAR}.`);
    }
  }
}

/** A plate's finish, colour and assembly, checked alike on a plate drawn by the form and one made from a sketch. Throws a Refusal. */
function plateLooks(what: string, s: Stock, d: Record<string, unknown>): void {
  if (d.finish !== undefined && !(typeof d.finish === "string" && d.finish in FINISH_WORDS)) throw new Refusal(`${what}: there is no finish called "${String(d.finish)}". Known: ${Object.keys(FINISH_WORDS).join(", ")}.`);
  if (d.color !== undefined && (typeof d.color !== "string" || d.color.trim() === "")) throw new Refusal(`${what}: the colour must be a name, such as "red".`);
  checkFinish(what, s, d.finish as Finish | undefined, d.color as string | undefined);
  if (d.assembly !== undefined && (typeof d.assembly !== "string" || d.assembly.trim() === "")) throw new Refusal(`${what}: the assembly must be a name.`);
}

/** What a plate made from a sketch takes from its sketch: each size key with its word, in the order they are named. */
const FROM_SKETCH_SIZES = [["w", "width"], ["h", "height"], ["r", "corner radius"], ["chamfer", "chamfer"], ["notches", "notches"], ["shape", "corners"]] as const;
/** And where it sits. */
const FROM_SKETCH_PLACE = ["plane", "at", "toward", "on"] as const;
/** "a, b or c". */
const orListed = (xs: readonly string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} or ${xs[xs.length - 1]}` : xs.join(""));

/**
 * Checks a plate made from a sketch (spec sections 4 and 10): it takes nothing its sketch decides, it is cut from a sheet or
 * plate, its sketch comes before it in the drawn list (before: those steps, checked; after: the rest) and closes, the
 * limits take the profile's box, arc bulge included, and every cut-out, round or not, is at least 1/16 across. Throws a
 * Refusal.
 */
function checkFromSketch(what: string, d: Record<string, unknown>, before: readonly DrawnStep[], after: readonly unknown[], rules: RuleSet): void {
  if (typeof d.sketch !== "string" || d.sketch.trim() === "") throw new Refusal(`${what}: "sketch" must be the name of a sketch in the drawn list.`);
  const sk = `"${d.sketch}"`;
  // An empty list counts as not given (spec section 10, call 1).
  const given = (k: string) => d[k] !== undefined && !(Array.isArray(d[k]) && (d[k] as unknown[]).length === 0);
  const sizes = FROM_SKETCH_SIZES.filter(([k]) => given(k)).map(([, word]) => word);
  if (sizes.length) throw new Refusal(`${what} is made from ${sk}, so it takes no ${orListed(sizes)} of its own; change the sketch.`);
  const place = FROM_SKETCH_PLACE.filter(given);
  if (place.length) throw new Refusal(`${what} sits where ${sk} is drawn, so it takes no ${orListed(place)} of its own; take ${place.length === 1 ? "it" : "them"} out.`);
  if (given("holes")) throw new Refusal(`${what} is made from ${sk}: draw its holes there as circles, and take out "holes".`);
  if (given("slots")) throw new Refusal(`${what} is made from ${sk}: draw its slots there with the slot tool, and take out "slots".`);
  const s = plateStock(what, d.stock);
  if (s.kind === "wood") throw new Refusal(`${what}: a plate made from a sketch is cut from a sheet or plate for now, and ${s.label} is wood; draw a wood panel with the plate form.`);
  if (s.kind !== "sheet") throw new Refusal(`${what}: ${s.label} is not a sheet or plate; a plate made from a sketch is cut from one of those.`);
  if (d.grain !== undefined) throw new Refusal(`${what}: grain is for wood; ${s.label} has none.`);
  plateLooks(what, s, d);
  const sketch = sketchBefore(what, d.sketch, before, after);
  const pr = profileOf(sketch), { w, h } = pr.outline;
  plateFits(what, s, w, h, rules);
  const corner = sketchCorner(sketch, pr.shift);
  nearOrigin(what, "its corner", corner);
  nearOrigin(what, "its far corner", onPlane(sketch, corner, w, h));
  for (const o of pr.holes) {
    if (o.d < SMALLEST - EPS) throw new Refusal(`${what}: circle ${o.id} in ${sk} is ${decimal(o.d)} across, too small to cut; a hole must be at least 1/16.`);
  }
  // Final review, Important 1: every other cut-out too, by its narrowest width, as the form plate's slot is held each way.
  for (const o of pr.cutouts) {
    if (o.across < SMALLEST - EPS) throw new Refusal(`${what}: the cut-out through ${o.id} in ${sk} is ${decimal(o.across)} across at its narrowest, too small to cut; a cut-out must be at least 1/16 across.`);
  }
}

export const BOX_CLEARANCE = 1e-7; // CAD: minimum linear clearance for box operations in inches
export const RECTANGLE_EDGE_COUNT = 4; // CAD: four straight sides of a rectangle
const SHELL_ROUNDOFF = 4 * Number.EPSILON * FARTHEST; // CAD: allow four rounding errors at the coordinate limit when subtracting translated faces and walls

/** The opening loses two walls in each direction, the depth only the bottom wall. */
export function shellCavity(what: string, thickness: number, width: number, height: number, depth: number): number {
  const w = width - 2 * thickness, h = height - 2 * thickness, d = depth - thickness;
  if (!Number.isFinite(thickness) || thickness <= BOX_CLEARANCE || Math.min(w, h, d) <= BOX_CLEARANCE + SHELL_ROUNDOFF) {
    throw new Refusal(`${what}: shell thickness must exceed ${BOX_CLEARANCE} in and leave more than ${BOX_CLEARANCE} in of cavity in each direction (opening ${width} by ${height}, depth ${depth}).`);
  }
  return w * h * d;
}

export function shellBoxLengths(what: string, target: DrawnExtrude, drawn: readonly DrawnStep[]): number[] {
  const sketch = sketchBefore(what, target.sketch, drawn, []);
  const { outline: { outer, holes, w, h }, holes: circles } = profileOf(sketch);
  if (holes.length || circles.length || outer.length !== RECTANGLE_EDGE_COUNT || outer.some(s => s.kind !== "line" ||
      Math.min(Math.abs(s.a[0] - s.b[0]), Math.abs(s.a[1] - s.b[1])) > BOX_CLEARANCE)) {
    throw new Refusal(`${what}: shell needs a world-axis rectangular box.`);
  }
  const d = target.distance;
  return sketch.plane === "top" ? [w, h, d] : sketch.plane === "front" ? [w, d, h] : [d, w, h];
}

/** Before writing a revision, use the solved profile. Drafts may still contain a broken shell. */
export function checkSavedShells(drawn: readonly DrawnStep[]): void {
  for (const step of drawn) {
    if (step.kind !== "shell" || step.off) continue;
    const target = drawn.find(s => s.name === step.into);
    if (target?.kind !== "extrude") throw new Refusal(`${step.name}: shell needs an extrusion.`);
    const lengths = shellBoxLengths(step.name, target, drawn);
    const [depth] = lengths.splice("XYZ".indexOf(step.open.axis), 1);
    shellCavity(step.name, step.thickness, lengths[0]!, lengths[1]!, depth!);
  }
}

function checkBoxEdges(what: string, kind: "fillet" | "chamfer", d: Record<string, unknown>, before: readonly DrawnStep[]): void {
  const sizeKey = kind === "fillet" ? "r" : "d";
  knownKeys(what, `a drawn ${kind}`, d, [...BOX_EDGE_KEYS, sizeKey]);
  const edges = d.edges;
  if (!isObject(edges) || !Object.hasOwn(edges, "straightAxis") ||
      (edges.straightAxis !== "X" && edges.straightAxis !== "Y" && edges.straightAxis !== "Z")) {
    throw new Refusal(`${what}: "edges" must specify "straightAxis" as "X", "Y" or "Z".`);
  }
  knownKeys(what, "its edges", edges, ["straightAxis"]);
  const size = d[sizeKey];
  if (typeof size !== "number" || !Number.isFinite(size) || size <= 0 || size > FARTHEST) {
    throw new Refusal(`${what}: "${sizeKey}" must be more than 0 and at most ${FARTHEST} in.`);
  }
  const target = before.find((s) => s.name === d.into);
  if (!target || (target.kind !== "extrude" && target.kind !== "revolve") || (target.op ?? "new") !== "new") {
    throw new Refusal(`${what}: choose an earlier new extrude or revolve for "into" (got ${d.into === undefined ? "no name" : JSON.stringify(d.into)}).`);
  }
  if (target.off === true) throw new Refusal(`${what}: its target ${JSON.stringify(target.name)} is turned off.`);
}

export function checkHoleMirror(what: string, mirror: unknown): asserts mirror is HoleMirror {
  if (!mirror || typeof mirror !== "object" || Array.isArray(mirror) ||
      !("axis" in mirror) || (mirror.axis !== "x" && mirror.axis !== "y") ||
      !("at" in mirror) || !Number.isFinite(mirror.at)) {
    throw new Refusal(`${what}: mirror needs a sketch axis "x" or "y" and a finite "at" in inches.`);
  }
  knownKeys(what, "a hole mirror", mirror, ["axis", "at"]);
}

function checkHoleStep(what: string, d: Record<string, unknown>, before: readonly DrawnStep[], after: readonly unknown[]): void {
  knownKeys(what, "a hole step", d, HOLE_STEP_KEYS, { diameter: ["sketch", "which sets each circle's diameter"], part: ["into"], target: ["into"] });
  const sketch = sketchBefore(what, d.sketch as string, before, after);
  const circles = Object.values(sketch.items).filter((item) => "circle" in item && !item.construction);
  if ("copies" in d && "mirror" in d) throw new Refusal(`${what}: choose either copies (Row) or Mirror, never both.`);
  if ("mirror" in d) {
    checkHoleMirror(what, d.mirror);
    if (d.depth !== "through" || circles.length !== 1) throw new Refusal(`${what}: mirror needs one non-construction circle and a through Hole.`);
  }
  if (!circles.length) {
    throw new Refusal(`${what}: ${JSON.stringify(sketch.name)} has no non-construction circles. Draw a circle for each hole.`);
  }
  if (d.depth !== "through" && !(typeof d.depth === "number" && d.depth > 0 && d.depth <= FARTHEST)) {
    throw new Refusal(`${what}: "depth" must be more than 0 and at most ${FARTHEST} in, or "through".`);
  }
  checkHoleTop(what, d);
  const target = before.find((s) => s.name === d.into);
  if (!target || (target.kind !== "extrude" && target.kind !== "revolve") || (target.op ?? "new") !== "new") {
    throw new Refusal(`${what}: choose an earlier new extrude or revolve for the part to drill ("into" is ${d.into === undefined ? "missing" : JSON.stringify(d.into)}).`);
  }
  if (target.off) throw new Refusal(`${what} drills ${JSON.stringify(target.name)}, which is turned off; turn it on, or turn this off too.`);
  if (d.copies !== undefined) {
    const { x, y } = planeFrame(sketch.plane, sketch.at, 0);
    checkDrillRow(what, d.copies, circles.length, d.depth, cross3(x, y));
  }
}

/** The wider top of a Hole step, as far as the step alone says. The modeller has the solved circles, so it holds the top against the hole and the part. */
function checkHoleTop(what: string, { counterbore, countersink, depth }: Record<string, unknown>): void {
  if (counterbore !== undefined && countersink !== undefined) throw new Refusal(`${what}: a hole takes a counterbore or a countersink, not both.`);
  const size = (word: string, v: unknown) => { if (typeof v !== "number" || !(v > 0 && v <= FARTHEST)) throw new Refusal(`${what}: the ${word} must be more than 0 and at most ${FARTHEST} in.`); };
  if (counterbore !== undefined) {
    if (!isObject(counterbore)) throw new Refusal(`${what}: a counterbore needs "d", how far across it is, and "depth", how deep, in inches.`);
    knownKeys(what, "a counterbore", counterbore, ["d", "depth"]);
    size("counterbore's size across", counterbore.d);
    size("counterbore's depth", counterbore.depth);
    if (typeof depth === "number" && (counterbore.depth as number) >= depth) throw new Refusal(`${what}: the counterbore is ${decimal(counterbore.depth as number)} deep and the hole ${decimal(depth)}, so nothing is left of the hole under it. Make the hole deeper, or the counterbore less deep.`);
  }
  if (countersink !== undefined) {
    if (!isObject(countersink)) throw new Refusal(`${what}: a countersink needs "d", how far across it is in inches, and may have "angle", in degrees.`);
    knownKeys(what, "a countersink", countersink, ["d", "angle"]);
    size("countersink's size across", countersink.d);
    const { angle = COUNTERSINK.angle } = countersink;
    if (typeof angle !== "number" || !(angle >= COUNTERSINK.least && angle <= COUNTERSINK.most)) throw new Refusal(`${what}: the countersink's angle must be from ${COUNTERSINK.least} to ${COUNTERSINK.most} degrees, all the way across the cone. ${COUNTERSINK.angle} is for an inch flat head screw.`);
  }
}

/** How many holes a drilled row may have, the first included: a bound on the through cuts of one step. */
export const DRILL_ROW = { least: 2, most: 32 } as const; // CAD: a count
/** Both saved Hole steps and direct drill replay use the same bounded row on a principal sketch plane. */
export function checkDrillRow(what: string, copies: unknown, circleCount: number, depth: unknown, normal: Vec3): void {
  if (circleCount !== 1 || depth !== "through") throw new Refusal(`${what}: a row requires one non-construction circle and "through" depth.`);
  if (!isObject(copies) || !isObject(copies.row)) throw new Refusal(`${what}: "copies" must specify a row.`);
  knownKeys(what, "copies", copies, ["row"]);
  knownKeys(what, "a row", copies.row, ["n", "step"]);
  const { n, step } = copies.row;
  if (typeof n !== "number" || !Number.isInteger(n) || n < DRILL_ROW.least || n > DRILL_ROW.most) {
    throw new Refusal(`${what}: row count "n" must be a whole number from ${DRILL_ROW.least} to ${DRILL_ROW.most}, including the original hole.`);
  }
  const axis = Array.isArray(normal) ? normal.findIndex((v) => v === 1 || v === -1) : -1;
  if (axis < 0 || normal.length !== 3 || [...normal].some((v, i) => i !== axis && v !== 0)) { // CAD: three world coordinates
    throw new Refusal(`${what}: a row needs a principal unit normal (+X, -X, +Y, -Y, +Z or -Z).`);
  }
  if (!Array.isArray(step) || step.length !== normal.length || ![...step].every(num) ||
      step[axis] !== 0 || !step.some((v) => v !== 0) || step.some((v) => Math.abs(v) > FARTHEST)) {
    throw new Refusal(`${what}: row "step" must be a nonzero [X, Y, Z] in the sketch plane, each distance finite and at most ${FARTHEST} in either direction.`);
  }
}

/** An extrude or a revolve: its sketch is a closed one before it, a join or cut names a new extrude or revolve it changes. */
function checkExtrude(what: string, d: Record<string, unknown>, before: readonly DrawnStep[], after: readonly unknown[]): void {
  const turn = d.kind === "revolve";
  if (turn) knownKeys(what, "a revolve", d, REVOLVE_KEYS, { direction: ["axis"], degrees: ["angle"], mode: ["op"], target: ["into"] });
  else knownKeys(what, "an extrude", d, EXTRUDE_KEYS, { depth: ["distance"], length: ["distance"], thickness: ["distance"], mode: ["op"], direction: ["way"], target: ["into"] });
  const sketch = sketchBefore(what, d.sketch as string, before, after);
  const pr = profileOf(sketch); // a sketch that is not closed steel is refused by name, as a plate made from it is
  if (turn) {
    if (d.axis !== "x" && d.axis !== "y") throw new Refusal(`${what}: "axis" is "x" or "y", the sketch's own axis it turns about, not ${JSON.stringify(d.axis)}.`);
    if (d.angle !== undefined && (typeof d.angle !== "number" || !(d.angle > 0) || d.angle > 360)) throw new Refusal(`${what}: "angle" is how far it turns, in degrees, more than 0 and at most 360.`);
    // E40: a turn is real when the outline's furthest edge travels 1/16, so how few degrees will do depends on how far out it is.
    const k = d.axis === "x" ? 1 : 0, from = pr.shift[k]!;
    const out = Math.max(Math.abs(from), Math.abs(from + (k ? pr.outline.h : pr.outline.w)));
    const least = SMALLEST / out * 180 / Math.PI;
    const shown = Math.ceil(least * 100) / 100; // CAD: the fewest degrees, rounded up to a hundredth for the words
    if (((d.angle as number | undefined) ?? 360) < least - EPS) throw new Refusal(`${what}: "angle" turns it too little to be a part; its furthest edge must move at least ${fraction(SMALLEST)}, which here takes ${decimal(shown)} degrees or more.`);
  } else {
    const dist = d.distance;
    if (typeof dist !== "number" || !(dist > 0)) throw new Refusal(`${what}: "distance" is how far it is pushed, in inches, more than 0.`);
    if (dist < SMALLEST - EPS) throw new Refusal(`${what}: "distance" is too thin to be a part; push it at least ${fraction(SMALLEST)}.`);
    if (dist > FARTHEST) throw new Refusal(`${what}: pushed more than ${FARTHEST} in; keep every drawn part within ${FARTHEST} in of the origin.`);
    if (d.way !== undefined && d.way !== "away" && d.way !== "toward" && d.way !== "both") throw new Refusal(`${what}: "way" is "away", "toward" or "both", not ${JSON.stringify(d.way)}.`);
  }
  const op = d.op ?? "new";
  if (op !== "new" && op !== "join" && op !== "cut") throw new Refusal(`${what}: "op" is "new", "join" or "cut", not ${JSON.stringify(d.op)}.`);
  if (op === "new") { if (d.into !== undefined) throw new Refusal(`${what} starts a new part, so it has no "into"; use "join" or "cut" to change one.`); return; }
  const into = before.find((x) => x.name === d.into);
  if (typeof d.into !== "string" || !into || (into.kind !== "extrude" && into.kind !== "revolve") || (into.op ?? "new") !== "new") throw new Refusal(`${what}: a ${op} changes a new ${turn ? "extrude or revolve" : "extrude"} before it; "into" is ${d.into === undefined ? "missing" : JSON.stringify(d.into)}.`);
  if (into.off === true) throw new Refusal(`${what} is a ${op} into ${JSON.stringify(into.name)}, which is turned off; turn it on, or turn this off too.`);
}

/** The sketch a plate is made from: the step before it with exactly that name. Throws a Refusal saying why there is none. */
function sketchBefore(what: string, name: string, before: readonly DrawnStep[], after: readonly unknown[]): DrawnSketch {
  const sk = `"${name}"`;
  const hit = before.find((x) => x.name === name);
  if (hit?.kind === "sketch") {
    if ((hit as { off?: boolean }).off === true) throw new Refusal(`${what} is made from ${sk}, which is turned off; turn it on, or turn this off too.`);
    return hit;
  }
  if (hit) throw new Refusal(`${what} is made from ${sk}, which is a ${hit.kind}, not a sketch.`);
  if (after.some((x) => isObject(x) && x.kind === "sketch" && x.name === name)) throw new Refusal(`${what} is made from ${sk}, which comes after it in the drawn list; put the sketch first.`);
  const there = sketchesOf(before).map((x) => `"${x.name}"`);
  if (there.length) throw new Refusal(`${what} is made from ${sk}, but there is no sketch called that; ${there.length === 1 ? `the only sketch is ${there[0]}` : `the sketches are ${listed(there)}`}.`);
  throw new Refusal(`${what} is made from ${sk}, but no sketch comes before it in the drawn list.`);
}

/** A place on a sketch's plane: from, moved a across and b up as the plane runs (planeFrame). */
function onPlane(sk: DrawnSketch, from: readonly number[], a: number, b: number): Vec3 {
  const P = planeFrame(sk.plane, sk.at, 0);
  return [0, 1, 2].map((k) => from[k]! + a * P.x[k]! + b * P.y[k]!) as unknown as Vec3;
}
/** Where a plate made from a sketch has its corner: the sketch's origin moved by its profile's shift, so the steel sits where it was drawn. */
const sketchCorner = (sk: DrawnSketch, [a, b]: readonly [number, number]): Vec3 => onPlane(sk, sk.at, a, b);

/**
 * The part's name: as typed, with its size after it unless the name already says both sizes (R50: every part named with its
 * size). "Spacer" 2 x 3-1/2 is "Spacer 2 x 3-1/2"; "Mounting Plate 4x4" stays as it is.
 */
export function drawnName(d: Pick<DrawnPlate, "name" | "w" | "h">): string {
  const nums = (d.name.match(/\d+(\.\d+)?(-\d+\/\d+)?/g) ?? []).map((t) => {
    const [w, f] = t.split("-");
    const [a, b] = (f ?? "0/1").split("/").map(Number);
    return Number(w) + a! / b!;
  });
  const has = (x: number) => nums.some((m) => Math.abs(m - x) < 1 / 32);
  return has(d.w) && has(d.h) ? d.name : `${d.name} ${fractionWithDecimal(d.w)} x ${fractionWithDecimal(d.h)}`;
}

/**
 * The parts the drawn steps make, roles drawn.1, drawn.2 in order. A sketch makes none, and every other step keeps the id
 * and role of its place in the list (spec section 10, call 5), so a sketch put in or taken out moves no part's name.
 */
export function drawnParts(list: readonly DrawnStep[], firstId: number): (SheetPart | PanelPart | LinearPart)[] {
  const flanges = new Map<string, DrawnFlange[]>();
  for (const d of list) if (d.kind === "flange" && d.off !== true) {
    const group = flanges.get(d.plate) ?? [];
    group.push(d);
    flanges.set(d.plate, group);
  }
  return list.flatMap((d, i): (SheetPart | PanelPart | LinearPart)[] => {
    if (d.kind === "sketch" || d.kind === "extrude" || d.kind === "revolve" || d.kind === "hole" || d.kind === "flange" || d.kind === "fillet" || d.kind === "chamfer" || d.kind === "combine" || d.kind === "shell" || d.kind === "bought" || d.off === true) return [];
    const id = `d${firstId + i}`, role = `drawn.${i + 1}`;
    if (d.kind === "member") return [memberPart(d, id, role)];
    if (isFromSketch(d)) return [sketchPlatePart(d, list, id, role)];
    const s = STOCK.get(d.stock)!;
    // A wood plate is a panel for the wood shop (END-RESULT B6), on the wood list, stained to match unless a finish is given.
    if (s.kind === "wood") {
      return [{ ...plateBase(d, id, role, d.w, d.h), shape: "panel", finish: d.finish ?? "stain per job", ...(d.color ? { color: d.color } : {}), process: "wood shop", orderedBy: "Brandon",
        place: planeFrame(d.plane, d.at, s.t, d.toward === true), grain: d.grain!, mirrored: false }];
    }
    const base = formPlatePart(d, id, role);
    const group = flanges.get(d.name);
    return [group ? flangePart(base, group.map(flangeSpec), publishedBends, undefined, [], bendNotches(d)) : base];
  });
}

// A notched rectangle is also stored as an outline. Only pass its original notches when all corners are square.
const bendNotches = (d: DrawnPlate) => !d.r && !d.chamfer && !d.shape ? d.notches : undefined;
const flangeSpec = ({ name, edge, height, angle, way, from, to, holes, slots }: DrawnFlange) => ({
  edge, height, angle, way, ...(from === undefined ? {} : { from }), ...(to === undefined ? {} : { to }),
  ...(holes?.length || slots?.length ? { name } : {}), ...(holes?.length ? { holes } : {}), ...(slots?.length ? { slots } : {}),
});

/** Shared size and key checks. Lip bounds come from the actual bend and its reliefs. */
function checkCuts(what: string, d: Record<string, unknown>, on?: (x0: number, x1: number, y0: number, y1: number) => boolean) {
  const holes = d.holes ?? [];
  const slots = d.slots ?? [];
  if (!Array.isArray(holes)) throw new Refusal(`${what}: "holes" must be a list.`);
  if (!Array.isArray(slots)) throw new Refusal(`${what}: "slots" must be a list.`);
  (holes as Record<string, unknown>[]).forEach((o, k) => {
    if (!isObject(o)) throw new Refusal(`${what}: hole ${k + 1} must be an object (its x, y and d).`);
    knownKeys(what, `hole ${k + 1}`, o, HOLE_KEYS, HOLE_SAID);
    if (!num(o.x) || !num(o.y) || !num(o.d) || (o.d as number) <= 0) throw new Refusal(`${what}: hole ${k + 1} needs x, y and a size d above 0.`);
    if ((o.d as number) < SMALLEST - EPS) throw new Refusal(`${what}: hole ${k + 1} is ${decimal(o.d as number)} across, too small to cut; a hole must be at least 1/16.`);
    const [x, y, rr] = [o.x as number, o.y as number, (o.d as number) / 2];
    if (on && !on(x - rr, x + rr, y - rr, y + rr)) throw new Refusal(`${what}: hole ${k + 1} at ${decimal(x)}, ${decimal(y)} runs off the plate.`);
  });
  (slots as Record<string, unknown>[]).forEach((o, k) => {
    if (!isObject(o)) throw new Refusal(`${what}: slot ${k + 1} must be an object (its x, y, w, h and r).`);
    knownKeys(what, `slot ${k + 1}`, o, SLOT_KEYS, SLOT_SAID);
    if (![o.x, o.y, o.w, o.h, o.r].every(num) || (o.w as number) <= 0 || (o.h as number) <= 0) throw new Refusal(`${what}: slot ${k + 1} needs x, y, w, h and r, its sizes above 0.`);
    const [x, y, sw, sh, sr] = [o.x, o.y, o.w, o.h, o.r] as number[];
    if (sw! < SMALLEST - EPS || sh! < SMALLEST - EPS) throw new Refusal(`${what}: slot ${k + 1} is ${decimal(sw!)} x ${decimal(sh!)}, too small to cut; a slot must be at least 1/16 each way.`);
    if (sr! < 0 || sr! > Math.min(sw!, sh!) / 2 + EPS) throw new Refusal(`${what}: slot ${k + 1}'s corner radius must be from 0 to half its smaller side.`);
    if (on && !on(x! - sw! / 2, x! + sw! / 2, y! - sh! / 2, y! + sh! / 2)) throw new Refusal(`${what}: slot ${k + 1} at ${decimal(x!)}, ${decimal(y!)} runs off the plate.`);
  });
  return { holes, slots };
}

function checkOverlap(what: string, holes: unknown[], slots: unknown[]) {
  // Cutouts may not run into each other: holes as circles, slots by their boxes.
  const hs = holes as DrawnHole[], ss = slots as DrawnSlot[];
  for (let a = 0; a < hs.length; a++) for (let b = a + 1; b < hs.length; b++) {
    if (Math.hypot(hs[a]!.x - hs[b]!.x, hs[a]!.y - hs[b]!.y) < (hs[a]!.d + hs[b]!.d) / 2 - EPS) throw new Refusal(`${what}: holes ${a + 1} and ${b + 1} overlap.`);
  }
  const boxHit = (o: DrawnSlot, x: number, y: number, rx: number, ry: number) => Math.abs(o.x - x) < o.w / 2 + rx - EPS && Math.abs(o.y - y) < o.h / 2 + ry - EPS;
  hs.forEach((o, a) => ss.forEach((sl, b) => { if (boxHit(sl, o.x, o.y, o.d / 2, o.d / 2)) throw new Refusal(`${what}: hole ${a + 1} and slot ${b + 1} overlap.`); }));
  for (let a = 0; a < ss.length; a++) for (let b = a + 1; b < ss.length; b++) {
    if (boxHit(ss[a]!, ss[b]!.x, ss[b]!.y, ss[b]!.w / 2, ss[b]!.h / 2)) throw new Refusal(`${what}: slots ${a + 1} and ${b + 1} overlap.`);
  }
}

function checkFlange(what: string, d: Record<string, unknown>, before: readonly DrawnStep[], after: readonly unknown[], rules: RuleSet): void {
  knownKeys(what, "a flange", d, FLANGE_KEYS);
  const { holes, slots } = checkCuts(what, d);
  checkOverlap(what, holes, slots);
  const target = before.find((s) => s.name === d.plate);
  if (target?.kind !== "plate" || target.off || isFromSketch(target)) {
    throw new Refusal(`${what}: a flange needs an earlier active plate drawn as a plain rectangle. Its plate is ${d.plate === undefined ? "missing" : JSON.stringify(d.plate)}.`);
  }
  if (STOCK.get(target.stock)?.kind !== "sheet") throw new Refusal(`${what}: flanges need a plate made of solid laser-cut steel.`);
  for (const k of ["from", "to"] as const) if (d[k] !== undefined && !num(d[k])) throw new Refusal(`${what}: "${k}" must be a number.`);
  const prior = before.filter((s): s is DrawnFlange => s.kind === "flange" && !s.off && s.plate === target.name);
  const sameEdge = prior.find((s) => s.edge === d.edge);
  if (sameEdge) throw new Refusal(`${what}: the ${sameEdge.edge} edge already has the flange "${sameEdge.name}".`);
  // The plate's lips further down the list count for the flat's size, so no change is offered that the whole design refuses.
  const later = after.filter((s): s is DrawnFlange => isObject(s) && s.kind === "flange" && !s.off && s.plate === target.name);
  flangePart(formPlatePart(target, target.name, target.name), [...prior, d as unknown as DrawnFlange].map(flangeSpec), publishedBends, rules, later.map(flangeSpec), bendNotches(target));
}

function formPlatePart(d: DrawnPlate, id: string, role: string): SheetPart {
  const s = STOCK.get(d.stock);
  const t = s?.kind === "sheet" ? s.t : 0;
  const outline = drawnOutline(d);
  return sheetPart(d, id, role, {
    w: d.w, h: d.h, r: outline ? 0 : d.r ?? 0, place: planeFrame(d.plane, d.at, t, d.toward === true),
    holes: (d.holes ?? []).map((o) => ({ ...o })), slots: (d.slots ?? []).map((o) => ({ ...o })), ...(outline ? { outline } : {}),
  });
}

/** What every drawn plate's part starts with, w by h, in this key order (the D2 baseline's parts.json pins it). */
function plateBase(d: DrawnPlate | PlateFromSketch, id: string, role: string, w: number, h: number) {
  return { id, role, assembly: d.assembly ?? "Drawn", name: drawnName({ name: d.name, w, h }), stock: d.stock, where: d.name, w, h };
}

/** How a sheet plate is cut: its size, corner radius, place, holes and slots, and its outline when it has one. */
interface SheetCut { w: number; h: number; r: number; place: Placement; holes: SheetPart["holes"]; slots: NonNullable<SheetPart["slots"]>; outline?: Outline }

/** A drawn plate cut from a sheet or plate, drawn by the form or made from a sketch: laser or hand cut, raw unless a finish is given. */
function sheetPart(d: DrawnPlate | PlateFromSketch, id: string, role: string, cut: SheetCut): SheetPart {
  const s = STOCK.get(d.stock)!, handCut = s.kind === "sheet" && s.handCut === true;
  return {
    ...plateBase(d, id, role, cut.w, cut.h), shape: "sheet", laser: d.name,
    finish: d.finish ?? "raw", ...(d.color ? { color: d.color } : {}), process: handCut ? "hand cut" : "laser",
    orderedBy: "Kyle or Tone", r: cut.r, place: cut.place, holes: cut.holes, notches: [], slots: cut.slots, ...(cut.outline ? { outline: cut.outline } : {}),
  };
}

/** A plate made from a sketch as a sheet part: the sketch's outline and round holes, its steel exactly where the sketch is drawn. */
function sketchPlatePart(d: PlateFromSketch, list: readonly DrawnStep[], id: string, role: string): SheetPart {
  const sk = list.find((x): x is DrawnSketch => x.kind === "sketch" && x.name === d.sketch);
  if (!sk) throw new Refusal(`"${d.name}" is made from "${d.sketch}", which is not in the drawn list.`);
  const pr = profileOf(sk), s = STOCK.get(d.stock)!;
  return sheetPart(d, id, role, {
    w: pr.outline.w, h: pr.outline.h, r: 0, place: planeFrame(sk.plane, sketchCorner(sk, pr.shift), s.kind === "sheet" ? s.t : 0, sk.toward === true),
    holes: pr.holes.map((o) => ({ x: o.x, y: o.y, d: o.d })), slots: [], outline: pr.outline,
  });
}

// END-RESULT B8: hole patterns. Each starts from one hole (its place and size) and gives the whole pattern, that hole
// first; positions are kept to 1/10000 in so a circle's sines do not leave noise in the design file.
const r4 = (x: number) => Math.round(x * 1e4) / 1e4;

/** A row of n holes from the first, each the step (dx across, dy up) from the one before. */
export function holeRow(first: DrawnHole, n: number, dx: number, dy = 0): DrawnHole[] {
  if (!Number.isInteger(n) || n < 1) throw new Refusal(`a row is a whole number of holes, 1 or more; ${n} is not`);
  return Array.from({ length: n }, (_, i) => ({ x: r4(first.x + i * dx), y: r4(first.y + i * dy), d: first.d }));
}

/** A grid of across x up holes from the first (its lower left), the given spacing each way. */
export function holeGrid(first: DrawnHole, across: number, up: number, sx: number, sy: number): DrawnHole[] {
  if (!Number.isInteger(up) || up < 1) throw new Refusal(`a grid has a whole number of rows, 1 or more; ${up} is not`);
  return Array.from({ length: up }, (_, j) => holeRow({ ...first, y: first.y + j * sy }, across, sx)).flat();
}

/**
 * n holes evenly round a circle of the given diameter (the bolt circle), centred where the first hole is; the first of
 * them at the angle given (degrees, 0 is to the right, 90 straight up), the rest counter-clockwise.
 */
export function boltCircle(centre: DrawnHole, n: number, diameter: number, startDeg = 90): DrawnHole[] {
  if (!Number.isInteger(n) || n < 2) throw new Refusal(`a bolt circle is a whole number of holes, 2 or more; ${n} is not`);
  if (!(diameter > 0)) throw new Refusal(`a bolt circle's diameter must be more than 0; ${diameter} is not`);
  return Array.from({ length: n }, (_, i) => {
    const a = (startDeg + 360 * i / n) * Math.PI / 180;
    return { x: r4(centre.x + diameter / 2 * Math.cos(a)), y: r4(centre.y + diameter / 2 * Math.sin(a)), d: centre.d };
  });
}

// END-RESULT B9: outlines beyond the rectangle. A drawn plate may have its four corners chamfered (45 degrees, the
// given leg each way) instead of rounded, and square notches cut into its edges. Either makes the plate an exact
// outline (outlines.ts), so the screen, the weight, the solid and the laser file all come from the same lines; its
// round holes and slots stay holes and slots.
export type PlateEdge = "bottom" | "right" | "top" | "left";
/** A square notch cut into an edge: centred at `at` along it (from the plate's lower-left corner), w wide, depth deep. */
export interface DrawnNotch { edge: PlateEdge; at: number; w: number; depth: number }

/** The plate's edge as an outline when it is more than a rectangle with round corners; undefined when it is not. */
export function drawnOutline(d: Pick<DrawnPlate, "name" | "w" | "h" | "r" | "chamfer" | "notches" | "shape">): Outline | undefined {
  if (d.shape) return shapeOutline(d.name, d.shape, d.w, d.h);
  const c = d.chamfer ?? 0, notches = d.notches ?? [];
  if (c <= EPS && notches.length === 0) return undefined;
  const { w, h } = d, r = d.r ?? 0, k = Math.max(c, r);
  // Edges counter-clockwise: where each starts, its direction, its inward normal, its length.
  const edges: { e: PlateEdge; a: P2; t: P2; m: P2; len: number; s: (at: number) => number }[] = [
    { e: "bottom", a: [0, 0], t: [1, 0], m: [0, 1], len: w, s: (x) => x },
    { e: "right", a: [w, 0], t: [0, 1], m: [-1, 0], len: h, s: (y) => y },
    { e: "top", a: [w, h], t: [-1, 0], m: [0, -1], len: w, s: (x) => w - x },
    { e: "left", a: [0, h], t: [0, -1], m: [1, 0], len: h, s: (y) => h - y },
  ];
  const at = (g: (typeof edges)[number], s: number, inward = 0): P2 => [g.a[0] + s * g.t[0] + inward * g.m[0], g.a[1] + s * g.t[1] + inward * g.m[1]];
  const outer: Seg[] = [];
  let cur: P2 | null = null;
  const to = (p: P2) => { if (cur && Math.hypot(p[0] - cur[0], p[1] - cur[1]) > EPS) outer.push({ kind: "line", a: cur, b: p }); cur = p; };
  edges.forEach((g, i) => {
    to(at(g, k));
    const ns = notches.filter((n) => n.edge === g.e).map((n) => ({ s: g.s(n.at), n })).sort((p, q) => p.s - q.s);
    for (const { s, n } of ns) { to(at(g, s - n.w / 2)); to(at(g, s - n.w / 2, n.depth)); to(at(g, s + n.w / 2, n.depth)); to(at(g, s + n.w / 2)); }
    to(at(g, g.len - k));
    // The corner into the next edge: a chamfer is a line, a radius a true arc, a square corner nothing.
    const next = edges[(i + 1) % 4]!, end = at(next, k);
    if (r > EPS) { const p0 = cur!; outer.push({ kind: "arc", a: p0, b: end, c: at(g, g.len - r, r), ccw: true }); cur = end; }
    else to(end);
  });
  // Close: the last corner ran to where the first edge starts. A notch flush with a square corner turned straight back
  // along the edge from the corner; drawn as the step it is instead (QA BUG-02).
  const o: Outline = { id: `drawn ${d.name}`, source: "drawn in Ivaldi CAD (END-RESULT B9)", w, h, outer: dropSpikes(outer), holes: [] };
  checkOutline(o);
  return o;
}

/** A closed loop with no line running straight back along the one before it: each such pair is one line, or none. */
function dropSpikes(loop: Seg[]): Seg[] {
  const out = [...loop];
  for (let i = 0; out.length > 2 && i < out.length;) {
    const j = (i + 1) % out.length, g = out[i]!, n = out[j]!;
    const u = vsub(g.b, g.a), v = vsub(n.b, n.a);
    if (g.kind !== "line" || n.kind !== "line" || Math.abs(vcross(u, v)) > EPS * vlen(u) * vlen(v) || vdot(u, v) >= 0) { i++; continue; }
    const merged: Seg[] = vlen(vsub(n.b, g.a)) > EPS ? [{ kind: "line", a: g.a, b: n.b }] : [];
    if (j === 0) { out.splice(i, 1, ...merged); out.shift(); } else out.splice(i, 2, ...merged);
    i = 0;
  }
  return out;
}

// END-RESULT B9, a free outline: the plate's corners placed one by one, in order round the plate, each from the
// lower-left corner and each may be rounded with a true arc tangent to both its edges. Its straight edges and arcs are
// the plate's outline, exactly as the laser cuts it. The corners must reach from 0, 0 to the plate's width and height.
/** A corner of a free outline, from the plate's lower-left corner; r rounds it. */
export interface DrawnCorner { x: number; y: number; r?: number }

type V = readonly [number, number];
const vsub = (a: V, b: V): [number, number] => [a[0] - b[0], a[1] - b[1]];
const vlen = (a: V) => Math.hypot(a[0], a[1]);
const vcross = (a: V, b: V) => a[0] * b[1] - a[1] * b[0];
const vdot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1];

/** The corners counter-clockwise (the order they were given, or turned round). */
function ccwCorners(ps: DrawnCorner[]): DrawnCorner[] {
  const a2 = ps.reduce((s, p, i) => { const q = ps[(i + 1) % ps.length]!; return s + p.x * q.y - q.x * p.y; }, 0);
  return a2 >= 0 ? ps : [...ps].reverse();
}

/** How far along each edge a corner's rounding reaches from the corner: r tan(turn / 2). */
function tangentLength(prev: V, p: V, next: V, r: number): number {
  const d1 = vsub(p, prev), d2 = vsub(next, p);
  const turn = Math.atan2(Math.abs(vcross(d1, d2)), vdot(d1, d2));
  return r * Math.tan(turn / 2);
}

/** Do segments ab and cd meet anywhere (crossing, touching or overlapping)? */
function segsMeet(a: V, b: V, c: V, d: V): boolean {
  const o = (p: V, q: V, r: V) => vcross(vsub(q, p), vsub(r, p));
  const d1 = o(c, d, a), d2 = o(c, d, b), d3 = o(a, b, c), d4 = o(a, b, d);
  if (((d1 > EPS && d2 < -EPS) || (d1 < -EPS && d2 > EPS)) && ((d3 > EPS && d4 < -EPS) || (d3 < -EPS && d4 > EPS))) return true;
  const on = (p: V, q: V, r: V) => Math.abs(o(p, q, r)) <= EPS && Math.min(p[0], q[0]) - EPS <= r[0] && r[0] <= Math.max(p[0], q[0]) + EPS && Math.min(p[1], q[1]) - EPS <= r[1] && r[1] <= Math.max(p[1], q[1]) + EPS;
  return on(c, d, a) || on(c, d, b) || on(a, b, c) || on(a, b, d);
}

/** Checks a free outline's corners; throws a Refusal naming the corner or edge at fault. */
function checkShape(what: string, shape: unknown, w: number, h: number): DrawnCorner[] {
  if (!Array.isArray(shape) || shape.length < 3) throw new Refusal(`${what}: a plate drawn corner by corner needs at least 3 corners.`);
  (shape as Record<string, unknown>[]).forEach((p, i) => {
    if (!isObject(p)) throw new Refusal(`${what}: corner ${i + 1} must be an object (its x and y, and r if it is rounded).`);
    knownKeys(what, `corner ${i + 1}`, p, CORNER_KEYS, CORNER_SAID);
    if (!num(p.x) || !num(p.y)) throw new Refusal(`${what}: corner ${i + 1} needs its x and y.`);
    if (p.r !== undefined && (!num(p.r) || (p.r as number) < 0)) throw new Refusal(`${what}: corner ${i + 1}'s radius must be 0 or more.`);
  });
  const ps = shape as DrawnCorner[];
  const xs = ps.map((p) => p.x), ys = ps.map((p) => p.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  if (Math.abs(x0) > 1e-6 || Math.abs(y0) > 1e-6) throw new Refusal(`${what}: its corners are placed from its lower-left corner, so the lowest x and the lowest y must be 0 (they are ${decimal(x0)} and ${decimal(y0)}).`);
  if (Math.abs(x1 - w) > 1e-6 || Math.abs(y1 - h) > 1e-6) throw new Refusal(`${what}: its width and height (${decimal(w)} x ${decimal(h)}) must be how far its corners reach (${decimal(x1)} x ${decimal(y1)}).`);
  const n = ps.length, P = (i: number) => ps[(i + n) % n]!, pt = (i: number): V => [P(i).x, P(i).y];
  for (let i = 0; i < n; i++) if (vlen(vsub(pt(i + 1), pt(i))) <= 1e-6) throw new Refusal(`${what}: corners ${i + 1} and ${(i + 1) % n + 1} are in the same place.`);
  // Edges may not cross, touch or run back along each other.
  for (let i = 0; i < n; i++) {
    const d1 = vsub(pt(i), pt(i - 1)), d2 = vsub(pt(i + 1), pt(i));
    if (Math.abs(vcross(d1, d2)) <= EPS * vlen(d1) * vlen(d2) && vdot(d1, d2) < 0) throw new Refusal(`${what}: at corner ${i + 1} the edge turns straight back on itself.`);
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (segsMeet(pt(i), pt(i + 1), pt(j), pt(j + 1))) throw new Refusal(`${what}: the edge from corner ${i + 1} to ${(i + 1) % n + 1} runs into the edge from corner ${j + 1} to ${(j + 1) % n + 1}.`);
    }
  }
  // Each rounding fits: a straight corner has nothing to round, and the two roundings on an edge may not overlap.
  const t = ps.map((p, i) => {
    const r = p.r ?? 0;
    if (r <= EPS) return 0;
    const d1 = vsub(pt(i), pt(i - 1)), d2 = vsub(pt(i + 1), pt(i));
    if (Math.abs(vcross(d1, d2)) <= 1e-9 * vlen(d1) * vlen(d2)) throw new Refusal(`${what}: corner ${i + 1} is on a straight edge; it has nothing to round, so set its radius to 0.`);
    return tangentLength(pt(i - 1), pt(i), pt(i + 1), r);
  });
  for (let i = 0; i < n; i++) {
    const L = vlen(vsub(pt(i + 1), pt(i)));
    if (t[i]! + t[(i + 1) % n]! > L + 1e-6) throw new Refusal(`${what}: the roundings of corners ${i + 1} and ${(i + 1) % n + 1} need ${decimal(t[i]! + t[(i + 1) % n]!)} of the ${decimal(L)} edge between them; make a radius smaller.`);
  }
  // QA NEW-04: each rounding is a true arc, and one may sweep across an edge it does not belong to, or across another
  // rounding, though every straight edge is clear of the others (a sharp point rounded deep into the plate, past a notch).
  // The outline would cross itself: refused, naming the corner and what it runs into.
  const arcs = ps.map((p, i) => ((p.r ?? 0) > EPS ? rounding(pt(i - 1), pt(i), pt(i + 1), p.r!) : null));
  // Each edge as the laser cuts it: from where the rounding at its start ends to where the one at its end begins.
  const lines = ps.map((_, i) => [arcs[i]?.b ?? pt(i), arcs[(i + 1) % n]?.a ?? pt(i + 1)] as const);
  arcs.forEach((g, i) => {
    if (!g) return;
    lines.forEach(([a, b], j) => {
      if (j === i || j === (i - 1 + n) % n) return; // its own two edges, which it meets end to end
      if (arcMeetsSeg(g, a, b)) throw new Refusal(`${what}: the rounding of corner ${i + 1} runs into the edge from corner ${j + 1} to ${(j + 1) % n + 1}; make its radius smaller.`);
    });
  });
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    if (arcs[i] && arcs[j] && arcsMeet(arcs[i]!, arcs[j]!)) throw new Refusal(`${what}: the roundings of corners ${i + 1} and ${j + 1} run into each other; make a radius smaller.`);
  }
  return ps;
}

/** A corner's rounding: the arc from where it leaves the edge before (a) to where it joins the edge after (b), about c. */
interface Rounding { a: V; b: V; c: V; r: number; /** its turn, radians, under a half turn */ sweep: number; /** counter-clockwise from a to b */ ccw: boolean }
/** The rounding of radius r at corner p, between the edges from prev and to next: tangent to both, its centre on the bisector. */
function rounding(prev: V, p: V, next: V, r: number): Rounding {
  const u1 = vsub(prev, p), u2 = vsub(next, p);
  const l1 = vlen(u1), l2 = vlen(u2), e1: V = [u1[0] / l1, u1[1] / l1], e2: V = [u2[0] / l2, u2[1] / l2];
  const tl = tangentLength(prev, p, next, r);
  const a: V = [p[0] + e1[0] * tl, p[1] + e1[1] * tl], b: V = [p[0] + e2[0] * tl, p[1] + e2[1] * tl];
  // The centre is along the bisector, r / sin(half the angle between the edges) from the corner.
  const bis: V = [e1[0] + e2[0], e1[1] + e2[1]], bl = vlen(bis), half = Math.acos(Math.max(-1, Math.min(1, vdot(e1, e2)))) / 2;
  const k = r / Math.sin(half) / bl;
  const c: V = [p[0] + bis[0] * k, p[1] + bis[1] * k];
  // A corner that turns left rounds counter-clockwise; the arc turns as far as the edge does.
  const d1 = vsub(p, prev), d2 = vsub(next, p);
  return { a, b, c, r, sweep: Math.atan2(Math.abs(vcross(d1, d2)), vdot(d1, d2)), ccw: vcross(d1, d2) > 0 };
}
/** Is point q (on the rounding's circle) within its sweep, to a millionth of an inch? */
function onRounding(g: Rounding, q: V): boolean {
  const u = vsub(g.a, g.c), w = vsub(q, g.c), s = g.ccw ? 1 : -1;
  let phi = Math.atan2(s * vcross(u, w), vdot(u, w));
  if (phi < 0) phi += 2 * Math.PI;
  const tol = 1e-6 / g.r;
  return phi <= g.sweep + tol || phi >= 2 * Math.PI - tol;
}
/**
 * Does the rounding cross or touch segment ab anywhere but at an end they share? A rounding that uses up its whole edge
 * ends on the next corner; when that corner is sharp, the edge beyond it starts where the rounding ends, end to end
 * (a half round, a quarter round, a round tab end), as arcsMeet allows for two roundings (QA R2-01).
 */
function arcMeetsSeg(g: Rounding, a: V, b: V): boolean {
  const same = (p: V, q: V) => vlen(vsub(p, q)) <= 1e-6;
  const shared = [g.a, g.b].filter((p) => same(p, a) || same(p, b));
  const away = (q: V) => !shared.some((p) => same(p, q));
  const d = vsub(b, a), f = vsub(a, g.c);
  const A = vdot(d, d);
  if (A <= EPS * EPS) return Math.abs(vlen(f) - g.r) <= 1e-6 && onRounding(g, a) && away(a);
  const B = 2 * vdot(f, d), C = vdot(f, f) - g.r * g.r;
  let disc = B * B - 4 * A * C;
  // A line that only grazes the circle (to a millionth of an inch) touches it.
  if (disc < -8 * A * g.r * 1e-6) return false;
  disc = Math.max(0, disc);
  const tol = 1e-6 / Math.sqrt(A);
  return [(-B - Math.sqrt(disc)) / (2 * A), (-B + Math.sqrt(disc)) / (2 * A)].some((t) => {
    const q: V = [a[0] + d[0] * t, a[1] + d[1] * t];
    return t >= -tol && t <= 1 + tol && onRounding(g, q) && away(q);
  });
}
/** Do two roundings cross or overlap anywhere but at an end they share (two roundings that meet end to end on one edge)? */
function arcsMeet(g: Rounding, h: Rounding): boolean {
  const same = (p: V, q: V) => vlen(vsub(p, q)) <= 1e-6;
  const shared = [g.a, g.b].filter((p) => same(p, h.a) || same(p, h.b));
  const away = (q: V) => !shared.some((p) => same(p, q));
  const dc = vlen(vsub(h.c, g.c));
  if (dc <= 1e-9 && Math.abs(g.r - h.r) <= 1e-9) {
    // One circle: they overlap if either's middle, or an end it does not share, lies on the other.
    const mid = (k: Rounding): V => { const u = vsub(k.a, k.c), t = (k.ccw ? 1 : -1) * k.sweep / 2; return [k.c[0] + u[0] * Math.cos(t) - u[1] * Math.sin(t), k.c[1] + u[0] * Math.sin(t) + u[1] * Math.cos(t)]; };
    return [[g, h], [h, g]].some(([k, o]) => [mid(k!), k!.a, k!.b].some((q) => away(q) && onRounding(o!, q)));
  }
  if (dc > g.r + h.r + 1e-6 || dc < Math.abs(g.r - h.r) - 1e-6 || dc <= 1e-9) return false;
  const along = (dc * dc + g.r * g.r - h.r * h.r) / (2 * dc), up = Math.sqrt(Math.max(0, g.r * g.r - along * along));
  const e: V = [(h.c[0] - g.c[0]) / dc, (h.c[1] - g.c[1]) / dc], m: V = [g.c[0] + e[0] * along, g.c[1] + e[1] * along];
  return [1, -1].some((s) => {
    const q: V = [m[0] - s * e[1] * up, m[1] + s * e[0] * up];
    return away(q) && onRounding(g, q) && onRounding(h, q);
  });
}

/** The outline of a plate drawn corner by corner: lines between the corners, a true arc at each rounded one. */
function shapeOutline(name: string, shape: DrawnCorner[], w: number, h: number): Outline {
  const ps = ccwCorners(shape), n = ps.length, pt = (i: number): V => { const p = ps[(i + n) % n]!; return [p.x, p.y]; };
  // Where each corner's edge starts and ends: its rounding's two tangent points, or the corner itself.
  const ends = ps.map((p, i) => {
    const r = p.r ?? 0, c = pt(i);
    if (r <= EPS) return { a: c, b: c, arc: null as null | { c: P2; ccw: boolean } };
    // A corner that turns left (outward, on a counter-clockwise outline) rounds counter-clockwise.
    const g = rounding(pt(i - 1), c, pt(i + 1), r);
    return { a: g.a, b: g.b, arc: { c: g.c, ccw: g.ccw } };
  });
  const outer: Seg[] = [];
  for (let i = 0; i < n; i++) {
    const e = ends[i]!, next = ends[(i + 1) % n]!;
    if (e.arc) outer.push({ kind: "arc", a: e.a, b: e.b, c: e.arc.c, ccw: e.arc.ccw });
    if (vlen(vsub(next.a, e.b)) > EPS) outer.push({ kind: "line", a: e.b, b: next.a });
  }
  const o: Outline = { id: `drawn ${name}`, source: "drawn in Ivaldi CAD (END-RESULT B9)", w, h, outer, holes: [] };
  checkOutline(o);
  return o;
}

/** The shortest distance from point p to segment ab. */
function pointSegDistance(p: V, a: V, b: V): number {
  const ab = vsub(b, a), ap = vsub(p, a);
  const t = Math.max(0, Math.min(1, vdot(ap, ab) / Math.max(vdot(ab, ab), 1e-18)));
  return Math.hypot(ap[0] - ab[0] * t, ap[1] - ab[1] * t);
}
/** The shortest distance from segment ab to the rectangle [x0, x1] x [y0, y1] (0 where they meet); it may be a line or a point. */
function segRectDistance(a: V, b: V, x0: number, x1: number, y0: number, y1: number): number {
  const c: V[] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const inR = (p: V) => p[0] >= x0 && p[0] <= x1 && p[1] >= y0 && p[1] <= y1;
  if (inR(a) || inR(b) || c.some((p, i) => segsMeet(a, b, p, c[(i + 1) % 4]!))) return 0;
  const toR = (p: V) => Math.hypot(Math.max(x0 - p[0], 0, p[0] - x1), Math.max(y0 - p[1], 0, p[1] - y1));
  return Math.min(toR(a), toR(b), ...c.map((p) => pointSegDistance(p, a, b)));
}
/**
 * Is a round-cornered cutout (a slot, or a hole: a slot with both sizes its diameter) inside the polygon? Its centre must
 * be inside and every edge of the polygon at least its corner radius from its straight core: the slot less r all round.
 * A square-cornered slot (r 0) has no radius to keep, so no edge may pass through its core's inside either (QA F1): the
 * core less a hair all round, so a slot that only touches a straight edge still passes.
 */
function cutoutInside(poly: P2[], x: number, y: number, hx: number, hy: number, r: number): boolean {
  if (!pointInPolygon(poly, x, y)) return false;
  const [x0, x1, y0, y1] = [x - hx + r, x + hx - r, y - hy + r, y + hy - r];
  const hair = (lo: number, hi: number) => { const s = Math.min(1e-6, (hi - lo) / 2); return [lo + s, hi - s] as const; };
  const [ix0, ix1] = hair(x0, x1), [iy0, iy1] = hair(y0, y1);
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    if (segRectDistance(poly[j]!, poly[i]!, x0, x1, y0, y1) < r - 1e-6) return false;
    if (segRectDistance(poly[j]!, poly[i]!, ix0, ix1, iy0, iy1) <= 0) return false;
  }
  return true;
}
/** The plate's edge, counter-clockwise: its outline when it has one, else its rectangle with round corners. */
function plateEdge(d: DrawnPlate): Seg[] {
  const o = drawnOutline(d);
  if (o) return [...o.outer];
  const { w, h } = d, r = Math.min(d.r ?? 0, w / 2, h / 2);
  if (r <= EPS) return [{ kind: "line", a: [0, 0], b: [w, 0] }, { kind: "line", a: [w, 0], b: [w, h] }, { kind: "line", a: [w, h], b: [0, h] }, { kind: "line", a: [0, h], b: [0, 0] }];
  return [
    { kind: "line", a: [r, 0], b: [w - r, 0] }, { kind: "arc", a: [w - r, 0], b: [w, r], c: [w - r, r], ccw: true },
    { kind: "line", a: [w, r], b: [w, h - r] }, { kind: "arc", a: [w, h - r], b: [w - r, h], c: [w - r, h - r], ccw: true },
    { kind: "line", a: [w - r, h], b: [r, h] }, { kind: "arc", a: [r, h], b: [0, h - r], c: [r, h - r], ccw: true },
    { kind: "line", a: [0, h - r], b: [0, r] }, { kind: "arc", a: [0, r], b: [r, 0], c: [r, r], ccw: true },
  ];
}

// END-RESULT step 2 (WORKLIST C1): a member drawn as a line between two points, with a profile from the stock list (tube,
// angle, channel or strap). It becomes a linear part like any template's: on the saw list, in the weight and the checks.
// The line is the profile's centre (a tube, channel or strap) or its heel (an angle, where the two legs meet). Its
// profile stands upright: the profile's height is as near to straight up as the line allows (for an upright member, it
// faces the back). turn rolls it about the line, a quarter at a time. Both ends square-cut (mitres are WORKLIST C2).
export type Turn = 0 | 90 | 180 | 270;
export interface DrawnMember {
  kind: "member"; name: string; stock: string; from: [number, number, number]; to: [number, number, number];
  turn?: Turn; finish?: Finish; color?: string; assembly?: string; off?: boolean;
  /**
   * How each end is cut (WORKLIST C2), from then to: square, or a 45 mitre with its long point on the profile's top,
   * bottom, left or right (left and right as seen looking along the member from its "from" end, before any turn).
   * From and to are the member's long points: a mitre is cut back from there. Square at both ends when not given.
   */
  ends?: [MemberEnd, MemberEnd];
}
export type MemberEnd = "square" | "45 long top" | "45 long bottom" | "45 long left" | "45 long right";
export const MEMBER_ENDS: MemberEnd[] = ["square", "45 long top", "45 long bottom", "45 long left", "45 long right"];
/** Each end word as the part model's end cut: top is the profile's +z face, left its +y (y = up cross along). */
const END_CUT: Record<MemberEnd, EndCut> = {
  square: { angle: 90 }, "45 long top": { angle: 45, long: "+z" }, "45 long bottom": { angle: 45, long: "-z" },
  "45 long left": { angle: 45, long: "+y" }, "45 long right": { angle: 45, long: "-y" },
};

const LINEAR = new Set(["tube", "angle", "channel", "strap"]);
/** R16: the slide plate is cut from a Blum mount blank beside a drawer's slide, never drawn on its own (QA CODE-05). */
const SLIDE_PLATE = "slide plate 1/8x1-5/8";
/** A stock a member can be drawn in: a tube, angle, channel or strap, the slide plate apart. */
export const isMemberStock = (s: Stock): boolean => LINEAR.has(s.kind) && s.id !== SLIDE_PLATE;

/**
 * Within 1 degree of plumb a member is upright (QA BUG-08): a slip of a typed fraction or a snap a hair off (1/16 over a
 * 30 in post is a ninth of a degree) must not swing its profile round to face along the lean; a real lean or brace is
 * many degrees.
 */
const UPRIGHT_COS = Math.cos(Math.PI / 180);

/** Is the member from a to b upright: within 1 degree of plumb? */
const isUpright = (a: readonly number[], b: readonly number[]) => Math.abs(b[2]! - a[2]!) > UPRIGHT_COS * Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!);

/**
 * The member's frame: x along it, z its profile's up (rolled by turn), y across (z cross x). Its profile stands as an upright
 * member's or a leaning one's by the 1 degree rule; `upright` holds it one way or the other (an end snap tries both, QA F2).
 */
export function memberFrame(m: Pick<DrawnMember, "from" | "to" | "turn">, upright?: boolean): { x: Vec3; y: Vec3; z: Vec3; length: number } {
  const d: Vec3 = [m.to[0] - m.from[0], m.to[1] - m.from[1], m.to[2] - m.from[2]];
  const length = Math.hypot(...d);
  const x: Vec3 = [d[0] / length, d[1] / length, d[2] / length];
  // Up is world Z, less its part along the member; an upright member's up is toward the back (world +Y), less its part
  // along the member.
  const ref: Vec3 = (upright ?? isUpright(m.from, m.to)) ? [0, 1, 0] : [0, 0, 1];
  const k = ref[0] * x[0] + ref[1] * x[1] + ref[2] * x[2];
  const zr: Vec3 = [ref[0] - k * x[0], ref[1] - k * x[1], ref[2] - k * x[2]];
  const zl = Math.hypot(...zr);
  let z: Vec3 = [zr[0] / zl, zr[1] / zl, zr[2] / zl];
  let y: Vec3 = cross3(z, x);
  // Roll about x a quarter at a time: y -> z, z -> -y for each quarter.
  for (let q = 0; q < ((m.turn ?? 0) / 90); q++) { const ny = z, nz: Vec3 = [-y[0], -y[1], -y[2]]; y = ny; z = nz; }
  const clean = (v: Vec3): Vec3 => v.map((c) => (Math.abs(c) < 1e-12 ? 0 : c)) as unknown as Vec3;
  return { x: clean(x), y: clean(y), z: clean(z), length };
}
const cross3 = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Checks a drawn member; throws a Refusal naming what is wrong. */
function checkMember(what: string, d: Record<string, unknown>): void {
  knownKeys(what, "a drawn member", d, MEMBER_KEYS, MEMBER_SAID);
  const s = typeof d.stock === "string" ? STOCK.get(d.stock) : undefined;
  if (!s) throw new Refusal(`${what}: there is no stock called "${String(d.stock)}". Pick a tube, angle, channel or strap, such as "tube 1x1 16ga".`);
  if (!LINEAR.has(s.kind)) throw new Refusal(`${what}: ${s.label} is not a tube, angle, channel or strap; a member is sawn from one of those.`);
  if (!isMemberStock(s)) throw new Refusal(`${what}: the ${s.label} is cut from a Blum mount blank beside a drawer's slide, not drawn; pick a strap, such as "strap 1/8x1.5".`);
  for (const k of ["from", "to"] as const) {
    const p = d[k];
    if (!Array.isArray(p) || p.length !== 3 || !p.every(num)) throw new Refusal(`${what}: "${k}" must be the end's place as [x, y, z] inches.`);
    nearOrigin(what, `its ${k} end`, p as number[]);
  }
  const [a, b] = [d.from as number[], d.to as number[]];
  if (Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!) < 1 / 16) throw new Refusal(`${what}: its two ends are in the same place; a member must be at least 1/16 long.`);
  if (d.ends !== undefined) {
    if (!Array.isArray(d.ends) || d.ends.length !== 2) throw new Refusal(`${what}: "ends" is how its two ends are cut, from then to, such as ["square", "45 long top"].`);
    (d.ends as unknown[]).forEach((e, k) => { if (!MEMBER_ENDS.includes(e as MemberEnd)) throw new Refusal(`${what}: its ${k ? "to" : "from"} end is cut ${MEMBER_ENDS.map((w) => `"${w}"`).join(", ")}, not "${String(e)}".`); });
    // A mitre cuts back across the profile's depth that way: what is left must still be a member.
    const [pw, ph] = profileSize(s);
    const back = (d.ends as MemberEnd[]).reduce((n, e) => n + (e === "square" ? 0 : e.endsWith("top") || e.endsWith("bottom") ? ph : pw), 0);
    const L = Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!);
    if (back > 0 && L <= back + 1 / 16) throw new Refusal(`${what}: at ${fraction(L)} long it is too short for its mitres; they cut back ${fraction(back)} between them.`);
  }
  if (d.turn !== undefined && ![0, 90, 180, 270].includes(d.turn as number)) throw new Refusal(`${what}: it turns about its line a quarter at a time: 0, 90, 180 or 270, not ${String(d.turn)}.`);
  if (d.finish !== undefined && !(typeof d.finish === "string" && d.finish in FINISH_WORDS)) throw new Refusal(`${what}: there is no finish called "${String(d.finish)}". Known: ${Object.keys(FINISH_WORDS).join(", ")}.`);
  if (d.color !== undefined && (typeof d.color !== "string" || d.color.trim() === "")) throw new Refusal(`${what}: the colour must be a name, such as "red".`);
  checkFinish(what, s, d.finish as Finish | undefined, d.color as string | undefined);
  if (d.assembly !== undefined && (typeof d.assembly !== "string" || d.assembly.trim() === "")) throw new Refusal(`${what}: the assembly must be a name.`);
}

/** The finishes steel takes (QA R2-04); wood is stained per job, and pine may be left raw, as the templates finish them. */
const STEEL_FINISHES: readonly Finish[] = ["gold-satin", "black-matte", "raw-permalac", "powder-coat", "raw"];
/**
 * A drawn part's finish fits what it is made of, and a colour goes with the powder-coat finish only, as the leg and
 * conference tables refuse (QA R2-04): otherwise the customer reads "red Gerarden gold powder coat, satin" or "Steel: raw
 * pine." Throws a Refusal naming the part and what to pick. A part with no finish has the one drawnParts gives it.
 */
function checkFinish(what: string, s: Stock, finish: Finish | undefined, color: string | undefined): void {
  if (s.kind === "wood") {
    const fits: Finish[] = s.species === "pine" ? ["stain per job", "pine-raw"] : ["stain per job"], f = finish ?? "stain per job";
    if (color !== undefined) throw new Refusal(`${what}: a colour goes with the powder-coat finish only, and ${s.label} is wood; take out the colour.`);
    if (STEEL_FINISHES.includes(f)) throw new Refusal(`${what}: ${FINISH_WORDS[f]} is a finish for steel, and ${s.label} is wood. Its finish is ${either(fits)}.`);
    if (!fits.includes(f)) throw new Refusal(`${what}: ${FINISH_WORDS[f]} is for pine, and ${s.label} is ${s.species}. Its finish is ${either(fits)}.`);
    return;
  }
  const f = finish ?? "raw";
  if (!STEEL_FINISHES.includes(f)) throw new Refusal(`${what}: ${FINISH_WORDS[f]} is a finish for wood, and ${s.label} is steel. Pick a steel finish: ${either(STEEL_FINISHES)}.`);
  if (color !== undefined && f !== "powder-coat") throw new Refusal(`${what}: a colour goes with the powder-coat finish only; ${FINISH_WORDS[f]} is its own colour. Take out the colour, or make the finish "powder-coat".`);
}

/** The profile's width (local y) and height (local z). */
function profileSize(s: Stock): [number, number] {
  switch (s.kind) {
    case "tube": case "channel": return [s.w, s.h];
    case "angle": return [s.a, s.b];
    case "strap": return [s.w, s.t];
    default: throw new Error(`${s.id} is not a profile`);
  }
}

/** Where the line sits in the profile, from the profile's own corner: its middle, or an angle's heel. */
function lineInProfile(id: string): [number, number] {
  const s = STOCK.get(id)!;
  switch (s.kind) {
    case "tube": case "channel": return [s.w / 2, s.h / 2];
    case "strap": return [s.w / 2, s.t / 2];
    default: return [0, 0];
  }
}

/** A drawn member as a linear part: sawn, its ends as drawn; a mitred one's name says LP, its length to the long points (R50). */
function memberPart(m: DrawnMember, id: string, role: string): LinearPart {
  const f = memberFrame(m);
  const [cy, cz] = lineInProfile(m.stock);
  const o: Vec3 = [0, 1, 2].map((k) => m.from[k]! - f.y[k]! * cy - f.z[k]! * cz) as unknown as Vec3;
  return {
    id, shape: "linear", role, assembly: m.assembly ?? "Drawn", name: `${m.name} ${fractionWithDecimal(f.length)}${(m.ends ?? []).some((e) => e !== "square") ? " LP" : ""}`, stock: m.stock, process: "saw", where: m.name,
    finish: m.finish ?? "raw", ...(m.color ? { color: m.color } : {}), orderedBy: "Kyle or Tone",
    length: f.length, place: placement(o, f.x, f.y), ends: m.ends ? [END_CUT[m.ends[0]], END_CUT[m.ends[1]]] : [{ angle: 90 }, { angle: 90 }], features: [],
  };
}

// WORKLIST C4: a frame from a sketch. A rectangle drawn on a plane (its lower-left corner at `at`, w across, h up, as a
// plate is drawn) becomes four tube members mitred at the corners, the long points on the outside, each tube's height
// in the plane pointing into the frame and its width going back from the face: the house's mitred tube frame, as the
// case goods' door frames are built (case-goods.ts frame4).
export interface RectFrame {
  name: string; stock: string; plane: SketchPlane; at: [number, number, number]; w: number; h: number;
  finish?: Finish; color?: string; assembly?: string;
}

/** The four members of a mitred tube frame round a drawn rectangle: Bottom, Top, Left and Right. */
export function rectFrame(f: RectFrame): DrawnMember[] {
  const s = STOCK.get(f.stock);
  if (!s || s.kind !== "tube") throw new Refusal(`The frame "${f.name}": a frame is drawn in tube, such as "tube 1x1 16ga", not "${f.stock}".`);
  const pw = s.w, ph = s.h;
  if (!(f.w > 2 * ph + 1 / 16) || !(f.h > 2 * ph + 1 / 16)) throw new Refusal(`The frame "${f.name}": at ${fraction(f.w)} x ${fraction(f.h)} it is too small for ${s.label} mitred at the corners; each side must be over ${fraction(2 * ph + 1 / 16)}.`);
  // The plane's across (u), up (v) and the way back from its face (n), as planeFrame draws a plate.
  const P = planeFrame(f.plane, f.at, 0);
  const u = P.x, v = P.y, n = cross3(u, v).map((c) => -c) as unknown as Vec3;
  const pt = (a: number, b: number): [number, number, number] => [0, 1, 2].map((k) => r4(f.at[k]! + u[k]! * a + v[k]! * b + n[k]! * pw / 2)) as [number, number, number];
  const neg = (x: Vec3): Vec3 => [-x[0], -x[1], -x[2]];
  const sides: [string, Vec3, [number, number], [number, number]][] = [
    ["Bottom", v, [0, ph / 2], [f.w, ph / 2]], ["Top", neg(v), [0, f.h - ph / 2], [f.w, f.h - ph / 2]],
    ["Left", u, [ph / 2, 0], [ph / 2, f.h]], ["Right", neg(u), [f.w - ph / 2, 0], [f.w - ph / 2, f.h]],
  ];
  const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  return sides.map(([pos, inward, p0, p1]) => {
    // Along it as the template runs it (n cross inward); turned until its height points into the frame.
    const along = cross3(n, inward);
    let from = pt(...p0), to = pt(...p1);
    if (dot(along, [to[0] - from[0], to[1] - from[1], to[2] - from[2]]) < 0) [from, to] = [to, from];
    const turn = ([0, 90, 180, 270] as Turn[]).find((t) => dot(memberFrame({ from, to, turn: t }).z, inward) > 1 - 1e-9)!;
    return {
      kind: "member", name: `${f.name} ${pos}`, stock: f.stock, from, to, ...(turn ? { turn } : {}), ends: ["45 long bottom", "45 long bottom"],
      ...(f.finish ? { finish: f.finish } : {}), ...(f.color ? { color: f.color } : {}), ...(f.assembly ? { assembly: f.assembly } : {}),
    } satisfies DrawnMember;
  });
}

// WORKLIST C3: snap a member's end to another member: onto one of its ends, or onto its nearest face (the end butts
// against it: moved straight to that face of the other's profile, kept within its length).
export type SnapTo = "from" | "to" | "face";
type P3 = [number, number, number];

/** Where point p goes when snapped to member m's nearest face. */
export function snapPoint(p: readonly [number, number, number], m: DrawnMember): P3 {
  const f = memberFrame(m);
  const s = STOCK.get(m.stock)!;
  const [cy, cz] = lineInProfile(m.stock);
  const [pw, ph] = profileSize(s);
  const o = [0, 1, 2].map((k) => m.from[k]! - f.y[k]! * cy - f.z[k]! * cz);
  const d = [0, 1, 2].map((k) => p[k]! - o[k]!);
  const dotv = (v: Vec3) => d[0]! * v[0] + d[1]! * v[1] + d[2]! * v[2];
  const a = Math.max(0, Math.min(f.length, dotv(f.x)));
  let b = dotv(f.y), c = dotv(f.z);
  // QA BUG-06: the real steel of the profile (sectionRects), so an angle's inside corner and a channel's open top are
  // not faces; a tube is closed, so nothing butts inside it: its steel is its outer box.
  const rects = s.kind === "tube" ? [[0, pw, 0, ph]] : sectionRects(s);
  const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
  // Outside the profile's box: along the way it is furthest out, onto the first steel it meets there (across, it keeps
  // its place, so it butts square against that face).
  const ey = b < 0 ? -b : b > pw ? b - pw : 0, ez = c < 0 ? -c : c > ph ? c - ph : 0;
  if (ez > 0 && ez >= ey) {
    const at = clamp(b, 0, pw), hit = rects.filter((r) => r[0]! <= at + EPS && at <= r[1]! + EPS);
    c = c < 0 ? Math.min(...hit.map((r) => r[2]!)) : Math.max(...hit.map((r) => r[3]!));
  } else if (ey > 0) {
    const at = clamp(c, 0, ph), hit = rects.filter((r) => r[2]! <= at + EPS && at <= r[3]! + EPS);
    b = b < 0 ? Math.min(...hit.map((r) => r[0]!)) : Math.max(...hit.map((r) => r[1]!));
  } else {
    // Inside the box: onto the nearest face of steel open to the air. In the air (an angle's inside corner, a channel's
    // opening), the nearest point of steel; in the steel, the nearest of its faces with no steel beyond.
    const inSteel = (y: number, z: number) => rects.some((r) => y > r[0]! && y < r[1]! && z > r[2]! && z < r[3]!);
    const near: [number, number][] = inSteel(b, c)
      ? rects.filter((r) => b >= r[0]! && b <= r[1]! && c >= r[2]! && c <= r[3]!).flatMap((r): [number, number, number, number][] =>
        [[r[0]!, c, -1, 0], [r[1]!, c, 1, 0], [b, r[2]!, 0, -1], [b, r[3]!, 0, 1]])
        .filter(([y, z, ny, nz]) => !inSteel(y + ny * 1e-7, z + nz * 1e-7)).map(([y, z]): [number, number] => [y, z])
      : rects.map((r): [number, number] => [clamp(b, r[0]!, r[1]!), clamp(c, r[2]!, r[3]!)]);
    [b, c] = near.reduce((best, q) => (Math.hypot(q[0] - b, q[1] - c) < Math.hypot(best[0] - b, best[1] - c) ? q : best));
  }
  return [0, 1, 2].map((k) => r4(o[k]! + f.x[k]! * a + f.y[k]! * b + f.z[k]! * c)) as [number, number, number];
}

/** A member's profile placed in the world: its frame (held upright or leaning if asked), the line's place in the profile, its size. */
function memberProfile(m: Pick<DrawnMember, "stock" | "from" | "to" | "turn">, upright?: boolean) {
  const f = memberFrame(m, upright), s = STOCK.get(m.stock)!;
  const [cy, cz] = lineInProfile(m.stock), [pw, ph] = profileSize(s);
  const o: Vec3 = [0, 1, 2].map((k) => m.from[k]! - f.y[k]! * cy - f.z[k]! * cz) as unknown as Vec3;
  return { f, s, cy, cz, pw, ph, o };
}
type MemberProfile = ReturnType<typeof memberProfile>;
const dot3 = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const neg3 = (a: readonly number[]) => a.map((c) => -c);
/** Where a 45's long point sits in the profile (from its corner): the middle of the long face, top +z, left +y. */
const longPoint = (e: MemberEnd, pw: number, ph: number): [number, number] =>
  e.endsWith("top") ? [pw / 2, ph] : e.endsWith("bottom") ? [pw / 2, 0] : e.endsWith("left") ? [pw, ph / 2] : [0, ph / 2];
/** The section's steel as rectangles in the profile (from its corner): a tube's four walls, an angle's or channel's legs. */
const steelRects = (s: Stock): number[][] => sectionRects(s);
/** The points that fix where a section's steel is: a tube's outer and inner corners, the corners of the others' rectangles. */
function sectionPoints(M: MemberProfile): [number, number][] {
  if (M.s.kind === "tube") {
    const t = M.s.wall;
    return [[0, 0], [M.pw, 0], [M.pw, M.ph], [0, M.ph], [t, t], [M.pw - t, t], [M.pw - t, M.ph - t], [t, M.ph - t]];
  }
  return steelRects(M.s).flatMap((r): [number, number][] => [[r[0]!, r[2]!], [r[1]!, r[2]!], [r[1]!, r[3]!], [r[0]!, r[3]!]]);
}
/** The corners of a section's outline that can be nearest anything: its hull (a box, or an angle's L less its inside corner). */
function hullPoints(M: MemberProfile): [number, number][] {
  if (M.s.kind === "angle") { const { a, b, t } = M.s; return [[0, 0], [a, 0], [a, t], [t, b], [0, b]]; }
  return [[0, 0], [M.pw, 0], [M.pw, M.ph], [0, M.ph]];
}
/**
 * The steel of a member's end, as offsets from its line point in the world: its section's outline corners, each cut back along
 * the member by a 45's mitre as far as it is from the long face (QA F3: a butted end touches with its real steel, not its line).
 */
function endSteel(M: MemberProfile, cut: MemberEnd, inward: readonly number[]): number[][] {
  return hullPoints(M).map(([b, c]) => endPoint(M, cut, inward, b, c));
}
/** A point of a member's end section, as an offset from its line point in the world, cut back by a 45's mitre. */
function endPoint(M: MemberProfile, cut: MemberEnd, inward: readonly number[], b: number, c: number): number[] {
  const back = cut === "square" ? 0 : cut.endsWith("top") ? M.ph - c : cut.endsWith("bottom") ? c : cut.endsWith("left") ? M.pw - b : b;
  return [0, 1, 2].map((k) => M.f.y[k]! * (b - M.cy) + M.f.z[k]! * (c - M.cz) + inward[k]! * back);
}
/** The steel of a member's end as flat pieces, one for each rectangle of its section (a tube's walls, a channel's web and flanges). */
function endPieces(M: MemberProfile, cut: MemberEnd, inward: readonly number[]): number[][][] {
  return steelRects(M.s).map((r) => [[r[0]!, r[2]!], [r[1]!, r[2]!], [r[1]!, r[3]!], [r[0]!, r[3]!]].map(([b, c]) => endPoint(M, cut, inward, b!, c!)));
}
/** The part of a flat piece where f lies between lo and hi: cut off past one side, then past the other. */
function cutBetween(piece: number[][], f: (p: number[]) => number, lo: number, hi: number): number[][] {
  const side = (pts: number[][], keep: (p: number[]) => number) => {
    const kept: number[][] = [];
    pts.forEach((p, i) => {
      const q = pts[(i + 1) % pts.length]!, kp = keep(p), kq = keep(q);
      if (kp >= 0) kept.push(p);
      if ((kp >= 0) !== (kq >= 0)) kept.push(p.map((v, k) => v + (q[k]! - v) * (kp / (kp - kq))));
    });
    return kept;
  };
  return side(side(piece, (p) => f(p) - lo), (p) => hi - f(p));
}

/**
 * Where the moving member's end goes when snapped to the target member's from end, to end, or nearest face (QA BUG-07,
 * Dave 2026-12-12, "What snap to its end means"). Onto an end: both ends mitred, the two long points meet, outside corner to
 * outside corner, exactly as Draw a frame makes its corners; both square, the end butts square against the target's side
 * that faces the moving member, its steel furthest past the target's end flush with that end; in line with the target
 * (along its line, past its end) the two ends meet, steel to steel. Onto the nearest face, from outside the target's
 * profile, it butts square against the side it is furthest out on, where it is along the target. A butted end lands with
 * its own steel: the middle of the part of its end nearest the target is held on the face, and the end comes in until a
 * piece of its steel meets a piece of the target's steel (QA F3, F4): a post over a channel's flange stops on the flange,
 * one between them on the web, and a channel end's flange tips wider than the target pass either side of it.
 *
 * The moving member's profile turns with its end (memberFrame), so the place is found by trying it again until it holds
 * still, with the profile held one way (QA F2): upright first, then leaning. An end that lands within 1 degree of plumb
 * stands upright, wherever it was dragged from. A snap never turns a profile: a member that was upright and would lean
 * (which turns its profile to follow the lean) is refused, naming the end to move and where to keep it plumb, unless its
 * steel is the same either way (a square tube cut square).
 */
export function snapEnd(moving: DrawnMember, end: "from" | "to", target: DrawnMember, to: SnapTo): P3 {
  // QA F10: a member with both ends in one place has no direction (the member check's own words).
  for (const m of [moving, target]) {
    if (Math.hypot(m.to[0] - m.from[0], m.to[1] - m.from[1], m.to[2] - m.from[2]) < 1 / 16) throw new Refusal(`"${m.name}": its two ends are in the same place; a member must be at least 1/16 long.`);
  }
  const other = end === "from" ? moving.to : moving.from, otherWord = end === "from" ? "to" : "from";
  const cut = (m: DrawnMember, e: "from" | "to") => (m.ends ?? ["square", "square"])[e === "from" ? 0 : 1];
  const where = to === "face" ? `"${target.name}"'s nearest face` : `"${target.name}"'s ${to} end`;
  const T = memberProfile(target), t = T.f;
  const at = (a: number, b: number, c: number): P3 => [0, 1, 2].map((k) => T.o[k]! + t.x[k]! * a + t.y[k]! * b + t.z[k]! * c) as P3;
  const local = (p: readonly number[]) => { const d = [0, 1, 2].map((k) => p[k]! - T.o[k]!); return [dot3(d, t.x), dot3(d, t.y), dot3(d, t.z)] as const; };
  const P0 = [...moving[end]] as P3;
  const [a0, b0, c0] = local(P0);
  // The moving member as it would be with this end at P, its profile held upright or leaning; its end's steel there. Held
  // plumb, its other end stands straight under (or over) P, for the place a refusal names.
  let plumb = false;
  const withEnd = (P: P3) => {
    const o: P3 = plumb ? [P[0], P[1], other[2]] : [...other];
    return end === "from" ? { ...moving, from: P, to: o } : { ...moving, from: o, to: P };
  };
  const movedTo = (P: P3, upright: boolean) => memberProfile(withEnd(P), upright);
  const steelAt = (M: MemberProfile) => endSteel(M, cut(moving, end), end === "from" ? M.f.x : neg3(M.f.x));
  const reachOf = (steel: number[][], u: readonly number[]) => Math.max(...steel.map((o) => dot3(o, u)));
  const tRects = T.s.kind === "tube" ? [[0, T.pw, 0, T.ph]] : steelRects(T.s);
  const sgn = to === "from" ? -1 : 1, endA = to === "from" ? 0 : t.length, out = t.x.map((c) => c * sgn);
  const mitred = (e: MemberEnd) => e !== "square";

  // A butt against the target's side, coming from below (low b or c) or above it, across t.y (onZ) or t.z: the middle of
  // the end's steel nearest the target held on the side, the end brought in until its steel meets the target's.
  const butt = (onZ: boolean, below: boolean, along: (steel: number[][]) => number) => {
    const into = (onZ ? t.z : t.y).map((c) => (below ? c : -c)), across = onZ ? t.y : t.z, size = onZ ? T.pw : T.ph, w0 = onZ ? b0 : c0;
    return (P: P3, upright: boolean): P3 => {
      // The steel that touches: within 1/16 of the nearest (a near plumb end's face all touches, a 45 brace's one edge).
      const M = movedTo(P, upright), steel = steelAt(M), r = reachOf(steel, into);
      const touch = steel.filter((o) => dot3(o, into) > r - SMALLEST).map((o) => dot3(o, across));
      const mid = (Math.min(...touch) + Math.max(...touch)) / 2;
      const w = Math.max(-mid, Math.min(size - mid, w0)), a = along(steel);
      // How far in it comes: until a piece of its end's steel meets a piece of the target's steel over it (a channel's
      // flange tips wider than the target pass by it, and its web meets it; a thin strap's edge meets what is level with it).
      const pieces = endPieces(M, cut(moving, end), end === "from" ? M.f.x : neg3(M.f.x));
      let n: number | undefined;
      for (const q of tRects) {
        const [s0, s1] = onZ ? [q[0]!, q[1]!] : [q[2]!, q[3]!], face = below ? (onZ ? q[2]! : q[0]!) : (onZ ? q[3]! : q[1]!);
        const over = pieces.flatMap((p) => cutBetween(cutBetween(p, (o) => w + dot3(o, across), s0 + 1e-9, s1 - 1e-9), (o) => a + dot3(o, t.x), 1e-9, t.length - 1e-9));
        if (!over.length) continue;
        const nq = below ? face - reachOf(over, into) : face + reachOf(over, into);
        n = n === undefined ? nq : below ? Math.min(n, nq) : Math.max(n, nq);
      }
      // None over the target's steel (its line clamped to an end): the end's nearest steel on the side's plane.
      n ??= below ? -r : (onZ ? T.ph : T.pw) + r;
      return onZ ? at(a, w, n) : at(a, n, w);
    };
  };
  // Along the target, flush with its end: the end's steel furthest past it.
  const flush = (steel: number[][]) => endA - sgn * reachOf(steel, out);
  // The side a point is furthest out of the target's profile on, or none when it is within it across.
  const sideOf = (b: number, c: number) => {
    const ey = b < 0 ? -b : b > T.pw ? b - T.pw : 0, ez = c < 0 ? -c : c > T.ph ? c - T.ph : 0;
    if (ey <= EPS && ez <= EPS) return undefined;
    const onZ = ez >= ey;
    return { onZ, below: onZ ? c < 0 : b < 0 };
  };

  let step: (P: P3, upright: boolean) => P3;
  let inLine = false;
  if (to === "face") {
    const side = sideOf(b0, c0);
    // Inside the target's profile box: the nearest open face of its steel, as a point snaps (snapPoint).
    if (!side) return snapPoint(P0, target);
    const a = Math.max(0, Math.min(t.length, a0));
    step = butt(side.onZ, side.below, () => a);
  } else if (mitred(cut(moving, end)) && mitred(cut(target, to))) {
    // The target's long point, and this end's put on it.
    const [lb, lc] = longPoint(cut(target, to), T.pw, T.ph);
    const Q = at(endA, lb, lc);
    step = (P, upright) => {
      const M = movedTo(P, upright), [mb, mc] = longPoint(cut(moving, end), M.pw, M.ph);
      return [0, 1, 2].map((k) => Q[k]! - M.f.y[k]! * (mb - M.cy) - M.f.z[k]! * (mc - M.cz)) as P3;
    };
  } else if (mitred(cut(moving, end)) || mitred(cut(target, to))) {
    // QA F9: how a 45 meets a square end is not decided (Dave's to say): the DECISIONS row covers 45 to 45 and square to square.
    const said = (e: MemberEnd) => (mitred(e) ? "cut 45" : "square");
    throw new Refusal(`"${moving.name}": its ${end} end is ${said(cut(moving, end))} and "${target.name}"'s ${to} end is ${said(cut(target, to))}. A 45 snaps to a 45 (the long points meet) and a square end to a square end; how a 45 meets a square end is not decided yet. Snap it to "${target.name}"'s nearest face instead, or cut both ends alike.`);
  } else {
    // The side the moving member comes from: the way its other end is furthest out of the target's profile. Along the
    // target's line (its other end within the profile, or the member parallel to it within a degree), past its end, it is
    // in line (QA F9): the two ends meet, the moving end's steel against the target's end, line on line.
    const [aF, bF, cF] = local(other);
    const len = Math.hypot(P0[0] - other[0], P0[1] - other[1], P0[2] - other[2]);
    const parallel = Math.abs(dot3([0, 1, 2].map((k) => (P0[k]! - other[k]!) / len), t.x)) > UPRIGHT_COS;
    const beyond = to === "from" ? aF < 0 : aF > t.length;
    const side = sideOf(bF, cF);
    inLine = !side || (parallel && beyond);
    step = inLine ? (P, upright) => at(endA + sgn * reachOf(steelAt(movedTo(P, upright)), neg3(out)), T.cy, T.cz) : butt(side!.onZ, side!.below, flush);
  }

  // Found again and again until it holds still, the profile held one way.
  const solve = (upright: boolean): P3 | undefined => {
    let P = P0;
    for (let i = 0; i < 100; i++) {
      const next = step(P, upright);
      if (!next.every(Number.isFinite)) return undefined;
      const moved = Math.hypot(next[0] - P[0], next[1] - P[1], next[2] - P[2]);
      P = next;
      if (moved < 1e-10) return P;
    }
    return undefined;
  };
  const uprightAt = (P: P3) => isUpright(end === "from" ? P : other, end === "from" ? other : P);
  // Is its steel the same held upright as leaning, at P? Then the turn the lean gives its profile shows nowhere.
  const sameSteel = (P: P3) => {
    const A = movedTo(P, true), B = movedTo(P, false);
    if (mitred(cut(moving, "from")) || mitred(cut(moving, "to"))) return [0, 1, 2].every((k) => Math.abs(A.f.y[k]! - B.f.y[k]!) < 1e-9 && Math.abs(A.f.z[k]! - B.f.z[k]!) < 1e-9);
    const pts = (M: MemberProfile) => sectionPoints(M).map(([b, c]) => [0, 1, 2].map((k) => M.f.y[k]! * (b - M.cy) + M.f.z[k]! * (c - M.cz)));
    const pb = pts(B);
    return pts(A).every((p) => pb.some((q) => Math.hypot(p[0]! - q[0]!, p[1]! - q[1]!, p[2]! - q[2]!) < 1e-6));
  };
  // In line, the two ends must meet on steel: the moving end's section over the target's end section somewhere.
  const meets = (P: P3) => {
    const M = memberProfile(withEnd(P)), [, pb, pc] = local(P);
    return steelRects(M.s).some((r) => {
      const cs = [[r[0]!, r[2]!], [r[1]!, r[3]!]].map(([b, c]) => [0, 1, 2].map((k) => M.f.y[k]! * (b! - M.cy) + M.f.z[k]! * (c! - M.cz)));
      const bs = cs.map((o) => pb + dot3(o, t.y)), qs = cs.map((o) => pc + dot3(o, t.z));
      const [mb0, mb1, mc0, mc1] = [Math.min(...bs), Math.max(...bs), Math.min(...qs), Math.max(...qs)];
      return steelRects(T.s).some((q) => Math.min(mb1, q[1]!) - Math.max(mb0, q[0]!) > 1e-6 && Math.min(mc1, q[3]!) - Math.max(mc0, q[2]!) > 1e-6);
    });
  };
  const done = (P: P3): P3 => {
    if (inLine && !meets(P)) throw new Refusal(`"${moving.name}": in line with ${where}, its ${end} end would meet it where it is open, touching no steel. Snap it to "${target.name}"'s nearest face instead.`);
    return P.map(r4) as P3;
  };
  // Where its other end would stand it plumb, landed as it would land then, for the refusals.
  const plumbUnder = () => {
    plumb = true;
    const P = solve(true);
    plumb = false;
    return P && Math.abs(P[2] - other[2]) >= 1 / 16 ? `move its ${otherWord} end to X ${decimal(P[0])}, Y ${decimal(P[1])}, Z ${decimal(other[2])}` : undefined;
  };

  const up = solve(true);
  if (up && uprightAt(up)) return done(up);
  if (isUpright(moving.from, moving.to)) {
    if (up && sameSteel(up)) return done(up);
    const fix = plumbUnder();
    if (up && fix) {
      const lean = Math.acos(Math.min(1, Math.abs(up[2] - other[2]) / Math.hypot(up[0] - other[0], up[1] - other[1], up[2] - other[2]))) * 180 / Math.PI;
      throw new Refusal(`"${moving.name}": snapped to ${where}, it would lean ${Math.round(lean * 10) / 10} degrees, and a leaning member's profile turns to follow its lean. To keep it plumb, ${fix}, then snap again; for a brace, draw it leaning first.`);
    }
  } else {
    const lean = solve(false);
    if (lean && !uprightAt(lean)) return done(lean);
  }
  // No place holds: a hair either side of plumb its profile turns one way or the other.
  const fix = plumbUnder();
  throw new Refusal(`"${moving.name}": its ${end} end will not settle on ${where}: a hair either side of plumb its profile turns, so no place holds. ${fix ? `To stand it plumb, ${fix}` : `Move its ${otherWord} end in line with where it should go`}, then snap again.`);
}
