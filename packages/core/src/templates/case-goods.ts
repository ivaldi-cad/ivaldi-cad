// Case goods common construction: the carcass every box piece stands on
// (consoles, bars, cabinets, dressers, kitchen bases). Written once, called by
// each case-goods template; nothing is sold from it on its own
// (docs/phase5/prep.md, template order 1). Chunk 5a: legs, the front face
// frame, the back frame, the side (end) rails, the top and its gussets.
// Chunk 5b (build, below): the bays and their stiles, doors (tube frame, angle
// boxes holding wood or mesh, hinges, catch, handle) and the side panels.
// Chunk 5d (build): the interior, a 16 ga floor split per bay, dividers and the
// backer with its screw and cord holes. Chunk 5c (build): drawers in a bay (rails,
// slide plates, faces, boxes, slides, the strap under each box, handles). Shelves are to come.
//
// Sources:
//   gfd-design-agent/furniture-types/case-goods-common.md sections 1, 2 (end stiles), 7 (top)
//   design-standards R1, R6, R17, R31, R32, R33, R34, R50, R54, R79a
//   5b: case-goods-common sections 2, 4, 5; design-standards R3, R4, R8 to R10, R12, R13, R34, R36,
//     R38, R43, R48, R48a, R49b, R52, R58, R59, R72; kjlib.py angle_panel (the house helper's
//     framed panel); client-d-mae-media-console-v2.py catch() and client-d-v2-hinges.py (how the
//     house modelled the catch and the hinge on an overlay door); DECISIONS 2026-12-08 (side-panel
//     straps built to R36)
//   5d: design-standards R42, R57, R62, R67 (Brandon's fit rules of 18 Nov); kjcommon.py backer_std,
//     floor_panels and divider_z (the house helpers); client-d-v3-fit-r6.py and Client D's r6 laser pack
//     (where the floor and cord holes sit); DECISIONS 2026-12-08 (handles on the latch tube at
//     mid-height; Client D's magnet tab is the standard)
//   5c: case-goods-common section 3; design-standards R14, R15, R16, R33, R36, R37, R38, R53; kjcommon.py
//     slide_plates_and_box (the house helper); the Client E coffee bar v1 golden (signed 8 Dec); DECISIONS
//     2026-12-08 (5c: box depth counted from the front, dividers beside drawers as the others, no cord hole
//     behind drawers, 1x1 drawer rails)
//   gfbcase.py Case.build_frame (the house Fusion helper: the frame layout and part names)
//   DECISIONS 2026-12-08: rails and stiles butt into the legs 90/90; the back frame is 1"
//     in (house way); top gussets 3 per long rail up to 60", plus one per rail for each full 16"
//     beyond, spaced evenly with half a pitch at each end unless the design states where; 2 GRK
//     screws a gusset (R17); a top deeper than wide has its grain along the depth and its gussets
//     on the long (side) rails.
//
// World frame (HANDOFF 8.1 case-goods datum): X left to right with the left end
// of the top at X = 0, Y front to back with the front face of the top at Y = 0,
// Z up with the floor at Z = 0 (R83).
import { SLIDE_BLANKS, SLIDE_SIZES, v } from "../constants.ts";
import { boxSize, orderedSize } from "../cutlist.ts";
import { live, perRules } from "../rules/active.ts";
import { asSize, stickWords } from "../rules/words.ts";
import { decimal, dimensionSize, EPS, fraction, fractionWithDecimal } from "../units.ts";
import { Refusal, type Override } from "../design.ts";
import { cross, localSize, placement, toWorld, worldBox, type Box, type EndCut, type Finish, type ItemBody, type ItemPart, type LinearPart, type PanelPart, type Part, type SheetPart, type Vec3 } from "../part.ts";
import { TOP_FOR_PANEL, TOPS_FOR_PANEL, TOP_WOODS as ALL_TOPS, cutSize, isButcherBlock, slabRefusal, STOCK, stock, type SheetStock } from "../stock.ts";
import { OUTLINES, segPoints } from "../outlines.ts";
import { alike, an, AX, boxesOf as boxesAt, boxFrame, boxOf, by, DRAWN, extent, floorOf, highOf, inPlace, inRow, neg, outside, roomBetween, rooms, said, together, told, withNotes, type Note, type Room } from "./geom.ts";
import { KEYHOLE_PLATE, PLATE, PLATES, studOc } from "./keyhole.ts";

/** The id the rule checks know a case good by: every case-goods template id starts "case.". */
export const ID = "case.carcass@1";

export const FINISHES: Finish[] = ["raw-permalac", "black-matte", "gold-satin"];
/**
 * Panel woods (3/4 stock) that have tops to go with them (R17): the woods offered (DECISIONS 2026-12-10), each with a butcher
 * block, and walnut also with its slab, the standard where there is one (Dave 2026-12-08, 2026-12-11).
 */
export const PANEL_WOODS = Object.keys(TOPS_FOR_PANEL);
export const TOP_WOODS = [...ALL_TOPS];

export interface CarcassParams {
  /** Overall width, depth and height to the top surface (case-goods-common "Coordinates"). */
  W: number;
  D: number;
  H: number;
  finish: Finish;
  panel_wood: string;
  top_wood: string;
  /** The customer's stain on the top, named on the part as the shop names it ("Jacobean Oak"). */
  top_stain?: string;
  /** The client's choice: the top flush with the legs at the ends, not 1 past them (R31; Client C v8, Dave 2026-12-10). */
  top_flush_ends?: boolean;
  /** The client's choice: the bottom rails on the floor, no 2 in toe (R32; Client C v8, Dave 2026-12-10). */
  no_toe?: boolean;
  /** A kitchen's case (Dave 2026-12-10): a base, or an upper that hangs (no toe, top flush at the back, a 2x2 hanging rail on keyhole plates). */
  kitchen?: "base" | "upper";
  /** The client's choice: the case hangs on the wall as an upper does, its handles where a case's are (Client A's wall display). */
  hang?: boolean;
  /** A hutch standing on a base (Client A 5): no toe, its legs on 1/8 plates, tie bolts up through the base top, pins under the back. */
  standing?: boolean;
  /** A base with a hutch standing on it (Client A 5): the hutch's width and depth, its top drilled at the hutch's leg centres. */
  holes_for_hutch?: { W: number; D: number };
  /**
   * On casters (design-standards R56; DECISIONS 2026-12-10, Client B kitchen 9): R56's caster for islands and heavy pieces, the WBD WEIBIDA
   * 3" plate swivel caster, locking, under a 1/4 mount plate on each leg's foot. No toe: the casters lift the frame (R56 lifts it).
   */
  casters?: "weibida";
  /**
   * Centres of the top gussets along the long rails: in X from the left end of the top on the front and
   * back rails, or (a top deeper than wide) in Y from the front of the top on the side rails. Spaced evenly
   * with half a pitch at each end when the design does not state them (DECISIONS 2026-12-08).
   */
  gusset_at: number[];
  /** True when the design stated the positions (gusset_x or gusset_y). */
  gusset_stated: boolean;
  /** Which rails carry the gussets: front and back (W >= D) or the side top rails (D > W). */
  gusset_rails: "front-back" | "sides";
}

/** Frame math, case-goods-common section 1, in world coordinates. */
export interface Frame {
  W: number; D: number; H: number;
  /** Leg outer faces: x 1 to W - 1, y 1 to D - 1. */
  fx0: number; fx1: number; fy0: number; fy1: number;
  /** Top of the legs (underside of the top): H - 1.5. */
  fh: number;
  /** Inside between the legs, x: W - 6 wide. */
  ix0: number; ix1: number;
  /**
   * The bottom rails' underside above the floor: the toe, 2 (R32), or 0 when the client chose no toe (Client C v8, Dave 2026-12-10);
   * on casters the casters' lift, the legs and bottom rails starting on the mount plates (Client B kitchen 9).
   */
  toe: number;
  /** On casters: the legs' foot is the top of the mount plates, the toe above the floor (0 when the legs reach the floor). */
  lift: number;
  /** Front face of the face frame (1 behind the legs, R6) and back face of the back frame (1 in, section 1). */
  faceY: number; backY: number;
  /** Opening: top of the 2x1 bottom rail (4 up) to the underside of the 1x1 top rail (H - 2.5). */
  zb: number; zt: number;
  /** A kitchen upper hangs (Dave 2026-12-10): a 2x2 back top rail flush with the back legs' backs, the back frame's stiles and backer stopping under it. */
  hang: boolean;
  /** The top of the back frame's stiles: the underside of the top rail, or of an upper's 2x2 hanging rail. */
  backTop: number;
}

/** A client's choices that leave R31 and R32 (Client C v8; Dave 2026-12-10: settings, off unless a job asks). */
/** casters: the case stands on R56's casters (Client B kitchen 9): no toe, the frame lifted by the caster and its 1/4 mount plate. */
export interface FrameChoices { flushEnds?: boolean; noToe?: boolean; upper?: boolean; casters?: boolean }

/** The plate a caster mounts on (R56, R57): the shop's own thickness, from its stock, or a refusal that names it. */
const casterPlate = (): SheetStock => {
  const t = v("CASTER_PLATE_T"), p = [...STOCK.values()].find((s): s is SheetStock => s.kind === "sheet" && s.id.startsWith("plate ") && Math.abs(s.t - t) < EPS);
  if (!p) throw new Refusal(`There is no ${asSize(t)} plate in the shop's stock for the caster mount plates (CASTER_PLATE_T, R56): give the rule a thickness the stock has, or leave "casters" out.`);
  return p;
};

/** How far the casters lift the legs' foot (R56, Client B kitchen 9): the caster under its 1/4 mount plate. */
export const casterLift = (): number => v("CASTER_H") + casterPlate().t;

export function frameMath(W: number, D: number, H: number, o: FrameChoices = {}): Frame {
  // A kitchen upper (Dave 2026-12-10, in popups): no toe, and its top flush at the back (it hangs against the wall).
  // On casters (Client B kitchen 9): no toe either; the casters lift the legs' foot, and the bottom rails start there.
  const lift = o.casters ? casterLift() : 0;
  const L = cutSize("LEG"), oh = v("TOP_OVERHANG"), ohx = o.flushEnds ? 0 : oh, toe = o.casters ? lift : o.noToe || o.upper ? 0 : v("TOE");
  const fx0 = ohx, fx1 = W - ohx, fy0 = oh, fy1 = o.upper ? D : D - oh, fh = H - v("TOP_T");
  // A hanging case's top rail is flush with the back legs, so its inside face is where the back frame's is, or the inside has no one depth.
  if (o.upper && Math.abs(v("BACK_RECESS") + 1 - cutSize("HANG_RAIL")) > EPS) {
    throw new Refusal(`The shop's rules do not agree on a case that hangs: its back frame, ${asSize(v("BACK_RECESS"))}" in from the back legs and 1" deep, does not end where its ${asSize(v("HANG_RAIL"))}" hanging rail does (BACK_RECESS, HANG_RAIL).`);
  }
  return {
    W, D, H, fx0, fx1, fy0, fy1, fh, ix0: fx0 + L, ix1: fx1 - L, toe, lift,
    faceY: fy0 + v("FACE_RECESS"), backY: fy1 - v("BACK_RECESS"),
    zb: toe + 2, zt: fh - 1, hang: !!o.upper, backTop: o.upper ? fh - v("HANG_RAIL") : fh - 1,
  };
}
/** The frame of a read carcass, with its client's choices. */
export const frameOf = (C: CarcassParams): Frame => frameMath(C.W, C.D, C.H, { flushEnds: C.top_flush_ends, noToe: C.no_toe || C.standing, upper: C.kitchen === "upper" || !!C.hang, casters: !!C.casters });

/** R17 (DECISIONS 2026-12-08): 3 per long rail up to 60", plus one per rail for each full 16" beyond; counted on the rail's own length (DECISIONS 2026-12-08, "which length the gusset count reads": the rail). */
export function gussetsPerRail(W: number): number {
  return v("GUSSET_PER_RAIL") + Math.max(0, Math.floor((W - v("GUSSET_BASE_W")) / v("GUSSET_STEP_W") + 1e-9));
}

const num = (p: Record<string, unknown>, k: string): number => {
  const x = p[k];
  if (typeof x !== "number" || !Number.isFinite(x)) throw new Refusal(`"${k}" must be a number of inches.`);
  return x;
};

export const PARAMS = ["W", "D", "H", "finish", "panel_wood", "top_wood", "top_stain", "gusset_x", "gusset_y", "top_flush_ends", "no_toe", "kitchen", "hang", "standing", "holes_for_hutch", "casters"] as const;
/** What a setting left out becomes (top_wood: the slab of the panel wood, TOP_FOR_PANEL; gussets are spaced evenly). */
export const DEFAULTS = { finish: "raw-permalac", panel_wood: "walnut 3/4", side_panels: "wood", floor: "steel" } as const;

/** Up to the next sixteenth (a minimum size must not round down). */
const ceil16 = (x: number) => Math.ceil(x * 16 - 1e-9) / 16;

export function readCarcass(p: Record<string, unknown>): CarcassParams {
  for (const k of Object.keys(p)) if (!(PARAMS as readonly string[]).includes(k)) throw new Refusal(`The case carcass has no setting called "${k}".`);
  const W = num(p, "W"), D = num(p, "D"), H = num(p, "H");
  const finish = p.finish ?? DEFAULTS.finish;
  if (typeof finish !== "string" || !FINISHES.includes(finish as Finish)) throw new Refusal(`Pick a finish for the steel: ${FINISHES.join(", ")}.`);
  const panel = p.panel_wood ?? DEFAULTS.panel_wood;
  if (typeof panel !== "string" || !PANEL_WOODS.includes(panel)) throw new Refusal(`Pick a panel wood: ${PANEL_WOODS.join(", ")}.`);
  // R17 pairs the top with the panel wood: its slab (the standard, Dave 2026-12-08) or its butcher block (a per-job option).
  // Only walnut has a slab (Dave 2026-12-11): a slab in another wood is refused in his words, and its block is the standard.
  const pair = TOPS_FOR_PANEL[panel]!;
  const top = p.top_wood ?? TOP_FOR_PANEL[panel];
  const noSlab = typeof top === "string" ? slabRefusal(top) : undefined;
  if (noSlab) throw new Refusal(noSlab);
  if (typeof top !== "string" || (top !== pair.slab && top !== pair.block)) {
    throw new Refusal(pair.slab
      ? `Pick a top: ${pair.slab} (the standard, a solid slab) or ${pair.block} (a per-job option).`
      : `Pick a top: ${pair.block} (a butcher block; a slab comes in walnut only, Dave 2026-12-11).`);
  }
  const deep = D > W;
  const out: CarcassParams = { W, D, H, finish: finish as Finish, panel_wood: panel, top_wood: top, gusset_at: [], gusset_stated: false, gusset_rails: deep ? "sides" : "front-back" };
  if (p.top_stain !== undefined) {
    if (typeof p.top_stain !== "string" || !p.top_stain.trim()) throw new Refusal(`"top_stain" must name the stain, for example "Jacobean Oak".`);
    out.top_stain = p.top_stain.trim();
  }
  // A kitchen's case (R38; Dave 2026-12-10): a base's handle near the door's top; an upper's near its bottom, and an upper hangs.
  if (p.kitchen !== undefined) {
    if (p.kitchen !== "base" && p.kitchen !== "upper") throw new Refusal(`"kitchen" is "base" (a door's handle near its top) or "upper" (near its bottom), R38; left out, the case is not a kitchen's.`);
    out.kitchen = p.kitchen;
  }
  for (const k of ["top_flush_ends", "no_toe", "hang", "standing"] as const) {
    if (p[k] === undefined || p[k] === false) continue;
    if (p[k] !== true) throw new Refusal(`"${k}" is true (the client's choice) or left out.`);
    out[k] = true;
  }
  if (out.standing && (out.hang || out.kitchen)) throw new Refusal(`A standing hutch stands on a base: it neither hangs nor is a kitchen's case. Leave "hang" and "kitchen" out, or "standing".`);
  if (p.holes_for_hutch !== undefined) {
    const h = p.holes_for_hutch as { W?: unknown; D?: unknown };
    if (typeof h !== "object" || h === null || typeof h.W !== "number" || typeof h.D !== "number" || !(h.W > 0) || !(h.D > 0)) throw new Refusal(`"holes_for_hutch" gives the hutch's width and depth, for example { "W": 92, "D": 23 }.`);
    if (h.W > W) throw new Refusal(`The hutch (${fraction(h.W)}" wide) is wider than the base (${fraction(W)}"): it would hang past its ends. Make it at most ${fraction(W)}".`);
    if (h.D > D) throw new Refusal(`The hutch (${fraction(h.D)}" deep) is deeper than the base (${fraction(D)}"): it would hang past its front. Make it at most ${fraction(D)}".`);
    out.holes_for_hutch = { W: h.W, D: h.D };
  }
  if (out.hang && out.kitchen === "base") throw new Refusal(`A kitchen base stands on the floor; "hang" is for a case on the wall (an upper hangs already). Leave one out.`);
  // Casters (design-standards R56; DECISIONS 2026-12-10, Client B kitchen 9). R56's default, the Shepherd 3" caster, has no height in the
  // house docs, and a case's height counts the casters under it: refused until one is measured, as the conference table refuses casters.
  if (p.casters !== undefined) {
    if (p.casters === "shepherd") throw new Refusal(`The Shepherd 3" caster (R56's default) has no mounted height in the house docs, and the case's height counts the casters under it: ask Kyle to measure one, then it can be added. For an island or a heavy piece, "casters": "weibida" (R56).`);
    if (p.casters !== "weibida") throw new Refusal(`"casters" is "weibida": R56's caster for islands and heavy pieces, the WBD WEIBIDA 3" plate swivel caster, locking, on a 1/4 mount plate under each leg; left out, the case stands on its legs.`);
    if (out.hang || out.kitchen === "upper" || out.standing) throw new Refusal(`A case on casters stands on the floor on them: it cannot ${out.standing ? "stand on a base" : "hang on the wall"}. Leave "casters" out, or "${out.standing ? "standing" : out.hang ? "hang" : "kitchen"}".`);
    if (out.no_toe) throw new Refusal(`On casters there is no toe already (the casters lift it, Client B kitchen 9): leave "no_toe" out.`);
    out.casters = "weibida";
  }
  const f = frameOf(out);
  // Refusals, in plain words: what does not fit, and the size that would.
  if (f.zt - f.zb < 1) {
    throw new Refusal(`The case is too low for a frame: ${fraction(H)}" leaves ${fraction(Math.max(f.zt - f.zb, 0))}" between the bottom and top rails. `
      + (out.casters ? `Make it at least ${fraction(ceil16(H - (f.zt - f.zb) + 1))}" tall on casters.` : `Make it at least ${asSize(minH())}" tall.`));
  }
  if (f.ix1 - f.ix0 - 2 * 2 < 1) throw new Refusal(`The case is too narrow: ${fraction(W)}" leaves no opening between the end stiles. Make it at least ${asSize(W - (f.ix1 - f.ix0) + 2 * 2 + 1)}" wide.`);
  if (D < 8) throw new Refusal(`The case is too shallow: ${fraction(D)}" leaves no room for the front and back top gussets. Make it at least 8" deep.`);
  // R16: every member cut whole from a 24 ft stick; the side rails (and the side panel's angle frame) run the depth less 6 (QA 2026-12-09, M16).
  for (const [what, len, size, dim] of [["legs", f.fh, H, "tall"], ["front and back rails", f.ix1 - f.ix0, W, "wide"], ["side rails", (f.fy1 - 2) - (f.fy0 + 2), D, "deep"]] as const) {
    if (len > v("STICK_LENGTH") + 1e-9) {
      throw new Refusal(`The ${what} would be ${fraction(len)}", longer than a ${stickWords()} (R16): make the case at most ${fraction(size - len + v("STICK_LENGTH"))}" ${dim}.`);
    }
  }
  // R17 gussets on the long rails: the front and back top rails, or the side top rails on a top deeper than wide.
  // Counted on the rail, not the top (Dave, 8 Dec; QA 2026-12-09, H6): a 77" top has 71" rails, so 3 a rail.
  const [r0, r1] = deep ? [f.fy0 + 2, f.fy1 - 2] : [f.ix0, f.ix1];
  const n = gussetsPerRail(r1 - r0);
  const gw = OUTLINES.gusset.w;
  const key = deep ? "gusset_y" : "gusset_x", other = deep ? "gusset_x" : "gusset_y";
  if (p[other] !== undefined) {
    throw new Refusal(deep
      ? `This case is deeper (${fraction(D)}") than it is wide (${fraction(W)}"), so its gussets go on the side rails: state them as "gusset_y", centres from the front of the top, or leave them out to space them evenly.`
      : `"gusset_y" is for a top deeper than it is wide; this one is ${fraction(W)}" wide and ${fraction(D)}" deep, so state "gusset_x", or leave them out to space them evenly.`);
  }
  const gx = p[key];
  if (gx === undefined) {
    // DECISIONS 2026-12-08: even spacing along the rail, half a pitch at each end.
    const pitch = (r1 - r0) / n;
    if (pitch < gw - 1e-9) {
      const min = ceil16(n * gw + (deep ? D - (r1 - r0) : W - (r1 - r0)));
      throw new Refusal(deep
        ? `A ${fraction(D)}" deep top is too short for ${n} gussets spaced evenly on its ${fraction(r1 - r0)}" side rails: make it at least ${fraction(min)}" deep.`
        : `A ${fraction(W)}" top is too narrow for ${n} gussets spaced evenly on its ${fraction(r1 - r0)}" rails: make it at least ${fraction(min)}" wide.`);
    }
    out.gusset_at = Array.from({ length: n }, (_, i) => r0 + pitch * (i + 0.5));
    return out;
  }
  if (!Array.isArray(gx) || !gx.every((x) => typeof x === "number" && Number.isFinite(x))) throw new Refusal(`"${key}" must be a list of inches.`);
  if (gx.length !== n) throw new Refusal(`Each ${fraction(r1 - r0)}" long rail takes ${n} gussets (R17: ${v("GUSSET_PER_RAIL")} up to a ${asSize(v("GUSSET_BASE_W"))}" rail, plus one for each ${asSize(v("GUSSET_STEP_W"))}" beyond); "${key}" lists ${gx.length}.`);
  const xs = [...(gx as number[])].sort((a, b) => a - b);
  xs.forEach((x, i) => {
    if (x - gw / 2 < r0 - 1e-9 || x + gw / 2 > r1 + 1e-9) {
      throw new Refusal(`A gusset centred at ${fraction(x)}" runs past the rail: centres go from ${fraction(r0 + gw / 2)}" to ${fraction(r1 - gw / 2)}".`);
    }
    if (i > 0 && x - xs[i - 1]! < gw - 1e-9) throw new Refusal(`The gussets at ${fraction(xs[i - 1]!)}" and ${fraction(x)}" overlap: centres need ${decimal(gw)}" between them.`);
  });
  out.gusset_at = xs;
  out.gusset_stated = true;
  return out;
}

/** `notes` are written from the parts at their first read: a part moved after the build is in them. */
export interface Carcass { parts: Part[]; readonly notes: string[]; frame: Frame }
/** The same with `lines`, what writes its notes, for the template that adds its own. */
export interface Drafted { parts: Part[]; lines: Note[]; frame: Frame }

/** Builds the carcass. `nextId` lets a template that calls it keep one id sequence; `ownFront`: that template places the front gussets itself (`Own`). */
/** A stacked case (Client A 7): the 1x1 mid rail's underside; the front stiles stop under it, the back ones split at it. */
export interface CarcassStack { mid: number }
export function carcass(params: Record<string, unknown>): Carcass {
  const { parts, lines, frame } = draftCarcass(params);
  return withNotes({ parts, frame }, lines);
}
function draftCarcass(params: Record<string, unknown>, nextId?: () => string, stack?: CarcassStack, ownFront = false): Drafted {
  const P = readCarcass(params);
  const f = frameOf(P);
  const parts: Part[] = [];
  let n = 0;
  const id = nextId ?? (() => `p${++n}`);
  const steel = { finish: P.finish, orderedBy: "Kyle or Tone" as const };
  const SQ: EndCut = { angle: 90 };
  const FRAME = "Frame";

  const linear = (role: string, name: string, stockId: string, b: Box, along: "x" | "y" | "z", yDir: Vec3, where: string): LinearPart => {
    const len = along === "x" ? b[1] - b[0] : along === "y" ? b[3] - b[2] : b[5] - b[4];
    const part: LinearPart = {
      id: id(), shape: "linear", role, assembly: FRAME, name, stock: stockId, process: "saw", where, ...steel,
      length: len, place: boxFrame(b, AX[along], yDir), ends: [SQ, SQ], features: [],
    };
    parts.push(part);
    return part;
  };

  // ---- legs, 2x2 to the floor (R1, R32), 1" in from every top edge (R31). A hung case's legs stop short of the floor: their open
  // bottoms are exposed, so each gets a laser end cap welded on, flush with the OD, the leg shortened by it (R32, Dave 2026-11-08).
  // A standing hutch's legs stand on 1/8 plates the same way, the front two tapped for the tie bolts (Client A 5).
  const capPlate = stock("plate 1/8"), capT = (f.hang || P.standing) && capPlate.kind === "sheet" ? capPlate.t : 0;
  // On casters (R56, Client B kitchen 9) the legs start on their mount plates, the casters' lift above the floor.
  const legFoot = P.casters ? f.lift : capT;
  for (const [k, x0, y0] of [["FL", f.fx0, f.fy0], ["FR", f.fx1 - 2, f.fy0], ["BL", f.fx0, f.fy1 - 2], ["BR", f.fx1 - 2, f.fy1 - 2]] as const) {
    linear(`frame.leg.${k}`, `2x2 Leg ${k} ${decimal(f.fh - legFoot)}`, "tube 2x2 16ga", [x0, x0 + 2, y0, y0 + 2, legFoot, f.fh], "z", AX.x, "Leg");
    const front = k[0] === "F";
    if (capT) parts.push({
      id: id(), shape: "sheet", role: `frame.leg.${k}.cap`, assembly: FRAME,
      name: P.standing ? `1/8 Leg Bottom Plate 2x2 ${k}${front ? " (tapped 5/16-18 for the tie bolt)" : ""}` : `1/8 End Cap 2x2 ${k} (bottom of leg, R32)`,
      laser: P.standing ? (front ? "Leg plate, tapped" : "Leg plate") : "End cap", stock: "plate 1/8", process: "laser", ...steel,
      where: P.standing ? `Leg bottom plate, welded on the leg, standing on the base's top${front ? ", tapped 5/16-18 for the tie bolt" : ", the locating pin welded under it"} (Client A 5)` : "End cap, welded on the leg's open bottom, flush with the OD (R32)",
      // A front plate is tapped 5/16-18: the laser cuts the tap drill (F, 0.257) at its centre.
      w: 2, h: 2, r: 0, place: boxFrame([x0, x0 + 2, y0, y0 + 2, 0, capT], AX.x, AX.y), holes: P.standing && front ? [{ x: 1, y: 1, d: 0.257 }] : [], notches: [],
    } satisfies SheetPart);
  }

  // ---- front face frame (R6, R33) and back frame (section 1: same members, 1" in), rails butt into the legs 90/90
  const span = f.ix1 - f.ix0;
  const oh = f.zt - f.zb;
  for (const [side, y0, label, nm] of [["face", f.faceY, "Front", ""], ["back", f.backY - 1, "Back", "Back "]] as const) {
    // An upper's back top rail is a 2x2 tube flush with the back legs' backs, carrying its keyhole plates (Dave 2026-12-10, in popups).
    if (side === "back" && f.hang) linear(`${side}.rail.top`, `2x2 ${label} Top Rail (hanging) ${decimal(span)}`, "tube 2x2 16ga", [f.ix0, f.ix1, f.fy1 - 2, f.fy1, f.fh - 2, f.fh], "x", AX.y, "Hanging rail, back top (2x2, keyhole plates on its back)");
    else linear(`${side}.rail.top`, `1x1 ${label} Top Rail ${decimal(span)}`, "tube 1x1 16ga", [f.ix0, f.ix1, y0, y0 + 1, f.zt, f.fh], "x", AX.y, "Top rail, front + back");
    linear(`${side}.rail.bottom`, `2x1 ${label} Bottom Rail ${decimal(span)}`, "tube 2x1 16ga", [f.ix0, f.ix1, y0, y0 + 1, f.toe, f.zb], "x", AX.z, "Bottom rail, front + back");
    // End stiles, 2x1 with the 2" face forward against the inside face of the leg (R3, R33; section 2)
    for (const [s, x0] of [["L", f.ix0], ["R", f.ix1 - 2]] as const) {
      const st = stack ? stack.mid : side === "back" ? f.backTop : f.zt;
      linear(`${side}.stile.${s}`, `2x1 ${nm}Stile ${s} ${decimal(st - f.zb)}`, "tube 2x1 16ga", [x0, x0 + 2, y0, y0 + 1, f.zb, st], "z", AX.x, "Stile, front + back");
      // A stacked case is open above its mid rail: no front stile there; the back stile carries on from the rail to the top (Client A 7).
      if (stack && side === "back") {
        const o0 = stack.mid + 1;
        linear(`${side}.stile.${s}.open`, `2x1 ${nm}Stile ${s} (open bays) ${decimal(f.backTop - o0)}`, "tube 2x1 16ga", [x0, x0 + 2, y0, y0 + 1, o0, f.backTop], "z", AX.x, "Stile, back, above the mid rail (Client A 7)");
      }
    }
    if (stack) linear(`${side}.rail.mid`, `1x1 ${label} Mid Rail (top of door bay) ${decimal(span)}`, "tube 1x1 16ga", [f.ix0, f.ix1, y0, y0 + 1, stack.mid, stack.mid + 1], "x", AX.y, "Mid rail, front + back, the top of the door bay (Client A 7)");
  }

  // ---- side (end) rails between the legs, D - 6 long (R34): 2x1 flat at the top, 2x2 at the bottom
  const depth = (f.fy1 - 2) - (f.fy0 + 2);
  for (const [s, x0] of [["L", f.fx0], ["R", f.fx1 - 2]] as const) {
    linear(`side.rail.${s}.top`, `2x1 Side ${s} Top Rail ${decimal(depth)}`, "tube 2x1 16ga", [x0, x0 + 2, f.fy0 + 2, f.fy1 - 2, f.zt, f.fh], "y", AX.x, "Side top rail");
    linear(`side.rail.${s}.bottom`, `2x2 Side ${s} Bottom Rail ${decimal(depth)}`, "tube 2x2 16ga", [x0, x0 + 2, f.fy0 + 2, f.fy1 - 2, f.toe, f.zb], "y", AX.x, "Side bottom rail");
  }

  // ---- hanging (Dave 2026-12-10, in popups; case-goods-common, hanging): an upper's two 11 ga keyhole plates on the back of its
  // 2x2 hanging rail, 16 apart on studs and centred (an earlier console, the dart panel v2), and two 11 ga pads on the back legs' feet
  // keeping it plumb; it stands 1/8 off the wall. The window in the rail's back wall for the lag head is not modelled (a tube carries
  // only tapped holes so far), as on the wall panel.
  const hangXs = f.hang ? Array.from({ length: PLATES }, (_, k) => P.W / 2 + (k - (PLATES - 1) / 2) * studOc()) : [];
  if (f.hang) {
    const h11 = stock("sheet 11ga"), th = h11.kind === "sheet" ? h11.t : NaN;
    hangXs.forEach((x, k) => parts.push({
      id: id(), shape: "sheet", role: `hang.plate.${k + 1}`, assembly: "Mounting", name: `11ga Mounting Plate - keyhole 2x2 (x ${decimal(x)})`,
      laser: "Keyhole plate", stock: "sheet 11ga", process: "laser", ...steel, where: "Keyhole plate, back of the 2x2 hanging rail, on a stud (3/8 lag, installer)",
      w: PLATE, h: PLATE, r: 0, place: boxFrame([x - PLATE / 2, x + PLATE / 2, f.fy1, f.fy1 + th, f.fh - PLATE, f.fh], AX.x, AX.z), holes: [], notches: [], outline: KEYHOLE_PLATE,
    } satisfies SheetPart));
    for (const [s, x0] of [["L", f.fx0], ["R", f.fx1 - 2]] as const) parts.push({
      id: id(), shape: "sheet", role: `hang.pad.${s}`, assembly: "Mounting", name: `11ga Spacer Pad 2x2 - back leg ${s}`,
      laser: "Spacer pad", stock: "sheet 11ga", process: "laser", ...steel, where: "Spacer pad, back of the back leg's foot (keeps the case plumb)",
      w: PLATE, h: PLATE, r: 0, place: boxFrame([x0, x0 + PLATE, f.fy1, f.fy1 + th, 0, PLATE], AX.x, AX.z), holes: [], notches: [],
    } satisfies SheetPart);
  }

  // ---- top (R17; DECISIONS 2026-12-08): a solid slab of the panel wood, cut to size here, straight edges eased 1/8 (the standard),
  // or a butcher block bought premade and cut to size (R79a, a per-job option); grain along its length (R48), on the legs
  const top = stock(P.top_wood);
  const block = isButcherBlock(P.top_wood), ease = fraction(v("TOP_EDGE_EASE"));
  const tt = top.kind === "wood" ? top.t : NaN;
  const deep = P.gusset_rails === "sides";
  const topPart: PanelPart = {
    id: id(), shape: "panel", role: "top.slab", assembly: "Top",
    name: `${top.label} Top ${decimal(P.W)}x${decimal(P.D)}x${decimal(tt)}${P.top_stain ? ` (${P.top_stain} stain)` : ""}${P.holes_for_hutch ? " (2 x 3/8 tie-bolt holes front, 2 x 3/8 pin holes back)" : ""}`,
    stock: P.top_wood, finish: "stain per job", process: block ? "bought panel" : "wood shop", orderedBy: "Brandon",
    where: block ? "Top, bought butcher block cut to size, grain along the length (R17, R48, R79a)"
      : `Top, solid slab cut to size, straight edges eased ${ease}, grain along the length (R17, R48; Dave 2026-12-08)`,
    // The grain (local x) runs along the longer side: X on a wide top, Y on a top deeper than wide (DECISIONS 2026-12-08).
    ...(deep
      ? { w: P.D, h: P.W, place: boxFrame([0, P.W, 0, P.D, f.fh, f.fh + tt], AX.y, neg(AX.x)) }
      : { w: P.W, h: P.D, place: boxFrame([0, P.W, 0, P.D, f.fh, f.fh + tt], AX.x, AX.y) }),
    grain: "lengthwise", mirrored: false,
  };
  parts.push(topPart);

  // ---- top gussets (R17): the shop's 11 ga gusset, long edge welded to the inside face of each long top rail,
  // flush with the rail top, slot across its width so it runs across the top's grain. The long rails are the
  // front and back top rails, or the side top rails on a top deeper than wide (DECISIONS 2026-12-08).
  const G = OUTLINES.gusset;
  const g11 = stock("sheet 11ga");
  const t11 = g11.kind === "sheet" ? g11.t : NaN;
  const z0 = f.fh - t11, z1 = f.fh;
  const sets = deep
    ? [["left", "Left", (c: number): Box => [f.fx0 + 2, f.fx0 + 2 + G.h, c - G.w / 2, c + G.w / 2, z0, z1], neg(AX.y), neg(AX.x)],
      ["right", "Right", (c: number): Box => [f.fx1 - 2 - G.h, f.fx1 - 2, c - G.w / 2, c + G.w / 2, z0, z1], AX.y, AX.x]] as const
    : [["front", "Front", (c: number): Box => [c - G.w / 2, c + G.w / 2, f.faceY + 1, f.faceY + 1 + G.h, z0, z1], AX.x, neg(AX.y)],
      ["back", "Back", (c: number): Box => [c - G.w / 2, c + G.w / 2, f.backY - 1 - G.h, f.backY - 1, z0, z1], AX.x, AX.y]] as const;
  for (const [s, label, box, xDir, towardRail] of sets) {
    P.gusset_at.forEach((c, i) => {
      const g: SheetPart = {
        id: id(), shape: "sheet", role: `top.gusset.${s}.${i + 1}`, assembly: FRAME, name: `11ga Top Gusset 3.72x1 ${label}`,
        laser: "Top gusset rotated slot", stock: "sheet 11ga", process: "laser", ...steel,
        where: deep ? "Top gusset, side top rails (shop file, rotated slot)" : "Top gusset, front + back top rails (shop file, rotated slot)",
        // local y runs from the inner edge to the long edge on the rail
        w: G.w, h: G.h, r: 0, place: boxFrame(box(c), xDir, towardRail), holes: [], notches: [], outline: G,
      };
      parts.push(g);
    });
  }

  // ---- hardware
  const item = (role: string, stockId: string, qty: number, where: string): void => {
    const s = stock(stockId);
    if (s.kind !== "item") throw new Error(`${stockId} is not a bought item`);
    const it: ItemPart = { id: id(), shape: "item", role, assembly: "Hardware", name: s.label, stock: stockId, finish: "raw", process: "bought", orderedBy: s.orderedBy, where, qty };
    parts.push(it);
  };
  // On casters each leg's foot is closed by its mount plate, so no plug (as a hung case's end caps).
  if (!f.hang && !P.standing && !P.casters) item("leg-plugs", "leg plug 2x2", 4, "leg bottoms (R32)");
  if (P.casters) {
    // R56: locking casters on all four, plate mount, on 1/4 steel mount plates (R57). Each plate 3 x 3, centred under its leg and welded
    // on its foot, a plain square as Client B's island laser file; the caster under it, shown for fit as its envelope, to the floor.
    const pl = casterPlate(), pt = pl.t, ps = asSize(pt), cp = v("CASTER_PLATE"), ch = v("CASTER_H");
    const cs = stock("caster weibida 3");
    if (cs.kind !== "item") throw new Error("caster weibida 3 is not a bought item");
    for (const [k, x0, y0] of [["FL", f.fx0, f.fy0], ["FR", f.fx1 - 2, f.fy0], ["BL", f.fx0, f.fy1 - 2], ["BR", f.fx1 - 2, f.fy1 - 2]] as const) {
      const cx = x0 + 1, cy = y0 + 1;
      parts.push({
        id: id(), shape: "sheet", role: `caster.plate.${k}`, assembly: FRAME, name: `${ps} Caster Mount Plate ${decimal(cp)}x${decimal(cp)} ${k}`,
        laser: "Caster mount plate", stock: pl.id, process: "laser", ...steel,
        where: "Caster mount plate, welded on the leg's foot, centred (R56, R57; Client B island v5)",
        w: cp, h: cp, r: 0, place: boxFrame([cx - cp / 2, cx + cp / 2, cy - cp / 2, cy + cp / 2, f.lift - pt, f.lift], AX.x, AX.y), holes: [], notches: [],
      } satisfies SheetPart);
      parts.push({ id: id(), shape: "item", role: `caster.${k}`, assembly: "Hardware", name: cs.label, stock: cs.id, finish: "raw", process: "bought", orderedBy: cs.orderedBy, qty: 1,
        where: `Caster under the leg's ${ps} mount plate, locking (R56)`,
        bodies: [{ name: `WEIBIDA 3in Locking Plate Caster - ${k}`, what: "caster", box: [cx - cp / 2, cx + cp / 2, cy - cp / 2, cy + cp / 2, f.lift - pt - ch, f.lift - pt] }] });
    }
  }
  if (P.standing) {
    // Tie bolts up through the base's 1-1/2 top into the front plates, pins welded under the back plates (Client A 5, as his file).
    const bt = v("TOP_T");
    for (const [k, x0, y0] of [["FL", f.fx0, f.fy0], ["FR", f.fx1 - 2, f.fy0], ["BL", f.fx0, f.fy1 - 2], ["BR", f.fx1 - 2, f.fy1 - 2]] as const) {
      const cx = x0 + 1, cy = y0 + 1, front = k[0] === "F";
      const s = stock(front ? "bolt 5/16-18x1.75 + washer" : "pin 3/8x3/4");
      if (s.kind !== "item") throw new Error("not a bought item");
      const r = front ? 0.3125 / 2 : 0.375 / 2, round = (d: number, z0: number, z1: number): Box => [cx - d / 2, cx + d / 2, cy - d / 2, cy + d / 2, z0, z1]; // CAD: half a diameter
      parts.push({ id: id(), shape: "item", role: `stand.${front ? "bolt" : "pin"}.${k}`, assembly: "Hardware", name: s.label, stock: s.id, finish: "raw", process: "bought", orderedBy: s.orderedBy, qty: 1,
        where: front ? "Tie bolt, up through the base's top into the leg's tapped plate (Client A 5)" : "Locating pin, welded under the leg's plate, into a 3/8 hole in the base's top (Client A 5)",
        bodies: front ? [
          // Up through the base's top and on through the 1/8 plate's tapped hole it threads into, to the plate's top (his file: z -1-1/2 to 1/8).
          { name: `5/16-18 x 1.75 Hex Bolt (up through the base top) ${k}`, what: "bolt", box: [cx - r, cx + r, cy - r, cy + r, -bt, capT] },
          { name: `5/16 Flat Washer ${k}`, what: "bolt head", box: round(TIE.washer, -bt - TIE.washerT, -bt) }, // CAD: the washer's own size
          { name: `5/16 Hex Bolt Head ${k}`, what: "bolt head", box: round(TIE.head, -bt - TIE.washerT - TIE.headH, -bt - TIE.washerT) }, // CAD: the head's own size
        ] : [{ name: `3/8 Locating Pin x 0.75 (welded under ${k} plate)`, what: "pin", box: [cx - r, cx + r, cy - r, cy + r, -0.75, 0] }] });
    }
  }
  item("top-screws", "screw GRK 1-1/4 T15", v("GUSSET_SCREWS") * 2 * P.gusset_at.length, "top, up through the gussets (R17)");

  const legs = (at: string) => boxesAt(parts, new RegExp(`^frame\\.leg\\.${at}$`));
  /** Where these sit along the top (its middle, from the top's low end), while they are on it and on their rail (`on`). */
  const along = (mine: readonly Box[], way: 0 | 1, on: boolean): number[] => {
    const lo = 2 * way, from = boxOf(parts, "top.slab")![lo]!;
    return mine.map((b) => (on ? (b[lo]! + b[lo + 1]!) / 2 - from : 0)).sort((a, b) => a - b);
  };
  const under = { left: "side.rail.L.top", right: "side.rail.R.top", front: "face.rail.top", back: "back.rail.top" };
  /** The gussets where they stand, from the top's left end (or its front): each rail in its own words where a bar's front has its own (step 2.44i), or once one of them, its rail or the top has been moved by hand. */
  const gussetsApart = () => {
    const way = deep ? 1 : 0, group = (s: keyof typeof under) => new RegExp(`${ofRole(`top.gusset.${s}`).source}|${ofRole(under[s]).source}|^top\\.slab$`);
    const rows = sets.map(([s]) => {
      const mine = boxesAt(parts, ofRole(`top.gusset.${s}`)), on = together(parts, group(s), way) && inRow(mine, boxesAt(parts, ofRole(under[s])), way) && inRow(mine, boxesAt(parts, /^top\.slab$/), way);
      return [s, listed(along(mine, way, on)), mine.length] as const;
    }).filter(([, , count]) => count);
    const same = rows.length > 1 && rows[0]![1] === rows[1]![1], from = rows.every(([, at]) => at === DRAWN) ? "" : `, from the top's ${deep ? "front edge" : "left end"}`;
    if ((same || !ownFront) && sets.every(([s]) => together(parts, group(s)))) return undefined;
    if (ownFront && !same) return `${rows.map(([s, at, count], k) => `${at === DRAWN ? (k ? "those" : "gussets") : `${count}${k ? "" : ` gusset${count === 1 ? "" : "s"}`}`} on the ${s} rail ${at}`).join(" and ")}${from}`;
    return `gussets ${same ? `${rows[0]![1]} on the ${rows.map(([s]) => s).join(" and ")} rails` : rows.map(([s, at]) => `${at} on the ${s} rail`).join(" and ")}${from}`;
  };
  const notes: Note[] = [
    () => {
      const size = (role: RegExp) => outside(parts, role).map((x) => told([x])), [w, d, h] = size(parts.some((p) => /^(wall|hutch)\./.test(p.role)) ? CASE_ONLY : /./), floor = floorOf(parts);
      const low = faceRails(parts, "bottom"), high = faceRails(parts, "top"), [from, to, tall] = [alike(low.map((b) => b[5] - floor)), alike(high.map((b) => b[4] - floor)), told([roomBetween(low, high, 2, boxesAt(parts, FACE))])]; // CAD: a box's ends, by index
      return `Case ${w} W x ${d} D x ${h} H; frame ${size(LEGS).join(" x ")}; inside between the legs ${by([told([roomBetween(legs(".L"), legs(".R"), 0)]), told([roomBetween(legs("F."), legs("B."), 1)])])}; `
        + `opening ${[from, to, tall].includes(DRAWN) ? DRAWN : `${tall} tall (${from} to ${to} off the floor)`}.`;
    },
    () => `Top: ${top.label} ${dimensionSize(tt)}, ${dimensionSize(P.W)} x ${dimensionSize(P.D)}, ${overhang(P, parts, (x) => `${dimensionSize(x)}"`).replace(/^\S+ overhang$/, "$& all round")}, ${block ? "" : `straight edges eased ${ease}, `}grain along the ${deep ? "depth (the longer side)" : "length"}${P.top_stain ? `, ${P.top_stain} stain` : ""}; `
      + `${gussetsApart() ?? `${P.gusset_at.length} gussets on each ${deep ? "side top rail" : "long rail"} at ${P.gusset_at.map(dimensionSize).join(", ")}${P.gusset_stated ? "" : " (spaced evenly, half a pitch at each end)"}`}.`,
  ];
  if (P.holes_for_hutch) {
    // The hutch's leg centres are 2 in from its top's edges (1 over, a 2x2 leg); it sits centred and flush at the back (Client A 5).
    const h = P.holes_for_hutch, edge = v("TOP_OVERHANG") + v("LEG") / 2, hx0 = (P.W - h.W) / 2;
    notes.push(`Top drilled for the hutch standing on it (${dimensionSize(h.W)} x ${dimensionSize(h.D)}, centred, flush at the back): 3/8 holes at x ${dimensionSize(hx0 + edge)} and ${dimensionSize(hx0 + h.W - edge)}, `
      + `${dimensionSize(P.D - h.D + edge)} in from the front for the tie bolts and ${dimensionSize(edge)} in from the back for the pins (Client A 5).`);
  }
  const feet = () => { const floor = floorOf(parts); return [...boxesAt(parts, LEGS), ...boxesAt(parts, /^(face|back|side)\.rail\.(.*\.)?bottom(\.|$)/)].map((b) => b[4] - floor); }; // CAD: a box's ends, by index
  if (P.casters) notes.push(() => `On 4 locking casters (R56: the WBD WEIBIDA 3" plate swivel caster for islands and heavy pieces), each under a ${asSize(v("CASTER_PLATE_T"))} x ${dimensionSize(v("CASTER_PLATE"))} x ${dimensionSize(v("CASTER_PLATE"))} mount plate `
    + `welded on a leg's foot; no toe: the legs and bottom rails start ${told(feet(), (s) => `${s} up`)}, on the plates (Client B kitchen 9, Dave 2026-12-10).`);
  if (P.standing) notes.push(`Stands on a base: each leg on a 1/8 plate, the front two tapped 5/16-18 for tie bolts up through the base's top, a 3/8 x 3/4 pin welded under each back plate into the top (Client A 5).`);
  if (f.hang) notes.push(() => {
    const plates = boxesAt(parts, ofRole("hang.plate")), top = boxesAt(parts, /^top\.slab$/), rail = boxesAt(parts, /^(back\.rail\.top|frame\.leg\.B[LR])$/);
    const at = along(plates, 0, inPlace([...plates, ...top], 0, rail) && plates.every((m) => [rail, top].every((bs) => bs.some((b) => m[1] > b[0] && m[0] < b[1]))));
    const pads = boxesAt(parts, /^hang\./), back = legs("B."), off = inPlace(pads, 1, back) ? pads.map((b) => b[3] - Math.max(...back.map((l) => l[3]))) : [0]; // CAD: a box's ends, by index
    return `Hangs on ${PLATES} keyhole plates ${told(at.slice(1).map((x, i) => x - at[i]!), (s) => `${s}" apart`)} on its 2x2 back top rail (${listed(at).replace("at", "at x").replace(", ", " and ")}), 3/8 lags in studs by the installer; `
      + `2 pads on the back legs' feet; it stands ${said(off, (s) => `${s} off the wall`, DRAWN, fraction)} (Dave 2026-12-10).`;
  });
  return { parts, lines: notes, frame: f };
}

