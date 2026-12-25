// The stock catalogue: every section and material a part can be made from.
// Sections are sharp-cornered so weights match the shop's stock table
// (HANDOFF 4.1, design-standards section 13).
import { v } from "./constants.ts";
import { Refusal } from "./refusal.ts";
import type { GerardenKey } from "./rules/gerarden.ts";
import { live, perRules } from "./rules/active.ts";
import { asSize } from "./rules/words.ts";

export type Gauge = "16ga" | "14ga" | "11ga" | "7ga";
export const GAUGE_T: Record<Gauge, number> = live(() => ({
  "16ga": v("WALL_16GA"),
  "14ga": v("WALL_14GA"),
  "11ga": v("WALL_11GA"),
  "7ga": v("WALL_7GA"),
}));

/**
 * Who gets each bought line: Kyle or Tone (fasteners), Brandon (bought parts), the client, who supplies it (the Client E vanity's
 * sinks and faucets: "CLIENT-SUPPLIED"), or the electrician, whose parts the lights are (R63: "Our electrician wires it", his time and
 * the parts on the job's quote; Dave 2026-12-11: generic parts for the electrician, the model his pick).
 */
export type Orderer = "Kyle or Tone" | "Brandon" | "Client" | "Electrician";

export interface TubeStock { kind: "tube"; id: string; label: string; w: number; h: number; wall: number; gauge: Gauge }
export interface AngleStock { kind: "angle"; id: string; label: string; a: number; b: number; t: number }
/**
 * A channel, web of w along y and two flanges of h along z, all t thick, opening toward +z.
 * stick: the length it is bought in, where that is not the 24 ft tube stick.
 */
export interface ChannelStock { kind: "channel"; id: string; label: string; w: number; h: number; t: number; stick: number }
export interface StrapStock { kind: "strap"; id: string; label: string; w: number; t: number }
export interface SheetStock {
  kind: "sheet"; id: string; label: string; t: number; gauge?: Gauge;
  /** Weight per square foot where the sheet is not solid (expanded mesh). */
  lbPerSqFt?: number;
  /** Hand cut, never lasered (R72: expanded mesh). */
  handCut?: boolean;
}
/** stain: a stain that is part of the wood as offered (Ebony-stained red oak, DECISIONS 2026-12-10); it weighs as its species. */
export interface WoodStock { kind: "wood"; id: string; label: string; species: string; w: number; t: number; density: number; stain?: string }
export interface ItemStock { kind: "item"; id: string; label: string; orderedBy: Orderer }

export type Stock = TubeStock | ChannelStock | AngleStock | StrapStock | SheetStock | WoodStock | ItemStock;

const tube = (w: number, h: number, gauge: Gauge = "16ga"): TubeStock => ({
  kind: "tube", id: `tube ${w}x${h} ${gauge}`, label: `${w}x${h} tube`, w, h, wall: GAUGE_T[gauge], gauge,
});
const sheet = (gauge: Gauge): SheetStock => ({ kind: "sheet", id: `sheet ${gauge}`, label: `${gauge.replace("ga", "")} ga`, t: GAUGE_T[gauge], gauge });

/** A wood offered beside walnut: its id word, the shop's name for it, species, stain and the rule that weighs it. */
const WOODS: readonly { id: string; name: string; species: string; stain?: string; density: GerardenKey }[] = [
  { id: "ebony oak", name: "Ebony Oak", species: "red oak", stain: "Ebony", density: "RED_OAK_DENSITY" },
  { id: "jacobean oak", name: "Jacobean Oak", species: "red oak", stain: "Jacobean", density: "RED_OAK_DENSITY" },
  { id: "white oak", name: "White Oak", species: "white oak", density: "WHITE_OAK_DENSITY" },
  { id: "red oak", name: "Red Oak", species: "red oak", density: "RED_OAK_DENSITY" },
  { id: "maple", name: "Maple", species: "sugar maple", density: "MAPLE_DENSITY" },
];
/** Each wood's 3/4 panel board (R36, 5" boards R48a) and its butcher block (R17, R79a), as walnut's. */
function woods(): WoodStock[] {
  return WOODS.flatMap((w) => {
    const stain = w.stain === undefined ? {} : { stain: w.stain };
    const words = w.stain === undefined ? w.species : `${w.stain}-stained ${w.species}`;
    return [
      { kind: "wood", id: `${w.id} 3/4`, label: `${words.charAt(0).toUpperCase()}${words.slice(1)} 3/4`, species: w.species, w: v("BOARD_W"), t: v("PANEL_T"), density: v(w.density), ...stain },
      { kind: "wood", id: `${w.id} butcher block 1.5`, label: `${w.name} Butcher Block`, species: w.species, w: v("BUTCHER_STAVE_W"), t: v("TOP_T"), density: v(w.density), ...stain },
    ] satisfies WoodStock[];
  });
}