// =====================================================================================
// Chunk 5b: bays, doors and side panels (case-goods-common sections 2, 4 and 5).
// =====================================================================================

/** "wood" is the design's panel wood (3/4 boards, R48a); "mesh" is #9 expanded steel (R12, R43, R72). */
export type Fill = "wood" | "mesh";
/** One mitred angle box inside a door's tube frame, bottom to top; h is its outside height (Client D's doors: walnut 4.75 under mesh 4.5). */
export interface DoorBox { fill: DoorFill; h: number }
/**
 * pair: two doors hinged on the outer stiles (R58); hinge is then the left door's. true: meeting on a 1x1 centre tube (Client B
 * base, Dave 2026-12-10, the default way). "flange": meeting 1/8 apart with no centre member, a 1/8 x 1 flange on the left door's back
 * lapping behind the right door, both magnets on one shared tab under the rail (Client A's tower; DECISIONS 2026-12-10 Client A 8, 2026-12-11).
 */
export interface DoorSpec { hinge: "L" | "R"; boxes: DoorBox[]; handle: "stainless" | "none"; pair?: true | "flange" }
/** A stack of drawers in one bay (case-goods-common section 3): face heights top to bottom, each the row's opening + 1/4 top and bottom. */
/** "fill": the faces' panels, the panel wood's boards or a 16 ga HRPO sheet (case-goods-common, drawer face); never mesh (R12). */
export interface DrawerSpec { faces: number[]; handle: "stainless" | "none"; fill: "wood" | "hrpo" }
/** A bay: its clear opening between stiles, and a door over it, a stack of drawers, or nothing (open). */
export interface BaySpec { w: number; door?: DoorSpec; drawers?: DrawerSpec; cord_hole: boolean; shelves: number[]; sink?: SinkSpec }
/**
 * The client's undermount sink under the top (Client E vanity wall v2), all from the client's sheets: w, d, h its outside size;
 * cutout the top's cut-out [w, d]; y its centre line back from the top's front edge; faucet the holes behind it, named on the
 * top (where they sit is not drawn); about what the sheet says of it ("front overflow, no faucet hole"). Centred across its bay;
 * its rim against the underside of the top.
 */
export interface SinkSpec { w: number; d: number; h: number; cutout: [number, number]; y: number; faucet?: { holes: number; d: number; spread: number }; about?: string }
/**
 * The case. `shelves` are the shelf heights (each shelf's top above the floor, Dave 2026-12-08) of a case open through
 * (no dividers): one long panel each across all the bays (R42). With dividers each bay carries its own.
 */
/**
 * What fills the side frames (R43: "Side panels are wood, mesh, or HRPO held by a single angle frame", all sized angle OD - 5/8,
 * HRPO Brandon 2026-12-01): the panel wood's boards, #9 mesh, or a 16 ga HRPO sheet on two straps (bars.md, Client C v3: "16 ga
 * HRPO sides with straps").
 */
export type SideFill = Fill | "hrpo";
/**
 * What a door's angle box holds: a side fill, or glass (R61: "3/16" regular plate glass with polished edges and softened
 * corners, held in with double-sided glass tape and a bead of glue"; DECISIONS 2026-12-08, PLAN Q6: sized like panels, angle
 * OD - 5/8, other glass a per-job choice, which waits on docs/phase5/cabinet-differences.md question 10). Taped and glued, so no
 * straps. Doors only: glass sides and drawer faces are not decided.
 */
export type DoorFill = SideFill | "glass" | "mirror";
/**
 * An open hutch on the case's top (Client E coffee bar v1): R42a's 1x1 post frame, its back posts flush with the back of the top.
 * d: the post frame's depth, front of the front posts to the back; h: the top of the hutch top above the floor; shelves: each
 * shelf's top above the floor (the case's own convention, Dave 2026-12-08), each on a ring of rails, with one more under the top.
 */
/** A row of drawers across the top of the case, over its bays (Client A 3): its face height and how many drawers, equal, between 2x1 stiles. */
export interface DrawerRowSpec { face: number; drawers: number; handle: "stainless" | "none"; fill: "wood" | "hrpo" }
/** Where the bays' openings stop: under the drawer row's 2x1 rail, or the top rail when there is no row. */
/** A stacked case (Client A 7): the door bay below a 1x1 mid rail whose underside is at mid; open above it, with its own shelves. */
export interface StackSpec { mid: number; shelves: number[] }
export const bayTopOf = (f: Frame, row?: DrawerRowSpec, stack?: StackSpec): number => stack ? stack.mid : row ? f.zt - (row.face - 2 * v("DOOR_OVERLAP")) - cutSize("DRAWER_ROW_RAIL_H") : f.zt;
export interface HutchSpec { d: number; h: number; shelves: number[] }
/**
 * Cord holes and cable slots by position (DECISIONS 2026-12-10, Client A 15: "A per-job list of cord holes and slots by position"),
 * each in case coordinates: x from the case's left edge (the world x the parts use), z above the floor. A cord hole's diameter d
 * is 2 unless given (R62). A slot is a rounded rectangle centred at x, z, w wide and h tall, its corners of radius r (1/2 unless
 * given, as Client A's tower backer), about a few words for the shop ("behind the receiver"). Both are cut in the backer.
 */
export interface CordHoleSpec { x: number; z: number; d: number }
export interface SlotSpec { x: number; z: number; w: number; h: number; r: number; about?: string }
/**
 * Lights (design-standards R63, Dave 2026-11-20; DECISIONS 2026-12-10, Client A 11; Dave 2026-12-11 in popups): the runs to build,
 * "all" (under the front of every shelf and under the top, as Client A's hutch) or those named ("top" and shelf heights); the
 * driver's and the switch's places, given per job (no default); and the 1/2 grommeted holes the job's wire route needs, each in
 * the steel part (by role) it crosses, at a point on that part.
 */
export interface LightsSpec { runs: "all" | ("top" | number)[]; driver: Vec3; switch: Vec3; grommets: { part: string; at: Vec3; leg?: string }[] }
export const LIGHTS_PARAMS = ["runs", "driver", "switch", "grommets"] as const;
/**
 * dividers: the bay stiles with a 16 ga divider behind them (R57), numbered as the parts name them ("2x1 Stile 2" between bays 1 and 2, Dave 2026-12-11); every one for "dividers": true,
 * none for false (the inside open through), or those listed (Dave, 2026-12-10, DECISIONS "Client A 4").
 */
/**
 * back: "closed", a 16 ga backer on the outside of the back frame (R57); "open"; or "framed", where the back is seen (an island;
 * DECISIONS 2026-12-10, Client B kitchen 8): an angle frame in each back opening, filled as the side panels are.
 */
export interface CaseParams { carcass: Record<string, unknown>; bays: BaySpec[]; side_panels: SideFill; back: "closed" | "open" | "framed"; dividers: number[]; shelves: number[]; floor: "steel" | "plank"; shelf: "steel" | "wood"; hutch?: HutchSpec; wall_unit?: WallUnitSpec; side_split: boolean; kitchen?: "base" | "upper"; drawer_row?: DrawerRowSpec; stack?: StackSpec; cord_holes?: CordHoleSpec[]; slots?: SlotSpec[]; lights?: LightsSpec }

export const CASE_PARAMS = [...PARAMS, "bays", "side_panels", "back", "dividers", "floor", "shelf", "shelves", "hutch", "wall_unit", "side_split", "drawer_row", "stack", "cord_holes", "slots", "lights"] as const;
/** What the case does not build yet, each with the plain words it is refused in (nothing now: shelves came with their ledgers on 10 Dec). */
export const NOT_YET: Readonly<Record<string, string>> = {};
const FILLS: Fill[] = ["wood", "mesh"];
export const SIDE_FILLS: readonly SideFill[] = ["wood", "mesh", "hrpo"];
/** A case door's fills; a mirror goes only in the wall unit's doors (Client E vanity wall v2), not decided for a case. */
export const DOOR_FILLS: readonly DoorFill[] = [...SIDE_FILLS, "glass"];
/** The shop's body name for a panel board of each wood ("Walnut Plank 3/4"). */
const PLANK: Readonly<Record<string, string>> = {
  "walnut 3/4": "Walnut", "ebony oak 3/4": "Ebony Oak", "jacobean oak 3/4": "Jacobean Oak", "white oak 3/4": "White Oak", "red oak 3/4": "Red Oak", "maple 3/4": "Maple",
};
/** The shop's short body name for a top wood, on the hutch's shelves and top (Client E coffee bar v1: "Walnut Shelf 43x5x1.5"). */
const WOOD_SHORT: Readonly<Record<string, string>> = {
  "walnut butcher block 1.5": "Walnut", "walnut slab 1.5": "Walnut", "ebony oak butcher block 1.5": "Ebony Oak", "jacobean oak butcher block 1.5": "Jacobean Oak",
  "white oak butcher block 1.5": "White Oak", "red oak butcher block 1.5": "Red Oak", "maple butcher block 1.5": "Maple",
};

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
/** "1", "1 and 2", "1, 2 and 3". */
const andList = (xs: string[]) => xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
/** The compartments left to right, each the bays (by index from 0) between one divider and the next (R42, R57). */
export function segmentsOf(P: Pick<CaseParams, "bays" | "dividers">): number[][] {
  const out: number[][] = [[]];
  P.bays.forEach((_, i) => { out[out.length - 1]!.push(i); if (i < P.bays.length - 1 && P.dividers.includes(i + 2)) out.push([]); });
  return out;
}
/** A compartment's shelf heights: the case's when the inside is open through, else its bays' (the same in each, readCase). */
export const segmentShelves = (P: Pick<CaseParams, "bays" | "dividers" | "shelves">, seg: number[]): number[] => P.dividers.length ? P.bays[seg[0]!]!.shelves : P.shelves;
/** A compartment in words: "bay 3", "bays 1 and 2". */
export const segmentWords = (seg: number[]): string => `bay${seg.length === 1 ? "" : "s"} ${andList(seg.map((i) => String(i + 1)))}`;

/** The case alone, without what stands on it or behind it. */
export const CASE_ONLY = /^(?!wall\.|hutch\.|drawn\.)/;
const LEGS = /^frame\.leg\.[FB][LR]$/;
const WALL_POSTS = /^wall\.post\./;
/** The parts whose role is this one, or goes on from it with a dot ("door.L.tube"). */
const ofRole = (role: string) => new RegExp(`^${role.replaceAll(".", "\\.")}(\\.|$)`);
/** The front frame, which the doors lie over. */
const FACE = /^(face\.|frame\.leg\.F[LR]$)/;
/** The rails of the front frame with this name, whole or in pieces. */
const faceRails = (parts: readonly Part[], name: string) => boxesAt(parts, ofRole(`face.rail.${name}`));
/** Where a rail stands above the floor: "at 27 to 29". */
const railAt = (parts: readonly Part[], role: RegExp): string => {
  const floor = floorOf(parts), rails = boxesAt(parts, role), [from, to] = [4, 5].map((k) => alike(rails.map((b) => b[k]! - floor))); // CAD: a box's ends, by index
  return from === DRAWN || to === DRAWN || !inPlace(rails, 2, boxesAt(parts, LEGS)) ? DRAWN : `at ${from} to ${to}`;
};
/** Places in a row: "at 14, 24". */
const listed = (places: readonly number[]): string => { const at = places.map((x) => told([x])); return !at.length || at.includes(DRAWN) ? DRAWN : `at ${at.join(", ")}`; };

// ---- how the notes measure the finished case: the customer's (console.ts, bar.ts, steps 2.44e and 2.44g) and the shop's below (step 2.44h)

/**
 * Each bay at its narrowest, front to back: between everything that stands at its two sides, and with `lined` the liners and
 * surrounds of what the bays hold too. An end bay on the room floor has no end stile at the front (case.bar@1): the one at the
 * back stands behind what the bay holds.
 */
export function bayOpenings(P: Pick<CaseParams, "bays" | "dividers">, parts: readonly Part[], lined = false): Room[] {
  const n = P.bays.length, at = (k: number) => {
    const side = k ? (k < n ? k + 1 : "R") : "L";
    return boxesAt(parts, new RegExp(`^((face\\.stile|${boxOf(parts, `face.stile.${side}`) ? "back\\.stile|" : ""}depth\\.rail|side\\.rail|sidepanel)\\.${side}|frame\\.leg\\.[FB]${side}|divider\\.${P.dividers.indexOf(k + 1) + 1}`
      + `${lined ? `|appliance\\.(${k}\\.(liner|surround)\\.R|${k + 1}\\.(liner|surround)\\.L)` : ""})(\\.|$)`));
  };
  return rooms(Array.from({ length: n + 1 }, (_, k) => at(k)), 0);
}

/** How far the top stands past the legs. One size reads 1" overhang; else each side is told. A side it is flush with by choice (at the ends, or at the wall) is told only when the sides differ. */
export function overhang(C: CarcassParams, parts: readonly Part[], size?: (x: number) => string): string {
  const f = frameOf(C), top = boxOf(parts, "top.slab")!, [x0, x1, y0, y1] = top, at = (which: string) => boxesAt(parts, new RegExp(`^frame\\.leg\\.${which}$`));
  const stands = ([[".L", ".R"], ["F.", "B."]] as const).map(([low, high], way) => roomBetween(at(low), at(high), way as 0 | 1) > 0 && inPlace([top], way as 0 | 1, boxesAt(parts, LEGS)));
  const legs = (which: string, way: 0 | 1, past: (leg: Box) => number) => at(which).map((b) => (stands[way] ? past(b) : -1));
  const sides: [string, number, number[]][] = [
    ["left", f.fx0, legs(".L", 0, (b) => b[0] - x0)], ["right", C.W - f.fx1, legs(".R", 0, (b) => x1 - b[1])],
    ["front", f.fy0, legs("F.", 1, (b) => b[2] - y0)], ["back", C.D - f.fy1, legs("B.", 1, (b) => y1 - b[3])], // CAD: a box's ends, by index
  ];
  const sidesTold = sides.map(([side, , past]) => (past.every((x) => Math.abs(x) < EPS) ? `flush ${side}` : said(past, (s) => `${s} ${side}`, DRAWN, size)));
  if (sidesTold.includes(DRAWN)) return `overhang ${DRAWN}`;
  const sizes = new Set(sides.flatMap(([, set, past]) => (set ? [said(past, undefined, DRAWN, size)] : [])));
  return sizes.size === 1 && !sizes.has(DRAWN) && sides.every(([side, set], k) => set || sidesTold[k] === `flush ${side}`) ? `${[...sizes][0]} overhang` : `overhang ${sidesTold.join(", ")}`;
}

/** A shelf as it stands: its compartment, its height as set (by which a light names it), its top above the floor, the bays it reaches into, and whether it is still in the case and in its place there. */
export interface ShelfAt { seg: number; set: number; top: number; over: number[]; kept: boolean }

/** The case's shelves, compartment by compartment, and a stacked case's open ones above its mid rail. One under a stacked case's mid rail, or over it, is out of its place on the other side. */
export function shelvesAt(P: CaseParams, parts: readonly Part[]): { inside: ShelfAt[]; above: ShelfAt[] } {
  const bays = bayOpenings(P, parts), legs = boxesAt(parts, LEGS), under = boxOf(parts, "top.slab")![4], floor = floorOf(parts); // CAD: a box's ends, by index
  const foot = floorOf(parts.filter((p) => p.role.startsWith("frame.leg."))); // a shelf let down under the feet is no longer in the case
  const mids = P.stack ? boxesAt(parts, /^(face|back)\.rail\.mid$/).map((b) => b[4]) : [under]; // CAD: a box's ends, by index
  const at = (key: string, seg: number, set: number, lo: number, hi: number): ShelfAt => {
    const box = boxOf(parts, `shelf.${key}`)!, [x0, x1, , , , top] = box, over = bays.flatMap((b, i) => (x0 < b.x1 && x1 > b.x0 ? [i] : []));
    return { seg, set, top: top - floor, over, kept: over.length > 0 && top > lo && top <= hi && inPlace([box], 2, legs) };
  };
  return { inside: segmentsOf(P).flatMap((seg, k) => segmentShelves(P, seg).map((h, j) => at(`${k + 1}.${j + 1}`, k, h, foot, Math.min(...mids)))), above: (P.stack?.shelves ?? []).map((h, j) => at(`open.${j + 1}`, -1, h, Math.max(...mids), under)) };
}

/** Tops of shelves, lowest first: none once one of them has left the case or its place in it. */
export const topsOf = (list: readonly ShelfAt[]): number[] => (list.every((s) => s.kept) ? list.map((s) => s.top).sort((a, b) => a - b) : []);

/** Where a reader finds the shelves behind the fronts, left to right: a bay, or the bays a shelf reaches into, once, and the tops of the shelves there. */
export function shelfList(P: CaseParams, inside: readonly ShelfAt[]): { where: string; tops: number[] }[] {
  const segs = segmentsOf(P), found = inside.map((s) => ({ s, bays: s.kept ? s.over : segs[s.seg]! })).sort((a, b) => a.bays[0]! - b.bays[0]!);
  const words = (bays: number[]) => (!P.dividers.length && bays.length === P.bays.length ? ACROSS : segmentWords(bays));
  return [...new Set(found.map((f) => words(f.bays)))].map((where) => ({ where, tops: topsOf(found.filter((f) => words(f.bays) === where).map((f) => f.s)) }));
}
/** Where a shelf stands that runs through every bay. */
export const ACROSS = "across the case";