// Butcher block tops, a per-job option (DECISIONS 2026-12-08): a bought premade panel cut to size here (R79a), 1-1/2 thick (R17), staves about 1-1/2 wide (R79a).
const walnutBlock = (): WoodStock => ({ kind: "wood", id: "walnut butcher block 1.5", label: "Black Walnut Butcher Block", species: "black walnut", w: v("BUTCHER_STAVE_W"), t: v("TOP_T"), density: v("WALNUT_DENSITY") });
/** The thicker tops a butcher block also comes in (R17: 2 to 3 in is an approved option): "<wood> butcher block 2" and "... 3". */
export const THICK_TOPS = [2, 3] as const;

const list = (): Stock[] => [
  // Tube: the sizes HANDOFF 4.1 names, 16 ga by default; 14, 11 and 7 ga on request.
  ...[[2, 2], [2, 1], [1, 1], [1.5, 1.5], [1.5, 1], [3, 3], [2.5, 2.5], [3, 1]].flatMap(([w, h]) =>
    (["16ga", "14ga", "11ga", "7ga"] as Gauge[]).map((g) => tube(w!, h!, g))),
  { kind: "angle", id: "angle 1x1x1/8", label: "1x1x1/8 angle", a: 1, b: 1, t: v("ANGLE_T") },
  { kind: "angle", id: "angle 1.5x1.5x1/8", label: "1.5x1.5x1/8 angle", a: 1.5, b: 1.5, t: v("ANGLE_T") },
  { kind: "strap", id: "strap 1/8x1.5", label: "1/8 x 1-1/2 strap", w: v("STRAP_W"), t: 0.125 },
  { kind: "strap", id: "strap 1/8x1", label: "1/8 x 1 strap", w: 1, t: 0.125 },
  // The conference table's subframe (Codey's standard print; DECISIONS 2026-12-09). Bought on 20 ft sticks
  // (the supplier's 2x1x1/8 A36 channel, 20 ft sticks, 1.590 lb/ft; source named in the server-side notes).
  { kind: "channel", id: "channel 2x1x1/8", label: "2x1x1/8 channel", w: 2, h: 1, t: 0.125, stick: 240 },
  { kind: "strap", id: "strap 1/8x1/2", label: "1/8 x 1/2 strap", w: 0.5, t: 0.125 },
  // R16: the slide plate, saw-cut to length from the shop's stock blank (18, 20, 24 or 26 long, tapped for its slide).
  { kind: "strap", id: "slide plate 1/8x1-5/8", label: "1/8 x 1-5/8 slide plate", w: v("SLIDE_PLATE_H"), t: v("SLIDE_PLATE_T") },
  sheet("16ga"), sheet("14ga"), sheet("11ga"), sheet("7ga"),
  // #9 expanded steel mesh, modelled as a 1/8 sheet (HANDOFF 4.1, R49b), hand cut (R72), weighed per square foot.
  { kind: "sheet", id: "mesh #9 1/8", label: "#9 expanded mesh 1/8", t: v("MESH_T"), lbPerSqFt: v("MESH_LB_SQFT"), handCut: true },
  // Flush laser end caps on open tube ends are 1/8 (R32; client-z-bed-v4.py "End Cap 2x1 1/8 Laser").
  { kind: "sheet", id: "plate 1/8", label: "1/8 plate", t: 0.125 },
  // The conference table's archways, pedestal faces and foot plates are 1/4 (NMFR dining table and the
  // Conference Table Base and Archway models in Fusion, read 2026-12-09).
  { kind: "sheet", id: "plate 1/4", label: "1/4 plate", t: 0.25 },
  // The archway support bracket: 0.1875 in the Conference Table Base model, which is what spaces the twin archways
  // 7/8 apart (the powder-coat part sheet says 1/4: a question for Dave).
  { kind: "sheet", id: "plate 3/16", label: "3/16 plate", t: 0.1875 },
  { kind: "wood", id: "pine 3x1", label: "Pine furring strip 3x1", species: "pine", w: 3, t: 1, density: v("PINE_DENSITY") },
  // Panel planks: 3/4 thick (R36), 5" boards (R48a).
  { kind: "wood", id: "walnut 3/4", label: "Black walnut 3/4", species: "black walnut", w: v("BOARD_W"), t: v("PANEL_T"), density: v("WALNUT_DENSITY") },
  // The standard top (DECISIONS 2026-12-08): a solid slab of the panel wood, 1-1/2 thick, straight edges eased 1/8, cut to size
  // here. One piece the top's size, never cut into boards, so it has no board width (w 0, unused for a panel).
  { kind: "wood", id: "walnut slab 1.5", label: "Black Walnut Slab", species: "black walnut", w: 0, t: v("TOP_T"), density: v("WALNUT_DENSITY") },
  // Butcher block tops, a per-job option (DECISIONS 2026-12-08): a bought premade panel cut to size here (R79a), 1-1/2 thick (R17), staves about 1-1/2 wide (R79a).
  walnutBlock(),
  // The other woods offered (DECISIONS 2026-12-10, "Client A 14: Ebony Oak"): walnut, Ebony-stained red oak, Jacobean-stained oak,
  // white oak, red oak and maple, each as 3/4 panel boards and a butcher block (DECISIONS 2026-12-11, "Tops for the new woods":
  // a slab in walnut only until Brandon names a slab supplier). Ebony and Jacobean are stains on red oak, so each is its own
  // stock, as the shop names the boards ("Ebony Oak Plank 3/4" in Client A's models), weighed as red oak.
  ...woods(),
  // Thicker butcher block tops, 2 and 3 thick: an approved option (R17, "Thicker tops (2 to 3 in, as on the Client E suite)"), which
  // the leg tables take (DECISIONS 2026-12-11, "Leg tables 3": "2 or 3 in thick as an option"). Not in TOP_WOODS: the templates
  // that list their tops keep 1-1/2; a leg table names the thickness apart (its top_t).
  ...[walnutBlock(), ...woods().filter((w) => / butcher block 1\.5$/.test(w.id))]
    .flatMap((b) => THICK_TOPS.map((t): WoodStock => ({ ...b, id: b.id.replace(/ 1\.5$/, ` ${t}`), t }))),
  // Bought items (R80; DECISIONS 2026-12-07 Q1: fasteners to Kyle or Tone, bought parts to Brandon).
  { kind: "item", id: "bolt 1/4-20x3/4 + lock washer", label: "1/4-20 x 3/4 bolt + lock washer", orderedBy: "Kyle or Tone" },
  // The conference table (ARCHWAY SPECS; the assembly instructions). Bolt sizes are asked of Kyle (DECISIONS 2026-12-09).
  { kind: "item", id: "bolt archway", label: "Archway bolt, nut and 2 washers (size: Kyle)", orderedBy: "Kyle or Tone" },
  { kind: "item", id: "bolt pedestal bracket", label: "Pedestal bracket bolt, long, nut and 2 washers (size: Kyle)", orderedBy: "Kyle or Tone" },
  { kind: "item", id: "bolt subframe", label: "Subframe bolt, nut and 2 washers (size: Kyle)", orderedBy: "Kyle or Tone" },
  { kind: "item", id: "foot hex threaded", label: "Threaded stud for the hex foot (size: Kyle)", orderedBy: "Kyle or Tone" },
  { kind: "item", id: "leg plug 2x2", label: "Leg plug, 2x2", orderedBy: "Brandon" },
  // R32 (shop): plastic tube caps on the leg bottoms; a leg table on 1.5x1.5 legs (standards 1.1, small tables) takes the 1.5 size.
  { kind: "item", id: "leg plug 1.5x1.5", label: "Leg plug, 1.5x1.5", orderedBy: "Brandon" },
  // Casters (design-standards R56): locking on all four, plate mount; for islands and heavy pieces the WBD WEIBIDA 3" plate swivel
  // caster (4,400 lb, low centre of gravity). A bought part Brandon orders (DECISIONS 2026-12-07 Q1: bought parts to Brandon).
  { kind: "item", id: "caster weibida 3", label: "WBD WEIBIDA 3in plate swivel caster, locking (R56)", orderedBy: "Brandon" },
  // A hutch standing on a base (DECISIONS 2026-12-10, Client A 5): tie bolts up through the base top into the front leg plates,
  // locating pins welded under the back ones; sizes as Client A's china hutch draws them.
  { kind: "item", id: "bolt 5/16-18x1.75 + washer", label: "5/16-18 x 1-3/4 hex bolt + washer (hutch tie bolt)", orderedBy: "Kyle or Tone" },
  { kind: "item", id: "pin 3/8x3/4", label: "3/8 x 3/4 steel locating pin (welded under a hutch leg plate)", orderedBy: "Kyle or Tone" },
  // Top screws up through the gussets (R17); fasteners go to Kyle or Tone (DECISIONS 2026-12-07 Q1).
  { kind: "item", id: "screw GRK 1-1/4 T15", label: "GRK cabinet screw 1-1/4 (T15)", orderedBy: "Kyle or Tone" },
  // Backer screws, one a 3/16 hole (R57; case-goods-common section 6: self-tapping into the rails and dividers, Dave
  // 2026-11-09; the size as Client D's r7 buys them).
  { kind: "item", id: "screw #10 self-tapping", label: "#10 self-tapping screw", orderedBy: "Kyle or Tone" },
  // Door hardware (R52, R59, R38). Hinges, handles and magnets are bought parts Brandon orders (DECISIONS 2026-12-07 Q1).
  { kind: "item", id: "hinge 80mm", label: "Weld-on bullet hinge 80 mm (X-04838)", orderedBy: "Brandon" },
  { kind: "item", id: "magnet bolt", label: "1/2 neodymium magnet on a 1/4-20 bolt (door catch)", orderedBy: "Brandon" },
  { kind: "item", id: "handle stainless", label: "Stainless Handle", orderedBy: "Brandon" },
  // Door glass (R61; DECISIONS 2026-12-08, PLAN Q6): bought cut to size, Brandon orders it (DECISIONS 2026-12-07 Q1: glass).
  // The client's own undermount sink, shown for fit under the top's cut-out (Client E vanity wall v2: "Sinks + faucets (2 each) CLIENT-SUPPLIED").
  { kind: "item", id: "sink client", label: "Undermount sink (client-supplied)", orderedBy: "Client" },
  { kind: "item", id: "glass 3/16 plate", label: "3/16 plate glass, polished edges, softened corners", orderedBy: "Brandon" },
  { kind: "item", id: "mirror 1/4", label: "1/4 mirror", orderedBy: "Brandon" },
  // Drawers (R14, R15, R53, R80): Brandon orders the boxes and the slides on every job. Blum Tandem part numbers from R15.
  { kind: "item", id: "drawer box", label: "Drawer box, maple dovetail", orderedBy: "Brandon" },
  { kind: "item", id: "slide 12", label: "Blum Tandem 12in undermount soft-close slides, pair (174010)", orderedBy: "Brandon" },
  { kind: "item", id: "slide 15", label: "Blum Tandem 15in undermount soft-close slides, pair (174011)", orderedBy: "Brandon" },
  { kind: "item", id: "slide 18", label: "Blum Tandem 18in undermount soft-close slides, pair (174012)", orderedBy: "Brandon" },
  { kind: "item", id: "slide 21", label: "Blum Tandem 21in undermount soft-close slides, pair (175013)", orderedBy: "Brandon" },
  // Lights (design-standards R63, Dave 2026-11-20; DECISIONS 2026-12-10, Client A 11; Dave 2026-12-11 in popups): generic parts for
  // our electrician, who wires them and picks the models. A run is its 24 V strip in its 1/2 x 5/16 aluminum channel, bought and
  // fitted together (one item, so the strip in its channel is never a clash); the driver is sized by the strip's watts.
  // Read only when asked for, so a shop still waiting for one of these numbers is held up by the lights alone.
  { kind: "item", id: "led run 24v", get label() { return `24 V LED strip in a ${asSize(v("LED_CHANNEL_W"))} x ${asSize(v("LED_CHANNEL_H"))} aluminum channel`; }, orderedBy: "Electrician" },
  { kind: "item", id: "led driver 24v", label: "24 V Class 2 LED driver", orderedBy: "Electrician" },
  { kind: "item", id: "led switch", label: "Switch for the lights (the electrician's pick)", orderedBy: "Electrician" },
  { kind: "item", id: "grommet 1/2", get label() { return `Grommet for a ${asSize(v("GROMMET_HOLE_D"))} wire hole`; }, orderedBy: "Electrician" },
];

/**
 * The tops that go with each panel wood (R17's pairing): the top is the panel wood. The standard is a solid slab of the panel
 * wood (DECISIONS 2026-12-08: "Matches the panel wood, as R17 pairs them today (walnut panels, walnut slab)"); butcher block is
 * a per-job option. Every wood offered has a butcher block; only walnut has a slab until Brandon names a slab supplier for the
 * others (DECISIONS 2026-12-11, "Tops for the new woods"), so the others' standard top is their butcher block.
 */
export const TOPS_FOR_PANEL: Readonly<Record<string, { slab?: string; block: string }>> = {
  "walnut 3/4": { slab: "walnut slab 1.5", block: "walnut butcher block 1.5" },
  ...Object.fromEntries(WOODS.map((w) => [`${w.id} 3/4`, { block: `${w.id} butcher block 1.5` }])),
};
/** The standard top for each panel wood: its slab where it has one, else its butcher block (DECISIONS 2026-12-11). */
export const TOP_FOR_PANEL: Readonly<Record<string, string>> = Object.fromEntries(Object.entries(TOPS_FOR_PANEL).map(([k, t]) => [k, t.slab ?? t.block]));
/** A butcher block top (a bought premade panel, R79a), not a slab. */
export const isButcherBlock = (id: string): boolean => Object.values(TOPS_FOR_PANEL).some((t) => t.block === id);
/** Every top a template can name: the slabs, then the butcher blocks, in the panel woods' order. */
export const TOP_WOODS: readonly string[] = [
  ...Object.values(TOPS_FOR_PANEL).flatMap((t) => (t.slab ? [t.slab] : [])),
  ...Object.values(TOPS_FOR_PANEL).map((t) => t.block),
];
/**
 * Why a slab top in a wood with no slab is refused, in plain words (DECISIONS 2026-12-11), or undefined when the top asked for
 * is not such a slab. The wood is read from the words before "slab" ("red oak slab 1.5").
 */