export function readCase(p: Record<string, unknown>): CaseParams {
  if (p.drawers !== undefined) throw new Refusal(`Drawers go in a bay: give the bay "drawers": { "faces": [...] }, its face heights top to bottom.`);
  for (const k of Object.keys(p)) if (!(CASE_PARAMS as readonly string[]).includes(k)) throw new Refusal(`The case has no setting called "${k}".`);
  const carcassIn: Record<string, unknown> = {};
  for (const k of PARAMS) if (p[k] !== undefined) carcassIn[k] = p[k];
  const C = readCarcass(carcassIn);
  const f = frameOf(C);
  const span = f.ix1 - f.ix0, SW = cutSize("STILE_W"), OV = v("DOOR_OVERLAP");
  const sides = p.side_panels ?? DEFAULTS.side_panels;
  if (typeof sides !== "string" || !SIDE_FILLS.includes(sides as SideFill)) throw new Refusal(`Pick the side panels: wood, mesh or hrpo.`);
  const open = f.zt - f.zb;
  // R36, R16 (QA 2026-12-09, M16): a wood or HRPO side panel's straps run its angle frame (the depth less 6) less 3/8, cut from the strap blank.
  const sideStrap = (f.fy1 - 2) - (f.fy0 + 2) - v("STRAP_UNDER");
  if (sides !== "mesh" && sideStrap > v("STRAP_BLANK") + 1e-9) {
    throw new Refusal(`With ${sides === "wood" ? "wood" : "HRPO"} side panels the case is at most ${asSize(maxDStrappedSides())}" deep: each side panel's straps run the depth less ${fraction(C.D - sideStrap)}" `
      + `and are cut from the ${fraction(v("STRAP_BLANK"))}" strap blank (R36, R16). Make it shallower, or pick mesh sides.`);
  }
  if (sides !== "mesh" && open - v("PANEL_UNDER") < 2 * v("STRAP_W")) {
    throw new Refusal(`The sides are too low for a${sides === "wood" ? " wood" : "n HRPO"} panel: ${fraction(open)}" between the side rails leaves a ${fraction(open - v("PANEL_UNDER"))}" panel, too short for its top and bottom straps (R36). Make the case at least ${fraction(ceil16(2 * v("STRAP_W") + v("PANEL_UNDER") + minH() - 1))}" tall.`);
  }
  // Split sides (tall dressers, dressers-and-nightstands.md; earlier and showroom tall dresser prints): a 2x2 mid rail centred in
  // the side opening and a panel above and below it. Off unless asked (Dave's pick 5, provisional, 9 Dec night; prep question 11a).
  const split = p.side_split ?? false;
  if (typeof split !== "boolean") throw new Refusal(`"side_split" is true or false: true splits each side at a 2x2 mid rail into two stacked panels (tall dressers).`);
  const half = (open - (split ? cutSize("SIDE_MID_RAIL") : 0)) / 2;
  if (split && half - v("PANEL_UNDER") < 2 * v("STRAP_W")) {
    throw new Refusal(`The sides are too low to split: ${fraction(open)}" between the side rails, less the ${fraction(v("SIDE_MID_RAIL"))}" mid rail, leaves two ${fraction(half)}" openings, each too short for a panel and its top and bottom straps (R36). Leave "side_split" out.`);
  }
  // A drawer row across the top (Client A 3): every bay below it stops under its 2x1 rail, so the bays are read against that opening.
  const row = p.drawer_row === undefined ? undefined : readDrawerRow(p.drawer_row, f);
  // A stacked case (Client A 7): the bays below its mid rail, read against that opening; open above.
  const stack = p.stack === undefined ? undefined : readStack(p.stack, f);
  if (stack && row) throw new Refusal(`A stacked case with a drawer row is not decided. Ask Dave.`);
  // A framed back (DECISIONS 2026-12-10, Client B kitchen 8) where the back is seen: only on a case whose back frame is one row of openings,
  // bottom rail to top rail, standing in the room. A case that hangs has its back to the wall (the R57 backer), and a back frame split by
  // a drawer row's or a stacked case's mid rail is not decided.
  if (p.back === "framed") {
    if (C.hang || C.kitchen === "upper") throw new Refusal(`A framed back is for a back that is seen (an island, Client B kitchen 8); a case that hangs has its back to the wall and takes the R57 backer: "back": "closed".`);
    if (row) throw new Refusal(`A framed back on a case with a drawer row is not decided: the drawer row's back rail splits the back openings. Ask Dave.`);
    if (stack) throw new Refusal(`A framed back on a stacked case is not decided: its back mid rail splits the back openings. Ask Dave.`);
    if (p.wall_unit !== undefined) throw new Refusal(`A framed back with a wall unit behind the case is not decided: the back is not seen. Ask Dave.`);
  }
  const fb: Frame = row || stack ? { ...f, zt: bayTopOf(f, row, stack) } : f, bayOpen = fb.zt - fb.zb;
  // Bays: the clear opening of each, left to right, between 2x1 stiles (R33). No layout is assumed (R40's 22" centre is only a default for a client who gives none).
  const bays = p.bays;
  if (bays === undefined) {
    throw new Refusal(`Say how wide each bay is: "bays" lists each bay's clear opening, left to right, between ${asSize(v("STILE_W"))}" stiles; bays and stiles together fill the ${fraction(span)}" between the legs.`);
  }
  if (!Array.isArray(bays) || bays.length === 0 || !bays.every(isObj)) throw new Refusal(`"bays" must be a list of bays, for example [{ "w": 12.5 }, ...].`);
  const out: BaySpec[] = [];
  bays.forEach((b, i) => {
    const r = b as Record<string, unknown>;
    for (const k of Object.keys(r)) if (!["w", "door", "drawers", "cord_hole", "shelves", "sink"].includes(k)) throw new Refusal(`Bay ${i + 1} has no setting called "${k}".`);
    if (typeof r.w !== "number" || !Number.isFinite(r.w) || r.w <= 0) throw new Refusal(`Bay ${i + 1} needs "w", its clear opening in inches.`);
    if (r.cord_hole !== undefined && typeof r.cord_hole !== "boolean") throw new Refusal(`Bay ${i + 1}: "cord_hole" is true or false (a ${asSize(v("CORD_HOLE_D"))}" hole in the backer, R62).`);
    const bay: BaySpec = { w: r.w, cord_hole: r.cord_hole === true, shelves: r.shelves === undefined ? [] : readShelves(r.shelves, `Bay ${i + 1}`, fb) };
    if (r.door !== undefined && r.drawers !== undefined) throw new Refusal(`Bay ${i + 1} has a door and drawers: a bay takes a door or drawers, not both.`);
    if (r.door !== undefined) bay.door = readDoor(r.door, i + 1, r.w, bayOpen);
    if (r.drawers !== undefined) bay.drawers = readDrawers(r.drawers, i + 1, r.w, bayOpen);
    if (r.sink !== undefined) {
      if (row) throw new Refusal(`Bay ${i + 1} has a sink, but the case has a drawer row across its top: a sink under the drawers is not decided. Ask Dave.`);
      if (bay.drawers) throw new Refusal(`Bay ${i + 1} has drawers: a sink goes in a door or open bay.`);
      bay.sink = readSink(r.sink, i + 1, r.w, f);
    }
    out.push(bay);
  });
  const total = out.reduce((n, b) => n + b.w, 0) + SW * (out.length + 1);
  if (Math.abs(total - span) > 1e-6) {
    throw new Refusal(`The bays (${out.map((b) => fraction(b.w)).join(" + ")}) and ${out.length + 1} stiles of ${asSize(v("STILE_W"))}" add up to ${fraction(total)}", but the case has ${fraction(span)}" between the legs: make the bays add up to ${fraction(span - SW * (out.length + 1))}".`);
  }
  // Two things the shop's own numbers must agree on before a door or a drawer front can be built by them.
  if ((row || out.some((b) => b.door || b.drawers)) && Math.abs(v("FACE_RECESS") - 1) > EPS) { // CAD: the 1x1 tube and angle the fronts are made of
    throw new Refusal(`The shop's rules put the face frame ${asSize(v("FACE_RECESS"))}" behind the legs (FACE_RECESS), and doors and drawer fronts are 1" thick: none can lie on the face frame and be flush with the legs (R8).`);
  }
  if ((out[0]!.door || out.at(-1)!.door) && Math.abs(SW - OV - v("DOOR_REVEAL")) > EPS) {
    throw new Refusal(`The shop's rules do not agree on a door beside a leg: a ${asSize(SW)}" stile less a ${asSize(OV)}" overlap leaves ${asSize(SW - OV)}", and the reveal is ${asSize(v("DOOR_REVEAL"))}" (STILE_W, DOOR_OVERLAP, DOOR_REVEAL).`);
  }
  // The interior (chunk 5d): the floor is 16 ga steel (R57); the back and the dividers are asked per job (R42, R57).
  // A 3/4 plank floor and wood shelves are the client's choice (R42, R57; Client A 9 and 12): the panel wood, on angle ledgers.
  if (p.floor !== undefined && p.floor !== "steel" && p.floor !== "plank") throw new Refusal(`"floor" is "steel" (16 ga, R57) or "plank" (3/4 of the panel wood, the client's choice, R42).`);
  if (p.shelf !== undefined && p.shelf !== "steel" && p.shelf !== "wood") throw new Refusal(`"shelf" is "steel" (16 ga, R42) or "wood" (3/4 of the panel wood, a per-job choice, R42).`);
  if (p.back !== "closed" && p.back !== "open" && p.back !== "framed") {
    throw new Refusal(`Say whether the back is closed (a 16 ga backer on the outside of the back frame, R57), open, or framed (where the back is seen, an island: a panel framed like the sides in each back opening, Client B kitchen 8): "back": "closed", "open" or "framed".`);
  }
  // Dividers stile by stile (Dave, 2026-12-10, DECISIONS "Client A 4": "A per-stile divider choice, 'every stile' the default"):
  // true is every bay stile, false none (open through), or a list of the stiles that take one, numbered as the parts name them
  // (Dave, 2026-12-11: "Like the parts"): "2x1 Stile 2" stands between bays 1 and 2, the last bay stile is the number of bays.
  let stiles: number[] = [];
  const nb = out.length;
  if (out.length === 1) {
    if (p.dividers === true || Array.isArray(p.dividers)) throw new Refusal(`One bay has no dividers: leave "dividers" out, or give more than one bay.`);
    if (p.dividers !== undefined && p.dividers !== false) throw new Refusal(`"dividers" is true or false.`);
  } else if (Array.isArray(p.dividers)) {
    if (!p.dividers.length) throw new Refusal(`"dividers" is an empty list: give the stiles that take a divider, or false for none (the inside open through).`);
    for (const s of p.dividers) {
      if (typeof s !== "number" || !Number.isInteger(s) || s < 2 || s > nb) {
        const range = nb === 2 ? "stile 2 stands" : nb === 3 ? "stiles 2 and 3 stand" : `stiles 2 to ${nb} stand`;
        throw new Refusal(`"dividers" lists the stiles that take a divider, named as on the parts: ${range} between bays (stile 2 between bays 1 and 2${nb > 2 ? `, stile ${nb} between bays ${nb - 1} and ${nb}` : ""}): ${JSON.stringify(s)} is not one.`);
      }
    }
    const list = p.dividers as number[];
    const twice = list.find((s, k) => list.indexOf(s) !== k);
    if (twice !== undefined) throw new Refusal(`"dividers" lists stile ${twice} twice: give each stile once.`);
    stiles = [...list].sort((a, b) => a - b);
  } else {
    if (typeof p.dividers !== "boolean") {
      throw new Refusal(`Say whether the bays have dividers (16 ga, behind each bay stile, R57) or the inside is open all the way through: "dividers": true or false, or the stiles that take one as a list, named as on the parts (stile 2 stands between bays 1 and 2), for example [3, 4].`);
    }
    stiles = p.dividers ? out.slice(1).map((_, k) => k + 2) : [];
  }
  const dividers = stiles.length > 0;
  const segments = segmentsOf({ bays: out, dividers: stiles });
  // "Bays 1 and 2 share one compartment (no divider at stile 2)": the stiles inside it are those after each of its bays but the last.
  const shareWords = (seg: number[]) => {
    const o = seg.slice(0, -1).map((i) => String(i + 2));
    return `B${segmentWords(seg).slice(1)} share one compartment (no divider at stile${o.length === 1 ? "" : "s"} ${andList(o)})`;
  };
  // Drawers (case-goods-common section 3; R42, R53): the box and its slide inside the carcass, no floor under them.
  if (out.some((b) => b.drawers) || row) {
    const room = f.backY - (f.faceY + 1);
    if (boxDepth(f) === undefined) {
      const min = ceil16(C.D - room + Math.min(...BOX_DEPTHS));
      throw new Refusal(`Drawers need a case at least ${fraction(min)}" deep: a ${fraction(C.D)}" case leaves ${fraction(room)}" behind the face frame, and the shortest drawer box is ${Math.min(...BOX_DEPTHS)}", its slide about ${asSize(v("SLIDE_OVER_BOX"))} longer (R53).`);
    }
    // R16 (QA 2026-12-09, M15): each slide plate is saw cut from the Blum mount blank of its slide, so it can be no longer than
    // that blank. Past it (a 21 slide's 26 blank: deeper than 30-1/2) is Dave's open question (QA report section 8), not decided here.
    const bd = boxDepth(f)!, plate = (f.backY - f.faceY) - v("SLIDE_PLATE_SHORT"), blank = SLIDE_BLANKS[bd]!;
    if (plate > blank + 1e-9) {
      throw new Refusal(`Drawers in a ${fraction(C.D)}" deep case wait on Dave: their slide plates would be ${fraction(plate)}" long, longer than the ${fraction(blank)}" Blum mount blank `
        + `of the ${bd}" slide they are cut from (R16). Whether a deeper case takes drawers, and how, is Dave's open question (QA 2026-12-09, section 8); `
        + `until he answers, drawers go in a case at most ${fraction(C.D - plate + blank)}" deep.`);
    }
    const db = out.findIndex((b) => b.drawers);
    if (db >= 0 && out.length > 1 && p.dividers === false && out.some((b) => !b.drawers)) {
      throw new Refusal(`Bay ${db + 1} has drawers and no floor goes under drawers (R42), so the floor is split per bay under dividers: set "dividers": true.`);
    }
    // A compartment is all drawers (no floor) or holds none: a divider stands between drawers and a door or open bay.
    for (const seg of segments) {
      const k = seg.findIndex((i, j) => j > 0 && !!out[i]!.drawers !== !!out[seg[j - 1]!]!.drawers);
      if (k < 0) continue;
      const dr = seg.find((i) => out[i]!.drawers)!;
      throw new Refusal(`${shareWords(seg)}, but bay ${dr + 1} holds drawers: no floor goes under drawers (R42), so a divider stands between drawers and a door or open bay. Add stile ${seg[k]! + 1} to "dividers".`);
    }
    const cd = out.findIndex((b) => b.drawers && b.cord_hole);
    if (cd >= 0 && p.back === "closed") throw new Refusal(`Bay ${cd + 1} asks for a cord hole, but it holds drawers, which would hide it: put the cord hole in a door or open bay.`);
  }
  const cordBay = out.findIndex((b) => b.cord_hole);
  // Behind a framed back (Client B kitchen 8) there is no backer to cut them in; a cord hole in a back panel is not decided.
  if (p.back === "framed" && (cordBay >= 0 || (Array.isArray(p.cord_holes) && p.cord_holes.length) || (Array.isArray(p.slots) && p.slots.length))) {
    throw new Refusal(`${cordBay >= 0 ? `Bay ${cordBay + 1} asks for a cord hole` : `"${Array.isArray(p.cord_holes) && p.cord_holes.length ? "cord_holes" : "slots"}" are given`}, but cord holes and slots are cut in the backer (R62), and a framed back has none: a hole in a framed back panel is not decided. Ask Dave, or close the back.`);
  }
  if (p.back === "open" && cordBay >= 0) throw new Refusal(`Bay ${cordBay + 1} asks for a cord hole, but the back is open. A cord hole is cut in the backer (R62): close the back, or leave the cord hole out.`);
  // Cord holes and slots by position (Client A 15): read here, placed against the backer and its frame in build.
  const cordHoles = readCordHoles(p.cord_holes), slots = readSlots(p.slots);
  for (const [k, list] of [["cord_holes", cordHoles], ["slots", slots]] as const) {
    if (p.back === "open" && list?.length) throw new Refusal(`"${k}" are cut in the backer, but the back is open: close the back, or leave them out.`);
  }
  // Shelves (R42; Dave, 2026-12-08: the panel; its ledgers since 2026-12-10; a height is the shelf's top above the floor). With
  // dividers each bay has its own; open through, a shelf is one long panel across the case, given on the case.
  let shelves = p.shelves === undefined ? [] : readShelves(p.shelves, "The case", fb);
  if (out.length === 1) { shelves = [...new Set([...shelves, ...out[0]!.shelves])].sort((a, b) => a - b); out[0]!.shelves = []; }
  else if (dividers && shelves.length) throw new Refusal(`With dividers each bay has its own shelves: give "shelves" on the bays, not on the case.`);
  else if (!dividers) {
    const sb = out.findIndex((b) => b.shelves.length);
    if (sb >= 0) throw new Refusal(`The inside is open through (no dividers), so a shelf runs the full width as one panel (R42): give "shelves" on the case, not on bay ${sb + 1}.`);
  }
  const shelfOver = out.findIndex((b) => b.drawers && (b.shelves.length || (!dividers && shelves.length)));
  if (shelfOver >= 0) throw new Refusal(`Bay ${shelfOver + 1} has drawers: no shelf goes under drawers (R42). Give the shelves to a door or open bay${dividers ? "" : ", with dividers"}.`);
  // Bays sharing a compartment (no divider between them) share its shelves: each one panel across them (R42).
  const sameShelves = (a: number[], b: number[]) => a.length === b.length && a.every((h, j) => Math.abs(h - b[j]!) < 1e-9);
  for (const seg of dividers ? segments : []) {
    const j = seg.findIndex((i, k) => k > 0 && !sameShelves(out[i]!.shelves, out[seg[k - 1]!]!.shelves));
    if (j < 0) continue;
    const at = (i: number) => out[i]!.shelves.length ? out[i]!.shelves.map((h) => decimal(h)).join(", ") : "none";
    throw new Refusal(`${shareWords(seg)}, so each shelf runs across ${seg.length === 2 ? "both" : "them all"} as one panel (R42): give them the same "shelves" (${seg.map((i) => `bay ${i + 1} has ${at(i)}`).join(", ")}), `
      + `or add stile ${seg[j]! + 1} to "dividers".`);
  }
  // R68, R59 (the test furniture sweep, 10 Dec 2026): with a steel shelf behind a door the magnet catches on the shelf, its bolt
  // run back from the door's latch tube to the shelf's front edge; over a narrow opening that bolt swings into the latch stile.
  const minCatch = v("SHELF_CATCH_MIN_BAY");
  const tight = p.shelf === "wood" ? -1 : out.findIndex((b) => b.door && b.w < minCatch - 1e-9 && (b.shelves.length > 0 || shelves.length > 0));
  if (tight >= 0) {
    throw new Refusal(`Bay ${tight + 1}: its door catches on the shelf behind it, and over a ${fraction(out[tight]!.w)}" opening the magnet's bolt to the shelf swings into the latch stile as the door opens (R68, R59). `
      + `With a shelf behind it a door needs an opening of at least ${fraction(minCatch)}": widen the bay, or leave its shelves out.`);
  }
  const res: CaseParams = { carcass: carcassIn, bays: out, side_panels: sides as SideFill, back: p.back, dividers: stiles, shelves, floor: p.floor === "plank" ? "plank" : "steel", shelf: p.shelf === "wood" ? "wood" : "steel", side_split: split };
  if (C.kitchen) res.kitchen = C.kitchen;
  if (cordHoles) res.cord_holes = cordHoles;
  if (slots) res.slots = slots;
  if (stack) {
    if (dividers) throw new Refusal(`A stacked case with dividers is not decided: the open part above has no stiles for them. Ask Dave.`);
    if (p.hutch !== undefined || p.wall_unit !== undefined) throw new Refusal(`A stacked case with a ${p.hutch !== undefined ? "hutch" : "wall unit"} is not decided. Ask Dave.`);
    if (C.kitchen || C.hang) throw new Refusal(`A stacked case that is ${C.kitchen ? `a kitchen ${C.kitchen}` : "hung"} is not decided. Ask Dave.`);
    if (out.some((b) => b.sink)) throw new Refusal(`A stacked case with a sink is not decided. Ask Dave.`);
    res.stack = stack;
  }
  if (row) {
    if (p.hutch !== undefined || p.wall_unit !== undefined) throw new Refusal(`A drawer row with a ${p.hutch !== undefined ? "hutch" : "wall unit"} on the case is not decided. Ask Dave.`);
    if (C.kitchen || C.hang) throw new Refusal(`A drawer row on ${C.kitchen ? `a kitchen ${C.kitchen}` : "a case that hangs"} is not decided. Ask Dave.`);
    res.drawer_row = row;
  }
  if (p.hutch !== undefined) res.hutch = readHutch(p.hutch, C, f);
  if (p.wall_unit !== undefined) {
    if (p.hutch !== undefined) throw new Refusal(`A case with both a hutch on its top and a wall unit behind it is not decided. Ask Dave.`);
    res.wall_unit = readWallUnit(p.wall_unit, C, f);
  }
  if (p.lights !== undefined) res.lights = readLights(p.lights, C, res);
  return res;
}

/** A point as the refusals and the cut list give it: "x 84, y 18, z 2-1/2". */
const pointWords = (p: Vec3) => `x ${fractionWithDecimal(p[0])}, y ${fractionWithDecimal(p[1])}, z ${fractionWithDecimal(p[2])}`;
/** Every shelf height in the case, lowest first: the case's, its bays', and a stacked case's open shelves. */
export const shelfHeights = (P: CaseParams): number[] => [...P.shelves, ...P.bays.flatMap((b) => b.shelves), ...(P.stack?.shelves ?? [])]
  .sort((a, b) => a - b).filter((h, i, a) => i === 0 || h - a[i - 1]! > 1e-9);
/** The same shelf height, as typed: within a ten-thousandth. */
const sameHeight = (a: number, b: number) => Math.abs(a - b) < 1e-4;

function readLights(x: unknown, C: CarcassParams, P: CaseParams): LightsSpec {
  const shape = `"lights" is { "runs": "all" (the default) or the runs to build, "top" and shelf heights; "driver" and "switch": each its place, { "x", "y", "z" } in inches; "grommets": the ${asSize(v("GROMMET_HOLE_D"))} grommeted holes the wire needs, [{ "part": the steel part's role, "at": { "x", "y", "z" } }] } (R63).`;
  if (!isObj(x)) throw new Refusal(shape);
  if (P.hutch) throw new Refusal(`Lights with a hutch on the top are not decided: R63's runs here go under the case's shelves and top, and the hutch's are not drawn. Ask Dave.`);
  if (P.wall_unit) throw new Refusal(`Lights with a wall unit behind the case are not decided: R63's runs here go under the case's shelves and top, and the wall unit's are not drawn. Ask Dave.`);
  for (const k of Object.keys(x)) if (!(LIGHTS_PARAMS as readonly string[]).includes(k)) throw new Refusal(`The lights have no setting called "${k}". ${shape}`);
  // The runs (Dave 2026-12-11): every shelf and the top by default, any left out per job. Under the top over a drawer row is not decided.
  const heights = shelfHeights(P), canTop = !P.drawer_row;
  const names = [...(canTop ? [`"top"`] : []), ...(heights.length ? [`the shelves at ${andList(heights.map(decimal))}`] : [])];
  const runsIn = x.runs ?? "all";
  let count: number;
  if (runsIn === "all") count = heights.length + (canTop ? 1 : 0);
  else if (Array.isArray(runsIn)) {
    for (const r of runsIn) {
      if (r === "top") {
        if (!canTop) throw new Refusal(`Lights under the top over a drawer row are not decided: leave "top" out of "runs", or ask Dave.`);
      } else if (typeof r === "number" && Number.isFinite(r)) {
        if (!heights.some((h) => sameHeight(h, r))) throw new Refusal(`There is no shelf at ${decimal(r)}": the runs are ${names.length ? andList(names) : "none"}.`);
      } else throw new Refusal(`"runs" lists "top" and shelf heights (each a shelf's top above the floor, as "shelves" gives it), or is "all": ${JSON.stringify(r)} is not one.`);
    }
    count = runsIn.length;
  } else throw new Refusal(`"runs" is "all" or a list of the runs to build: "top" and shelf heights (each a shelf's top above the floor), for example ["top", 31.0598].`);
  if (count === 0) {
    throw new Refusal(runsIn === "all"
      ? `There is nothing to light: the case has no shelf, and lights under the top over a drawer row are not decided (R63). Leave "lights" out, or ask Dave.`
      : `There is nothing to light: "runs" names none. Name the runs to build (${names.length ? andList(names) : "none"}), or leave "lights" out.`);
  }
  // The driver and the switch, hidden under or inside the piece (R63), each where the job puts it (Dave 2026-12-11: no default).
  const point = (q: unknown): Vec3 | undefined => isObj(q) && [q.x, q.y, q.z].every((n) => typeof n === "number" && Number.isFinite(n)) ? [q.x as number, q.y as number, q.z as number] : undefined;
  const place = (k: "driver" | "switch"): Vec3 => {
    const what = k === "driver" ? "the 24 V Class 2 driver" : "the switch";
    const p = point(x[k]);
    if (!p) throw new Refusal(`Say where the ${k} goes: "${k}": { "x", "y", "z" }, the point in inches where ${what} sits, hidden under or inside the case (R63; Dave 2026-12-11: given per job, no default).`);
    const box: Vec3 = [C.W, C.D, C.H];
    if (p.some((c, i) => c < -1e-9 || c > box[i]! + 1e-9)) {
      throw new Refusal(`The ${k} at ${pointWords(p)} is outside the case (x 0 to ${fraction(C.W)}, y 0 to ${fraction(C.D)}, z 0 to ${fraction(C.H)}): R63 hides it under or inside the piece. Give a point inside.`);
    }
    return p;
  };
  const driver = place("driver"), sw = place("switch");
  const gs = x.grommets ?? [];
  const gWords = `Each grommet is { "part": the part's role, "at": { "x", "y", "z" } }, and on an angle "leg": the way that leg's outer face looks (up, down, front, back, left or right): a ${asSize(v("GROMMET_HOLE_D"))} grommeted hole in the steel part the wire crosses, at a point on it (R63; Dave 2026-12-11: given per job; in an angle, centred on either leg's outer face).`;
  if (!Array.isArray(gs)) throw new Refusal(`"grommets" is a list. ${gWords}`);
  const grommets = gs.map((g) => {
    const at = isObj(g) ? point(g.at) : undefined;
    if (!isObj(g) || typeof g.part !== "string" || !g.part || !at || Object.keys(g).some((k) => k !== "part" && k !== "at" && k !== "leg") || (g.leg !== undefined && typeof g.leg !== "string")) throw new Refusal(gWords);
    return g.leg === undefined ? { part: g.part, at } : { part: g.part, at, leg: g.leg as string };
  });
  return { runs: runsIn === "all" ? "all" : [...runsIn] as ("top" | number)[], driver, switch: sw, grommets };
}

/**
 * A wall unit standing behind the case, floor to h (Client E master vanity wall v2, signed 8 Dec): a 2x2 post frame d deep behind
 * the case's top, its front posts against the top's back edge, its side posts on the case's legs' lines. Face stiles and rails from
 * the counter up; bays across it, a mirror door over each door bay from the counter rail to the mid rail, a band of open cubbies
 * between the mid rail and the top; side panels below and above the counter; a plain walnut crown as drawn (Dave, 2026-12-09).
 * Each bay: w its opening; door the mirror door over it; shelves 16 ga shelf tops (behind a door); wood_shelves the top's wood,
 * each a shelf's top above the floor (an open bay).
 */
export interface WallBay { w: number; door?: { hinge: "L" | "R"; handle: "stainless" | "none" }; shelves: number[]; wood_shelves: number[] }
export interface WallUnitSpec { d: number; h: number; mid: number; bays: WallBay[]; crown: "plain" | "none" }
export const WALL_UNIT_PARAMS = ["d", "h", "mid", "bays", "crown"] as const;
const WALL_BAY_KEYS = ["w", "door", "shelves", "wood_shelves"];
function readWallUnit(x: unknown, C: CarcassParams, f: Frame): WallUnitSpec {
  const shape = `"wall_unit" is { "d": its depth, "h": the top of its frame above the floor, "mid": the top of the mirror doors' openings, "bays": [...], "crown": "plain" or "none" }.`;
  if (!isObj(x)) throw new Refusal(shape);
  for (const k of Object.keys(x)) if (!(WALL_UNIT_PARAMS as readonly string[]).includes(k)) throw new Refusal(`The wall unit has no setting called "${k}".`);
  const n = (k: string): number => { const val = x[k]; if (typeof val !== "number" || !Number.isFinite(val)) throw new Refusal(`The wall unit needs "${k}" in inches. ${shape}`); return val; };
  const d = n("d"), h = n("h"), mid = n("mid");
  const SW = v("STILE_W"), t16 = (() => { const s = stock("sheet 16ga"); return s.kind === "sheet" ? s.t : NaN; })();
  // The frame: 2x2 posts front and back, side rails between them; an inside (d - 4) of nothing is no wall unit.
  if (d <= 4) throw new Refusal(`The wall unit must be more than 4" deep: its 2x2 front and back posts take 4", and a ${fraction(d)}" unit leaves nothing inside.`);
  const z0 = C.H + 2; // the openings start on the counter rails, 2x1 on edge on the case's top
  if (mid < z0 + 2 * v("DOOR_FRAME") + 1) throw new Refusal(`The mid rail at ${fraction(mid)}" leaves no room for a door: the openings start at ${fraction(z0)}" (the counter rails on the ${fraction(C.H)}" case).`);
  if (h < mid + 2 + 1 + 1) throw new Refusal(`The wall unit's top at ${fraction(h)}" is under its mid rail: the 2x1 mid rail runs ${fraction(mid)}" to ${fraction(mid + 2)}" and the 1x1 top rail sits under ${fraction(h)}".`);
  if (h > v("STICK_LENGTH") + 1e-9) throw new Refusal(`The wall unit posts would be ${fraction(h)}", longer than a ${stickWords()} (R16).`);
  if (!Array.isArray(x.bays) || x.bays.length === 0) throw new Refusal(`The wall unit needs "bays", left to right, each { "w": its opening, "door": { "hinge": "L" or "R" } or none, "shelves": [...] }.`);
  const inside = f.ix1 - f.ix0;
  const bays: WallBay[] = x.bays.map((b, i) => {
    const who = `Wall unit bay ${i + 1}`;
    if (!isObj(b)) throw new Refusal(`${who} must be an object with "w".`);
    for (const k of Object.keys(b)) if (!WALL_BAY_KEYS.includes(k)) throw new Refusal(`${who} has no setting called "${k}".`);
    if (typeof b.w !== "number" || !Number.isFinite(b.w) || b.w <= 0) throw new Refusal(`${who} needs "w", its opening in inches.`);
    const heights = (k: "shelves" | "wood_shelves", lo: number, hi: number): number[] => {
      const a = b[k] ?? [];
      if (!Array.isArray(a) || !a.every((t) => typeof t === "number" && Number.isFinite(t))) throw new Refusal(`${who}: "${k}" lists each shelf's top above the floor, in inches.`);
      const hs = [...(a as number[])].sort((p, q) => p - q);
      for (const t of hs) if (t < lo - 1e-9 || t > hi + 1e-9) throw new Refusal(`${who}: a shelf at ${fraction(t)}" is outside the bay: its top goes from ${fraction(lo)}" to ${fraction(hi)}".`);
      return hs;
    };
    let door: WallBay["door"];
    if (b.door !== undefined) {
      cutSize("DOOR_FRAME");
      if (!isObj(b.door)) throw new Refusal(`${who}: "door" is { "hinge": "L" or "R" }.`);
      for (const k of Object.keys(b.door)) if (k !== "hinge" && k !== "handle") throw new Refusal(`${who}: the door has no setting called "${k}". Its fill is a 1/4 mirror, as the job drew it.`);
      if (b.door.hinge !== "L" && b.door.hinge !== "R") throw new Refusal(`${who}: say which side the door hinges on: "hinge": "L" or "R".`);
      const handle = b.door.handle ?? "stainless";
      if (handle !== "stainless" && handle !== "none") throw new Refusal(`${who}: "handle" is "stainless" (R38) or "none".`);
      if (b.w + 2 * v("DOOR_OVERLAP") > v("DOOR_MAX_W") + 1e-9) throw new Refusal(`${who}: the door would be ${fraction(b.w + 2 * v("DOOR_OVERLAP"))}" wide; the widest single door is ${asSize(v("DOOR_MAX_W"))}" (R58).`);
      door = { hinge: b.door.hinge, handle };
    }
    // Steel shelves behind a door; the top's wood on an open bay's shelves, as the job drew them (how either is held: to come).
    const shelves = heights("shelves", z0 + t16, mid);
    if (shelves.length && !door) throw new Refusal(`${who} is open: its shelves are the top's wood, as the job drew them. Give them as "wood_shelves".`);
    const wood = heights("wood_shelves", z0 + 1.5, h - 1 - t16);
    if (wood.length && door) throw new Refusal(`${who} has a door: its shelves are 16 ga steel (R42). Give them as "shelves".`);
    return { w: b.w, door, shelves, wood_shelves: wood };
  });
  const need = bays.reduce((s, b) => s + b.w, 0) + SW * (bays.length + 1);
  if (Math.abs(need - inside) > 1e-6) {
    throw new Refusal(`The wall unit's bays and stiles add up to ${fraction(need)}", but the inside between its posts is ${fraction(inside)}" (the case's width less ${asSize(C.W - inside)}): `
      + `the bays must add up to ${fraction(inside - SW * (bays.length + 1))}" with ${bays.length + 1} stiles of ${asSize(SW)}".`);
  }
  const crown = x.crown ?? "plain";
  if (crown !== "plain" && crown !== "none") throw new Refusal(`The wall unit's "crown" is "plain" (the walnut box as drawn, Dave 9 Dec; the profile is not picked) or "none".`);
  return { d, h, mid, bays, crown };
}

const SINK_KEYS = ["w", "d", "h", "cutout", "y", "faucet", "about"];
const outsideFrame = (y0: number, y1: number, f: Frame) => y0 < f.faceY + 1 - 1e-9 || y1 > f.backY - 1 + 1e-9;
function readSink(x: unknown, bay: number, w: number, f: Frame): SinkSpec {
  const need = `The sink in bay ${bay} needs "w", "d" and "h" (its outside size from the client's sheet), "cutout": [w, d] (the top's cut-out) and "y" (its centre line back from the top's front edge), in inches.`;
  if (!isObj(x)) throw new Refusal(need);
  for (const k of Object.keys(x)) if (!SINK_KEYS.includes(k)) throw new Refusal(`The sink in bay ${bay} has no setting called "${k}".`);
  const pos = (n: unknown) => typeof n === "number" && Number.isFinite(n) && n > 0;
  const c = x.cutout;
  if (![x.w, x.d, x.h, x.y].every(pos) || !Array.isArray(c) || c.length !== 2 || !c.every(pos)) throw new Refusal(need);
  const s: SinkSpec = { w: x.w as number, d: x.d as number, h: x.h as number, cutout: [c[0] as number, c[1] as number], y: x.y as number };
  if (s.w > w + 1e-9) throw new Refusal(`The sink in bay ${bay} is ${fraction(s.w)}" wide, but the bay opens ${fraction(w)}" between its stiles: pick a narrower sink or a wider bay.`);
  if (s.cutout[0] >= s.w || s.cutout[1] >= s.d) {
    throw new Refusal(`The cut-out in bay ${bay} (${fraction(s.cutout[0])} x ${fraction(s.cutout[1])}) must be smaller than the sink (${fraction(s.w)} x ${fraction(s.d)}): an undermount sink's rim sits under the top round its cut-out.`);
  }
  const y0 = s.y - s.d / 2, y1 = s.y + s.d / 2, in0 = f.faceY + 1, in1 = f.backY - 1;
  if (outsideFrame(y0, y1, f)) {
    throw new Refusal(`The sink in bay ${bay} runs from ${fraction(y0)}" to ${fraction(y1)}" back, but the inside runs from ${fraction(in0)}" to ${fraction(in1)}" (behind the face frame, in front of the back frame): move its centre line ("y") or pick a shallower sink.`);
  }
  if (x.about !== undefined) {
    if (typeof x.about !== "string" || !x.about.trim() || x.about.length > 80) throw new Refusal(`The sink in bay ${bay}: "about" is a few words from the client's sheet, for example "front overflow, no faucet hole".`);
    s.about = x.about.trim();
  }
  if (x.faucet !== undefined) {
    const fc = x.faucet;
    if (!isObj(fc) || !Number.isInteger(fc.holes) || (fc.holes as number) < 1 || !pos(fc.d) || typeof fc.spread !== "number" || !(fc.spread >= 0)) {
      throw new Refusal(`The sink in bay ${bay}: "faucet" is { "holes": how many, "d": each hole's size, "spread": the outer holes' centres apart }, in inches, from the client's faucet sheet.`);
    }
    s.faucet = { holes: fc.holes as number, d: fc.d as number, spread: fc.spread };
  }
  return s;
}

/** The hutch's own numbers, from R42a and the case's frame (frameMath): wood 1-1/2 (the top's), 1x1 rails and posts. */
export const HUTCH_PARAMS = ["d", "h", "shelves"] as const;
function readHutch(x: unknown, C: CarcassParams, f: Frame): HutchSpec {
  if (!isObj(x)) throw new Refusal(`"hutch" must be { "d": its depth, "h": the top of the hutch above the floor, "shelves": each shelf's top above the floor }.`);
  for (const k of Object.keys(x)) if (!(HUTCH_PARAMS as readonly string[]).includes(k)) throw new Refusal(`The hutch has no setting called "${k}".`);
  if (C.gusset_rails === "sides") throw new Refusal(`A hutch on a top deeper (${fraction(C.D)}") than it is wide (${fraction(C.W)}") is not decided: its carrier rail would cross the side-rail gussets. Ask Dave.`);
  const d = x.d, h = x.h;
  if (typeof d !== "number" || !Number.isFinite(d)) throw new Refusal(`The hutch needs "d", its depth in inches (the post frame, front of the front posts to the back).`);
  if (typeof h !== "number" || !Number.isFinite(h)) throw new Refusal(`The hutch needs "h", the top of the hutch above the floor, in inches.`);
  const tt = stock(C.top_wood), T = tt.kind === "wood" ? tt.t : NaN;
  // R42a: a shelf is W x (d - 2) between the front and back posts, so at least a 2" board needs d 4.
  if (d < 4) throw new Refusal(`The hutch must be at least 4" deep: its shelves are the depth less 2 (R42a), and a ${fraction(d)}" hutch leaves ${fraction(Math.max(d - 2, 0))}".`);
  // Its front posts stand on a 1x1 carrier rail in the base at the top rails' height: behind the front gussets and in front of the back ones.
  const front = C.D - d, gFront = f.faceY + 1 + OUTLINES.gusset.h, gBack = f.backY - 1 - OUTLINES.gusset.h;
  if (front < gFront - 1e-9 || front + 1 > gBack + 1e-9) {
    throw new Refusal(`The hutch is ${fraction(d)}" deep: its front posts would stand on a carrier rail ${fraction(front)}" from the front of the top, `
      + `on the top gussets. On a ${fraction(C.D)}" deep case make it ${fraction(C.D - gBack + 1)}" to ${fraction(C.D - gFront)}" deep.`);
  }
  const postTop = h - T, post = postTop - C.H;
  if (post > v("STICK_LENGTH") + 1e-9) throw new Refusal(`The hutch posts would be ${fraction(post)}", longer than a ${stickWords()} (R16): make the hutch at most ${fraction(h - post + v("STICK_LENGTH"))}" tall.`);
  // The top ring sits under the hutch top; each shelf on its own ring, 1" rails under a T thick board.
  const topRing = postTop - 1;
  if (topRing - 1 < C.H) throw new Refusal(`The hutch is too low: a ${fraction(h)}" top leaves ${fraction(Math.max(post, 0))}" posts on the ${fraction(C.H)}" case. Make it at least ${fraction(C.H + T + 2)}" tall.`);
  const sh = x.shelves ?? [];
  if (!Array.isArray(sh) || !sh.every((n) => typeof n === "number" && Number.isFinite(n))) throw new Refusal(`The hutch's "shelves" lists each shelf's top above the floor, in inches.`);
  const shelves = [...(sh as number[])].sort((a, b) => a - b);
  shelves.forEach((t, i) => {
    const ring = t - T - 1;
    if (ring < C.H - 1e-9 || t > topRing - 1e-9) {
      throw new Refusal(`The hutch shelf at ${fraction(t)}" does not fit: shelf tops go from ${fraction(C.H + 1 + T)}" (its rails on the case top) to ${fraction(topRing)}" (under the top's rails).`);
    }
    if (i > 0 && ring < shelves[i - 1]! - 1e-9) throw new Refusal(`The hutch shelves at ${fraction(shelves[i - 1]!)}" and ${fraction(t)}" overlap: each sits on 1" rails, so tops need ${fraction(T + 1)}" between them.`);
  });
  return { d, h, shelves };
}

/** The carrier rail's name, as tube() below gives it, for a saved move that names it. */
const carrierName = (f: Frame) => `1x1 Hutch Carrier Rail (under the hutch front posts) ${decimal(f.ix1 - f.ix0)}`;

/**
 * Something at the sinks' height that would run into something else there: the hutch's carrier rail (step 2.26), a back top
 * gusset (step 2.27) or the LED strip under the top (step 2.33), each clear at some sink place. rail: it is the hutch's.
 * strip: it is the LED strip's. bay: the bay of the sink in it, or whose gusset moved. own: a saved move of the design's is on a
 * part in it.
 */
interface Clash { why: string; rail: boolean; strip?: true; bay: number; own: boolean }
/** A shelf or a floor that would run into the bowl of the sink above it, in that bay (step 2.33). */
interface Under { part: Part; bay: number; below?: Part; catch?: true }

/** A part's underside and top. */
const bottomOf = (p: Part) => worldBox(p as SheetPart)[4], topOf = (p: Part) => worldBox(p as SheetPart)[5]; // CAD: a box's two z
/** A part's boxes: a bought item's bodies, else its own. */
const boxesOf = (p: Part): Box[] => (p.shape === "item" ? (p.bodies ?? []).map((b) => b.box) : [worldBox(p)]);
/** What the overlap check counts between two boxes (interference.ts OVERLAP_IN3 and PENETRATION_IN). */
function runsInto(a: Box, b: Box): boolean {
  const [x, y, z] = [0, 2, 4].map((k) => Math.min(a[k + 1]!, b[k + 1]!) - Math.max(a[k]!, b[k]!)) as [number, number, number]; // CAD: the box's ends
  return x > 0 && y > 0 && z > 0 && (Math.min(x, y, z) > 0.002 || x * y * z > 0.001); // CAD: tolerance
}
/** A saved move still lands on one part of these. */
const fits = (ps: readonly Part[], o: Override) => (ps.filter((p) => p.role === o.part).length || ps.filter((p) => p.name === o.part).length) === 1;
/** Up to a size: the sixteenths, then only the 1/32s between them, then only the 1/64s between those. */
const grids = (upTo: number) => [16, 32, 64].map((n) => Array.from({ length: Math.floor(upTo * n) }, (_, i) => i + 1).filter((i) => n === 16 || i % 2).map((i) => i / n)); // CAD: the steps tried
/** A range of sizes, or the one size. */
const span = (a: number, b: number) => (a === b ? `${typed(a)}"` : `${typed(a)}" to ${typed(b)}"`);
/** The sizes that work, on the first of the grids (up to the one at `last`) that has any, as words: "5" to 6-1/8" or 20-7/8"", or "11.515625"". */
function sizesThat(all: number[][], last: number, test: (n: number) => boolean): string {
  for (const grid of all.slice(0, last + 1)) {
    const runs: [number, number][] = [];
    for (const n of grid) if (test(n)) { const run = runs.at(-1); if (run && run[1] === n - grid[0]!) run[1] = n; else runs.push([n, n]); }
    if (runs.length) return runs.map(([a, b]) => span(a, b)).join(" or ");
  }
  return "";
}

/** A size as typed, or as a fraction when it is on a 1/16. */
const typed = (n: number) => (Math.abs(n * 16 - Math.round(n * 16)) < 1e-9 ? fraction(n) : String(n)); // CAD: tolerance