export function slabRefusal(top: string): string | undefined {
  if (!/\bslab\b/i.test(top) || Object.values(TOPS_FOR_PANEL).some((t) => t.slab === top)) return undefined;
  const wood = top.replace(/\s*\bslab\b.*$/i, "").trim();
  const pair = TOPS_FOR_PANEL[`${wood.toLowerCase()} 3/4`], block = pair?.block;
  if (pair?.slab) return undefined; // walnut has a slab: a misnamed one gets the plain "Pick a top"
  return `There is no ${wood || "such"} slab: a slab top comes in walnut only until Brandon names a slab supplier for the other woods (Dave, 2026-12-11, "Tops for the new woods"). ${block ? `Pick ${block}, its butcher block.` : `Pick a butcher block: ${Object.values(TOPS_FOR_PANEL).map((t) => t.block).join(", ")}.`}`;
}
/** The wood as the customer reads it: its species, with its stain where the stain is part of the wood ("Ebony-stained red oak"). */
export const woodWords = (s: WoodStock): string => (s.stain === undefined ? s.species : `${s.stain}-stained ${s.species}`);

/** The catalogue under the rules that are on. */
const catalogue = perRules((): ReadonlyMap<string, Stock> => new Map(list().map((s) => [s.id, s])));
export const STOCK: ReadonlyMap<string, Stock> = live(catalogue);