/** A part seen from above, with its height: a gusset as the shop cuts it, anything else as its box. x, y: how far it reaches each way. */
export interface Footprint { at: readonly (readonly [number, number])[]; x: readonly [number, number]; y: readonly [number, number]; z: readonly [number, number] }
/** The lowest and highest of the points measured in the direction (nx, ny). */
function reach(at: Footprint["at"], nx: number, ny: number): [number, number] {
  let low = Infinity, high = -Infinity;
  for (const [x, y] of at) { const r = x * nx + y * ny; if (r < low) low = r; if (r > high) high = r; }
  return [low, high];
}
const footprint = (at: Footprint["at"], z: Footprint["z"]): Footprint => ({ at, x: reach(at, 1, 0), y: reach(at, 0, 1), z }); // CAD: the x and y directions
export const boxFootprint = ([x0, x1, y0, y1, z0, z1]: Box): Footprint => footprint([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], [z0, z1]);
const GUSSET_AT = OUTLINES.gusset.outer.flatMap((s) => segPoints(s));
export function gussetFootprint(g: SheetPart): Footprint {
  const [, , , , z0, z1] = worldBox(g);
  return footprint(GUSSET_AT.map(([x, y]) => { const w = toWorld(g.place, [x, y, 0]); return [w[0], w[1]] as const; }), [z0, z1]);
}
/** Moved over and up: where the design's saved moves leave it. */
export const shifted = (s: Footprint, moves: readonly Pick<Override, "move">[]): Footprint =>
  moves.reduce((f, { move: [x, y, z] }) => footprint(f.at.map(([a, b]) => [a + x, b + y] as const), [f.z[0] + z, f.z[1] + z]), s);
const shared = (a: readonly [number, number], b: readonly [number, number]) => Math.min(a[1], b[1]) - Math.max(a[0], b[0]); // CAD: the two ends
/** How far two go into each other, in the direction they go least (0 or less: apart): a gusset's slanted sides leave room its box would not. */
export function depthBetween(a: Footprint, b: Footprint): number {
  // Along x, y and up first: most pairs are apart there.
  let least = Math.min(shared(a.x, b.x), shared(a.y, b.y), shared(a.z, b.z));
  for (const side of [a.at, b.at]) {
    for (let i = 0; i < side.length && least > 0; i++) {
      const [x, y] = side[i]!, [x1, y1] = side[(i + 1) % side.length]!, l = Math.hypot(x1 - x, y1 - y);
      if (!l) continue;
      const nx = (y1 - y) / l, ny = (x - x1) / l;
      least = Math.min(least, shared(reach(a.at, nx, ny), reach(b.at, nx, ny)));
    }
  }
  return least;
}

/** Dave's turn onto the adjacent side rail. The search and the build must use the same corner and setback. */
function sideTurn(f: Frame, bay: number, last: number, c: number, z0: number, z1: number) {
  const side = last === 0 ? (c - f.fx0 <= f.fx1 - c ? "L" : "R") : bay === 0 ? "L" : bay === last ? "R" : null;
  if (!side) return;
  const G = OUTLINES.gusset, d = side === "L" ? c - (f.fx0 + 2) : (f.fx1 - 2) - c, y = f.faceY + 1 + G.h + d;
  const box: Box = side === "L" ? [f.fx0 + 2, f.fx0 + 2 + G.h, y - G.w / 2, y + G.w / 2, z0, z1] : [f.fx1 - 2 - G.h, f.fx1 - 2, y - G.w / 2, y + G.w / 2, z0, z1];
  return { side, box };
}

/** Keep the R17 count and nearest available positions, with room for all the following gussets. */
export function gussetCentres(f: Frame, centres: readonly number[], fitsAt: (x: number) => boolean): number[] | undefined {
  const gw = OUTLINES.gusset.w, clear: number[] = [];
  for (let k = Math.ceil((f.ix0 + gw / 2) * 16 - 1e-9); k / 16 <= f.ix1 - gw / 2 + 1e-9; k++) { // CAD: the sixteenths along the rail
    if (fitsAt(k / 16)) clear.push(k / 16); // CAD: sixteenths
  }
  // From the right, how far along each gusset may stand with room for those after it; then each as near its place as that leaves.
  const latest: number[] = [];
  for (let i = centres.length - 1; i >= 0; i--) {
    const x = clear.findLast((n) => i === centres.length - 1 || n <= latest[i + 1]! - gw + 1e-9); // CAD: tolerance
    if (x === undefined) return undefined;
    latest[i] = x;
  }
  const out: number[] = [];
  for (const [i, was] of centres.entries()) {
    const can = clear.filter((n) => n <= latest[i]! + 1e-9 && (i === 0 || n >= out[i - 1]! + gw - 1e-9)); // CAD: tolerance
    out.push(can.reduce((a, n) => (Math.abs(n - was) < Math.abs(a - was) ? n : a)));
  }
  return out;
}

/** What a template built on the case adds to it, so the sinks' rules judge the piece as it is built (step 2.31). */
export interface Own {
  /** Plank floors need to omit these bays before their welded ledgers are made. */
  onFloor: (bay: number) => boolean;
  /** Beside an appliance the back centres are independent of the front spans. */
  backCentres(c: Pick<Carcass, "parts" | "frame">, saved: readonly Override[]): number[] | undefined;
  /** The template's own parts, made before the sinks' rules: the front gussets it places are the ones they move. */
  rework(c: Pick<Carcass, "parts" | "frame">): void;
  /** What the template cannot take of the built parts, as the words that refuse it. Asked before a sink place is named, and of every place tried. */
  judge(parts: readonly Part[]): (() => string) | undefined;
}

/**
 * What to do about a clash: the hutch depths that work, or the places for each sink in one, or both, else a deeper case. Every
 * 1/16 is tried by building the case, so a size named here is one the builder takes (a build is about 0.2 ms). When that finds
 * nothing the 1/32s are tried too, then the 1/64s. parts, clashes: the case as it stands.
 */
function clashFix(params: Record<string, unknown>, saved: readonly Override[], parts: readonly Part[], clashes: readonly Clash[], own?: Own): string {
  const { D, hutch, bays } = params as { D: number; hutch?: { d: number }; bays: { sink?: { y: number; d: number } }[] };
  const P = readCase(params), C = readCarcass(P.carcass), f = frameOf(C);
  const built = (d?: number, y?: number, bay?: number) => {
    // Reject positions outside the opening just as readSink does, before rebuilding each trial.
    if (bay !== undefined && y !== undefined) {
      const half = bays[bay]!.sink!.d / 2;
      if (outsideFrame(y - half, y + half, f)) return undefined;
    }
    const moved = bays.map((b, i) => (i === bay ? { ...b, sink: { ...b.sink, y } } : b));
    try { return make({ ...params, ...(hutch && { hutch: { ...hutch, d } }), bays: moved }, saved, own); } catch (e) { if (e instanceof Refusal) return undefined; throw e; }
  };
  const tried = (d?: number, y?: number, bay?: number) => { const c = built(d, y, bay); return c && !own?.judge(c.parts) ? c : undefined; };
  const known = new Map<string, boolean>(); // a finer search asks again for what a coarser one built
  /** Clear of everything, its saved moves still on their parts. bay: only that bay's sink is asked about. */
  const works = (d?: number, y?: number, bay?: number) => {
    const key = `${d} ${y} ${bay}`, had = known.get(key);
    if (had !== undefined) return had;
    // The template's own judge is the slow part, so it is asked last.
    const c = built(d, y, bay);
    const ok = !!c && !c.clashes.some((x) => bay === undefined || x.bay === bay) && saved.every((o) => fits(c.parts, o) || !fits(parts, o)) && !own?.judge(c.parts);
    known.set(key, ok);
    return ok;
  };
  const all = grids(D);
  const sizes = (upTo: number, test: (n: number) => boolean) => sizesThat(all, upTo, test);
  /** A place for every sink in a clash, or nothing when one of them has none. */
  const place = (upTo: number, d?: number) => {
    const at: string[] = [];
    for (const bay of [...new Set(tried(d)?.clashes.map((c) => c.bay))].sort((a, b) => a - b)) {
      const ys = sizes(upTo, (y) => works(d, y, bay));
      if (!ys) return "";
      at.push(`of the sink in bay ${bay + 1} at ${ys}`);
    }
    return at.length ? `ut the centre line ("y") ${at.join(", and ")}.` : "";
  };
  const builds = (d: number) => !!tried(d);
  let deepest = 0;
  for (const [upTo, grid] of all.entries()) {
    const depths = hutch && clashes.every((c) => c.rail) && sizes(upTo, (d) => works(d)); // no hutch depth moves a sink off a back gusset
    if (depths) return `Make the hutch ${depths} deep.`;
    const here = place(upTo, hutch?.d);
    if (here) return `P${here}`;
    if (!hutch) continue;
    // Both changed: the shallowest hutch this case takes leaves a sink the most room in front of its rail, the deepest the most behind it.
    deepest = Math.max(deepest, grid.findLast(builds) ?? 0);
    for (const d of [all[0]!.find(builds) ?? deepest, deepest]) {
      const both = place(upTo, d);
      if (both) return `Make the hutch ${typed(d)}" deep and p${both}`;
    }
  }
  // A top channel can close the last gap in front of a back gusset. Retry without that run only.
  let unlit = "";
  if (parts.some((p) => p.role === "light.run.top")) {
    const runs = P.lights!.runs;
    const keep = runs === "all" ? shelfHeights(P) : runs.filter((r) => r !== "top");
    const q = { ...params, lights: keep.length ? { ...(params.lights as object), runs: keep } : undefined };
    const c = make(q, saved, own);
    const edit = `Leave "top" out of the lights' "runs" (leave "lights" out if no runs remain).`;
    if (!ruled(c.clashes).length) return edit;
    const next = clashFix(q, saved, c.parts, c.clashes, own);
    if (next.startsWith("Put the centre line")) return `${edit} ${next}`;
    if (next.startsWith("Put ") || next.startsWith("Pick ")) unlit = `${edit} ${next}`;
  }
  // A hand layout is an offer only. On a floor bar the front centres belong to the
  // individual rail spans, so gusset_x controls only the back row.
  const clean = (q: Record<string, unknown>) => {
    try {
      const c = make(q, saved, own);
      return !c.under.length && !c.clashes.length && !own?.judge(c.parts) && saved.every((o) => fits(c.parts, o) || !fits(parts, o));
    } catch (e) { if (e instanceof Refusal) return false; throw e; }
  };
  const G = OUTLINES.gusset, front = f.faceY + 1 + G.h, back = f.backY - 1 - G.h;
  if (!hutch && own) {
    const c = built(), xs = c && own.backCentres(c, saved);
    if (xs && clean({ ...params, gusset_x: xs }))
      return `Put the back gussets' centres ("gusset_x") at ${andList(xs.map((x) => `${typed(x)}"`))}.`;
  }
  if (!hutch && C.gusset_rails === "front-back" && !own) {
    const bowls = parts.filter((p) => p.role.startsWith("sink.")).flatMap(boxesOf);
    const baysWithSinks = P.bays.flatMap((b, i) => b.sink ? [i] : []);
    const rear = gussetFootprint(parts.find((p) => p.role === "top.gusset.back.1") as SheetPart);
    const xs = gussetCentres(f, C.gusset_at, (x) => !bowls.some((b, i) => {
      if (x + G.w / 2 <= b[0] || x - G.w / 2 >= b[1]) return false;
      if (b[2] < front) {
        const turn = sideTurn(f, baysWithSinks[i]!, bays.length - 1, x, ...rear.z);
        if (!turn || turn.box[3] > back || bowls.some((other) => runsInto(turn.box, other))) return true; // CAD: box's far y
      }
      return b[3] > back && depthBetween(shifted(rear, [{ move: [x - C.gusset_at[0]!, 0, 0] }]), boxFootprint(b)) > 0.002; // CAD: tolerance
    }));
    if (xs && clean({ ...params, gusset_x: xs }))
      return `Put the front and back gussets' centres ("gusset_x") at ${andList(xs.map((x) => `${typed(x)}"`))}.`;
  }
  if (unlit) return unlit;
  if (!hutch && C.gusset_rails === "front-back") {
    // An example replacement, never a new cut line for the original sink. Keep
    // the cut-out when it fits, otherwise keep the example's rim allowance.
    const edits: string[] = [];
    const smaller = bays.map((b, i) => {
      const s = P.bays[i]!.sink;
      if (!s || !clashes.some((c) => c.bay === i)) return b;
      const d = Math.min(s.d, back - front), y = (front + back) / 2;
      const cut = s.cutout[1] < d ? s.cutout[1] : d - (s.d - s.cutout[1]);
      edits.push(d === s.d ? `Put the centre line ("y") of the sink in bay ${i + 1} at ${typed(y)}".`
        : `Pick a sink in bay ${i + 1} with less front to back, "d" ${typed(d)}", cut-out depth ${typed(cut)}" and "y" ${typed(y)}". Confirm the cut-out on the new sink's sheet.`);
      return { ...b, sink: { ...b.sink, d, y, cutout: [s.cutout[0], cut] } };
    });
    if (edits.length && clean({ ...params, bays: smaller })) return edits.join(" ");
  }
  return `No ${hutch ? "hutch depth or " : ""}place on a 1/64 clears it: make the case deeper or pick a shallower sink.`; // CAD: the finest step tried
}

/** Shelf heights, each the shelf's top above the floor, between the floor and the underside of the top rail, lowest first. */
function readShelves(x: unknown, who: string, f: Frame): number[] {
  if (!Array.isArray(x) || !x.every((h) => typeof h === "number" && Number.isFinite(h))) {
    throw new Refusal(`${who}: "shelves" lists each shelf's height in inches, its top above the floor, for example [12, 20].`);
  }
  const t16 = (() => { const s = stock("sheet 16ga"); return s.kind === "sheet" ? s.t : NaN; })();
  const hs = [...(x as number[])].sort((a, b) => a - b);
  hs.forEach((h, k) => {
    if (h <= f.zb + t16 + 1e-9 || h > f.zt + 1e-9) {
      throw new Refusal(`A shelf at ${fraction(h)}" is outside the opening: a shelf's top goes above the floor (${fraction(f.zb)}" up) and no higher than the underside of the top rail (${fraction(f.zt)}").`);
    }
    if (k > 0 && Math.abs(h - hs[k - 1]!) < 1e-9) throw new Refusal(`${who} has two shelves at ${fraction(h)}".`);
  });
  return hs;
}

function readDoor(x: unknown, bay: number, w: number, open: number): DoorSpec {
  if (!isObj(x)) throw new Refusal(`The door on bay ${bay} must be an object: { "hinge": "L" or "R", "boxes": [...] }.`);
  for (const k of Object.keys(x)) if (!["hinge", "boxes", "handle", "pair"].includes(k)) throw new Refusal(`The door on bay ${bay} has no setting called "${k}".`);
  const OV = v("DOOR_OVERLAP"), FR = cutSize("DOOR_FRAME");
  const dw = w + 2 * OV, dh = open + 2 * OV;
  if (x.pair !== undefined && x.pair !== true && x.pair !== false && x.pair !== "flange") {
    throw new Refusal(`The door on bay ${bay}: "pair" is true (two doors on a centre tube), "flange" (two doors meeting ${asSize(v("DOOR_PAIR_GAP"))} apart, a flange on the left door's back, no centre member) or left out.`);
  }
  const pair = x.pair === true || x.pair === "flange";
  if (pair) {
    if (x.hinge !== undefined) {
      throw new Refusal(`The door on bay ${bay}: a pair hinges on its outer stiles${x.pair === "flange" ? ", and the left door carries the flange" : ""}: leave "hinge" out.`);
    }
    if (dw <= v("DOOR_MAX_W") + 1e-9) throw new Refusal(`Bay ${bay}: one door would be ${fraction(dw)}" wide, inside the ${fraction(v("DOOR_MAX_W"))}" a single door may be (R58): a pair goes only where one door would be wider (Dave, 2026-12-10). Leave "pair" out and give "hinge".`);
    // On a centre tube each door is 1/4 over the tube; with a flange the two meet 1/8 apart at the opening's centre (Client A 8).
    const half = x.pair === "flange" ? (dw - v("DOOR_PAIR_GAP")) / 2 : (w - cutSize("DOOR_CENTRE_TUBE")) / 2 + 2 * OV;
    if (half > v("DOOR_MAX_W") + 1e-9) throw new Refusal(`Bay ${bay}: each door of the pair would be ${fraction(half)}" wide, over the ${fraction(v("DOOR_MAX_W"))}" a door may be (R58): split the bay.`);
  } else {
    if (x.hinge !== "L" && x.hinge !== "R") throw new Refusal(`Say which side the door on bay ${bay} hinges on: "hinge": "L" or "R".`);
    if (dw > v("DOOR_MAX_W") + 1e-9) throw new Refusal(`The door on bay ${bay} would be ${fraction(dw)}" wide; the widest single door is ${asSize(v("DOOR_MAX_W"))}" (R58): give it "pair": true for two doors on a centre tube.`);
  }
  const reach = 2 * (v("HINGE_FROM_END") + v("HINGE_L") / 2);
  if (dh < reach - 1e-9) throw new Refusal(`The door on bay ${bay} would be ${fraction(dh)}" tall, too short for two hinges ${asSize(v("HINGE_FROM_END"))}" from its ends (R52): the opening must be at least ${fraction(ceil16(reach - 2 * OV))}" tall.`);
  const inside = dh - 2 * FR;
  let boxes: DoorBox[];
  if (x.boxes === undefined) boxes = [{ fill: "wood", h: inside }];
  else {
    if (!Array.isArray(x.boxes) || x.boxes.length === 0) throw new Refusal(`The door on bay ${bay}: "boxes" lists its angle boxes bottom to top, each { "fill": "wood", "mesh", "hrpo" or "glass", "h": outside height }.`);
    boxes = x.boxes.map((b, k) => {
      if (!isObj(b) || !DOOR_FILLS.includes(b.fill as DoorFill) || typeof b.h !== "number" || !Number.isFinite(b.h)) {
        throw new Refusal(`The door on bay ${bay}, box ${k + 1}: give { "fill": "wood", "mesh", "hrpo" or "glass", "h": its outside height in inches }.`);
      }
      for (const key of Object.keys(b)) if (key !== "fill" && key !== "h") throw new Refusal(`The door on bay ${bay}, box ${k + 1} has no setting called "${key}".`);
      return { fill: b.fill as DoorFill, h: b.h };
    });
    const sum = boxes.reduce((n, b) => n + b.h, 0);
    if (Math.abs(sum - inside) > 1e-6) {
      throw new Refusal(`The door on bay ${bay}: its boxes add up to ${fraction(sum)}", but they must fill the ${fraction(inside)}" inside its tube frame (door height ${fraction(dh)} - ${asSize(2 * v("DOOR_FRAME"))}).`);
    }
  }
  boxes.forEach((b, k) => {
    if (b.h <= 2 * v("ANGLE_T") + v("PANEL_UNDER")) throw new Refusal(`The door on bay ${bay}, box ${k + 1}: ${fraction(b.h)}" is too short for an angle box.`);
    if (b.fill !== "mesh" && b.fill !== "glass" && b.fill !== "mirror" && b.h - v("PANEL_UNDER") < 2 * v("STRAP_W")) {
      throw new Refusal(`The door on bay ${bay}, box ${k + 1}: a ${fraction(b.h)}" box holds a ${fraction(b.h - v("PANEL_UNDER"))}" panel, too short for its top and bottom straps (R36). Make it at least ${fraction(2 * v("STRAP_W") + v("PANEL_UNDER"))}".`);
    }
  });
  const allMesh = boxes.every((b) => b.fill === "mesh");
  const handle = x.handle ?? (allMesh ? "none" : "stainless");
  if (handle !== "stainless" && handle !== "none") throw new Refusal(`The door on bay ${bay}: "handle" is "stainless" (R38) or "none".`);
  if (handle !== "none" && allMesh) throw new Refusal(`The door on bay ${bay} is all mesh: mesh doors get no handle (R13).`);
  return pair ? { hinge: "L", boxes, handle, pair: x.pair === "flange" ? "flange" : true } : { hinge: x.hinge as "L" | "R", boxes, handle };
}

/** The drawer box depths Brandon orders, each with its Blum slide of the same length (R15, R53). */
export const BOX_DEPTHS: readonly number[] = SLIDE_SIZES;
/**
 * The drawer box depth for a case (R53; Dave, 2026-12-08, 5c Q1 a): the deepest of 12, 15, 18, 21 whose box fits
 * from the back of the face frame to the back of the back frame (D - 5; it runs between the back drawer rails, as
 * the Client E coffee bar v1) and whose slide, 1/2 longer, fits from the front of the face frame (D - 4). Undefined when none fits.
 */
export function boxDepth(f: Frame): number | undefined {
  const box = f.backY - (f.faceY + 1), slide = f.backY - f.faceY;
  return [...BOX_DEPTHS].reverse().find((d) => d <= box + 1e-9 && d + v("SLIDE_OVER_BOX") <= slide + 1e-9);
}

// ---- The house ranges (QA 2026-12-09, M16 and M15), each the limit a build or its checks hold it to, shown by "ivaldi templates".
const ref = perRules(() => frameMath(100, 100, 100));
/** The side rails, and the side panels' angle frames, run the depth less this (2 legs and 2 overhangs). */
const sideLoss = (): number => 100 - ((ref().fy1 - 2) - (ref().fy0 + 2));
/**
 * The head end of a standing hutch's 5/16 tie bolt, the standards' nominal sizes in inches, from the maker's data sheets read
 * 2026-12-25. Washer: ASME B18.21.1-2009 Type A wide (USS), 7/8 across (0.868 to 0.905) and 0.083 thick (0.064 to 0.104), L.H. Dottie
 * FW516; the narrow one (SAE, FWS516) is 11/16, and nobody has said which the shop buys, so the wider is drawn and no clash is
 * missed. Head: ASME B18.2.1-2012 hex cap screw, 1/2 across its flats and 0.577 across its corners, 13/64 high (0.195 to 0.211), L.H. Dottie 5MB5162.
 */
const TIE = { washer: 0.875, washerT: 0.083, head: 0.577, headH: 0.203 }; // CAD: standard sizes of bought hardware

/** Every member is cut whole from a 24 ft stick (R16): the legs (H - 1-1/2), the front and back rails (W - 6), the side rails (D - 6). */
export const maxW = (): number => v("STICK_LENGTH") + (100 - (ref().ix1 - ref().ix0));
export const maxD = (): number => v("STICK_LENGTH") + sideLoss();
export const maxH = (): number => v("STICK_LENGTH") + (100 - ref().fh);
/** Wood or HRPO side panels: their straps (the angle frame less 3/8, R36) are cut from the 58 strap blank (R16). */
export const maxDStrappedSides = (): number => v("STRAP_BLANK") + v("STRAP_UNDER") + sideLoss();
/** A drawer face's straps run its angle frame (the bay + 1/4 each side) less 3/8 (R36), cut from the 58 strap blank (R16). */
export const maxDrawerBay = (): number => v("STRAP_BLANK") + v("STRAP_UNDER") - 2 * v("DOOR_OVERLAP");
/** Drawers: the shortest box fits behind the face frame (R53), and the longest slide's plate fits its own Blum mount blank (R16; deeper is Dave's question). */
export const minDrawerD = (): number => Math.min(...BOX_DEPTHS) + (100 - (ref().backY - (ref().faceY + 1)));
export const maxDrawerD = (): number => SLIDE_BLANKS[Math.max(...BOX_DEPTHS)]! + (100 - ((ref().backY - ref().faceY) - v("SLIDE_PLATE_SHORT")));
/** The lowest case: 1 between its bottom and top rails. */
export const minH = (): number => 100 - (ref().zt - ref().zb) + 1;
export const LIMITS: Readonly<Record<string, string>> = live(() => ({
  W: `at most ${asSize(maxW())}" (the front and back rails are cut whole from a ${stickWords()}, R16), and wide enough for its stiles, bays and gussets (R17)`,
  D: `at least 8"; at most ${asSize(maxD())}" (the side rails are cut whole from a ${stickWords()}, R16), and at most ${asSize(maxDStrappedSides())}" with wood or HRPO side panels `
    + `(their straps within the ${fraction(v("STRAP_BLANK"))}" strap blank, R36); with drawers, ${asSize(minDrawerD())}" to ${asSize(maxDrawerD())}" (each slide plate within its Blum mount blank, R16)`,
  H: `at least ${asSize(minH())}" (room for the frame); at most ${asSize(maxH())}" (the legs are cut whole from a ${stickWords()}, R16)`,
  bays: `a drawer bay at most ${asSize(maxDrawerBay())}" wide (its faces' straps within the ${fraction(v("STRAP_BLANK"))}" strap blank, R36, R16); a door at most ${fraction(v("DOOR_MAX_W"))}" wide (R58); a door with a shelf behind it over an opening at least ${fraction(v("SHELF_CATCH_MIN_BAY"))}" (its magnet catches on the shelf, R59, R68)`,
}));

/** The faces of a bay's drawers add up to its opening + 1/4 top and bottom, less a 1" rail between each two (R33, R9). */
const facesNeed = (open: number, n: number) => open + 2 * v("DOOR_OVERLAP") * n - (n > 1 ? cutSize("DRAWER_RAIL_H") * (n - 1) : 0);

function readDrawers(x: unknown, bay: number, w: number, open: number): DrawerSpec {
  if (!isObj(x) || !Array.isArray(x.faces)) throw new Refusal(`Bay ${bay}: "drawers" gives the face heights, top to bottom, for example { "faces": [7, 9.5, 12.5] }.`);
  for (const k of Object.keys(x)) if (!["faces", "handle", "fill"].includes(k)) throw new Refusal(`The drawers in bay ${bay}: "drawers" has no setting called "${k}" (it takes "faces", "handle" and "fill").`);
  const fill = x.fill ?? "wood";
  if (fill !== "wood" && fill !== "hrpo") throw new Refusal(`The drawers in bay ${bay}: "fill" is "wood" or "hrpo"; no mesh on drawer faces (R12).`);
  const faces = x.faces as unknown[];
  if (faces.length === 0 || !faces.every((h) => typeof h === "number" && Number.isFinite(h) && h > 0)) {
    throw new Refusal(`Bay ${bay}: "faces" lists each drawer face's height in inches, top to bottom.`);
  }
  const hs = faces as number[];
  const sum = hs.reduce((n, h) => n + h, 0), need = facesNeed(open, hs.length);
  if (Math.abs(sum - need) > 1e-6) {
    throw new Refusal(`Bay ${bay}: the drawer faces (${hs.map(fraction).join(" + ")}) add up to ${fraction(sum)}"; this bay takes ${fraction(need)}" `
      + `(its ${fraction(open)}" opening, + ${asSize(v("DOOR_OVERLAP"))} at the top and bottom of each face, less ${asSize(v("DRAWER_RAIL_H"))}" for each rail between two drawers).`);
  }
  const minFace = 2 * v("STRAP_W") + v("PANEL_UNDER");
  hs.forEach((h, k) => {
    if (h < minFace - 1e-9) throw new Refusal(`Bay ${bay}, drawer ${k + 1}: a ${fraction(h)}" face holds a ${fraction(h - v("PANEL_UNDER"))}" panel, too short for its top and bottom straps (R36). Make it at least ${fraction(minFace)}".`);
  });
  // R36, R16 (QA 2026-12-09, M16): a face's straps run its angle frame (the bay + 1/4 each side) less 3/8, cut from the strap blank.
  if (w > maxDrawerBay() + 1e-9) {
    throw new Refusal(`Bay ${bay}: a drawer bay is at most ${asSize(maxDrawerBay())}" wide: each drawer face's straps run the bay + ${fraction(2 * v("DOOR_OVERLAP") - v("STRAP_UNDER"))}" `
      + `and are cut from the ${fraction(v("STRAP_BLANK"))}" strap blank (R36, R16); this bay is ${fraction(w)}".`);
  }
  const bw = w - 2 * v("SLIDE_PLATE_T") - v("BOX_W_UNDER");
  if (bw <= 2 * v("BOX_SIDE_T") + 1e-9) throw new Refusal(`Bay ${bay} is too narrow for a drawer box: ${fraction(w)}" between the stiles leaves a ${fraction(Math.max(bw, 0))}" box.`);
  const handle = x.handle ?? "stainless";
  if (handle !== "stainless" && handle !== "none") throw new Refusal(`The drawers in bay ${bay}: "handle" is "stainless" (R38) or "none".`);
  return { faces: hs, handle, fill };
}