export function stock(id: string): Stock {
  const s = catalogue().get(id);
  if (!s) throw new Error(`no such stock: ${id}`);
  return s;
}

/** The shop numbers that are the size of a stock a part is cut from, with that stock. */
const CUT_FROM = {
  LEG: "tube 2x2 16ga", HANG_RAIL: "tube 2x2 16ga", SIDE_MID_RAIL: "tube 2x2 16ga", STILE_W: "tube 2x1 16ga", DRAWER_ROW_RAIL_H: "tube 2x1 16ga", // CAD: ids of the stock list
  DOOR_FRAME: "tube 1x1 16ga", DOOR_CENTRE_TUBE: "tube 1x1 16ga", DRAWER_RAIL_H: "tube 1x1 16ga", ENCLOSURE_HEADER: "strap 1/8x1/2", // CAD: ids of the stock list
} as const satisfies Partial<Record<GerardenKey, string>>;
/** One of those numbers, for a part that needs it: the size of its stock, or a refusal by name, as no part can be another size than its stock. */
export function cutSize(key: keyof typeof CUT_FROM): number {
  const n = v(key), s = stock(CUT_FROM[key]), w = s.kind === "tube" || s.kind === "strap" ? s.w : NaN;
  if (Math.abs(n - w) > 1e-9) throw new Refusal(`${key} is ${asSize(n)}" in the shop's rules, but that part is cut from ${s.label}, ${asSize(w)}" wide, and the stock has none of ${asSize(n)}" for it: nothing is built with that number.`); // CAD: how close two sizes must be to be one
  return n;
}