const CORD_HOLE_KEYS = ["x", "z", "d"], SLOT_KEYS = ["x", "z", "w", "h", "r", "about"];
const WHERE: Readonly<Record<string, string>> = { x: "its centre from the case's left edge", z: "its centre above the floor", w: "its width", h: "its height" };
/** A number a hole or slot needs, in inches; w and h more than 0. */
function need(o: Record<string, unknown>, k: string, who: string): number {
  const x = o[k];
  if (typeof x !== "number" || !Number.isFinite(x) || ((k === "w" || k === "h") && x <= 0)) throw new Refusal(`${who} needs "${k}", ${WHERE[k]}, in inches.`);
  return x;
}
/** The cord holes by position (Client A 15): a list of { x, z, d? }, d 2 unless given (R62). */
function readCordHoles(x: unknown): CordHoleSpec[] | undefined {
  if (x === undefined) return undefined;
  if (!Array.isArray(x) || !x.every(isObj)) {
    throw new Refusal(`"cord_holes" is a list of holes, each { "x": its centre from the case's left edge, "z": its centre above the floor, "d": its diameter (${asSize(v("CORD_HOLE_D"))} if left out) }, in inches, for example [{ "x": 21, "z": 18.75 }].`);
  }
  return x.map((o, i) => {
    const who = `Cord hole ${i + 1}`;
    for (const k of Object.keys(o)) if (!CORD_HOLE_KEYS.includes(k)) throw new Refusal(`${who} has no setting called "${k}" (it takes "x", "z" and "d").`);
    const cx = need(o, "x", who), cz = need(o, "z", who), d = o.d ?? v("CORD_HOLE_D");
    if (typeof d !== "number" || !Number.isFinite(d) || d <= v("BACKER_HOLE_D") + 1e-9) throw new Refusal(`${who}: "d" is its diameter, bigger than a ${asSize(v("BACKER_HOLE_D"))} screw hole (${asSize(v("CORD_HOLE_D"))}" if left out, R62).`);
    return { x: cx, z: cz, d };
  });
}
/** Characters a file name cannot hold, and control characters: the backer's name carries a slot's words to the cut list and files. */
const NOT_IN_A_NAME = /[\\/:*?"<>|\u0000-\u001f\u007f]/;
/** The cable slots by position (Client A 15): a list of { x, z, w, h, r?, about? }, r 1/2 unless given (Client A's tower backer). */
function readSlots(x: unknown): SlotSpec[] | undefined {
  if (x === undefined) return undefined;
  if (!Array.isArray(x) || !x.every(isObj)) {
    throw new Refusal(`"slots" is a list of slots, each { "x": its centre from the case's left edge, "z": its centre above the floor, "w": its width, "h": its height, "r": its corner radius (${asSize(v("CABLE_SLOT_R"))} if left out), `
      + `"about": a few words for the shop }, in inches, for example [{ "x": 21, "z": 7, "w": 15, "h": 5, "about": "behind the receiver" }].`);
  }
  return x.map((o, i) => {
    const who = `Slot ${i + 1}`;
    for (const k of Object.keys(o)) if (!SLOT_KEYS.includes(k)) throw new Refusal(`${who} has no setting called "${k}" (it takes "x", "z", "w", "h", "r" and "about").`);
    const sx = need(o, "x", who), sz = need(o, "z", who), w = need(o, "w", who), h = need(o, "h", who), r = o.r ?? v("CABLE_SLOT_R");
    if (typeof r !== "number" || !Number.isFinite(r) || r < 0 || 2 * r > Math.min(w, h) + 1e-9) {
      throw new Refusal(`${who}: its corner radius "r" is at most half its width and height (${fraction(Math.min(w, h) / 2)}" here) and not below 0; left out it is ${asSize(v("CABLE_SLOT_R"))}.`);
    }
    const slot: SlotSpec = { x: sx, z: sz, w, h, r };
    if (o.about !== undefined) {
      const a = o.about;
      if (typeof a !== "string" || !a.trim() || a.length > 60 || NOT_IN_A_NAME.test(a) || [...a].some((ch) => ch.codePointAt(0) === 0x2014 /* by code point: a bundle must hold no spelling of it */)) {
        throw new Refusal(`${who}: "about" is a few words for the shop, as "behind the receiver": 60 letters at most, with no slash, colon, quote or other character a file name cannot hold.`);
      }
      slot.about = a.trim();
    }
    return slot;
  });
}

/** A stacked case (Client A 7): the mid rail's underside (the door bay's top) and the shelves above it, each a shelf's top above the floor. */
function readStack(x: unknown, f: Frame): StackSpec {
  if (!isObj(x)) throw new Refusal(`"stack" gives the mid rail's height and the shelves above it, for example { "mid": 30, "shelves": [31.75, 43.5] }.`);
  for (const k of Object.keys(x)) if (!["mid", "shelves"].includes(k)) throw new Refusal(`"stack" has no setting called "${k}" (it takes "mid" and "shelves").`);
  const mid = x.mid, minBay = 2 * v("STRAP_W") + v("PANEL_UNDER");
  if (typeof mid !== "number" || !Number.isFinite(mid) || mid < f.zb + minBay - 1e-9 || mid + 1 > f.zt - 1 + 1e-9) {
    throw new Refusal(`In "stack", "mid" is the height of the 1x1 mid rail's underside, the top of the door bay: between ${fraction(ceil16(f.zb + minBay))}" and ${fraction(f.zt - 2)}" in this case.`);
  }
  return { mid, shelves: x.shelves === undefined ? [] : readShelves(x.shelves, "Above the mid rail,", { ...f, zb: mid + 1 }) };
}

/** The drawer row (Client A 3): a face height and a number of equal drawers across the case between 2x1 stiles. */
function readDrawerRow(x: unknown, f: Frame): DrawerRowSpec {
  if (!isObj(x)) throw new Refusal(`"drawer_row" gives the row's face height and how many drawers, for example { "face": 6.5, "drawers": 2 }.`);
  for (const k of Object.keys(x)) if (!["face", "drawers", "handle", "fill"].includes(k)) throw new Refusal(`"drawer_row" has no setting called "${k}" (it takes "face", "drawers", "handle" and "fill").`);
  const n = x.drawers;
  if (typeof n !== "number" || !Number.isInteger(n) || n < 1) throw new Refusal(`In "drawer_row", "drawers" is how many drawers across the row, 1 or more, equal, between 2x1 stiles.`);
  const face = x.face;
  if (typeof face !== "number" || !Number.isFinite(face) || face <= 0) throw new Refusal(`In "drawer_row", "face" is the drawer row's face height in inches (its opening is the face less ${asSize(2 * v("DOOR_OVERLAP"))}).`);
  const minFace = 2 * v("STRAP_W") + v("PANEL_UNDER");
  if (face < minFace - 1e-9) throw new Refusal(`The drawer row's face (${fraction(face)}") is too short: it holds a ${fraction(face - v("PANEL_UNDER"))}" panel, too short for its top and bottom straps (R36). Make it at least ${fraction(minFace)}".`);
  const SW = v("STILE_W"), w = (f.ix1 - f.ix0 - 2 * SW - SW * (n - 1)) / n;
  if (w > maxDrawerBay() + 1e-9) {
    throw new Refusal(`Each drawer in the drawer row would be ${fraction(w)}" wide; a drawer is at most ${asSize(maxDrawerBay())}" wide: its face's straps are cut from the ${fraction(v("STRAP_BLANK"))}" strap blank (R36, R16). Give the row more drawers.`);
  }
  if (w - 2 * v("SLIDE_PLATE_T") - v("BOX_W_UNDER") <= 2 * v("BOX_SIDE_T") + 1e-9) throw new Refusal(`The drawer row's drawers would be ${fraction(w)}" wide, too narrow for a drawer box: give the row fewer drawers.`);
  const left = bayTopOf(f, { face, drawers: n, handle: "none", fill: "wood" }) - f.zb;
  if (left < 2 * v("STRAP_W") + v("PANEL_UNDER")) throw new Refusal(`The drawer row's ${fraction(face)}" face and its 2x1 rail leave ${fraction(Math.max(left, 0))}" below for the bays: make the row's face shorter or the case taller.`);
  const handle = x.handle ?? "stainless";
  if (handle !== "stainless" && handle !== "none") throw new Refusal(`In "drawer_row", "handle" is "stainless" (R38) or "none".`);
  const fill = x.fill ?? "wood";
  if (fill !== "wood" && fill !== "hrpo") throw new Refusal(`In "drawer_row", "fill" is "wood" or "hrpo"; no mesh on drawer faces (R12).`);
  return { face, drawers: n, handle, fill };
}

/** R48a: full 5" boards centred, equal fillers at both edges; boards = floor(width / 5). Returns the board widths, left to right. */
export function boardWidths(width: number): number[] {
  const B = v("BOARD_W");
  const n = Math.floor(width / B + 1e-9);
  const filler = (width - B * n) / 2;
  const fill = filler > 1e-6 ? [filler] : [];
  return [...fill, ...Array.from({ length: n }, () => B), ...fill];
}

/** A vertical plane a framed panel sits in: u runs across it (world X or Y), n points from its visible face into the piece. */
interface Plane { uAx: 0 | 1; nAx: 0 | 1; nSign: 1 | -1; face: number; u: Vec3; n: Vec3 }
const plane = (uAx: 0 | 1, nAx: 0 | 1, nSign: 1 | -1, face: number): Plane => {
  const u: Vec3 = uAx === 0 ? AX.x : AX.y;
  const n0: Vec3 = nAx === 0 ? AX.x : AX.y;
  return { uAx, nAx, nSign, face, u, n: nSign > 0 ? n0 : neg(n0) };
};
/** World box from across (a), height (z) and depth behind the face (d). */
const inPlane = (pl: Plane, a0: number, a1: number, z0: number, z1: number, d0: number, d1: number): Box => {
  const b = [0, 0, 0, 0, 0, 0];
  b[2 * pl.uAx] = a0; b[2 * pl.uAx + 1] = a1;
  const p0 = pl.face + pl.nSign * d0, p1 = pl.face + pl.nSign * d1;
  b[2 * pl.nAx] = Math.min(p0, p1); b[2 * pl.nAx + 1] = Math.max(p0, p1);
  b[4] = z0; b[5] = z1;
  return b as unknown as Box;
};
const inPlanePt = (pl: Plane, a: number, z: number, d: number): Vec3 => {
  const o = [0, 0, 0];
  o[pl.uAx] = a; o[pl.nAx] = pl.face + pl.nSign * d; o[2] = z;
  return o as unknown as Vec3;
};
const dotV = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * Builds the case through chunk 5d: the carcass (5a), the bay stiles front and back, a door over each
 * bay that has one, drawers in each bay that has them (5c), the two side panels, and the interior (floor,
 * dividers, backer). `params` holds the carcass settings plus "bays", "side_panels", "back" and "dividers".
 * Shelves are to come. `saved`: the design's saved moves, so a clash is judged where the parts end up. `own`: what a
 * template built on this case adds to it.
 */
export function build(params: Record<string, unknown>, saved: readonly Override[] = []): Carcass {
  const { parts, lines, frame } = draft(params, saved);
  return withNotes({ parts, frame }, lines);
}
/** The same build for the template on top of it, which writes the notes with its own. */
export function draft(params: Record<string, unknown>, saved: readonly Override[] = [], own?: Own): Drafted {
  const made = make(params, saved, own), { clashes, under } = made;
  const wrong = own?.judge(made.parts);
  if (wrong) throw new Refusal(wrong());
  // At minimum depth the front and back ledgers can meet. Check the actual
  // channels too, including a top run over the back gussets (R42, R63).
  const f = made.frame, room = f.backY - f.faceY - 2 - v("LEDGER_UNDER");
  if (room < v("LED_CHANNEL_W")) {
    const still = made.parts.filter((p) => !saved.some((o) => o.part === p.role || o.part === p.name));
    const shelf = still.some((p) => p.role.startsWith("light.run.") && p.role !== "light.run.top" &&
      still.some((r) => r.role === p.role.replace("light.run.", "ledger.") + ".B" && runsInto(boxesOf(p)[0]!, boxesOf(r)[0]!)));
    const top = still.find((p) => p.role === "light.run.top");
    const back = top && still.some((g) => g.shape === "sheet" && g.role.startsWith("top.gusset.back.") &&
      depthBetween(gussetFootprint(g), boxFootprint(boxesOf(top)[0]!)) > 0.002); // CAD: tolerance
    const short = made.parts.some((p) => p.role.startsWith("ledger.") && p.shape === "linear" && p.length <= 0);
    if (shelf || back || short) {
      const why = shelf ? "The LED channel under the shelf would run into its back ledger"
        : back ? "The LED channel under the top would run into a back gusset"
        : "The end ledger would have no length";
      const D = ceil16(f.D - room + (shelf || back ? v("LED_CHANNEL_W") : 1 / 16)); // CAD: next sixteenth
      let more = "";
      try { draft({ ...params, D }, saved, own); }
      catch (e) { if (!(e instanceof Refusal)) throw e; more = ` Then: ${e.message}`; }
      throw new Refusal(`${why}: make the case at least ${typed(D)}" deep.${more}`);
    }
  }
  if (under.length) {
    const { advice, sample } = underFix(params, saved, made.parts, under, own);
    // A shelf spans the depth, so changing its height does not change the sink places that clear a gusset.
    const more = clashes.some((c) => !c.own && !c.strip) ? ` ${clashFix(sample, saved, made.parts, clashes, own)}` : "";
    throw new Refusal(advice + more);
  }
  const named = ruled(clashes);
  if (named.length) {
    const lastRun = clashes.every((c) => c.strip) && !made.parts.some((p) => p.role.startsWith("light.run.") && p.role !== "light.run.top");
    const fix = clashFix(params, saved, made.parts, clashes, own);
    throw new Refusal(`${named.join(". ")}: ${fix}${lastRun ? ' If omitting the top run, leave "lights" out.' : ""}`);
  }
  return made;
}

/** The first of each rule's words. One with a part the design moves itself is left to the overlap check, as it always was. */
function ruled(clashes: readonly Clash[]): string[] {
  const rules = clashes.filter((c) => !c.own);
  const stripOnly = rules.every((c) => c.strip);
  return rules.filter((c, i) => rules.findIndex((o) => o.rail === c.rail && o.strip === c.strip) === i)
    .map((c) => c.strip && stripOnly ? `${c.why} (or leave "top" out of the lights' "runs")` : c.why);
}

/** The most two boxes may share up and down before the overlap check counts them, x by y in plan (runsInto). */
const mayShare = (x: number, y: number) => Math.min(Math.min(x, y) > 0.002 ? 0.002 : Infinity, 0.001 / (x * y)); // CAD: tolerance

/**
 * The heights from lo to hi at which boxes riding on a shelf's top (their z measured from it) run into none that stay
 * put: the ends themselves, not a grid's (review of step 2.33).
 */
function clearHeights(riding: readonly Box[], still: readonly Box[], lo: number, hi: number): [number, number][] {
  let free: [number, number][] = [[lo, hi]];
  for (const a of riding) for (const b of still) {
    const x = Math.min(a[1], b[1]) - Math.max(a[0], b[0]), y = Math.min(a[3], b[3]) - Math.max(a[2], b[2]); // CAD: a box's ends
    if (x <= 0 || y <= 0) continue;
    const z = mayShare(x, y);
    if (Math.min(a[5] - a[4], b[5] - b[4]) <= z) continue; // CAD: a box's ends
    const from = b[4] - a[5] + z, to = b[5] - a[4] - z; // CAD: a box's ends
    free = free.flatMap(([p, q]) => [...(p <= from ? [[p, Math.min(q, from)]] : []), ...(q >= to ? [[Math.max(p, to), q]] : [])] as [number, number][]);
  }
  return free;
}

/**
 * What to do about a shelf or a floor in a bowl (step 2.33): the shelf heights that are clear of everything, or the case
 * height and the sink depth that clear the floor, each found by building; then what is still wrong once that is done.
 */
function underFix(params: Record<string, unknown>, saved: readonly Override[], parts: readonly Part[], under: readonly Under[], own?: Own) {
  const P = readCase(params), C = readCarcass(P.carcass), f = frameOf(C);
  type Design = Record<string, unknown>;
  const tried = (p: Design) => { try { return make(p, saved, own); } catch (e) { if (e instanceof Refusal) return undefined; throw e; } };
  const sink = (bay: number) => P.bays[bay]!.sink!;
  const baysOf = (p: Design) => p.bays as Record<string, unknown>[];
  const words: string[] = [];
  /** Each thing the words say to change, in each of the ways they give. */
  const changes: ((p: Design) => Design)[][] = [], cleared = new Set<string>();
  const floored = (u: Under) => u.part.role.startsWith("floor.");
  for (const { part, bay } of under.filter((u, i) => floored(u) && under.findIndex((o) => floored(o) && o.bay === u.bay) === i)) {
    const s = sink(bay), top = topOf(part);
    const tall = ceil16(C.H + top - (f.fh - s.h)), deep = Math.floor((f.fh - top) * 16 + 1e-9) / 16; // CAD: sixteenths
    const taller = (p: Design) => ({ ...p, H: Math.max(tall, p.H as number) });
    const shallower = (p: Design) => ({ ...p, bays: baysOf(p).map((b, i) => (i === bay ? { ...b, sink: { ...(b.sink as object), h: deep } } : b)) });
    const clears = (p: Design) => { const c = tried(p); return !!c && !c.under.some((u) => floored(u) && u.bay === bay); };
    const fixes = [
      ...(clears(taller(params)) ? [{ say: `make the case at least ${typed(tall)}" tall`, change: taller }] : []),
      ...(deep > 0 && clears(shallower(params)) ? [{ say: `pick a sink at most ${typed(deep)}" deep`, change: shallower }] : []),
    ];
    words.push(`The sink in bay ${bay + 1} is ${typed(s.h)}" deep and would run into the floor under it, whose top is ${typed(top)}" up: ${fixes.map((x) => x.say).join(", or ") || "ask Dave"}.`);
    if (fixes.length) { changes.push(fixes.map((x) => x.change)); cleared.add("floor"); }
  }
  // A compartment's shelves at a time: they are its own, and each is as wide as it.
  segmentsOf(P).forEach((seg, k) => {
    const hit = under.filter((u) => u.part.role.startsWith(`shelf.${k + 1}.`));
    if (!hit.length) return;
    const has = segmentShelves(P, seg), bad = has.filter((h) => hit.some((u) => sameHeight(topOf(u.part), h)));
    const kept = has.filter((h) => !bad.includes(h)), isBad = (r: unknown) => typeof r === "number" && bad.some((h) => sameHeight(h, r));
    /** The design with these in place of the shelves in the bowl, their light runs moved with them. */
    const withShelves = (p: Design, at: readonly number[]): Design => {
      const list = [...kept, ...at];
      const q: Design = P.dividers.length
        ? { ...p, bays: baysOf(p).map((b, i) => (seg.includes(i) ? { ...b, shelves: list } : b)) }
        : { ...p, shelves: list, bays: baysOf(p).map(({ shelves: _, ...b }) => b) };
      const lights = q.lights as { runs?: unknown } | undefined;
      if (!Array.isArray(lights?.runs) || !lights.runs.some(isBad)) return q;
      const runs = [...lights.runs.filter((r) => !isBad(r)), ...at];
      return { ...q, lights: runs.length ? { ...lights, runs } : undefined };
    };
    const known = new Map<number, boolean>();
    // Clear: the shelf, its ledgers, its light run and any door catch that moved with it run into nothing.
    const clear = (h: number) => {
      const had = known.get(h);
      if (had !== undefined) return had;
      const c = kept.some((x) => sameHeight(x, h)) ? undefined : tried(withShelves(params, [h]));
      const moving = c && riders(c.parts, h);
      let ok = false;
      if (c && moving && !c.under.some((u) => u.catch && moving.has(u.part))) {
        const stayed = (p: Part) => parts.some((o) => o.role === p.role && String(boxesOf(o)) === String(boxesOf(p)));
        for (const p of c.parts) if (p.role.endsWith(".magnet") && !stayed(p)) moving.add(p);
        const rest = c.parts.filter((p) => !moving.has(p)).flatMap(boxesOf);
        ok = [...moving].flatMap(boxesOf).every((a) => !rest.some((b) => runsInto(a, b))) && saved.every((o) => fits(c.parts, o) || !fits(parts, o));
      }
      known.set(h, ok);
      return ok;
    };
    /** The shelf whose top is at h, its ledgers and its light run. */
    function riders(all: readonly Part[], h: number): Set<Part> | undefined {
      const shelf = all.find((p) => p.role.startsWith(`shelf.${k + 1}.`) && sameHeight(topOf(p), h));
      if (!shelf) return undefined;
      const key = shelf.role.slice("shelf.".length);
      return new Set(all.filter((p) => p === shelf || p.role.startsWith(`ledger.${key}.`) || p.role === `light.run.${key}`));
    }
    // The ends from the boxes, then asked of the builder: whole in sixteenths, fine where a range holds none.
    const whole: [number, number][] = [], fine: string[] = [];
    const probe = tried(withShelves(params, [bad[0]!])), moving = probe && riders(probe.parts, bad[0]!);
    if (probe && moving) {
      const riding = [...moving].flatMap(boxesOf).map(([x0, x1, y0, y1, z0, z1]): Box => [x0, x1, y0, y1, z0 - bad[0]!, z1 - bad[0]!]);
      const still = probe.parts.filter((p) => !moving.has(p) && !p.role.endsWith(".magnet")).flatMap(boxesOf);
      const lower = hit.find((u) => u.below)?.below;
      const start = lower && kept.includes(topOf(lower)) ? topOf(lower) : f.zb;
      for (const [a, b] of clearHeights(riding, still, start, f.zt)) {
        const i0 = Math.ceil(a * 16 - 1e-6), i1 = Math.floor(b * 16 + 1e-6); // CAD: the sixteenths in the range
        const some = i0 <= i1 ? [i0, i1, (i0 + i1) >> 1].find((i) => clear(i / 16)) : undefined; // CAD: in sixteenths
        /** The last clear sixteenth toward an end: the end, else short of what a door catch meets there. */
        const toward = (end: number, good: number) => {
          if (clear(end / 16)) return end; // CAD: in sixteenths
          let no = end, yes = good;
          while (Math.abs(yes - no) > 1) { const mid = (yes + no) >> 1; if (clear(mid / 16)) yes = mid; else no = mid; } // CAD: in sixteenths
          return yes;
        };
        if (some !== undefined) whole.push([toward(i0, some), toward(i1, some)]);
        else {
          const lo = Math.ceil(a * 1e4 - 1e-6) / 1e4, hi = Math.floor(b * 1e4 + 1e-6) / 1e4; // CAD: to four places, inside the range
          if (lo <= hi && clear(lo) && clear(hi)) fine.push(span(lo, hi));
        }
      }
    }
    const sinks = [...new Set(hit.filter((u) => !u.below && !u.catch).map((u) => u.bay))].sort((a, b) => a - b), one = sinks.length === 1, many = bad.length > 1, them = many ? "them" : "it";
    const bowl = Math.min(...sinks.map((b) => f.fh - sink(b).h));
    // Apart: the upper one's ledger stands clear of the lower shelf.
    const apart = () => { const shelf = hit[0]!.part, ledger = parts.find((p) => p.role.startsWith("ledger."))!; return ceil16(topOf(shelf) - bottomOf(shelf) + topOf(ledger) - bottomOf(ledger)); };
    // As many of them as those heights hold, that far apart, from the bottom and from the top, in sixteenths.
    const gap = many ? Math.round(apart() * 16) : 1, low: number[] = [], high: number[] = []; // CAD: sixteenths
    for (const [a, b] of whole) for (let i = Math.max(a, (low.at(-1) ?? -Infinity) + gap); i <= b && low.length < bad.length; i += gap) low.push(i);
    for (const [a, b] of [...whole].reverse()) for (let i = Math.min(b, (high.at(-1) ?? Infinity) - gap); i >= a && high.length < low.length; i -= gap) high.push(i);
    const at = whole.map(([a, b]) => span(a / 16, b / 16)).join(" or "), room = low.length; // CAD: in sixteenths
    const roomFor = sinks.length ? `there is room under ${one ? "it" : "them"} for only` : "there is room for only";
    const below = hit.find((u) => u.below)?.below;
    const problem = hit.some((u) => u.catch)
      ? `in ${segmentWords(seg)} would put the door catch magnet into the top rail`
      : below
      ? `in ${segmentWords(seg)} ${below.role.startsWith("floor.") ? `would leave too little room above the floor at ${typed(topOf(below))}" for the ledgers` : `would put a ledger into the shelf at ${typed(topOf(below))}"`}`
      : `would run into the ${one ? "sink" : "sinks"} in ${segmentWords(sinks)}, whose ${one ? "bowl comes" : "bowls come"} down to ${typed(Math.round(bowl * 1e4) / 1e4)}" up`; // CAD: to four places
    words.push(`The ${many ? "shelves" : "shelf"} at ${andList(bad.map((h) => `${typed(h)}"`))} ${problem}: `
      + (!at ? `${fine.length ? `no height on a 1/16 is clear of everything, only ${fine.join(" or ")}` : `no height for ${them} is clear of everything`}, so leave ${them} out${sinks.length ? ", or pick a shallower sink" : ""}.` // CAD: sixteenths
        : !many ? `put the shelf's top at ${at}, or leave it out.`
        : room === 1 ? `${roomFor} one, so keep one with its top at ${at}, or leave them out.`
        : `${room < bad.length ? `${roomFor} ${room}, so keep ${room} and ` : ""}put each one's top at ${at} (at least ${typed(apart())}" apart), or leave them out.`));
    // The lights name a shelf by its height, so a moved one is a second change.
    const runs = P.lights && P.lights.runs !== "all" ? P.lights.runs : [];
    const lit = bad.filter((h) => runs.some((r) => typeof r === "number" && sameHeight(r, h)));
    if (lit.length) {
      const names = andList(lit.map((h) => `${typed(h)}"`)), empties = runs.every(isBad) ? ` (leave "lights" out if "runs" then names nothing)` : "";
      words.push(at ? `Change the lights' "runs" too: the new height in place of ${names}, or take ${names} out with the shelf${empties}.` : `Take ${names} out of the lights' "runs" too${empties}.`);
    }
    changes.push([...(at ? [low, high].map((ways) => (p: Design) => withShelves(p, ways.map((i) => i / 16))) : []), (p: Design) => withShelves(p, [])]); // CAD: in sixteenths
    cleared.add(many ? "shelves" : "shelf");
  });
  // What the advice leaves wrong, taken each way it is given, is said now rather than at the next try.
  const wrongWith = (p: Design): string[] => {
    try {
      const c = make(p, saved, own), judged = own?.judge(c.parts);
      return judged ? [judged()] : ruled(c.clashes);
    } catch (e) { if (e instanceof Refusal) return [e.message]; throw e; }
  };
  const ways = Math.max(0, ...changes.map((c) => c.length));
  const examples = Array.from({ length: ways }, (_, w) => changes.reduce((p, c) => c[Math.min(w, c.length - 1)]!(p), params));
  const still = [...new Set(examples.flatMap(wrongWith))];
  if (still.some((w) => w.includes('or leave "top" out'))) words.push('If removing the top run leaves no runs, leave "lights" out.');
  if (still.length) words.push(`That clears the ${andList([...cleared])}, but still wrong: ${still.map((w) => w.replace(/\.$/, "")).join(". ")}.`);
  return { advice: words.join(" "), sample: examples[0] ?? params };
}

/** The case as asked, with what in it would run into a sink. saved: the design's own moves, made after the build. */
export function make(params: Record<string, unknown>, saved: readonly Override[] = [], own?: Own): Drafted & { clashes: Clash[]; under: Under[] } {
  const P = readCase(params);
  const C = readCarcass(P.carcass);
  let n = 0;
  const id = () => `p${++n}`;
  const base = draftCarcass(P.carcass, id, P.stack, own !== undefined);
  const f = base.frame;
  const parts = base.parts;
  const notes = base.lines;
  const clashes: Clash[] = [];
  const steel = { finish: C.finish, orderedBy: "Kyle or Tone" as const };
  const SQ: EndCut = { angle: 90 }, MITRE: EndCut = { angle: 45, long: "-z" };
  const Z: Vec3 = AX.z;
  const SW = v("STILE_W"), OV = v("DOOR_OVERLAP"), FR = v("DOOR_FRAME"), TA = v("ANGLE_T"), PT = v("PANEL_T");
  const U = v("PANEL_UNDER") / 2, SU = v("STRAP_UNDER") / 2, STW = v("STRAP_W");
  const wood = stock(C.panel_wood);
  const plankName = `${PLANK[C.panel_wood] ?? (wood.kind === "wood" ? wood.species : "Wood")} Plank ${fraction(PT)}`;
  const strapT = (() => { const s = stock("strap 1/8x1.5"); return s.kind === "strap" ? s.t : NaN; })();
  const t11 = (() => { const s = stock("sheet 11ga"); return s.kind === "sheet" ? s.t : NaN; })();
  const oh = f.zt - f.zb;
  // The bays' openings stop under a drawer row's 2x1 rail (Client A 3), else at the top rail.
  const zr = bayTopOf(f, P.drawer_row, P.stack), backTop = P.drawer_row || P.stack ? zr : f.backTop;

  const linear = (p: Omit<LinearPart, "id" | "shape" | "features" | "finish" | "orderedBy">): LinearPart => {
    const part: LinearPart = { id: id(), shape: "linear", ...steel, features: [], ...p };
    parts.push(part);
    return part;
  };
  const item = (role: string, assembly: string, stockId: string, where: string, bodies?: ItemBody[]): void => {
    const s = stock(stockId);
    if (s.kind !== "item") throw new Error(`${stockId} is not a bought item`);
    const it: ItemPart = { id: id(), shape: "item", role, assembly, name: s.label, stock: stockId, finish: "raw", process: "bought", orderedBy: s.orderedBy, where, qty: 1 };
    if (bodies) it.bodies = bodies;
    parts.push(it);
  };

  // ---- bay stiles, front and back: 2x1, 2 face forward, between the bays (case-goods-common section 2; back frame: the same members)
  const openings: [number, number][] = [];
  let x = f.ix0 + SW;
  P.bays.forEach((b, i) => {
    openings.push([x, x + b.w]);
    x += b.w;
    if (i < P.bays.length - 1) {
      for (const [side, y0, nm] of [["face", f.faceY, ""], ["back", f.backY - 1, "Back "]] as const) {
        linear({
          role: `${side}.stile.${i + 2}`, assembly: "Frame", name: `2x1 ${nm}Stile ${i + 2} ${decimal((side === "back" ? backTop : zr) - f.zb)}`, stock: "tube 2x1 16ga", process: "saw",
          where: "Stile, front + back", length: (side === "back" ? backTop : zr) - f.zb, place: boxFrame([x, x + SW, y0, y0 + 1, f.zb, side === "back" ? backTop : zr], AX.z, AX.x), ends: [SQ, SQ],
        });
      }
      x += SW;
    }
  });

  // ---- the interior's layout (R42; Brandon's fit rules of 18 Nov; Dave, 2026-12-08): panels side to side by "segment", one a bay
  // between dividers, or one for the whole case open through. A panel end is 1/4 off a side; at a divider it meets the next bay's
  // panel 1/16 apart straddling the divider, or stops 1/4 off the divider when nothing at its level lies beyond (Dave, 2026-12-08).
  const t16 = (() => { const s = stock("sheet 16ga"); return s.kind === "sheet" ? s.t : NaN; })();
  const depthY0 = f.faceY + 1, depthID = (f.backY - 1) - depthY0;            // between the face frame and the back frame (the side rail ID)
  const stileX = openings.slice(0, -1).map(([, x1]) => x1 + SW / 2);           // centre lines of the bay stiles, left to right
  // Behind the stiles the design names (every one for "dividers": true); the bays between two dividers share a compartment.
  const dividerX = P.dividers.map((s) => stileX[s - 2]!);
  const segs = [f.ix0, ...dividerX, f.ix1].slice(1).map((b, k) => [k === 0 ? f.ix0 : dividerX[k - 1]!, b] as [number, number]);
  const compartments = segmentsOf(P);
  const segBays = (k: number) => compartments[k]!;
  const segOf = (bay: number) => compartments.findIndex((c) => c.includes(bay));
  const segDrawers = (k: number) => segBays(k).every((i) => P.bays[i]!.drawers);
  const segShelves = (k: number) => segmentShelves(P, compartments[k]!);
  const play = v("FLOOR_END_PLAY"), g2 = v("FLOOR_SPLIT_GAP") / 2;
  const panelX = (k: number, has: (j: number) => boolean): [number, number] => [
    k === 0 ? segs[0]![0] + play : has(k - 1) ? segs[k]![0] + g2 : segs[k]![0] + t16 / 2 + play,
    k === segs.length - 1 ? segs[k]![1] - play : has(k + 1) ? segs[k]![1] - g2 : segs[k]![1] - t16 / 2 - play,
  ];

  // ---- a mitred frame of four members (R4): tube for doors (R36), angle for angle boxes and side panels (R34, R7);
  // each member's outer edge on the outside size, its depth running back from the face plane (R36: leg against the tube, flange at the front).
  const frame4 = (pl: Plane, stockId: string, a0: number, a1: number, z0: number, z1: number, rolePrefix: string,
    name: (pos: string, len: number) => string, assembly: string, where: string) => {
    const members: [string, Vec3][] = [["Bottom", Z], ["Top", neg(Z)], ["Left", pl.u], ["Right", neg(pl.u)]];
    for (const [pos, inward] of members) {
      const xDir = cross(pl.n, inward);
      let a: number, z: number, len: number;
      if (pos === "Bottom" || pos === "Top") { len = a1 - a0; z = pos === "Bottom" ? z0 : z1; a = dotV(xDir, pl.u) > 0 ? a0 : a1; }
      else { len = z1 - z0; a = pos === "Left" ? a0 : a1; z = xDir[2] > 0 ? z0 : z1; }
      linear({
        role: `${rolePrefix}.${pos.toLowerCase()}`, assembly, name: name(pos, len), stock: stockId, process: "saw", where,
        length: len, place: placement(inPlanePt(pl, a, z, 0), xDir, pl.n), ends: [MITRE, MITRE],
      });
    }
  };

  // ---- what an angle box holds (R34, R36, R43, R48a, R49b, R61): wood boards, a mesh sheet, a 16 ga HRPO sheet or a lite of glass at
  // OD - 5/8 each way, centred, behind the flange; wood and HRPO held by two straps (OD - 3/8) flush with the panel's top and bottom
  // edges (R36); glass taped and glued, no straps (R61).
  const fillBox = (pl: Plane, kind: DoorFill, a0: number, a1: number, z0: number, z1: number, prefix: string, label: string, strapLabel: string, assembly: string, what: string) => {
    const pa0 = a0 + U, pa1 = a1 - U, pz0 = z0 + U, pz1 = z1 - U;
    if (kind === "glass" || kind === "mirror") {
      // Bought cut to size (Brandon orders it), so a bought item shown for fit: one line per size on the hardware list. A mirror
      // (Client E vanity wall v2) is held as glass is (R61), sized like it (Dave's 8 Dec pick), 1/4 thick as the job drew it.
      const glass = kind === "glass";
      const w = pa1 - pa0, h = pz1 - pz0, s = stock(glass ? "glass 3/16 plate" : "mirror 1/4");
      if (s.kind !== "item") throw new Error(`${s.id} is not a bought item`);
      parts.push({ id: id(), shape: "item", role: `${prefix}.${kind}`, assembly, name: `${s.label} ${fraction(w)} x ${fraction(h)}`, stock: s.id, finish: "raw", process: "bought",
        orderedBy: s.orderedBy, where: `${glass ? "Glass" : "Mirror"}, ${what} (angle OD - ${asSize(v("PANEL_UNDER"))}), double-sided glass tape and a glue bead, no straps (R61)`, qty: 1,
        bodies: [{ name: `${glass ? "Glass 3/16 Plate" : "Mirror 1/4"} - ${label} ${decimal(w)}x${decimal(h)}`, what: kind, box: inPlane(pl, pa0, pa1, pz0, pz1, TA, TA + v(glass ? "GLASS_T" : "MIRROR_T")) }] });
      return;
    }
    if (kind === "mesh") {
      const w = pa1 - pa0, h = pz1 - pz0;
      const m: SheetPart = {
        id: id(), shape: "sheet", role: `${prefix}.mesh`, assembly, name: `#9 Expanded Mesh 1/8 - ${label} ${decimal(w)}x${decimal(h)}`,
        laser: "", stock: "mesh #9 1/8", process: "hand cut", ...steel, where: `Mesh, ${what} (angle OD - ${asSize(v("PANEL_UNDER"))}), hand cut, diamonds tall (R72)`,
        w, h, r: 0, place: boxFrame(inPlane(pl, pa0, pa1, pz0, pz1, TA, TA + v("MESH_T")), pl.u, Z), holes: [], notches: [], diamonds: "y",
      };
      parts.push(m);
      return;
    }
    let pt = PT;
    if (kind === "hrpo") {
      const w = pa1 - pa0, h = pz1 - pz0;
      pt = t16;
      const hp: SheetPart = {
        id: id(), shape: "sheet", role: `${prefix}.hrpo`, assembly, name: `16ga HRPO Panel - ${label} ${decimal(w)}x${decimal(h)}`,
        laser: what === "sides" ? "Side panel" : what === "back" ? "Back panel" : what === "doors" ? "Door panel" : "Drawer face panel", stock: "sheet 16ga", process: "laser", ...steel,
        where: `Panel, ${what}, 16 ga HRPO (angle OD - ${asSize(v("PANEL_UNDER"))}, R43), on two straps (R36)`,
        w, h, r: 0, place: boxFrame(inPlane(pl, pa0, pa1, pz0, pz1, TA, TA + t16), pl.u, Z), holes: [], notches: [],
      };
      parts.push(hp);
    }
    let a = pa0;
    if (kind !== "hrpo") boardWidths(pa1 - pa0).forEach((bw, k) => {
      const plank: PanelPart = {
        id: id(), shape: "panel", role: `${prefix}.plank.${k + 1}`, assembly, name: `${plankName} - ${label} ${decimal(bw)}x${decimal(pz1 - pz0)}`,
        stock: C.panel_wood, finish: "stain per job", process: "wood shop", orderedBy: "Brandon",
        where: `Panel board, ${what} (angle OD - ${asSize(v("PANEL_UNDER"))}, ${asSize(v("BOARD_W"))}" boards centred, R48a)`,
        w: bw, h: pz1 - pz0, place: boxFrame(inPlane(pl, a, a + bw, pz0, pz1, TA, TA + PT), pl.u, Z), grain: "vertical", mirrored: false,
      };
      parts.push(plank);
      a += bw;
    });
    const len = a1 - a0 - 2 * SU;
    for (const [pos, zb] of [["Bottom", pz0], ["Top", pz1 - STW]] as const) {
      linear({
        role: `${prefix}.strap.${pos.toLowerCase()}`, assembly, name: `1/8x1.5 Strap ${pos} - ${strapLabel} ${decimal(len)}`, stock: "strap 1/8x1.5", process: "saw",
        where: what === "doors" ? "Door panel strap, top + bottom" : what === "drawer faces" ? "Drawer face strap, top + bottom" : what === "back" ? "Back panel strap" : "Side panel strap", length: len,
        place: boxFrame(inPlane(pl, a0 + SU, a1 - SU, zb, zb + STW, TA + pt, TA + pt + strapT), pl.u, Z), ends: [SQ, SQ],
      });
    }
  };

  // ---- doors: overlay (R8), opening + 1/4 every side (R9), mitred 1x1 tube frame with the angle boxes inside (R36)
  // A pair (R58) is two doors over the halves of its opening either side of the centre tube, hinged left and right.
  const CT = v("DOOR_CENTRE_TUBE");
  interface DoorOf { b: BaySpec; i: number; door: DoorSpec; half: 0 | 1 | undefined }
  const doors = P.bays.flatMap((b, i): DoorOf[] => !b.door ? [] : b.door.pair
    ? [{ b, i, door: { ...b.door, hinge: "L" as const }, half: 0 as const }, { b, i, door: { ...b.door, hinge: "R" as const }, half: 1 as const }]
    : [{ b, i, door: b.door, half: undefined }]);
  const catches = new Map<string, number>();
  const labels = doors.length === 1 ? ["1"] : doors.length === 2 ? ["L", "R"] : doors.length === 3 ? ["L", "C", "R"] : doors.map((_, k) => String(k + 1));
  const front = plane(0, 1, 1, f.fy0);
  const fillName = (k: DoorFill) => k === "mesh" ? "Mesh" : k === "hrpo" ? "HRPO" : k === "glass" ? "Glass" : k === "mirror" ? "Mirror" : (PLANK[C.panel_wood] ?? "Wood");
  // One door over an opening ox0..ox1, zb..zt in a face frame whose front is at faceY, the door's face at fy0; shelfY the front
  // of the shelves behind it (R59 catches on the nearest). The case's doors and the wall unit's mirror doors are built here.
  // sharedTab: one of a flange pair, its magnet on the top tube closing on the tab the pair shares under the rail (DECISIONS 2026-12-11).
  interface DoorAt { door: DoorSpec; nm: string; /** The opening behind the door as the parts leave it, across and up. */ opening: () => number[]; /** The role its shelves' own go on from. */ shelfRole: string; role: string; ox0: number; ox1: number; zb: number; zt: number; faceY: number; fy0: number; shelfY: number; shelves: number[];
    asm: { doors: string; hinges: string; catches: string }; sharedTab?: true }
  const makeDoor = ({ door, nm, opening, shelfRole, role, ox0, ox1, zb, zt, faceY, fy0, shelfY, shelves, asm, sharedTab }: DoorAt) => {
    const face = plane(0, 1, 1, fy0);
    const a0 = ox0 - OV, a1 = ox1 + OV, z0 = zb - OV, z1 = zt + OV;
    frame4(face, "tube 1x1 16ga", a0, a1, z0, z1, `${role}.tube`, (pos, len) => `1x1 Tube - ${nm} ${pos} ${decimal(len)} LP`, asm.doors,
      "Door frame (1x1 tube)");
    const names = door.boxes.map((bx) => fillName(bx.fill));
    let zc = z0 + FR;
    door.boxes.forEach((bx, j) => {
      const many = door.boxes.length > 1;
      const dup = names.filter((x) => x === names[j]).length > 1;
      const boxLabel = many ? ` ${names[j]} Box${dup ? ` ${j + 1}` : ""}` : "";
      frame4(face, "angle 1x1x1/8", a0 + FR, a1 - FR, zc, zc + bx.h, `${role}.box${j + 1}.frame`, (pos, len) => `1x1x1/8 Angle - ${nm}${boxLabel} ${pos} ${decimal(len)} LP`, asm.doors,
        "Door angle box");
      fillBox(face, bx.fill, a0 + FR, a1 - FR, zc, zc + bx.h, `${role}.box${j + 1}`, nm, `${nm}${many ? ` ${names[j]}${dup ? ` ${j + 1}` : ""}` : ""}`, asm.doors, "doors");
      zc += bx.h;
    });

    // Hinges (R52): the 80 mm weld-on bullet hinge, 2.5 from the door's top and bottom, a third centred over 60";
    // on the 2x1 stile beside the hinge edge (R3). Overlay mounting (client-d-v2-hinges.py): the barrel beside the
    // door's edge, behind its face; the door half's ridge on the door's edge, the frame half's on the stile's face.
    const reach = v("HINGE_RIDGE") - v("HINGE_BARREL") / 2, r = v("HINGE_BARREL") / 2, half = v("HINGE_L") / 2, bush = v("HINGE_BUSHING") / 2;
    const edge = door.hinge === "L" ? a0 : a1, sx = door.hinge === "L" ? 1 : -1;
    const ca = edge - sx * reach, cy = faceY - reach;
    const dh = z1 - z0;
    const joints: [string, number][] = [["Bottom", z0 + v("HINGE_FROM_END")], ...(dh > v("HINGE_THIRD_OVER") ? [["Middle", (z0 + z1) / 2] as [string, number]] : []), ["Top", z1 - v("HINGE_FROM_END")]];
    for (const [pos, j] of joints) {
      const hn = `Hinge 80mm (Parts: Gerarden Weld-On Bullet Hinge 80mm (FSP080 size)) - ${nm} ${pos}`;
      const box = (a: [number, number], y: [number, number], z: [number, number]): Box => [a[0], a[1], y[0], y[1], z[0], z[1]];
      item(`${role}.hinge.${pos.toLowerCase()}`, asm.hinges, "hinge 80mm", "door hinge, welded to the 2x1 stile and the door's tube (R3, R52)", [
        { name: `${hn} - door half`, what: "door half", box: box(sx > 0 ? [ca - r, ca + reach] : [ca - reach, ca + r], [cy - r, cy + r], [j + bush, j + half]) },
        { name: `${hn} - frame half (pin)`, what: "frame half", box: box([ca - r, ca + r], [cy - r, cy + reach], [j - half, j + v("HINGE_PIN_UP")]) },
        { name: `${hn} - brass bushing`, what: "bushing", box: box([ca - r, ca + r], [cy - r, cy + r], [j - bush, j + bush]) },
      ]);
    }

    // Catch (R59): the magnet on its bolt in the latch-side door tube, at the door's mid-height, closing on an 11 ga
    // tab welded to the latch stile. Placed as the house modelled it. With a steel shelf behind the door the magnet catches on
    // the shelf instead, at the shelf's height, the bolt run out to the shelf's front edge, and there is no tab (R59, section 6);
    // of several shelves, the one nearest the door's mid-height.
    // A flange pair's magnets sit on the top tube's centre line, closing on the tab the pair shares under the rail (Client A's
    // tower: z 29.5 to 30 on a door 3.75 to 30.25; DECISIONS 2026-12-11), a steel shelf behind it or not ("Shared tab, as Client A").
    const mr = v("MAGNET_D") / 2, mt = v("MAGNET_T");
    const behind = sharedTab ? [] : shelves;
    const catchShelf = behind.length ? [...behind].sort((p, q) => Math.abs(p - (z0 + z1) / 2) - Math.abs(q - (z0 + z1) / 2) || p - q)[0] : undefined;
    const zm = sharedTab ? z1 - FR / 2 : catchShelf === undefined ? (z0 + z1) / 2 : catchShelf - t16 / 2;
    if (catchShelf !== undefined && zm + mr > zt) catches.set(`${role}.magnet`, catchShelf);
    const my0 = catchShelf === undefined ? faceY : shelfY - mt;
    const latchIn = door.hinge === "L" ? ox1 : ox0, ma = door.hinge === "L" ? a1 - FR / 2 : a0 + FR / 2;
    item(`${role}.magnet`, asm.catches, "magnet bolt", sharedTab ? "door catch, in the latch-side door tube at the top, closing on the pair's shared tab (R59; Dave, 2026-12-11)"
      : catchShelf === undefined ? "door catch, in the latch-side door tube (R59)" : "door catch, in the latch-side door tube, closing on the shelf (R59)", [
      { name: `Door Catch Magnet 1/2 on 1/4-20 Bolt - ${nm}`, what: "magnet", box: [ma - mr, ma + mr, my0, my0 + mt, zm - mr, zm + mr] },
    ]);
    const tw = v("MAGNET_TAB_W"), th = v("MAGNET_TAB_H");
    if (catchShelf === undefined && !sharedTab) {
    const ta0 = door.hinge === "L" ? latchIn - tw : latchIn;
    const tab: SheetPart = {
      id: id(), shape: "sheet", role: `${role}.tab`, assembly: asm.catches, name: `11ga Magnet Tab ${decimal(tw)}x${decimal(th)} - ${nm}`,
      laser: "Magnet Tab", stock: "sheet 11ga", process: "laser", ...steel, where: "Magnet tab, welded to the latch stile (R59)",
      w: tw, h: th, r: 0, place: boxFrame([ta0, ta0 + tw, faceY + mt, faceY + mt + t11, zm - th / 2, zm + th / 2], AX.x, AX.z), holes: [], notches: [],
    };
    parts.push(tab);
    }
    // Handle (R38; DECISIONS 2026-12-08 "Latch side, mid-height"): the Stainless Handle on the latch tube's centre line, at the
    // door's mid-height, the bar vertical, its posts standing off the door's face toward the front (client-d-mae-media-console-v2.py door()).
    if (door.handle === "stainless") {
      const KE = v("HANDLE_KITCHEN_END") + v("HANDLE_BAR_L") / 2;
      const hz = P.kitchen === "base" ? z1 - KE : P.kitchen === "upper" ? z0 + KE : (z0 + z1) / 2;
      const hx = door.hinge === "L" ? a1 - FR / 2 : a0 + FR / 2, hy = fy0, hr = v("HANDLE_D") / 2, pc = v("HANDLE_POST_CTRS") / 2;
      const hn = `Stainless Handle - ${nm}`;
      const post = (z: number): Box => [hx - hr, hx + hr, hy - v("HANDLE_POST_H"), hy, z - hr, z + hr];
      item(`${role}.handle`, "Hardware", "handle stainless", "door, vertical on the latch tube at mid-height (R38; Dave, 2026-12-08)", [
        { name: `${hn} - post (bottom)`, what: "post", box: post(hz - pc) },
        { name: `${hn} - post (top)`, what: "post", box: post(hz + pc) },
        { name: `${hn} - bar`, what: "bar", box: [hx - hr, hx + hr, hy - v("HANDLE_BAR_UP") - v("HANDLE_D"), hy - v("HANDLE_BAR_UP"), hz - v("HANDLE_BAR_L") / 2, hz + v("HANDLE_BAR_L") / 2] },
      ]);
    }
    // The shelf the magnet closes on, while it is still behind it.
    const caughtAt = () => {
      const s = boxOf(parts, `${shelfRole}.${shelves.indexOf(catchShelf!) + 1}`)!;
      return Math.abs(s[5] - catchShelf!) < EPS && Math.abs(s[2] - shelfY) < EPS && s[0] < ma && s[1] > ma ? `magnet catching on the shelf at ${told([s[5] - floorOf(parts)])}` : `magnet ${DRAWN}, its shelf moved away`; // CAD: a box's ends, by index
    };
    const size = (of: string, way: 0 | 2) => told([extent(parts, ofRole(`${role}.${of}`), way, role.startsWith("wall.") ? WALL_POSTS : LEGS)]), open = () => by(opening().map((x) => told([x])));
    notes.push(() => `${nm}: ${by([size("tube", 0), size("tube", 2)])} over ${open() === DRAWN ? `an opening ${DRAWN}` : an(`${open()} opening`)}, hinged ${door.hinge === "L" ? "left" : "right"} on ${joints.length} hinges; `
      + `angle boxes bottom to top ${door.boxes.map((bx, j) => `${bx.fill === "hrpo" ? "HRPO" : fillName(bx.fill).toLowerCase()} ${size(`box${j + 1}.frame`, 2)}`).join(", ")}; `
      + `${sharedTab ? "magnet on the top tube, catching on the pair's shared tab under the rail" : catchShelf === undefined ? "magnet catch on the latch stile" : caughtAt()}; `
      + `${door.handle === "stainless" ? `stainless handle, vertical on the latch tube ${P.kitchen === "base" ? "near the door's top (a kitchen base, R38)" : P.kitchen === "upper" ? "near the door's bottom (a kitchen upper, R38)" : "at mid-height"}` : "no handle"}.`);
  };
  // A door lies over the front frame alone: what stands behind it narrows its bay, not its opening. A bay's openings, two with a pair's centre tube between them.
  const openIn = (i: number): Room[] => {
    const ends = (k: number) => boxesAt(parts, k && k < P.bays.length ? ofRole(`face.stile.${k + 1}`) : new RegExp(`^(face\\.stile\\.|frame\\.leg\\.F)${k ? "R" : "L"}$`));
    const row = [...P.bays, null].flatMap((b, k) => [{ k, boxes: ends(k) }, ...(b ? [{ k, boxes: boxesAt(parts, ofRole(`face.centre.${k + 1}`)) }] : [])]).filter((g) => g.boxes.length);
    return rooms(row.map((g) => g.boxes), 0, boxesAt(parts, FACE)).filter((_, k) => row[k]!.k === i);
  };
  /** The whole opening of a bay, through its centre tube. */
  const across = (i: number) => { const r = openIn(i); return r.every((x) => x.size > 0) ? r.at(-1)!.x1 - r[0]!.x0 : 0; };
  const oneDoor = (i: number) => told([across(i)], () => `${dimensionSize(across(i) + 2 * OV)}" wide`);
  doors.forEach(({ i, door, half }, k) => {
    const L = labels[k]!;
    const [b0, b1] = openings[i]!, cx = (b0 + b1) / 2;
    const flange = door.pair === "flange";
    // A flange pair (Client A 8): no centre member, each door's inner edge 1/16 off the opening's centre (his tower: 1/8 apart), so its
    // "opening" there stops 1/4 (the overlay) short of that edge.
    const mid = flange ? v("DOOR_PAIR_GAP") / 2 + OV : CT / 2;
    const [ox0, ox1] = half === undefined ? [b0, b1] : half === 0 ? [b0, cx - mid] : [cx + mid, b1];
    if (half === 0 && flange) {
      const R = labels[k + 1]!;
      // The flange (DECISIONS 2026-12-10, Client A 8; 2026-12-11): 1 wide, laser cut from 1/8 plate (Dave: "that flange is cut from
      // 1/8" steel"; a 1/8 strap's 58 blank is too short for a door; "Laser from 1/8 plate", 2026-12-11), welded onto the back of the
      // left door so a full 1/2 laps behind the right one past the 1/8 gap ("Lap a full 1/2", 2026-12-11: 3/8 on the left door), from
      // 1/4 over the opening's bottom to 3/4 under its top (clear of the magnets and the tab).
      const ps = stock("plate 1/8"), ft = ps.kind === "sheet" ? ps.t : NaN, fw = v("PAIR_FLANGE_W");
      const fx1 = cx + v("DOOR_PAIR_GAP") / 2 + v("PAIR_FLANGE_LAP"), fz0 = f.zb + v("PAIR_FLANGE_BOTTOM"), fz1 = zr - v("PAIR_FLANGE_TOP");
      const on = fraction(fw - v("PAIR_FLANGE_LAP") - v("DOOR_PAIR_GAP"));
      parts.push({
        id: id(), shape: "sheet", role: `door.${L}.flange`, assembly: "Doors", name: `1/8 Flange ${decimal(fw)}x${decimal(fz1 - fz0)} - Door ${L}`,
        laser: "Door Flange", stock: "plate 1/8", process: "laser", ...steel,
        where: `Door pair flange, welded ${on} onto the back of Door ${L}, lapping a full ${asSize(v("PAIR_FLANGE_LAP"))} behind Door ${R} (Dave, DECISIONS 2026-12-10 Client A 8 and 2026-12-11)`,
        w: fw, h: fz1 - fz0, r: 0, place: boxFrame([fx1 - fw, fx1, f.faceY, f.faceY + ft, fz0, fz1], AX.x, AX.z), holes: [], notches: [],
      });
      // His shared tab: 11 ga, 2-1/2 x 1-1/4, centred on the opening, welded under the rail 1/8 behind the doors (the magnets' depth).
      const tw = v("PAIR_TAB_W"), th = v("PAIR_TAB_H"), mt = v("MAGNET_T");
      parts.push({
        id: id(), shape: "sheet", role: `door.${L}-${R}.tab`, assembly: "Door Catches", name: `11ga Magnet Tab ${decimal(tw)}x${decimal(th)} under the Rail (both doors) - Door ${L} and ${R}`,
        laser: "Pair Magnet Tab", stock: "sheet 11ga", process: "laser", ...steel, where: "Magnet tab for both doors of the pair, welded under the rail (R59; Client A's tower, Dave 2026-12-11)",
        w: tw, h: th, r: 0, place: boxFrame([cx - tw / 2, cx + tw / 2, f.faceY + mt, f.faceY + mt + t11, zr - th, zr], AX.x, AX.z), holes: [], notches: [],
      });
      notes.push(() => {
        const [l, r] = [L, R].map((d) => boxesAt(parts, ofRole(`door.${d}.tube`))) as [Box[], Box[]], flap = boxesAt(parts, ofRole(`door.${L}.flange`));
        const [x0, x1] = [Math.max(...l.map((b) => b[1])), Math.min(...r.map((b) => b[0]))], on = inPlace([...l, ...r, ...flap], 0) ? flap[0]! : [x0, x1] as const;
        return `Bay ${i + 1}: a pair of doors meeting ${told([roomBetween(l, r, 0)], (s) => `${s} apart`)} with no centre member; a 1/8 x ${asSize(v("PAIR_FLANGE_W"))} flange welded ${told([x0 - on[0]])} onto the back of Door ${L} laps ${told([on[1] - x1], (s) => `a full ${s}`)} behind Door ${R}, so Door ${R} opens first `
          + `(R58: one door would be ${oneDoor(i)}; Client A's tower, Dave 2026-12-10 and 2026-12-11). Both magnets close on one 11 ga tab under the rail.`;
      });
    }
    if (half === 0 && !flange) {
      linear({ role: `face.centre.${i + 1}`, assembly: "Frame", name: `1x1 Door Center ${decimal(zr - f.zb)}`, stock: "tube 1x1 16ga", process: "saw",
        where: "Door pair centre tube, in the face frame rail to rail at the bay's centre (R58; Client B base, Dave 2026-12-10)",
        length: zr - f.zb, place: boxFrame([cx - CT / 2, cx + CT / 2, f.faceY, f.faceY + 1, f.zb, zr], AX.z, AX.x), ends: [SQ, SQ] });
      notes.push(() => `Bay ${i + 1}: a pair of doors meeting on a 1x1 centre tube (R58: one door would be ${oneDoor(i)}; Client B base v8 r2, Dave 2026-12-10).`);
    }
    // Each of a pair has its side of the centre tube, or of the opening's middle where there is none.
    const opening = () => {
      const all = openIn(i), { x0, x1 } = { x0: all[0]!.x0, x1: all.at(-1)!.x1 };
      const rails = ["bottom", ...(P.stack ? ["mid"] : P.drawer_row ? ["drawerrow"] : []), "top"].map((name) => faceRails(parts, name).filter((r) => r[0] < x1 && r[1] > x0));
      return [half !== undefined && flange ? across(i) / 2 - mid : all[half ?? 0]!.size, rooms(rails, 2, boxesAt(parts, FACE))[0]!.size];
    };
    makeDoor({ door, opening, shelfRole: `shelf.${segOf(i) + 1}`, nm: doors.length === 1 ? "Door" : `Door ${L}`, role: `door.${L}`, ox0, ox1, zb: f.zb, zt: zr, faceY: f.faceY, fy0: f.fy0,
      // A magnet catches on a steel shelf only (R59, section 6): behind wood shelves the door keeps its tab on the latch stile.
      shelfY: depthY0, shelves: P.shelf === "wood" ? [] : segShelves(segOf(i)), asm: { doors: "Doors", hinges: "Hinges", catches: "Door Catches" }, ...(flange ? { sharedTab: true as const } : {}) });
  });

  // ---- drawers (case-goods-common section 3; R14 to R16, R33, R36, R38, R53; Dave's 5c answers of 2026-12-08), placed as
  // the house helper slide_plates_and_box and the Client E coffee bar v1. Rows top to bottom, each opening = face - 1/2,
  // 1x1 rails between them in the face frame and the back frame (5c Q4).
  const bd = boxDepth(f);
  const drawerBays = P.bays.map((b, i) => ({ b, i })).filter((d) => d.b.drawers);
  const rowNames = (n: number) => n === 1 ? [""] : n === 2 ? [" Top", " Bottom"] : n === 3 ? [" Top", " Mid", " Bottom"] : Array.from({ length: n }, (_, k) => ` ${k + 1}`);
  const PLT = v("SLIDE_PLATE_T"), PLH = v("SLIDE_PLATE_H"), RH = v("DRAWER_RAIL_H");
  const py0 = f.faceY + v("SLIDE_PLATE_SHORT") / 2, py1 = f.backY - v("SLIDE_PLATE_SHORT") / 2;
  const by0 = f.faceY + 1;
  const boxStock = stock("drawer box");
  if (boxStock.kind !== "item") throw new Error("drawer box is not a bought item");
  // One drawer in an opening ox0..ox1 x rz0..rz1: its slide plates, face, box, slides, strap and handle.
  const makeDrawer = (nm: string, role: string, ox0: number, ox1: number, rz0: number, rz1: number, dr: Pick<DrawerSpec, "handle" | "fill">): ItemPart => {
    // Slide plates (R16): 1/8 x 1-5/8 on the rail, against each stile, the face-frame outside depth - 1/2, saw cut from the stock blank.
    for (const [s, x0] of [["L", ox0], ["R", ox1 - PLT]] as const) {
      linear({
        role: `${role}.plate.${s}`, assembly: "Drawers", name: `1/8 Slide Plate ${nm} ${s} ${decimal(py1 - py0)}x${decimal(PLH)}`, stock: "slide plate 1/8x1-5/8", process: "saw",
        where: `Slide plate, cut from the ${bd}in Blum mount blank (R16)`, length: py1 - py0, place: boxFrame([x0, x0 + PLT, py0, py1, rz0, rz0 + PLH], AX.y, AX.z), ends: [SQ, SQ],
      });
    }
    // Face (section 3, Dave 2026-11-09): a mitred angle frame only, the opening + 1/4 every side, with the panel of vertical boards and its straps.
    const a0 = ox0 - OV, a1 = ox1 + OV, z0 = rz0 - OV, z1 = rz1 + OV;
    frame4(front, "angle 1x1x1/8", a0, a1, z0, z1, `${role}.face.frame`, (pos, len) => `1x1x1/8 Angle - ${nm} ${pos} ${decimal(len)} LP`, "Drawers", "Drawer face frame (angle only)");
    fillBox(front, dr.fill, a0, a1, z0, z1, `${role}.face`, nm, nm, "Drawers", "drawer faces");
    // Box (R14, R53): maple dovetail, the opening between the plates - 13/32 wide, the opening - 1 tall, 1/2 above the rail, behind the face frame.
    const bx0 = ox0 + PLT + v("BOX_W_UNDER") / 2, bw = ox1 - ox0 - 2 * PLT - v("BOX_W_UNDER"), bh = rz1 - rz0 - v("BOX_H_UNDER"), bz0 = rz0 + v("BOX_UP");
    const st = v("BOX_SIDE_T"), bt = v("BOX_BOTTOM_T"), bu = v("BOX_BOTTOM_UP"), dep = bd!;
    // Body names as the house helper writes them (kjcommon.py slide_plates_and_box: sizes to 3 decimals).
    const d3 = (x: number) => String(Number(x.toFixed(3)));
    const mb = (what: string, nmPart: string, box: Box): ItemBody => ({ name: `Maple Drawer ${nmPart} ${nm} ${what}`, what: nmPart.split(" ")[0]!.toLowerCase(), box });
    const boxItem: ItemPart = {
      id: id(), shape: "item", role: `${role}.box`, assembly: "Drawers", name: `Drawer box ${orderedSize(bw)}w x ${orderedSize(dep)}d x ${orderedSize(bh)}h`, stock: "drawer box", finish: "raw", process: "bought",
      orderedBy: boxStock.orderedBy,
      where: "Drawer box, maple dovetail, ordered W x D x H (R14, R53)", qty: 1,
      bodies: [
        mb(`${d3(dep)}x${d3(bh)}`, "Side", [bx0, bx0 + st, by0, by0 + dep, bz0, bz0 + bh]),
        mb(`${d3(dep)}x${d3(bh)}`, "Side", [bx0 + bw - st, bx0 + bw, by0, by0 + dep, bz0, bz0 + bh]),
        mb(`${d3(bw - 2 * st)}x${d3(bh)}`, "Front", [bx0 + st, bx0 + bw - st, by0, by0 + st, bz0, bz0 + bh]),
        mb(`${d3(bw - 2 * st)}x${d3(bh)}`, "Back", [bx0 + st, bx0 + bw - st, by0 + dep - st, by0 + dep, bz0, bz0 + bh]),
        mb(`${d3(bw - 2 * st)}x${d3(dep - 2 * st)}`, `Bottom ${fraction(bt)}`, [bx0 + st, bx0 + bw - st, by0 + st, by0 + dep - st, bz0 + bu, bz0 + bu + bt]),
      ],
    };
    parts.push(boxItem);
    item(`${role}.slides`, "Drawers", `slide ${dep}`, `Drawer slides, a pair on the slide plates (R15)`);
    // The 1.5 strap under the box (section 3), on the bay's centre line, the box's depth.
    const xc = (ox0 + ox1) / 2;
    linear({
      role: `${role}.boxstrap`, assembly: "Drawers", name: `1/8x1.5 Drawer Strap ${nm} ${decimal(dep)}`, stock: "strap 1/8x1.5", process: "saw",
      where: "Strap under the drawer box (case-goods-common section 3)", length: dep, place: boxFrame([xc - STW / 2, xc + STW / 2, by0, by0 + dep, bz0 - strapT, bz0], AX.y, AX.x), ends: [SQ, SQ],
    });
    // Handle (R38): the Stainless Handle centred on the face, horizontal, at the face's mid-height (Client E coffee bar v1). A face
    // wider than 30 gets two, each a quarter of the opening in from its side (Dave 2026-12-11, "Two handles over 30": Client A's
    // base long drawers, his 42-1/2 faces with handles at x 15-1/2 and 36-1/2 over the 5 to 47 opening).
    if (dr.handle === "stainless") {
      const hy = f.fy0, hz = (z0 + z1) / 2, hr = v("HANDLE_D") / 2, pc = v("HANDLE_POST_CTRS") / 2;
      const two = a1 - a0 > v("DRAWER_TWO_HANDLES_OVER") + 1e-9, q = (ox1 - ox0) / 4;
      const at: [string, string, number][] = two ? [[".L", " (left)", ox0 + q], [".R", " (right)", ox1 - q]] : [["", "", xc]];
      for (const [rs, ns, hx] of at) {
        const hn = `Stainless Handle - ${nm}${ns}`;
        const post = (x: number): Box => [x - hr, x + hr, hy - v("HANDLE_POST_H"), hy, hz - hr, hz + hr];
        item(`${role}.handle${rs}`, "Hardware", "handle stainless", two ? `drawer, one of two, a quarter of the opening in from the ${ns.slice(2, -1)} side, horizontal at the face's mid-height (R38; Dave, 2026-12-11)`
          : "drawer, centred and horizontal at the face's mid-height (R38)", [
          { name: `${hn} - post (left)`, what: "post", box: post(hx - pc) },
          { name: `${hn} - post (right)`, what: "post", box: post(hx + pc) },
          { name: `${hn} - bar`, what: "bar", box: [hx - v("HANDLE_BAR_L") / 2, hx + v("HANDLE_BAR_L") / 2, hy - v("HANDLE_BAR_UP") - v("HANDLE_D"), hy - v("HANDLE_BAR_UP"), hz - hr, hz + hr] },
        ]);
      }
    }
    return boxItem;
  };
  /** A box's width in the notes: all of it, and as the cut list orders it, to two decimals (R53), when that is not all of it. */
  const boxWide = (box: ItemPart): string => {
    const [w] = boxSize(box);
    return `${dimensionSize(w)} wide${String(orderedSize(w)) === decimal(w) ? "" : ` (ordered as ${orderedSize(w)})`}`;
  };
  for (const { b, i } of drawerBays) {
    const dr = b.drawers!;
    const [ox0, ox1] = openings[i]!;
    const bayNm = drawerBays.length === 1 ? "Drawer" : `Drawer ${i + 1}`;
    const rows = rowNames(dr.faces.length);
    let zTop = zr, box!: ItemPart;
    dr.faces.forEach((fh, k) => {
      const nm = `${bayNm}${rows[k]}`, role = `drawer.${i + 1}-${k + 1}`;
      const rz1 = zTop, rz0 = zTop - (fh - 2 * OV);
      // The rail under this row (none under the bottom row, which sits on the bottom rail).
      if (k < dr.faces.length - 1) {
        for (const [side, y0, label] of [["face", f.faceY, "Front"], ["back", f.backY - 1, "Back"]] as const) {
          linear({
            role: `${side}.drawerrail.${i + 1}.${k + 1}`, assembly: "Frame", name: `1x1 Drawer Rail ${label} z${decimal(rz0 - RH)} ${decimal(ox1 - ox0)}`, stock: "tube 1x1 16ga", process: "saw",
            where: "Drawer rail, front + back (R33)", length: ox1 - ox0, place: boxFrame([ox0, ox1, y0, y0 + 1, rz0 - RH, rz0], AX.x, AX.y), ends: [SQ, SQ],
          });
        }
      }
      box = makeDrawer(nm, role, ox0, ox1, rz0, rz1, dr);
      zTop = rz0 - RH;
    });
    notes.push(() => `${bayNm}s: ${dr.faces.length} in bay ${i + 1}, faces top to bottom ${dr.faces.map((_, k) => told([extent(parts, ofRole(`drawer.${i + 1}-${k + 1}.face.frame`), 2, LEGS)])).join(", ")}; boxes ${boxWide(box)}, ${bd}" deep on ${bd}" Blum slides, `
      + `on 1/8 slide plates ${dimensionSize(py1 - py0)} long; ${dr.handle === "stainless" ? "stainless handle centred on each face" : "no handles"}.`);
  }
  // ---- the drawer row across the top (Client A 3, DECISIONS 2026-12-10): a 2x1 rail under it front and back between the end
  // stiles, its drawers equal between 2x1 stiles from the rail to the top rail, each drawer as a bay's (its face the opening + 1/4).
  if (P.drawer_row) {
    const row = P.drawer_row, n = row.drawers, RR = v("DRAWER_ROW_RAIL_H");
    const rx0 = f.ix0 + SW, rx1 = f.ix1 - SW, rz0 = zr + RR, rz1 = f.zt, dw = (rx1 - rx0 - SW * (n - 1)) / n;
    for (const [side, y0, label] of [["face", f.faceY, "Front"], ["back", f.backY - 1, "Back"]] as const) {
      linear({ role: `${side}.rail.drawerrow`, assembly: "Frame", name: `2x1 ${label} Drawer Rail (under the drawer row) ${decimal(rx1 - rx0)}`, stock: "tube 2x1 16ga", process: "saw",
        where: "Drawer row rail, front + back, between the end stiles (Client A 3)", length: rx1 - rx0, place: boxFrame([rx0, rx1, y0, y0 + 1, zr, rz0], AX.x, AX.z), ends: [SQ, SQ] });
      for (let k = 1; k < n; k++) {
        const sx = rx0 + k * dw + (k - 1) * SW;
        linear({ role: `${side}.stile.row${k}`, assembly: "Frame", name: `2x1 ${label} Drawer ${n === 2 ? "Center Stile" : `Stile ${k}`} ${decimal(rz1 - rz0)}`, stock: "tube 2x1 16ga", process: "saw",
          where: "Stile between the row's drawers, front + back (Client A 3)", length: rz1 - rz0, place: boxFrame([sx, sx + SW, y0, y0 + 1, rz0, rz1], AX.z, AX.x), ends: [SQ, SQ] });
      }
    }
    const tags = n === 1 ? [""] : n === 2 ? ["L", "R"] : n === 3 ? ["L", "C", "R"] : Array.from({ length: n }, (_, k) => String(k + 1));
    const boxes = tags.map((t, k) => {
      const ox0 = rx0 + k * (dw + SW);
      return makeDrawer(`Drawer Long${t ? ` ${t}` : ""}`, `drawer.row${t ? `-${t}` : ""}`, ox0, ox0 + dw, rz0, rz1, row);
    });
    const between = () => rooms(Array.from({ length: n + 1 }, (_, k) => boxesAt(parts, k && k < n ? ofRole(`face.stile.row${k}`) : new RegExp(`^(face\\.stile\\.|frame\\.leg\\.F)${k ? "R" : "L"}$`))), 0, boxesAt(parts, FACE)).map((r) => r.size);
    notes.push(() => `A drawer row across the top: ${n} drawer${n === 1 ? "" : "s"}, faces ${told(tags.map((t) => extent(parts, ofRole(`drawer.row${t ? `-${t}` : ""}.face.frame`), 2, LEGS)), (s) => `${s} tall`)} over ${told([roomBetween(faceRails(parts, "drawerrow"), faceRails(parts, "top"), 2, boxesAt(parts, FACE))], (s) => `a ${s}" opening`, `an opening ${DRAWN}`)}, on a 2x1 rail front and back ${railAt(parts, /^(face|back)\.rail\.drawerrow$/)}`
      + `${n > 1 ? `, 2x1 stiles between them` : ""}; each ${told(between(), (s) => `${s}" wide`)}, box ${boxWide(boxes[0]!)}, ${bd}" deep on ${bd}" Blum slides; the bays below stop under the rail (Client A 3).`);
  }

  let gussetRules = () => {};
  let bowlRules = () => {};
  const under: Under[] = [];
  // ---- sinks (Client E vanity wall v2): the client's undermount sinks, shown for fit, each centred across its bay with its rim
  // against the underside of the top; the top names its cut-outs and the faucet holes behind them. Where the holes sit is set
  // from the client's faucet sheet and is not drawn (CONFIRM). Client-supplied: on the hardware list, never bought here.
  const sinkBays = P.bays.map((b, i) => ({ b, i })).filter((s) => s.b.sink);
  if (sinkBays.length) {
    const sl = sinkBays.length === 1 ? [""] : sinkBays.length === 2 ? [" L", " R"] : sinkBays.length === 3 ? [" L", " C", " R"] : sinkBays.map((_, k) => ` ${k + 1}`);
    sinkBays.forEach(({ b, i }, k) => {
      const s = b.sink!, [ox0, ox1] = openings[i]!, cx = (ox0 + ox1) / 2;
      item(`sink${sl[k]!.trim() ? `.${sl[k]!.trim()}` : ""}`.replace(/^sink$/, "sink.1"), "Sinks (client)", "sink client", "client-supplied undermount sink, under the top's cut-out (shown for fit)", [
        { name: `Client Undermount Sink${sl[k]} - ${decimal(s.w)}x${decimal(s.d)}x${decimal(s.h)}, cut-out ${decimal(s.cutout[0])}x${decimal(s.cutout[1])}${s.about ? `, ${s.about}` : ""} (ref)`, what: "sink",
          box: [cx - s.w / 2, cx + s.w / 2, s.y - s.d / 2, s.y + s.d / 2, f.fh - s.h, f.fh] },
      ]);
    });
    const count = (xs: string[]) => [...new Set(xs)].map((x) => [xs.filter((y) => y === x).length, x] as const);
    const cuts = count(sinkBays.map(({ b }) => `${decimal(b.sink!.cutout[0])}x${decimal(b.sink!.cutout[1])}`)).map(([n, c]) => `${n} sink cut-out${n === 1 ? "" : "s"} ${c}`);
    const fauc = count(sinkBays.filter(({ b }) => b.sink!.faucet).map(({ b }) => { const fc = b.sink!.faucet!; return `${fc.holes} faucet hole${fc.holes === 1 ? "" : "s"} ${decimal(fc.d)} on ${decimal(fc.spread)}in widespread`; }))
      .map(([n, c]) => `${n} x ${c}`);
    const topPart = parts.find((p) => p.role === "top.slab")!;
    topPart.name += ` - ${[...cuts, ...fauc].join(" + ")}`;
    // Dave, 2026-12-09 (as the shop drew Client E's vanity v2): a front top gusset that would run into a sink moves onto the
    // side top rail beside it, its centre as far back from the inside corner (behind the front gussets) as it stood in from it.
    // Only an end bay has a side rail beside it; anything else is not decided and is refused.
    gussetRules = () => {
      if (C.gusset_rails !== "front-back") return;
      const G = OUTLINES.gusset, t11 = (() => { const g = stock("sheet 11ga"); return g.kind === "sheet" ? g.t : NaN; })();
      const z0 = f.fh - t11, z1 = f.fh, fy0 = f.faceY + 1, behind = fy0 + G.h, backLine = f.backY - 1 - G.h;
      const sinkBox = (i: number): Box => { const s = P.bays[i]!.sink!, [ox0, ox1] = openings[i]!, cx = (ox0 + ox1) / 2; return [cx - s.w / 2, cx + s.w / 2, s.y - s.d / 2, s.y + s.d / 2, f.fh - s.h, f.fh]; };
      const hits = (a: Box, b: Box) => [0, 2, 4].every((k) => a[k]! < b[k + 1]! - 1e-9 && b[k]! < a[k + 1]! - 1e-9);
      const turned: { side: "L" | "R"; role: string }[] = [];
      const inBase: { what: string; bay: number; box: Box; part?: Part }[] = sinkBays.map(({ i }) => ({ what: `the sink in bay ${i + 1}`, bay: i, box: sinkBox(i) }));
      // Both rules judge the parts where the design's saved moves leave them.
      const movesOf = (role: string, name: string) => saved.filter((o) => o.part === role || o.part === name);
      const placed = (b: Box, moves: readonly Override[]) => moves.reduce((at, { move }) => at.map((n, k) => n + move[k >> 1]!) as unknown as Box, b);
      // The front gussets as they stand: the case's, at its gusset centres, or a template's own (step 2.31).
      const fronts = !own ? C.gusset_at.map((c, i) => ({ c, i })) : parts.flatMap((p) => {
        const k = /^top\.gusset\.front\.(\d+)$/.exec(p.role);
        if (!k || p.shape === "item") return [];
        const b = worldBox(p);
        return movesOf(p.role, p.name).length ? [] : [{ c: (b[0] + b[1]) / 2, i: Number(k[1]) - 1 }]; // a moved one is left to the overlap check
      });
      fronts.forEach(({ c, i }) => {
        const front: Box = [c - G.w / 2, c + G.w / 2, fy0, behind, z0, z1];
        const hit = sinkBays.find(({ i: bi }) => hits(front, sinkBox(bi)));
        if (!hit) return;
        // A hutch also constrains the turn onto the side rail. Keep its manual gusset instructions.
        // Without it, try sink positions against the whole frame before naming any edits.
        const stays = (why: string, fix: string) => {
          if (!own && P.hutch) throw new Refusal(`${why}${fix}`);
          clashes.push({ why, rail: false, bay: hit.i, own: false });
        };
        const turn = sideTurn(f, hit.i, P.bays.length - 1, c, z0, z1);
        if (!turn) {
          return stays(`The front gusset at ${fraction(c)}" runs into the sink in bay ${hit.i + 1}, a middle bay with no side rail beside it`,
            `. A gusset over a sink moves onto the side rail beside it (Dave, 9 Dec), so a sink in a middle bay is not decided yet: state "gusset_x" so no front gusset sits over the sink, or ask Dave.`);
        }
        const { side, box } = turn;
        if (box[3] > backLine + 1e-9 || sinkBays.some(({ i: bi }) => hits(box, sinkBox(bi)))) {
          return stays(`The front gusset at ${fraction(c)}" runs into the sink in bay ${hit.i + 1}, and moved onto the ${side === "L" ? "left" : "right"} side rail it would ${box[3] > backLine + 1e-9 ? "run into the back gussets" : "still run into a sink"}`,
            `: state "gusset_x" with this gusset nearer the ${side === "L" ? "left" : "right"} end.`);
        }
        const k = parts.findIndex((p) => p.role === `top.gusset.front.${i + 1}`);
        const old = parts[k] as SheetPart;
        parts.splice(k, 1);
        const g: SheetPart = { ...old, id: id(), role: `top.gusset.side.${side}.${i + 1}`, name: `11ga Top Gusset 3.72x1 Side ${side} (moved off the front rail to clear the sink)`,
          where: "Top gusset, side top rail beside the sink (moved off the front rail to clear it, Dave 2026-12-09; shop file, rotated slot)",
          place: side === "L" ? boxFrame(box, neg(AX.y), neg(AX.x)) : boxFrame(box, AX.y, AX.x) };
        parts.push(g);
        inBase.push({ what: `the top gusset moved onto the ${side === "L" ? "left" : "right"} side rail to clear the sink in bay ${hit.i + 1}`, bay: hit.i, box, part: g });
        turned.push({ side: side as "L" | "R", role: g.role });
      });
      if (turned.length) notes.push(() => {
        const says = `${turned.length} front gusset${turned.length === 1 ? "" : "s"} moved onto the side rails beside the sinks (Dave, 9 Dec, as the shop drew Client E's vanity): `;
        if (!own) return `${says}each as far back from the inside corner as it stood in from it.`;
        // The one place that tells of it on a bar whose front has gussets of its own (step 2.44i).
        const at = (["L", "R"] as const).filter((x) => turned.some((g) => g.side === x)).map((x) => {
          const mine = new RegExp(turned.filter((g) => g.side === x).map((g) => ofRole(g.role).source).join("|")), rail = ofRole(`side.rail.${x}.top`), bs = boxesAt(parts, mine);
          const on = together(parts, new RegExp(`${mine.source}|${rail.source}|^top\\.slab$`), 1) && inRow(bs, boxesAt(parts, rail), 1);
          return `${listed(bs.map((b) => (on ? (b[2] + b[3]) / 2 - boxOf(parts, "top.slab")![2] : 0)).sort((a, b) => a - b))} on the ${x === "L" ? "left" : "right"} rail`; // CAD: a box's ends, by index
        });
        return `${says}${at.join(" and ")}${at.every((x) => x.startsWith(DRAWN)) ? "" : ", from the top's front edge"}.`;
      });
      // Where a back gusset goes when a sink is set over it is not decided (only a front one's move is), so it is refused (step 2.27).
      C.gusset_at.forEach((c, k) => {
        const g = parts.find((p) => p.role === `top.gusset.back.${k + 1}`) as SheetPart, moves = movesOf(g.role, g.name), at = placed(worldBox(g), moves);
        for (const { b, i } of sinkBays) {
          // 0.002: what the overlap check lets by (interference.ts PENETRATION_IN), so a design that passes it still opens.
          if (hits(at, sinkBox(i)) && depthBetween(shifted(gussetFootprint(g), moves), boxFootprint(sinkBox(i))) > 0.002) { // CAD: tolerance
            clashes.push({ why: `The sink in bay ${i + 1} has its centre line ${typed(b.sink!.y)}" back and would run into the back top gusset at ${C.gusset_stated ? typed(c) : fraction(c)}"`, rail: false, bay: i, own: moves.length > 0 });
          }
        }
      });
      if (P.hutch) {
        // The hutch's 1x1 carrier rail runs the whole width of the base at the sinks' height (step 2.26).
        const d = P.hutch.d, railMoves = movesOf("hutch.carrier", carrierName(f)), rail = placed([f.ix0, f.ix1, C.D - d, C.D - d + 1, f.zt, f.fh], railMoves);
        for (const { what, bay, box, part } of inBase) {
          const moves = part ? movesOf(part.role, part.name) : [];
          if (hits(rail, placed(box, moves))) clashes.push({ why: `The hutch is ${typed(d)}" deep, and its carrier rail would run into ${what}`, rail: true, bay, own: railMoves.length + moves.length > 0 });
        }
      }
    };
    if (!own) gussetRules();
    // Nothing under a bowl runs into it (step 2.33): a shelf or a floor spans the depth, so no sink place clears it, and
    // the LED strip under the top is one more thing a sink place has to clear. A part the design moves itself, or a sink it
    // moves, is left to the overlap check.
    bowlRules = () => {
      const moved = (p: Part) => saved.some((o) => o.part === p.role || o.part === p.name);
      const sinks = parts.filter((p) => /^sink\./.test(p.role));
      sinkBays.forEach(({ i }, k) => {
        if (moved(sinks[k]!)) return;
        const bowl = boxesOf(sinks[k]!);
        for (const p of parts) {
          if (!/^(shelf|floor)\.|^light\.run\.top$/.test(p.role) || moved(p) || !boxesOf(p).some((a) => bowl.some((b) => runsInto(a, b)))) continue;
          if (p.role !== "light.run.top") under.push({ part: p, bay: i });
          else clashes.push({ why: `The LED strip under the top would run through the sink in bay ${i + 1}`, rail: false, strip: true, bay: i, own: false });
        }
      });
    };
    notes.push(`Sinks: the client's undermount sink${sinkBays.length === 1 ? "" : "s"} (client-supplied) in bay${sinkBays.length === 1 ? "" : "s"} ${sinkBays.map(({ i }) => i + 1).join(" and ")}, centred across the bay, `
      + `${sinkBays.map(({ b }) => dimensionSize(b.sink!.y)).filter((v, j, a) => a.indexOf(v) === j).join(", ")}" back from the top's front edge to the centre line; the top cut to ${[...cuts].join(", ")}.`
      + `${fauc.length ? ` Faucet holes: ${fauc.join(", ")}; where they sit comes from the client's faucet sheet and is not drawn (CONFIRM).` : ""}`);
  }

  // ---- side panels (R34, case-goods-common section 5): one mitred angle frame filling the opening between the legs and
  // side rails, its flange 1" in from the leg face; wood or mesh behind the flange, sized and strapped as in a door.
  // Split sides (P.side_split): a 2x2 mid rail between the legs, centred in the side opening, and a whole side panel above and below it.
  const MR = v("SIDE_MID_RAIL"), zm = f.zb + (f.zt - f.zb - MR) / 2;
  for (const [s, nSign, face, rx] of [["L", 1, f.fx0 + v("SIDE_RECESS"), f.fx0], ["R", -1, f.fx1 - v("SIDE_RECESS"), f.fx1 - 2]] as const) {
    const pl = plane(1, 0, nSign, face);
    const a0 = f.fy0 + 2, a1 = f.fy1 - 2;
    if (P.side_split) {
      linear({ role: `side.rail.${s}.mid`, assembly: "Frame", name: `2x2 Side ${s} Mid Rail ${decimal(a1 - a0)}`, stock: "tube 2x2 16ga", process: "saw",
        where: "Side mid rail, centred in the side opening (split sides)", length: a1 - a0, place: boxFrame([rx, rx + 2, a0, a1, zm, zm + MR], AX.y, AX.x), ends: [SQ, SQ] });
    }
    // With a hutch on top the shop names these the base's sides (Client E coffee bar v1: "Base Side L").
    const base = `${P.hutch ? "Base " : ""}Side ${s}`;
    const spans: [string, number, number][] = P.side_split ? [["Lower", f.zb, zm], ["Upper", zm + MR, f.zt]] : [["", f.zb, f.zt]];
    for (const [lab, za, zb] of spans) {
      const sn = lab ? `${base} ${lab}` : base, r = lab ? `sidepanel.${s}.${lab.toLowerCase()}` : `sidepanel.${s}`;
      frame4(pl, "angle 1x1x1/8", a0, a1, za, zb, `${r}.frame`, (pos, len) => `1x1x1/8 Angle - ${sn} ${pos} ${decimal(len)} LP`, "Side Panels", "Side panel frame");
      fillBox(pl, P.side_panels, a0, a1, za, zb, r, sn, sn, "Side Panels", "sides");
    }
  }
  // ---- a framed back (DECISIONS 2026-12-10, Client B kitchen 8: "a framed back where the back is seen (islands)", "like the sides"): in each
  // opening of the back frame, between its stiles and from the bottom rail to the top rail, one mitred angle frame filled as the side
  // panels are (R43 size, R36 straps), its flange flush with the back frame's back face, the panel behind it (Client B's island v5).
  if (P.back === "framed") {
    const pl = plane(0, 1, -1, f.backY);
    // Named left to right as the floors are: "Back" alone, "Back L" and "Back R", "Back L", "C" and "R", then numbers.
    const no = openings.length, bls = no === 1 ? [""] : no === 2 ? [" L", " R"] : no === 3 ? [" L", " C", " R"] : openings.map((_, k) => ` ${k + 1}`);
    openings.forEach(([a0, a1], k) => {
      const r = `backpanel.${bls[k]!.trim() || "1"}`, nm = `Back${bls[k]}`;
      frame4(pl, "angle 1x1x1/8", a0, a1, f.zb, backTop, `${r}.frame`, (pos, len) => `1x1x1/8 Angle - ${nm} ${pos} ${decimal(len)} LP`, "Back Panels", "Back panel frame");
      fillBox(pl, P.side_panels, a0, a1, f.zb, backTop, r, nm, nm, "Back Panels", "back");
    });
    notes.push(`A framed back: ${openings.length} panel${openings.length === 1 ? "" : "s"} of ${P.side_panels === "hrpo" ? "16 ga HRPO" : P.side_panels === "mesh" ? "#9 mesh" : plankName.replace(/ Plank .*/, "").toLowerCase() + " boards"} like the sides, `
      + `one in each back opening in a 1x1x1/8 angle frame flush with the back frame's back face (angle OD - ${asSize(v("PANEL_UNDER"))}, R43${P.side_panels === "mesh" ? "" : "; two straps, R36"}); no backer (where the back is seen, Client B kitchen 8).`);
  }
  const sideRail = (s: string, name: string) => boxesAt(parts, ofRole(`side.rail.${s}.${name}`));
  if (P.side_split) notes.push(() => `Sides split at a 2x2 mid rail ${railAt(parts, /^side\.rail\.[LR]\.mid$/)}: two panel openings ${told(["L", "R"].flatMap((s) => rooms(["bottom", "mid", "top"].map((name) => sideRail(s, name)), 2, boxesAt(parts, LEGS)).map((r) => r.size)), (s) => `${s} tall each`)}, framed and strapped as one side panel (tall dressers; earlier and showroom prints).`);
  // ---- the interior (chunk 5d: R42, R57, R62, R67; Brandon's fit rules of 18 Nov): all 16 ga steel, laser cut.
  const sheet = (role: string, assembly: string, name: string, laser: string, where: string, w: number, h: number, r: number, b: Box, xDir: Vec3, yDir: Vec3,
    holes: SheetPart["holes"] = []) => {
    const sp: SheetPart = { id: id(), shape: "sheet", role, assembly, name, laser, stock: "sheet 16ga", process: "laser", ...steel, where, w, h, r,
      place: boxFrame(b, xDir, yDir), holes, notches: [] };
    parts.push(sp);
    return sp;
  };
  const floorLabels = (n: number) => n === 1 ? [""] : n === 2 ? [" L", " R"] : n === 3 ? [" L", " C", " R"] : Array.from({ length: n }, (_, k) => ` ${k + 1}`);
  // Floor (R42, R57): 16 ga, its top at the top of the bottom rails, from the back of the face frame, 1/8 under the depth ID (placed as
  // Client D's r7, front edge on the face frame); one panel a segment, none under drawers (R42).
  const fd = depthID - v("FLOOR_DEPTH_UNDER");
  const fls = floorLabels(segs.length);
  const hasFloor = (j: number) => !segDrawers(j) && !(P.floor === "plank" && own?.onFloor(j));
  // A wood floor or shelf (the client's choice, R42): a board of the panel wood, the shop's name for it ("Ebony Oak Shelf 3/4").
  const woodT = wood.kind === "wood" ? wood.t : NaN, woodName = `${PLANK[C.panel_wood] ?? (wood.kind === "wood" ? wood.species : "Wood")} Shelf ${fraction(woodT)}`;
  const woodBoard = (role: string, name: string, where: string, a: number, b: number, d: number, z0: number) => {
    // R48: grain along the longer dimension, with the same footprint and top face.
    const box: Box = [a, b, depthY0, depthY0 + d, z0, z0 + woodT], across = b - a >= d;
    const w = Math.max(b - a, d), h = Math.min(b - a, d);
    const part: PanelPart = {
      id: id(), shape: "panel", role, assembly: "Interior", name: across ? name : name.replace(/[\d.]+x[\d.]+$/, `${decimal(w)}x${decimal(h)}`),
      stock: C.panel_wood, finish: "stain per job", process: "wood shop", orderedBy: "Brandon",
      where, w, h, place: across ? boxFrame(box, AX.x, AX.y) : boxFrame(box, AX.y, neg(AX.x)), grain: "lengthwise", mirrored: false,
    };
    parts.push(part);
  };
  // Every shelf, and a plank floor, on four welded angle ledgers (Dave, 2026-12-10 and 2026-12-11): one under each end, front to
  // back, the depth ID less 2, centred, its upright leg against the divider or side it welds to; one along the front and one along
  // the back, in the inch the end ledgers leave, 1 short at each end (R42; Dave 2026-12-11, "2 short, as R42"); every top at the board's underside.
  const walls = [f.ix0, f.ix1, ...dividerX.flatMap((xc) => [xc - t16 / 2, xc + t16 / 2])];
  const ledgerLen = depthID - v("LEDGER_UNDER"), ly0 = depthY0 + v("LEDGER_UNDER") / 2;
  const ang = stock("angle 1x1x1/8"), A = ang.kind === "angle" ? ang.a : NaN;
  const ledgers4 = (key: string, label: string, a: number, b: number, zt: number) => {
    const wl = Math.max(...walls.filter((x) => x <= a + 1e-9)), wr = Math.min(...walls.filter((x) => x >= b - 1e-9));
    for (const [s, x0, x1, along, up] of [["L", wl, wl + A, AX.y, AX.x], ["R", wr - A, wr, neg(AX.y), neg(AX.x)]] as const) {
      linear({ role: `ledger.${key}.${s}`, assembly: "Interior", name: `1x1x1/8 Angle Shelf Ledger${label} ${s === "L" ? "Left" : "Right"} ${decimal(ledgerLen)}`,
        stock: "angle 1x1x1/8", process: "saw", where: `Shelf ledger, under the ${s === "L" ? "left" : "right"} end, welded to the ${x0 === f.ix0 || x1 === f.ix1 ? "side" : "divider"} (R42)`,
        length: ledgerLen, place: boxFrame([x0, x1, ly0, ly0 + ledgerLen, zt - A, zt], along, up), ends: [SQ, SQ] });
    }
    // The front and back ledgers stop 1 short at each end, 2 short of the space (R42's MUST; Dave 2026-12-11, "2 short, as R42").
    const ls = v("LEDGER_LONG_SHORT") / 2;
    for (const [s, y0, along, up] of [["F", depthY0, neg(AX.x), AX.y], ["B", depthY0 + depthID - A, AX.x, neg(AX.y)]] as const) {
      linear({ role: `ledger.${key}.${s}`, assembly: "Interior", name: `1x1x1/8 Angle Shelf Ledger${label} ${s === "F" ? "Front" : "Back"} ${decimal(wr - wl - 2 * ls)}`,
        stock: "angle 1x1x1/8", process: "saw", where: `Shelf ledger, under the ${s === "F" ? "front" : "back"} edge, ${asSize(v("LEDGER_LONG_SHORT"))} short of the space between the end ledgers' walls (R42; Dave 2026-12-11)`,
        length: wr - wl - 2 * ls, place: boxFrame([wl + ls, wr - ls, y0, y0 + A, zt - A, zt], along, up), ends: [SQ, SQ] });
    }
  };
  let nFloor = 0;
  segs.forEach((_, k) => {
    if (!hasFloor(k)) return;
    nFloor++;
    const [a, b] = panelX(k, hasFloor);
    if (P.floor === "plank") {
      // A 3/4 plank floor (the client's choice, R57): 1/16 under the depth ID (R42), its underside at the top of the bottom rails,
      // on four ledgers (Dave 2026-12-11: "As Client A's, on ledgers").
      const pd = depthID - v("PLANK_FLOOR_UNDER");
      woodBoard(`floor.${k + 1}`, `${woodName} Floor${fls[k]} ${decimal(b - a)}x${decimal(pd)}`, "Floor, a 3/4 plank of the panel wood (the client's choice, R42, R57), on four angle ledgers", a, b, pd, f.zb);
      ledgers4(`${k + 1}.floor`, ` Floor${fls[k]}`, a, b, f.zb);
      return;
    }
    const laser = segs.length === 1 ? "Floor" : k === 0 || k === segs.length - 1 ? "Floor End Bay" : "Floor Center Bay";
    sheet(`floor.${k + 1}`, "Interior", `16ga Floor${fls[k]} ${decimal(b - a)}x${decimal(fd)}`, laser, "Floor, 16 ga, split per bay (R42, R57)", b - a, fd, 0,
      [a, b, depthY0, depthY0 + fd, f.zb - t16, f.zb], AX.x, AX.y);
  });
  // Shelves (R42; Dave, 2026-12-08): 16 ga, the top at the height given above the floor, laid out as the floor; welded in on angle
  // ledgers (Dave, 2026-12-10, prep question 8: copy the earlier builds, Client B base v8r2 r3): a 1x1x1/8 angle under each end, front to
  // back, the depth ID less 2, centred, its top at the shelf's underside, its upright leg against the divider or side it welds to.
  // Every shelf, for its light run (R63): its key, its words on the run, its height as given, its ends and its underside.
  const spots: { key: string; words: string; h: number; a: number; b: number; under: number }[] = [];
  segs.forEach((_, k) => {
    const hs = segShelves(k);
    if (!hs.length) return;
    hs.forEach((h, j) => {
      const [a, b] = panelX(k, (n) => segShelves(n).some((x) => Math.abs(x - h) < 1e-9));
      spots.push({ key: `${k + 1}.${j + 1}`, words: `Shelf${fls[k]}${hs.length > 1 ? ` ${j + 1}` : ""}`, h, a, b, under: h - (P.shelf === "wood" ? woodT : t16) });
      if (P.shelf === "wood") {
        // A wood shelf (a per-job choice, Client A 9): the panel wood, 5/16 under the depth ID (R42), its top at the height given.
        const sd = depthID - v("PLANK_SHELF_UNDER");
        woodBoard(`shelf.${k + 1}.${j + 1}`, `${woodName}${fls[k]} Shelf ${j + 1} ${decimal(b - a)}x${decimal(sd)}`, `Shelf, 3/4 of the panel wood (a per-job choice, R42), top ${fraction(h)} above the floor, on four angle ledgers`, a, b, sd, h - woodT);
        ledgers4(`${k + 1}.${j + 1}`, `${fls[k]}${hs.length > 1 ? ` ${j + 1}` : ""}`, a, b, h - woodT);
        return;
      }
      sheet(`shelf.${k + 1}.${j + 1}`, "Interior", `16ga Shelf${fls[k]} ${decimal(b - a)}x${decimal(fd)}`, "Shelf", `Shelf, 16 ga, top ${fraction(h)} above the floor, on two angle ledgers (R42)`, b - a, fd, 0,
        [a, b, depthY0, depthY0 + fd, h - t16, h], AX.x, AX.y);
      ledgers4(`${k + 1}.${j + 1}`, `${fls[k]}${hs.length > 1 ? ` ${j + 1}` : ""}`, a, b, h - t16);
    });
  });
  // A stacked case's shelves above the mid rail (Client A 7, 9): one panel across the case each, laid out as a shelf open through,
  // on four ledgers (Dave 2026-12-11), wood or steel as the case's shelves.
  if (P.stack?.shelves.length) {
    const hs = P.stack.shelves, a = f.ix0 + v("FLOOR_END_PLAY"), b = f.ix1 - v("FLOOR_END_PLAY");
    hs.forEach((h, j) => {
      const key = `open.${j + 1}`, label = ` Open${hs.length > 1 ? ` ${j + 1}` : ""}`;
      spots.push({ key, words: `Open Shelf ${j + 1}`, h, a, b, under: h - (P.shelf === "wood" ? woodT : t16) });
      if (P.shelf === "wood") {
        const sd = depthID - v("PLANK_SHELF_UNDER");
        woodBoard(`shelf.${key}`, `${woodName} Open Shelf ${j + 1} ${decimal(b - a)}x${decimal(sd)}`, `Shelf above the mid rail, 3/4 of the panel wood (a per-job choice, R42), top ${fraction(h)} above the floor, on four angle ledgers`, a, b, sd, h - woodT);
        ledgers4(key, label, a, b, h - woodT);
        return;
      }
      sheet(`shelf.${key}`, "Interior", `16ga Open Shelf ${j + 1} ${decimal(b - a)}x${decimal(fd)}`, "Shelf", `Shelf above the mid rail, 16 ga, top ${fraction(h)} above the floor, on four angle ledgers (R42)`, b - a, fd, 0,
        [a, b, depthY0, depthY0 + fd, h - t16, h], AX.x, AX.y);
      ledgers4(key, label, a, b, h - t16);
    });
  }
  if (P.stack) notes.push(() => `Stacked: the door bay below a 1x1 mid rail ${railAt(parts, /^(face|back)\.rail\.mid$/)}; open above, no front stiles, the back stiles split at the rail; `
    + `${P.stack!.shelves.length} shel${P.stack!.shelves.length === 1 ? "f" : "ves"} above${P.stack!.shelves.length ? ` ${listed(topsOf(shelvesAt(P, parts).above))}` : ""}, across the case on four ledgers each (Client A 7).`);
  // Dividers (R57): 16 ga behind each bay stile, 1/16 under the depth ID, top at the stile top, 1 up off the floor; beside drawers the same for now (Dave, 2026-12-08, 5c Q2).
  const dz0 = f.zb + (P.floor === "plank" && nFloor ? woodT : 0) + v("DIVIDER_UP"), dd = depthID - v("DIVIDER_DEPTH_UNDER");
  const dls = floorLabels(dividerX.length);
  dividerX.forEach((xc, k) => {
    sheet(`divider.${k + 1}`, "Interior", `16ga Divider${dls[k]} ${decimal(dd)}x${decimal(zr - dz0)}`, "Divider", "Divider, 16 ga, behind the bay stile (R57)", dd, zr - dz0, 0,
      [xc - t16 / 2, xc + t16 / 2, depthY0, depthY0 + dd, dz0, zr], AX.y, AX.z);
  });
  // Backer (R57): on the outside of the back frame, the opening plus 3/4 on every side, R0.25 corners; 3/16 screw holes 1/4 in from its edge,
  // spaced evenly under 16 apart, along any back mid rail and up each back stile; a 2" cord hole on a bay's centre line, 1-1/2 above the floor, where the design asks (R62).
  if (P.back === "closed") {
    const L = v("BACKER_LAP"), e = v("BACKER_HOLE_EDGE"), hd = v("BACKER_HOLE_D");
    const bx0 = f.ix0 + SW - L, bx1 = f.ix1 - SW + L, bz0 = f.zb - L, bz1 = f.hang ? f.backTop : f.zt + L, bw = bx1 - bx0, bh = bz1 - bz0;
    const spaced = (a: number, b: number) => { const n = Math.floor((b - a) / v("BACKER_HOLE_MAX") + 1e-9) + 1; return Array.from({ length: n + 1 }, (_, k) => a + (b - a) * k / n); };
    const key = (x: number, y: number) => `${x.toFixed(4)},${y.toFixed(4)}`;
    const holes = new Map<string, { x: number; y: number; d: number }>();
    const add = (x: number, y: number, d: number) => holes.set(key(x, y), { x, y, d });
    // Rows: the top and bottom edges, and along every back mid rail (R57: "plus any back mid rail"), on its centre line: the drawer
    // row's back rail (Brandon's r3 base backer, a row of 7 at z 28) and a stacked case's back mid rail (Client A's tower, z 30-1/2).
    const midRails = parts.filter((p): p is LinearPart => p.shape === "linear" && /^back\.rail\./.test(p.role) && !/^back\.rail\.(top|bottom)$/.test(p.role));
    const rowYs = [e, ...midRails.map((m) => { const b = worldBox(m); return (b[4] + b[5]) / 2 - bz0; }), bh - e].sort((a, b) => a - b);
    for (const y of rowYs) for (const x of spaced(e, bw - e)) add(x, y, hd);
    // Up each edge, and up each back stile (the bays' and the drawer row's) between the rows it spans, spaced evenly between each
    // two rows (none on a short run: Client D's 10-3/4 stiles have none; his tower's edges 3, 16-3/4, 30-1/2, then four steps to the top).
    const between = rowYs.slice(1).map((y1, k) => [rowYs[k]!, y1] as const);
    for (const x of [e, bw - e]) for (const [y0, y1] of between) for (const y of spaced(y0, y1)) add(x, y, hd);
    const stiles = parts.filter((p): p is LinearPart => p.shape === "linear" && /^back\.stile\.(\d+|row\d+)$/.test(p.role)).map((p) => worldBox(p));
    for (const s of stiles) {
      for (const [y0, y1] of between) if ((y0 + y1) / 2 + bz0 > s[4] && (y0 + y1) / 2 + bz0 < s[5]) for (const y of spaced(y0, y1).slice(1, -1)) add((s[0] + s[1]) / 2 - bx0, y, hd);
    }
    const screws = holes.size;
    // What is cut through the backer, in world x and z: a hole as its centre (an empty rectangle) and radius, a slot as the
    // rectangle its corner arcs' centres span and its corner radius. Two touch when their rectangles are r1 + r2 apart.
    type Cut = { what: string; x0: number; x1: number; z0: number; z1: number; r: number };
    const cut = (what: string, x: number, z: number, a: number, b: number, r: number): Cut => ({ what, x0: x - a, x1: x + a, z0: z - b, z1: z + b, r });
    const apart = (p: Omit<Cut, "what" | "r">, q: Omit<Cut, "what" | "r">) => Math.hypot(Math.max(0, p.x0 - q.x1, q.x0 - p.x1), Math.max(0, p.z0 - q.z1, q.z0 - p.z1));
    const placed: Cut[] = [...holes.values()].map((h) => cut(`a ${asSize(v("BACKER_HOLE_D"))} screw hole`, h.x + bx0, h.y + bz0, 0, 0, h.d / 2));
    const cords = P.bays.map((b, i) => ({ b, i })).filter(({ b }) => b.cord_hole);
    const cordDs: number[] = [];
    for (const { i } of cords) {
      const cx = (openings[i]![0] + openings[i]![1]) / 2, cz = f.zb + v("CORD_HOLE_UP");
      add(cx - bx0, cz - bz0, v("CORD_HOLE_D"));
      placed.push(cut(`bay ${i + 1}'s ${asSize(v("CORD_HOLE_D"))}" cord hole`, cx, cz, 0, 0, v("CORD_HOLE_D") / 2));
      cordDs.push(v("CORD_HOLE_D"));
    }
    // Cord holes and slots by position (Client A 15): each wholly on the backer, clear of the screw holes and of each other, and not
    // cutting into a back frame member (touching one is allowed: Client A's tower holes at x 6 and 36 touch its stiles).
    const members = parts.filter((p): p is LinearPart => p.shape === "linear" && /^back\.(stile|rail)\./.test(p.role));
    const place = (c: Cut, words: string) => {
      if (c.x0 - c.r < bx0 + 1e-9 || c.x1 + c.r > bx1 - 1e-9 || c.z0 - c.r < bz0 + 1e-9 || c.z1 + c.r > bz1 - 1e-9) {
        throw new Refusal(`The ${words} is not wholly on the backer, which runs x ${fraction(bx0)} to ${fraction(bx1)} and z ${fraction(bz0)} to ${fraction(bz1)}: move it into the back frame's opening.`);
      }
      const hit = placed.find((q) => apart(c, q) < c.r + q.r + 1e-9);
      if (hit) throw new Refusal(`The ${words} runs into ${hit.what}: move it clear.`);
      for (const m of members) {
        const b = worldBox(m);
        if (apart(c, { x0: b[0], x1: b[1], z0: b[4], z1: b[5] }) < c.r - 1e-9) throw new Refusal(`The ${words} cuts into the back frame's ${m.name}: move it clear of the frame (touching it is allowed).`);
      }
      placed.push({ ...c, what: `the ${words}` });
    };
    const at = (x: number, z: number) => `x ${decimal(x)}, z ${decimal(z)}`;
    for (const o of P.cord_holes ?? []) {
      place(cut("", o.x, o.z, 0, 0, o.d / 2), `${fraction(o.d)}" cord hole at ${at(o.x, o.z)}`);
      add(o.x - bx0, o.z - bz0, o.d);
      cordDs.push(o.d);
    }
    const slots = (P.slots ?? []).map((o) => {
      place(cut("", o.x, o.z, o.w / 2 - o.r, o.h / 2 - o.r, o.r), `${decimal(o.w)}x${decimal(o.h)} cable slot at ${at(o.x, o.z)}`);
      return { x: o.x - bx0, y: o.z - bz0, w: o.w, h: o.h, r: o.r };
    });
    // Named as Client A's: "(20 screw holes, 7 x 2in cord holes, 15x5 cable slot behind the receiver)", each size of hole and slot counted.
    const count = (xs: string[]) => [...new Set(xs)].map((k) => ({ k, n: xs.filter((x) => x === k).length }));
    const holeWords = count([...cordDs].sort((a, b) => a - b).map((d) => fraction(d))).map(({ k, n }) => `${n} x ${k}in cord hole${n === 1 ? "" : "s"}`);
    const slotWords = count((P.slots ?? []).map((o) => `${decimal(o.w)}x${decimal(o.h)}\n${o.about ?? ""}`)).map(({ k, n }) => {
      const [size, about] = k.split("\n");
      return `${n === 1 ? "" : `${n} x `}${size} cable slot${n === 1 ? "" : "s"}${about ? ` ${about}` : ""}`;
    });
    const hs = [...holes.values()].sort((p, q) => p.d - q.d || p.y - q.y || p.x - q.x);
    const bk = sheet("back.backer", "Backer", `16ga Backer ${decimal(bw)}x${decimal(bh)} (${[`${screws} screw holes`, ...holeWords, ...slotWords].join(", ")})`,
      "Backer", "Backer, 16 ga, on the outside of the back frame (R57)", bw, bh, v("BACKER_R"), [bx0, bx1, f.backY, f.backY + t16, bz0, bz1], AX.x, AX.z, hs);
    if (slots.length) bk.slots = slots;
    // Its screws, one a hole (Client D's r7 buys 10 #10 self-tapping for his 10 holes).
    const sc = stock("screw #10 self-tapping");
    if (sc.kind !== "item") throw new Error("screw #10 self-tapping is not a bought item");
    parts.push({ id: id(), shape: "item", role: "backer-screws", assembly: "Hardware", name: sc.label, stock: sc.id, finish: "raw", process: "bought", orderedBy: sc.orderedBy, where: "backer to the back frame, one a screw hole (R57)", qty: screws });
  }
  const nCords = P.bays.filter((b) => b.cord_hole).length + (P.cord_holes?.length ?? 0), nSlots = P.slots?.length ?? 0;
  const backerCuts = () => [nCords ? `${nCords} cord hole(s)` : "", nSlots ? `${nSlots} cable slot(s)` : ""].filter(Boolean).map((x, k) => `${k ? " and" : " with"} ${x}`).join("");
  notes.push(`Interior: ${nFloor === 0 ? "no floor (drawers, R42)" : `16 ga floor${segs.length > 1 ? ` in ${nFloor} panel${nFloor === 1 ? "" : "s"} split under ${dividerX.length} dividers${nFloor < segs.length ? ", none under the drawers (R42)" : ""}` : " in one panel"}`}`
    + `${P.dividers.length ? "" : P.bays.length > 1 ? ", the inside open through (no dividers)" : ""}; `
    + `${P.back === "closed" ? `16 ga backer on the outside of the back frame${backerCuts()}` : P.back === "framed" ? "back framed (no backer)" : "back open"}.`);
  if (segs.some((_, k) => segShelves(k).length)) {
    notes.push(() => `Shelves: ${shelfList(P, shelvesAt(P, parts).inside).map(({ where, tops }) => `${where} ${listed(tops)}`).join("; ")} (tops above the floor), 16 ga, ${asSize(v("FLOOR_DEPTH_UNDER"))} under the depth ID (R42).`);
    notes.push(`Shelf ledgers: 1x1x1/8 angle under each end of every shelf, front to back, the depth ID less ${asSize(v("LEDGER_UNDER"))} (${dimensionSize(ledgerLen)}), welded to the divider or side (R42; the earlier builds, Dave 2026-12-10).`);
  }

  /** The tops of a hutch's or a wall unit's shelves above the floor, while each stands between these posts, in its bay (its middle between x0 and x1) and its band of it (its top over `low`, no higher than `high`). */
  const onPosts = (role: RegExp, posts: Box[], { x0, x1 }: Pick<Room, "x0" | "x1">, low: number, high: number) => {
    const shelves = boxesAt(parts, role), floor = floorOf(parts), kept = inPlace(shelves, 2, posts) && shelves.every((s) => { const x = (s[0] + s[1]) / 2; return x > x0 && x < x1 && s[5] > low && s[5] <= high; }); // CAD: a box's ends, by index
    return listed(kept ? shelves.map((s) => s[5] - floor).sort((a, b) => a - b) : []); // CAD: a box's ends, by index
  };
  // ---- the hutch (Client E coffee bar v1; R42a): a 1x1 post frame standing on the top, its back posts flush with the back of the
  // top, its side posts 1" in like the legs (R31). Front and back rails run between the posts, recessed inside them; side rails
  // run in the plane of the side posts. Each shelf, and the hutch top, is the top's wood: the shelves W x (d - 2), flush with the
  // posts' outside, never notched; the hutch top 1" over the posts at the sides and front (R31), flush at the back. The front
  // posts stand over a 1x1 carrier rail in the base at the top rails' height. How the hutch is fastened to the base is not
  // decided (the job proposes 1/4-20 bolts, CONFIRM), so no bolt is drawn.
  if (P.hutch) {
    const Hh = P.hutch, top = stock(C.top_wood), T = top.kind === "wood" ? top.t : NaN;
    const y0 = C.D - Hh.d, postTop = Hh.h - T, x0 = f.fx0, x1 = f.fx1;
    const tube = (role: string, name: string, b: Box, along: "x" | "y" | "z", yDir: Vec3, where: string) => {
      const len = along === "x" ? b[1] - b[0] : along === "y" ? b[3] - b[2] : b[5] - b[4];
      linear({ role, assembly: "Hutch", name: `1x1 ${name} ${decimal(len)}`, stock: "tube 1x1 16ga", process: "saw", where, length: len, place: boxFrame(b, AX[along], yDir), ends: [SQ, SQ] });
    };
    tube("hutch.carrier", "Hutch Carrier Rail (under the hutch front posts)", [f.ix0, f.ix1, y0, y0 + 1, f.zt, f.fh], "x", AX.y, "Hutch carrier rail, in the base under the front posts");
    for (const [k, px, py] of [["FL", x0, y0], ["FR", x1 - 1, y0], ["BL", x0, C.D - 1], ["BR", x1 - 1, C.D - 1]] as const) {
      tube(`hutch.post.${k}`, `Post ${k}`, [px, px + 1, py, py + 1, C.H, postTop], "z", AX.x, "Hutch post, on the top");
    }
    const rings = [...Hh.shelves.map((t) => t - T - 1), postTop - 1];
    rings.forEach((z, i) => {
      const zn = `z${decimal(z)}`;
      tube(`hutch.rail.${i + 1}.front`, `Front Rail ${zn}`, [x0 + 1, x1 - 1, y0 + 1, y0 + 2, z, z + 1], "x", AX.y, "Hutch rail, front + back, inside the posts (R42a)");
      tube(`hutch.rail.${i + 1}.back`, `Back Rail ${zn}`, [x0 + 1, x1 - 1, C.D - 2, C.D - 1, z, z + 1], "x", AX.y, "Hutch rail, front + back, inside the posts (R42a)");
      for (const [s, sx] of [["L", x0], ["R", x1 - 1]] as const) {
        tube(`hutch.rail.${i + 1}.${s}`, `Side ${s} Rail ${zn}`, [sx, sx + 1, y0 + 1, C.D - 1, z, z + 1], "y", AX.x, "Hutch side rail, in the plane of the posts (R42a)");
      }
    });
    const short = WOOD_SHORT[C.top_wood] ?? top.label;
    const board = (role: string, name: string, b: Box, where: string) => {
      const w = b[1] - b[0], d = b[3] - b[2];
      const part: PanelPart = {
        id: id(), shape: "panel", role, assembly: "Hutch", name: `${short} ${name} ${decimal(w)}x${decimal(d)}x${decimal(T)}`,
        stock: C.top_wood, finish: "stain per job", process: isButcherBlock(C.top_wood) ? "bought panel" : "wood shop", orderedBy: "Brandon", where,
        w, h: d, place: boxFrame(b, AX.x, AX.y), grain: "lengthwise", mirrored: false,
      };
      parts.push(part);
    };
    Hh.shelves.forEach((t, i) => board(`hutch.shelf.${i + 1}`, "Shelf", [x0, x1, y0 + 1, C.D - 1, t - T, t], "Hutch shelf on its rail ring, flush to the 1x1 outside, no notches (R42a)"));
    board("hutch.top", "Hutch Top", [0, C.W, y0 - v("TOP_OVERHANG"), C.D, postTop, Hh.h], "Hutch top, 1\" over the posts at the sides and front, flush at the back (R31)");
    const onHutch = () => { const posts = boxesAt(parts, /^hutch\.post\./), at = (k: number) => posts.map((b) => b[k]!); return onPosts(/^hutch\.shelf\./, posts, { x0: Math.min(...at(0)), x1: Math.max(...at(1)) }, Math.max(...at(4)), Math.min(...at(5))); }; // CAD: a box's ends, by index
    notes.push(() => `Hutch: ${told([outside(parts, /^hutch\.post\./)[1]])}" deep post frame (R42a) on the top, ${told([highOf(parts, /^hutch\.top$/, /^hutch\.post\./)], (s) => `${s}" to the top of`, `the top ${DRAWN} of`)} its ${dimensionSize(T)} ${top.label.toLowerCase()} top; `
      + `${Hh.shelves.length ? `shelves ${onHutch()} (tops above the floor)` : "no shelves"}; front posts over a carrier rail in the base. `
      + `Fastening the hutch to the base is not decided (the job proposes 1/4-20 bolts, CONFIRM).`);
  }
  // ---- the wall unit (Client E master vanity wall v2, signed 8 Dec; built as its Fusion model drew it, with the house rules since):
  // a 2x2 post frame floor to h behind the case, d deep, the front posts against the top's back edge on the legs' lines. Front and
  // back rails 2x1 on edge at the counter and over the mirrors, 1x1 at the top, recessed 1 inside the posts as the face frame is;
  // side rails between the posts at the floor, the counter and the top. Face stiles from the counter rail to the mid rail, the
  // dividers' on up through the cubby band; the open lower part is the plumbing chase behind the case (no front rail there).
  if (P.wall_unit) {
    const U = P.wall_unit, y0 = C.D, y1 = C.D + U.d, zc = C.H, x0 = f.fx0, x1 = f.fx1, ix0 = f.ix0, ix1 = f.ix1;
    const inY0 = y0 + 2, inY1 = y1 - 2, depth = inY1 - inY0; // between the posts, front to back
    const tube = (role: string, assembly: string, stockId: string, name: string, b: Box, along: "x" | "y" | "z", yDir: Vec3, where: string) => {
      const len = along === "x" ? b[1] - b[0] : along === "y" ? b[3] - b[2] : b[5] - b[4];
      linear({ role, assembly, name: `${name} ${decimal(len)}`, stock: stockId, process: "saw", where, length: len, place: boxFrame(b, AX[along], yDir), ends: [SQ, SQ] });
    };
    const A = "Wall Unit Frame";
    for (const [k, px, py] of [["FL", x0, y0], ["FR", x1 - 2, y0], ["BL", x0, y1 - 2], ["BR", x1 - 2, y1 - 2]] as const) {
      tube(`wall.post.${k}`, A, "tube 2x2 16ga", `2x2 Post ${k}`, [px, px + 2, py, py + 2, 0, U.h], "z", AX.x, "Wall unit post, floor to the top");
    }
    const rails: [string, string, string, number, number][] = [
      ["counter", "2x1", "Bottom Rail (at counter)", zc, 2], ["mid", "2x1", "Mid Rail (over mirrors)", U.mid, 2], ["top", "1x1", "Top Rail", U.h - 1, 1]];
    for (const [k, sz, nm, z, t] of rails) {
      tube(`wall.rail.${k}.front`, A, `tube ${sz} 16ga`, `${sz} Front ${nm}`, [ix0, ix1, y0 + 1, y0 + 2, z, z + t], "x", t === 2 ? AX.z : AX.y, "Wall unit rail, front + back, 1 inside the posts");
      tube(`wall.rail.${k}.back`, A, `tube ${sz} 16ga`, `${sz} Back ${nm}`, [ix0, ix1, y1 - 2, y1 - 1, z, z + t], "x", t === 2 ? AX.z : AX.y, "Wall unit rail, front + back, 1 inside the posts");
    }
    // Side rails as the model drew them: 2x2 at the floor and the counter, 2x1 flat at the top, named by their tube (the shop's
    // sheet names them 2x1 and 1x1; pick 2a, provisional, Dave 2026-12-09, KNOWN-DIFFERENCES).
    for (const [s, sx] of [["L", x0], ["R", x1 - 2]] as const) {
      const up = v("WALL_SIDE_RAIL_UP");
      for (const [k, sz, nm, z, t] of [["bottom", "2x2", "Bottom", up, 2], ["counter", "2x2", "Counter", zc, 2], ["top", "2x1", "Top", U.h - 1, 1]] as const) {
        tube(`wall.side.${s}.${k}`, A, `tube ${sz} 16ga`, `${sz} Side ${s} ${nm} Rail`, [sx, sx + 2, inY0, inY1, z, z + t], "y", AX.x, "Wall unit side rail, between the posts (as drawn)");
      }
    }
    // Face stiles, 2x1, the 2 face forward: the end stiles from the counter rail to the mid rail; each divider's on up through the band.
    const SWu = v("STILE_W");
    const wOpen: [number, number][] = [];
    let wx = ix0 + SWu;
    U.bays.forEach((b) => { wOpen.push([wx, wx + b.w]); wx += b.w + SWu; });
    const inner = wOpen.slice(0, -1).map(([, a]) => a);
    const dl = inner.length === 2 ? ["L", "R"] : inner.map((_, k) => String(k + 1));
    const stile = (role: string, nm: string, xs: number, za: number, zb: number) =>
      tube(role, A, "tube 2x1 16ga", `2x1 ${nm}`, [xs, xs + SWu, y0 + 1, y0 + 2, za, zb], "z", AX.x, "Wall unit stile, 2 face forward");
    stile("wall.stile.L", "Stile L", ix0, zc + 2, U.mid);
    inner.forEach((xs, k) => {
      stile(`wall.divider.${k + 1}`, `Divider ${dl[k]}`, xs, zc + 2, U.mid);
      stile(`wall.divider.${k + 1}.band`, `Divider ${dl[k]} (top band)`, xs, U.mid + 2, U.h - 1);
    });
    stile("wall.stile.R", "Stile R", ix1 - SWu, zc + 2, U.mid);

    // Side panels (R34): an angle frame below and above the counter, 1 in from the posts' outside face, boards as in the case's sides.
    for (const [s, nSign, face] of [["L", 1, x0 + v("SIDE_RECESS")], ["R", -1, x1 - v("SIDE_RECESS")]] as const) {
      const pl = plane(1, 0, nSign, face);
      for (const [lab, za, zb] of [["Lower", v("WALL_SIDE_RAIL_UP") + 2, zc], ["Upper", zc + 2, U.h - 1]] as const) {
        const sn = `Wall Unit Side ${s} ${lab}`;
        frame4(pl, "angle 1x1x1/8", inY0, inY1, za, zb, `wall.sidepanel.${s}.${lab.toLowerCase()}.frame`, (pos, len) => `1x1x1/8 Angle - ${sn} ${pos} ${decimal(len)} LP`, "Wall Unit Sides",
          "Wall unit side panel frame");
        fillBox(pl, P.side_panels, inY0, inY1, za, zb, `wall.sidepanel.${s}.${lab.toLowerCase()}`, sn, sn, "Wall Unit Sides", "sides");
      }
    }

    // The interior, 16 ga: a floor on the counter rails, one panel side to side under the dividers (Dave, 2026-12-08), 1/4 off the
    // sides and 1/8 under the depth (R42); dividers floor to top behind the divider stiles, as drawn (Dave, 2026-12-08), 1/16 under
    // the depth (R57); the top under the top rails as drawn; each door bay's shelves and the cubby floor over it, 1/4 off a side or a
    // divider (Dave, 2026-12-08); the open bay's shelves in the top's wood as drawn. Every shelf on two welded angle ledgers under its ends, as Client E's file draws
    // them under the steel shelves (Dave, 2026-12-10: "All shelves get welded in place"; the walnut cubby shelves' are not in the file), and since 2026-12-11 one along its front and back too (Dave: "Yes, every shelf"; not in the file).
    const I = "Wall Unit Interior", fdW = depth - v("FLOOR_DEPTH_UNDER"), play = v("FLOOR_END_PLAY");
    const divX = inner.map((xs) => xs + SWu / 2);
    sheet("wall.floor", I, `16ga Wall Unit Floor ${decimal(ix1 - ix0 - 2 * play)}x${decimal(fdW)}`, "Wall Unit Floor", "Wall unit floor at the counter, 16 ga, one panel under the dividers (R42, R57)",
      ix1 - ix0 - 2 * play, fdW, 0, [ix0 + play, ix1 - play, inY0, inY0 + fdW, zc + 2 - t16, zc + 2], AX.x, AX.y);
    sheet("wall.top", I, `16ga Wall Unit Top ${decimal(ix1 - ix0)}x${decimal(depth)}`, "Wall Unit Top", "Wall unit top, 16 ga, under the top rails (as drawn)",
      ix1 - ix0, depth, 0, [ix0, ix1, inY0, inY1, U.h - 1 - t16, U.h - 1], AX.x, AX.y);
    const ddW = depth - v("DIVIDER_DEPTH_UNDER");
    divX.forEach((xc, k) => {
      sheet(`wall.divider.${k + 1}.sheet`, I, `16ga Wall Unit Divider ${dl[k]} ${decimal(ddW)}x${decimal(U.h - 1 - t16 - zc - 2)}`, "Wall Unit Divider",
        "Wall unit divider, 16 ga, floor to top behind the divider stile (as drawn; R57 depth)", ddW, U.h - 1 - t16 - zc - 2, 0,
        [xc - t16 / 2, xc + t16 / 2, inY0, inY0 + ddW, zc + 2, U.h - 1 - t16], AX.y, AX.z);
    });
    // A bay's panel ends: 1/4 off a side, 1/4 off a divider (nothing beyond at its level in this unit).
    const bayX = (i: number): [number, number] => [i === 0 ? ix0 + play : divX[i - 1]! + t16 / 2 + play, i === U.bays.length - 1 ? ix1 - play : divX[i]! - t16 / 2 - play];
    const doorBays = U.bays.map((b, i) => ({ b, i })).filter((d) => d.b.door);
    const dlab = doorBays.length === 1 ? [""] : doorBays.length === 2 ? ["L", "R"] : doorBays.map((_, k) => String(k + 1));
    const top = stock(C.top_wood), T = top.kind === "wood" ? top.t : NaN, short = WOOD_SHORT[C.top_wood] ?? top.label;
    const shelfNotesW: (() => string)[] = [];
    /** Each bay at its narrowest, between everything at its two sides, as the case's own (bayOpenings); `front`, the front frame alone, as a door has it. */
    const bayRooms = (front = false) => {
      const ends = front ? "stile\\.S|post\\.FS" : "(stile|side|sidepanel)\\.S|post\\.[FB]S", n = U.bays.length;
      return rooms(Array.from({ length: n + 1 }, (_, k) => boxesAt(parts, k && k < n ? new RegExp(`^wall\\.divider\\.${k}(${front ? "$" : "\\.|$"})`) : new RegExp(`^wall\\.(${ends.replaceAll("S", k ? "R" : "L")})(\\.|$)`))), 0);
    };
    /** A bay's shelves of one kind, between the counter rail and the rail over them. */
    const onWall = (i: number, kind: string, over: "mid" | "top") => {
      const rail = (name: string) => boxesAt(parts, ofRole(`wall.rail.${name}`));
      return onPosts(new RegExp(`^wall\\.${kind}\\.${i + 1}\\.`), boxesAt(parts, WALL_POSTS), bayRooms()[i]!, Math.max(...rail("counter").map((b) => b[5])), Math.min(...rail(over).map((b) => b[4]))); // CAD: a box's ends, by index
    };
    const wallsW = [ix0, ix1, ...divX.flatMap((xc) => [xc - t16 / 2, xc + t16 / 2])], lenW = depth - v("LEDGER_UNDER"), lyW = inY0 + v("LEDGER_UNDER") / 2;
    const angW = stock("angle 1x1x1/8"), AW = angW.kind === "angle" ? angW.a : NaN;
    const ledgersW = (prefix: string, label: string, a: number, e: number, under: number) => {
      const wl = Math.max(...wallsW.filter((x) => x <= a + 1e-9)), wr = Math.min(...wallsW.filter((x) => x >= e - 1e-9));
      for (const [s, x0, x1, along, up] of [["L", wl, wl + AW, AX.y, AX.x], ["R", wr - AW, wr, neg(AX.y), neg(AX.x)]] as const) {
        linear({ role: `${prefix}.${s}`, assembly: I, name: `1x1x1/8 Angle Shelf Ledger ${label} ${decimal(lenW)}`, stock: "angle 1x1x1/8", process: "saw",
          where: `Shelf ledger, under the shelf's ${s === "L" ? "left" : "right"} end, welded to the ${x0 === ix0 || x1 === ix1 ? "side" : "divider"} (R42)`,
          length: lenW, place: boxFrame([x0, x1, lyW, lyW + lenW, under - AW, under], along, up), ends: [SQ, SQ] });
      }
      // And one along its front and one along its back, in the inch the end ledgers leave (Dave 2026-12-11: "Yes, every shelf"),
      // 1 short at each end, 2 short of the space (R42's MUST; Dave 2026-12-11, "2 short, as R42").
      const ls = v("LEDGER_LONG_SHORT") / 2;
      for (const [s, ey, along, up] of [["F", inY0, neg(AX.x), AX.y], ["B", inY0 + depth - AW, AX.x, neg(AX.y)]] as const) {
        linear({ role: `${prefix}.${s}`, assembly: I, name: `1x1x1/8 Angle Shelf Ledger ${label} ${s === "F" ? "Front" : "Back"} ${decimal(wr - wl - 2 * ls)}`, stock: "angle 1x1x1/8", process: "saw",
          where: `Shelf ledger, under the shelf's ${s === "F" ? "front" : "back"} edge, ${asSize(v("LEDGER_LONG_SHORT"))} short of the space between the end ledgers' walls (R42; Dave 2026-12-11)`,
          length: wr - wl - 2 * ls, place: boxFrame([wl + ls, wr - ls, ey, ey + AW, under - AW, under], along, up), ends: [SQ, SQ] });
      }
    };
    U.bays.forEach((b, i) => {
      const [a, e] = bayX(i);
      const k = doorBays.findIndex((d) => d.i === i);
      const bn = k >= 0 ? `Mirror Bay${dlab[k] ? ` ${dlab[k]}` : ""}` : `Bay ${i + 1}`;
      b.shelves.forEach((t, j) => {
        sheet(`wall.shelf.${i + 1}.${j + 1}`, I, `16ga Shelf ${bn} ${decimal(e - a)}x${decimal(fdW)}`, "Shelf", `Shelf, 16 ga, top ${fraction(t)} above the floor, on four angle ledgers (R42)`,
          e - a, fdW, 0, [a, e, inY0, inY0 + fdW, t - t16, t], AX.x, AX.y);
        ledgersW(`wall.ledger.${i + 1}.${j + 1}`, bn, a, e, t - t16);
      });
      if (b.shelves.length) shelfNotesW.push(() => `${bn} ${onWall(i, "shelf", "mid")}`);
      if (b.door) sheet(`wall.cubbyfloor.${i + 1}`, I, `16ga Cubby Floor over Mirror${dlab[k] ? ` ${dlab[k]}` : ""} ${decimal(e - a)}x${decimal(fdW)}`, "Cubby Floor",
        "Cubby floor over the mirror door, 16 ga, on the mid rails (R42, R57)", e - a, fdW, 0, [a, e, inY0, inY0 + fdW, U.mid + 2 - t16, U.mid + 2], AX.x, AX.y);
      // The open bay's shelves in the top's wood, between the dividers' faces, the full depth (as drawn).
      const [wa, we] = [i === 0 ? ix0 : divX[i - 1]! + t16 / 2, i === U.bays.length - 1 ? ix1 : divX[i]! - t16 / 2];
      b.wood_shelves.forEach((t, j) => {
        const w = we - wa;
        const part: PanelPart = {
          id: id(), shape: "panel", role: `wall.woodshelf.${i + 1}.${j + 1}`, assembly: I, name: `${short} Cubby Shelf ${decimal(w)}x${decimal(depth)}x${decimal(T)} z${decimal(t - T)}`,
          stock: C.top_wood, finish: "stain per job", process: isButcherBlock(C.top_wood) ? "bought panel" : "wood shop", orderedBy: "Brandon",
          where: "Cubby shelf, the top's wood, between the dividers (as drawn), on four welded angle ledgers (Dave, 2026-12-10 and 2026-12-11)", w, h: depth, place: boxFrame([wa, we, inY0, inY1, t - T, t], AX.x, AX.y),
          grain: "lengthwise", mirrored: false,
        };
        parts.push(part);
        ledgersW(`wall.woodledger.${i + 1}.${j + 1}`, `Cubby ${short}`, wa, we, t - T);
      });
      if (b.wood_shelves.length) shelfNotesW.push(() => `bay ${i + 1} (open) in ${short.toLowerCase()} ${onWall(i, "woodshelf", "top")}`);
    });

    // Mirror doors: the case's doors (overlay R8 and R9, tube and angle box R36, hinges R52, catch R59, handle R38) with a 1/4 mirror
    // sized as glass is (angle OD - 5/8, R61; Dave's 8 Dec pick), over each door bay from the counter rail to the mid rail.
    doorBays.forEach(({ b, i }, k) => {
      const [ox0, ox1] = wOpen[i]!;
      const nm = `Mirror Door${dlab[k] ? ` ${dlab[k]}` : ""}`;
      makeDoor({ door: { hinge: b.door!.hinge, boxes: [{ fill: "mirror", h: U.mid - zc - 2 + 2 * OV - 2 * FR }], handle: b.door!.handle }, nm, shelfRole: `wall.shelf.${i + 1}`,
        opening: () => [bayRooms(true)[i]!.size, rooms(["counter", "mid", "top"].map((name) => boxesAt(parts, ofRole(`wall.rail.${name}.front`))), 2, boxesAt(parts, WALL_POSTS))[0]!.size], role: `wall.door.${dlab[k] || "1"}`,
        ox0, ox1, zb: zc + 2, zt: U.mid, faceY: y0 + 1, fy0: y0, shelfY: inY0, shelves: b.shelves, asm: { doors: "Mirror Doors", hinges: "Hinges", catches: "Door Catches" } });
    });

    // The crown (Dave, 2026-12-09: "Plain box as drawn"): the panel wood, a front fascia and two side fascias on the posts, a flat cap over them.
    if (U.crown === "plain") {
      const pw = stock(C.panel_wood), t = pw.kind === "wood" ? pw.t : NaN, sp = PLANK[C.panel_wood] ?? (pw.kind === "wood" ? pw.species : "Wood");
      const ch = v("CROWN_H"), fin = v("CROWN_FASCIA_IN"), co = v("CROWN_CAP_OVER");
      const board = (role: string, nm: string, b: Box, xDir: Vec3, yDir: Vec3, where: string) => {
        const size = (d: Vec3) => d === AX.x ? b[1] - b[0] : d === AX.y ? b[3] - b[2] : b[5] - b[4];
        parts.push({ id: id(), shape: "panel", role, assembly: "Crown", name: `${sp} Crown ${nm} ${decimal(size(xDir))}x${decimal(size(yDir))}x${decimal(t)} (profile TBD)`, stock: C.panel_wood, finish: "stain per job", process: "wood shop",
          orderedBy: "Brandon", where, w: size(xDir), h: size(yDir), place: boxFrame(b, xDir, yDir), grain: "lengthwise", mirrored: false });
      };
      const fx0 = fin, fx1 = C.W - fin;
      board("wall.crown.front", "Front Fascia", [fx0, fx1, y0 - t, y0, U.h, U.h + ch], AX.x, AX.z, "Crown front fascia, on the front posts (as drawn; profile not picked)");
      board("wall.crown.L", "Side Fascia L", [fx0, fx0 + t, y0, y1, U.h, U.h + ch], AX.y, AX.z, "Crown side fascia (as drawn)");
      board("wall.crown.R", "Side Fascia R", [fx1 - t, fx1, y0, y1, U.h, U.h + ch], AX.y, AX.z, "Crown side fascia (as drawn)");
      board("wall.crown.cap", "Cap", [fx0 - co, fx1 + co, y0 - t - co, y1, U.h + ch, U.h + ch + t], AX.x, AX.y, "Crown cap, over the fascias (as drawn)");
    }
    const midRail = () => { const rail = boxesAt(parts, /^wall\.rail\.mid\.front$/); return told([inPlace(rail, 2, boxesAt(parts, WALL_POSTS)) ? rail[0]![4] - floorOf(parts) : 0]); }; // CAD: a box's ends, by index
    notes.push(() => `Wall unit: ${outside(parts, WALL_POSTS).slice(0, 2).map((x) => told([x])).join(" x ")}, posts floor to ${told([outside(parts, WALL_POSTS)[2]])}${U.crown === "plain" ? `, a plain ${(PLANK[C.panel_wood] ?? "wood").toLowerCase()} crown to ${told([highOf(parts, /^wall\.crown\./, WALL_POSTS)])} (profile not picked)` : ""}; `
      + `bays left to right ${U.bays.map((b, i) => { const kind = b.door ? "mirror door" : "open"; return told([bayRooms()[i]!.size], (s) => `${s} ${kind}`, `${kind} ${DRAWN}`); }).join(", ")}; mirror doors from the counter rail to the mid rail at ${midRail()}, cubbies above.`);
    if (shelfNotesW.length) notes.push(() => `Wall unit shelves: ${shelfNotesW.map((w) => w()).join("; ")} (tops above the floor); each on four welded 1x1x1/8 angle ledgers, the walnut cubby shelves too: one under each end, the depth less ${asSize(v("LEDGER_UNDER"))} (Dave, 2026-12-10: "All shelves get welded in place"), and one along its front and back, ${asSize(v("LEDGER_LONG_SHORT"))} short of the space (Dave, 2026-12-11: "Yes, every shelf" and "2 short, as R42").`);
    notes.push(`Wall unit side rails at the floor and the counter are 2x2 and at the top 2x1, as the model drew them (the shop's sheet names them 2x1 and 1x1).`);
  }
  // The end bays of a bar on the room floor have no end stile in front.
  const stiles = () => { const [front, back] = ["face", "back"].map((s) => boxesAt(parts, new RegExp(`^${s}\\.stile\\.([LR]|\\d+)$`)).length); return front === back ? `${front} stiles front and back` : `${front} stile${front === 1 ? "" : "s"} in front and ${back} at the back`; };
  /** The sides' angle frame, both sides: its depth and height, and how far it stands in from its legs. */
  const sideFrame = () => {
    const sides = ["L", "R"].map((s) => ({ s, role: new RegExp(`^sidepanel\\.${s}\\.(.*\\.)?frame\\.`), legs: boxesAt(parts, new RegExp(`^frame\\.leg\\.[FB]${s}$`)) })), size = by(([1, 2] as const).map((way) => told(sides.map(({ role }) => extent(parts, role, way, LEGS)))));
    const past = sides.flatMap(({ s, role, legs }) => { const bars = boxesAt(parts, role); return inPlace([...bars, ...legs]) ? bars.flatMap((x) => legs.map((b) => (s === "L" ? x[0] - b[0] : b[1] - x[1]))) : [0]; });
    return size === DRAWN ? DRAWN : `${size}, ${told(past, (s) => `${s}" in from the legs`, `in from the legs ${DRAWN}`)}`;
  };
  notes.push(() => `Bays left to right: ${bayOpenings(P, parts).map((r, i) => { const { door, drawers } = P.bays[i]!, kind = door ? "door" : drawers ? `${drawers.faces.length} drawer${drawers.faces.length === 1 ? "" : "s"}` : "open"; return told([r.size], (s) => `${s} ${kind}`, `${kind} ${DRAWN}`); }).join(", ")}; ${stiles()}. `
    + `Sides: ${P.side_panels === "wood" ? `${wood.label} boards` : P.side_panels === "hrpo" ? "16 ga HRPO panels" : "#9 mesh"} in one angle frame ${sideFrame()}.`);
  if (P.lights) lights(P.lights, { parts, lines: notes, frame: f }, spots, !P.drawer_row, ly0, A, walls, id);
  if (own) {
    own.rework({ parts, frame: f });
    n = Math.max(n, ...parts.map((p) => Number(p.id.slice(1)))); // the template took ids of its own
    gussetRules();
  }
  bowlRules();
  // R42. Test the board and its angle supports against the actual panel below, including a plank's thickness.
  // A saved move is judged after opening, as for a shelf under a sink.
  const moved = (p: Part) => saved.some((o) => o.part === p.role || o.part === p.name);
  // Only the steel shelf the door actually catches on can carry its magnet into the rail (R59).
  const high = catches.size ? parts.filter((p) => catches.has(p.role) && !moved(p) &&
    parts.some((r) => r.role.startsWith("face.rail.top") && !moved(r) && runsInto(boxesOf(p)[0]!, boxesOf(r)[0]!))) : [];
  compartments.forEach((seg, k) => {
    const floor = parts.find((p) => p.role === `floor.${k + 1}`);
    let previous: Part | undefined;
    for (const shelf of parts.filter((p) => p.role.startsWith(`shelf.${k + 1}.`))) {
      if (!moved(shelf) && high.some((p) => {
        const [x0, x1] = boxesOf(shelf)[0]!, [a, b] = boxesOf(p)[0]!;
        return sameHeight(catches.get(p.role)!, topOf(shelf)) && a < x1 && b > x0;
      })) under.push({ part: shelf, bay: seg[0]!, catch: true });
      // The previous shelf can be buried in a plank. Removing it must not expose another low shelf.
      for (const below of [floor, previous]) {
        if (!below || moved(below) || moved(shelf)) continue;
        const base = boxesOf(below)[0]!, key = `ledger.${shelf.role.slice("shelf.".length)}.`;
        if (parts.some((p) => (p === shelf || p.role.startsWith(key)) && !moved(p) && runsInto(boxesOf(p)[0]!, base))) {
          under.push({ part: shelf, bay: seg[0]!, below });
          break;
        }
      }
      previous = shelf;
    }
  });
  return { parts, lines: notes, frame: f, clashes, under };
}

/** A world point in a part's own frame (the inverse of toWorld). */
function toLocal(pl: { o: Vec3; x: Vec3; y: Vec3 }, w: Vec3): Vec3 {
  const z = cross(pl.x, pl.y), d: Vec3 = [w[0] - pl.o[0], w[1] - pl.o[1], w[2] - pl.o[2]];
  return [dotV(d, pl.x), dotV(d, pl.y), dotV(d, z)];
}
const r6 = (x: number) => Math.round(x * 1e6) / 1e6;

/**
 * The lights (design-standards R63; DECISIONS 2026-12-10, Client A 11; Dave 2026-12-11 in popups), as Client A's china hutch draws
 * them: under the front of each shelf named, and under the top, a 1/2 x 5/16 aluminum channel against the back of the front
 * ledger's line, between the end ledgers, a 3/8 x 1/16 24 V strip centred in its mouth; one bought run each, for the electrician.
 * The top's run is as long as the shelf runs, 1 in from each side, as his file draws it. The driver and the switch where the job
 * puts them (no bodies: their size is the electrician's pick), the driver named for the feet of strip it feeds. A 1/2 hole for
 * each grommet the job lists, in the tube or sheet it names at the point it gives, and the grommet in it.
 */
function lights(L: LightsSpec, c: Drafted, spots: { key: string; words: string; h: number; a: number; b: number; under: number }[], topOk: boolean, ly0: number, A: number, walls: number[], id: () => string): void {
  const { parts, lines: notes, frame: f } = c;
  const LC = v("LED_CHANNEL_W"), LH = v("LED_CHANNEL_H"), SW = v("LED_STRIP_W"), ST = v("LED_STRIP_T"), GD = v("GROMMET_HOLE_D");
  const chan = `${fraction(LC)}x${fraction(LH)}`;
  const bought = (stockId: string) => { const s = stock(stockId); if (s.kind !== "item") throw new Error(`${stockId} is not a bought item`); return s; };
  const want = (s: { h: number } | "top") => L.runs === "all" || L.runs.some((r) => s === "top" ? r === "top" : typeof r === "number" && sameHeight(r, s.h));
  const runs: { key: string; words: string; x0: number; x1: number; under: number }[] = [];
  for (const s of spots) {
    if (!want(s)) continue;
    const wl = Math.max(...walls.filter((x) => x <= s.a + 1e-9)), wr = Math.min(...walls.filter((x) => x >= s.b - 1e-9));
    runs.push({ key: s.key, words: s.words, x0: wl + A, x1: wr - A, under: s.under });
  }
  // "all" lights the top too, except over a drawer row (not decided: readLights refuses "top" there).
  if (topOk && want("top")) runs.push({ key: "top", words: "Top", x0: f.ix0 + A, x1: f.ix1 - A, under: f.fh });
  const run = bought("led run 24v");
  for (const r of runs) {
    const len = r.x1 - r.x0, nm = `${r.words} ${decimal(len)}`, ys = ly0 + (LC - SW) / 2;
    parts.push({
      id: id(), shape: "item", role: `light.run.${r.key}`, assembly: "Lights", name: `LED Strip 24V in Alu Channel ${chan} - ${nm}`, stock: run.id, finish: "raw", process: "bought",
      orderedBy: run.orderedBy, qty: 1,
      where: `LED run under the ${r.key === "top" ? "top" : "front of the shelf"}, behind the ${r.key === "top" ? "front gussets" : "front ledger"}, ${fraction(len)} long (R63, as Client A's hutch); our electrician wires it`,
      bodies: [
        { name: `Alu LED Channel ${chan} - ${nm}`, what: "channel", box: [r.x0, r.x1, ly0, ly0 + LC, r.under - LH, r.under] },
        { name: `LED Strip 24V - ${nm}`, what: "strip", box: [r.x0, r.x1, ys, ys + SW, r.under - LH, r.under - LH + ST] },
      ],
    } satisfies ItemPart);
  }
  const strip = runs.reduce((n, r) => n + r.x1 - r.x0, 0);
  const placed = (p: Vec3) => `Hidden inside the case at ${pointWords(p)} (the job's place, R63); our electrician wires it`;
  const drv = bought("led driver 24v"), sw = bought("led switch");
  parts.push({ id: id(), shape: "item", role: "light.driver", assembly: "Lights", name: `24 V Class 2 LED Driver for ${decimal(strip / 12)} ft of 24 V strip (the electrician sizes it by the strip's watts and picks the model)`,
    stock: drv.id, finish: "raw", process: "bought", orderedBy: drv.orderedBy, where: placed(L.driver), qty: 1 });
  parts.push({ id: id(), shape: "item", role: "light.switch", assembly: "Lights", name: sw.label, stock: sw.id, finish: "raw", process: "bought", orderedBy: sw.orderedBy, where: placed(L.switch), qty: 1 });
  // The grommeted holes (R63; Dave 2026-12-11: wherever the wire crosses steel, given per job), each in the part the job names.
  const r = GD / 2, tol = 1e-3, half = asSize(GD);
  const made = new Map<Part, { at: Vec3; u: number; v: number; face?: string }[]>();
  const gr = bought("grommet 1/2");
  L.grommets.forEach((g, k) => {
    const p = parts.find((q) => q.role === g.part);
    if (!p) throw new Refusal(`There is no part "${g.part}" for a grommet hole: give the role of the steel part the wire crosses, as the parts list gives it.`);
    const pt = pointWords(g.at);
    if (p.shape === "item") throw new Refusal(`A grommet hole goes in steel (Dave 2026-12-11: wherever the wire crosses steel): "${p.name}" is a bought part.`);
    if (p.shape === "panel" || p.shape === "board") throw new Refusal(`A grommet hole goes in steel (Dave 2026-12-11: wherever the wire crosses steel): "${p.name}" is wood. A wire hole through wood is not decided; ask Dave.`);
    const s = stock(p.stock);
    if (p.shape === "linear" && s.kind !== "tube" && s.kind !== "angle") throw new Refusal(`A grommet hole goes in a tube, an angle or a sheet: "${p.name}" is ${s.label}, and a hole in a ${s.kind} is not decided. Ask Dave.`);
    if (g.leg !== undefined && !(p.shape === "linear" && s.kind === "angle")) throw new Refusal(`"leg" is for an angle: ${p.name} is ${p.shape === "sheet" ? "a sheet" : `a ${s.kind}`}. Leave "leg" out; the hole goes in the face the point is on.`);
    if (p.shape === "sheet" && (s.kind !== "sheet" || s.handCut || p.outline || p.formed)) throw new Refusal(`A grommet hole in "${p.name}" is not decided (${s.kind === "sheet" && s.handCut ? "mesh" : "a shop standard or formed part"}). Ask Dave.`);
    const [lx, ly, lz] = toLocal(p.place, g.at);
    const size = localSize(p);
    if ([lx, ly, lz].some((q, i) => q < -tol || q > size[i]! + tol)) throw new Refusal(`The grommet hole at ${pt} is not on ${p.name}: give a point on the part the wire crosses.`);
    const prior = made.get(p) ?? [];
    let centre = g.at, legWords = "";
    if (p.shape === "linear" && s.kind === "angle") {
      // Through one leg (Dave 2026-12-11: "Yes, either leg's face"): the leg the job names by the way its outer face looks, the
      // hole centred across that face at the point's place along the angle. The angle's section is [0, t] x [0, b] (the leg
      // whose outer face is local -y) and [0, a] x [0, t] (the leg whose outer face is local -z), from the heel.
      const dirs: [string, Vec3][] = [["right", AX.x], ["left", neg(AX.x)], ["back", AX.y], ["front", neg(AX.y)], ["up", AX.z], ["down", neg(AX.z)]];
      const looks = (u: Vec3) => dirs.find(([, d]) => dotV(d, u) > 0.99)?.[0] ?? "askew";
      const legs = [{ face: "-y" as const, look: looks(neg(p.place.y)), wide: s.b }, { face: "-z" as const, look: looks(neg(cross(p.place.x, p.place.y))), wide: s.a }];
      if (g.leg === undefined) throw new Refusal(`Say which leg of ${p.name} the hole goes through: "leg": "${legs[0]!.look}" or "${legs[1]!.look}", the way its outer face looks (Dave 2026-12-11: centred on either leg's outer face).`);
      if (!dirs.some(([w]) => w === g.leg)) throw new Refusal(`"leg" is the way the leg's outer face looks: up, down, front, back, left or right; "${g.leg}" is not one.`);
      const leg = legs.find((q) => q.look === g.leg);
      if (!leg) throw new Refusal(`No leg of ${p.name} faces ${g.leg}: its legs' outer faces look ${legs[0]!.look} and ${legs[1]!.look}.`);
      const off = leg.face === "-y" ? ly : lz, along = leg.face === "-y" ? lz : ly;
      if (Math.abs(off) > tol || along < -tol || along > leg.wide + tol) throw new Refusal(`The grommet hole at ${pt} is not on the ${g.leg} leg's outer face of ${p.name}: give a point on it.`);
      if (lx < r - 1e-9 || lx > size[0] - r + 1e-9) throw new Refusal(`The grommet hole at ${pt} runs off the end of ${p.name}: its centre must be at least ${fraction(r)} from the angle's ends.`);
      if (leg.wide / 2 - r < s.t - 1e-9) throw new Refusal(`A ${half} hole centred on the ${g.leg} leg of ${p.name} runs into the other leg: the leg is too narrow for it.`);
      const across = leg.wide / 2;
      const twin = prior.find((q) => q.face === leg.face && Math.abs(q.u - lx) < GD - 1e-9);
      if (twin) throw new Refusal(`The grommet holes at ${pointWords(twin.at)} and ${pt} in ${p.name} overlap: centres need ${half} between them.`);
      centre = toWorld(p.place, leg.face === "-y" ? [lx, 0, across] : [lx, across, 0]).map(r6) as unknown as Vec3;
      legWords = ` (its ${g.leg} leg, centred across it)`;
      p.features.push({ kind: "grommet hole", d: GD, face: leg.face, at: r6(lx), across: r6(across) });
      made.set(p, [...prior, { at: centre, u: lx, v: across, face: leg.face }]);
    } else if (p.shape === "sheet") {
      // Through the sheet: its centre in the sheet's own x and y, clear of its edges and its other holes.
      if (lx < r - 1e-9 || lx > p.w - r + 1e-9 || ly < r - 1e-9 || ly > p.h - r + 1e-9) throw new Refusal(`The grommet hole at ${pt} runs off the edge of ${p.name}: its centre must be at least ${fraction(r)} in from the edge.`);
      const twin = prior.find((q) => Math.hypot(q.u - lx, q.v - ly) < GD - 1e-9);
      if (twin) throw new Refusal(`The grommet holes at ${pointWords(twin.at)} and ${pt} in ${p.name} overlap: centres need ${half} between them.`);
      const hit = p.holes.find((h) => Math.hypot(h.x - lx, h.y - ly) < (GD + h.d) / 2 - 1e-9);
      if (hit) throw new Refusal(`The grommet hole at ${pt} runs into a ${fraction(hit.d)} hole in ${p.name}: move it clear.`);
      p.holes.push({ x: r6(lx), y: r6(ly), d: GD });
      made.set(p, [...prior, { at: g.at, u: lx, v: ly }]);
    } else if (p.shape === "linear") {
      // In one wall of the tube: the face the point lies on, the hole clear of the face's edges and the tube's ends.
      const [Ln, w, h] = size;
      const on = ([["-y", Math.abs(ly)], ["+y", Math.abs(ly - w)], ["-z", Math.abs(lz)], ["+z", Math.abs(lz - h)]] as const).filter(([, d]) => d <= tol).map(([fc]) => fc);
      if (!on.length) throw new Refusal(`The grommet hole at ${pt} is not on a face of ${p.name}: give a point on the face the wire goes through.`);
      const face = on[0]!, across = face.endsWith("y") ? lz : ly, wide = face.endsWith("y") ? h : w;
      if (on.length > 1 || across < r - 1e-9 || across > wide - r + 1e-9 || lx < r - 1e-9 || lx > Ln - r + 1e-9) {
        throw new Refusal(`The grommet hole at ${pt} runs off the face of ${p.name}: its centre must be at least ${fraction(r)} from the face's edges and the tube's ends.`);
      }
      const twin = prior.find((q) => q.face === face && Math.hypot(q.u - lx, q.v - across) < GD - 1e-9);
      if (twin) throw new Refusal(`The grommet holes at ${pointWords(twin.at)} and ${pt} in ${p.name} overlap: centres need ${half} between them.`);
      p.features.push({ kind: "grommet hole", d: GD, face, at: r6(lx), across: r6(across) });
      made.set(p, [...prior, { at: g.at, u: lx, v: across, face }]);
    }
    parts.push({ id: id(), shape: "item", role: `light.grommet.${k + 1}`, assembly: "Lights", name: gr.label, stock: gr.id, finish: "raw", process: "bought", orderedBy: gr.orderedBy,
      where: `In the ${half} hole ${p.shape === "sheet" ? "through" : "in"} ${p.name}${legWords} at ${pointWords(centre)} (the job's wire route, R63)`, qty: 1 });
  });
  for (const [p, hs] of made) p.name = `${p.name} (${hs.length} x ${half} grommet hole${hs.length === 1 ? "" : "s"})`;
  notes.push(`Lights (R63): ${runs.length} run${runs.length === 1 ? "" : "s"} of 24 V LED strip in a ${dimensionSize(LC)} x ${dimensionSize(LH)} aluminum channel (${runs.map((x) => x.words.toLowerCase()).join(", ")}), `
    + `${decimal(strip / 12)} ft of strip; a 24 V Class 2 driver at ${pointWords(L.driver)} and the switch at ${pointWords(L.switch)}, hidden in the case; `
    + `${L.grommets.length} grommeted ${half} wire hole${L.grommets.length === 1 ? "" : "s"}. Our electrician wires it; his time and the parts go on the quote, and whether the client wants lights is asked per job (R63).`);
}