/** Cross-section area (in2), sharp corners. */
export function sectionArea(s: Stock): number {
  switch (s.kind) {
    case "tube": return s.w * s.h - (s.w - 2 * s.wall) * (s.h - 2 * s.wall);
    case "angle": return s.a * s.t + (s.b - s.t) * s.t;
    case "channel": return s.w * s.t + 2 * (s.h - s.t) * s.t;
    case "strap": return s.w * s.t;
    case "wood": return s.w * s.t;
    default: throw new Error(`${s.id} has no section`);
  }
}

/** The cross-section as rectangles [y0, y1, z0, z1] in the part's local (y, z), sharp corners (the same as the screen pieces). */
export function sectionRects(s: Stock): [number, number, number, number][] {
  switch (s.kind) {
    case "tube": { const t = s.wall; return [[0, s.w, 0, t], [0, s.w, s.h - t, s.h], [0, t, t, s.h - t], [s.w - t, s.w, t, s.h - t]]; }
    case "angle": return [[0, s.a, 0, s.t], [0, s.t, s.t, s.b]];
    case "channel": return [[0, s.w, 0, s.t], [0, s.t, s.t, s.h], [s.w - s.t, s.w, s.t, s.h]];
    case "strap": return [[0, s.w, 0, s.t]];
    default: throw new Error(`${s.id} has no linear section`);
  }
}

/**
 * Centroid of the cross-section in the part's local (y, z), measured from the
 * section origin: tubes and straps from a corner, angles from the heel.
 */
export function sectionCentroid(s: Stock): [number, number] {
  switch (s.kind) {
    case "tube": return [s.w / 2, s.h / 2];
    case "strap": return [s.w / 2, s.t / 2];
    case "channel": {
      // Web [0, w] x [0, t]; flanges [0, t] and [w - t, w] across, [t, h] up.
      const a1 = s.w * s.t, a2 = 2 * (s.h - s.t) * s.t;
      return [s.w / 2, (a1 * s.t / 2 + a2 * (s.h + s.t) / 2) / (a1 + a2)];
    }
    case "wood": return [s.w / 2, s.t / 2];
    case "angle": {
      // Leg along y: [0, a] x [0, t]. Leg along z: [0, t] x [t, b].
      const a1 = s.a * s.t, a2 = (s.b - s.t) * s.t;
      const y = (a1 * s.a / 2 + a2 * s.t / 2) / (a1 + a2);
      const z = (a1 * s.t / 2 + a2 * (s.b + s.t) / 2) / (a1 + a2);
      return [y, z];
    }
    default: throw new Error(`${s.id} has no section`);
  }
}

/** The length a linear stock is bought in: straps on the strap blank (R36), channel on its own stick, the rest on 24 ft sticks (R16). */
export function stickLength(s: Stock): number {
  if (s.kind === "strap") return v("STRAP_BLANK");
  if (s.kind === "channel") return s.stick;
  return v("STICK_LENGTH");
}

/** Steel weight per foot of a linear section (lb/ft). */
export function lbPerFt(s: Stock): number {
  return sectionArea(s) * 12 * v("STEEL_DENSITY");
}
