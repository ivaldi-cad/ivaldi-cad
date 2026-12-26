// The leg table: coffee, end and sofa tables on legs (DECISIONS 2026-12-11, "Leg tables 1" to "Leg tables 7",
// Dave's picks in popups). Its sources:
//   1 scope: one template for coffee (48 x 24 x 18), end (24 x 24 x 21.5) and sofa (120 x 16 x 35) tables
//     (gfd-design-agent furniture-types/tables.md, "Coffee, end and sofa tables").
//   2 legs and frame: 2x2 legs (R1) under a 2x1 tube frame on edge ("tall") directly under the top, mitred 45/45
//     (R4), as Client R's 10 ft sofa table; 1.5x1.5 legs and frame on small tables (standards 1.1).
//   3 top: R17 and R31, 1-1/2 butcher block, 1 in over all round, no border, screwed up through the shop's
//     slotted 11 ga gussets (R17, table gussets Rotated slot.DXF), 3 per long rail and 2 per short on a coffee or
//     end table, about one per 2 ft on a sofa table; 2 or 3 in thick as an option.
//   4 lower level: none, a wood shelf in a low 2x1 frame (as an earlier table), a 2x2 spine stretcher (as an earlier table) or a 16 ga
//     steel shelf on ledgers (R42); coffee the wood shelf, sofa the stretcher, end none.
//   5 wood shelf: on 1x1x1/8 angle ledgers welded inside the low frame, screwed up from below, never notched (R42a).
//   6 low frame: its bottom 1-1/2 off the floor (as an earlier table), a setting.
//   7 spine stretcher: 6 off the floor, a setting.
//   R5 (raw HRPO, Permalac satin, the default), R32 (plastic leg plugs on the floor, no felt or glides), R42 and
//   Brandon 18 Nov (a shelf 1/8 under the depth between its walls, 1/4 off them at each end; the long ledgers 2 short of
//   the space between the legs), R48 (grain along the length), R64 (the cut on every saw line).
//   an earlier 114 in frame took one middle cross rail; on a sofa table cross rails keep every open span 60 or under.
//
// World frame: X along the table (0 at the left end of the top), Y across (0 at the front), Z up, floor at 0.
import { v } from "../constants.ts";
import { asSize, stickWords } from "../rules/words.ts";
import { live } from "../rules/active.ts";
import { decimal, dimensionSize, EPS, fraction, IN_PER_FT } from "../units.ts";
import { Refusal, type Build } from "../design.ts";
import { type Box, type EndCut, type Finish, type ItemPart, type LinearPart, type PanelPart, type Part, type SheetPart, type Vec3 } from "../part.ts";
import { cutSize, stock, THICK_TOPS, TOP_WOODS as ALL_TOPS, isButcherBlock } from "../stock.ts";
import { OUTLINES } from "../outlines.ts";
import { alike, AX, boxesOf, boxFrame, boxOf, by, DRAWN, floorOf, neg, outside, roomBetween, rooms, spanOf, together, told, withNotes, type Note } from "./geom.ts";
import { FINISHES as HOUSE_FINISHES } from "./bed-picket.ts";

export const ID = "table.leg@1";
export const KINDS = ["coffee", "end", "sofa"] as const;
export type Kind = (typeof KINDS)[number];
export const LOWERS = ["none", "shelf", "stretcher", "steel"] as const;
export type Lower = (typeof LOWERS)[number];
export const LEGS = ["2x2", "1.5x1.5"] as const;
/** The house finishes, or a powder coat in a colour named per job, as the conference table takes them (Dave 2026-12-11). */
export const FINISHES: Finish[] = [...HOUSE_FINISHES, "powder-coat"];
/** A leg table's top is a butcher block (Leg tables 3), in any wood offered (DECISIONS 2026-12-11); slabs are not offered on it. */
export const TOP_WOODS = ALL_TOPS.filter(isButcherBlock);
/** 1-1/2 by default (R17), 2 or 3 as an option (Leg tables 3). */
export const topTs = (): readonly number[] => [v("TOP_T"), ...THICK_TOPS];

/** Each kind's size (tables.md) and lower level (Leg tables 4). */
export const KIND_DEFAULTS: Readonly<Record<Kind, { L: number; D: number; H: number; lower: Lower }>> = {
  coffee: { L: 48, D: 24, H: 18, lower: "shelf" },
  end: { L: 24, D: 24, H: 21.5, lower: "none" },
  sofa: { L: 120, D: 16, H: 35, lower: "stretcher" },
};
const LOW_Z = 1.5; // Leg tables 6: the low frame's bottom 1-1/2 off the floor, as an earlier table
const STRETCHER_Z = 6; // Leg tables 7: 6 off the floor
const maxSpan = () => v("LT_MAX_SPAN"); // Leg tables 2: no open span along a sofa table's frame over 60 (an earlier 114 took one middle cross rail)
const gussetPitch = () => v("LT_GUSSET_PITCH"); // Leg tables 3: about one gusset per 2 ft of rail on a sofa table
/** The longest top: its long rails cut whole from a stick, the overhang past them at both ends. */
const maxL = () => v("STICK_LENGTH") + 2 * v("TOP_OVERHANG");
const play = () => v("FLOOR_END_PLAY"); // R42 (Brandon 18 Nov): 1/4 off the walls at each end
const under = () => v("FLOOR_DEPTH_UNDER"); // R42 (Brandon 18 Nov): 1/8 under the depth between the walls

export interface Params {
  kind: Kind; L: number; D: number; H: number; legs: (typeof LEGS)[number];
  top_wood: string; top_t: number; lower: Lower; low_z: number; stretcher_z: number;
  finish: Finish; color?: string;
}

/** Each setting's house range, shown by "ivaldi templates": every limit is one the build holds it to. */
export const LIMITS: Readonly<Record<string, string>> = live(() => ({
  kind: "coffee (48 x 24 x 18, a wood shelf), end (24 x 24 x 21-1/2, no lower level) or sofa (120 x 16 x 35, a spine stretcher); it sets the defaults",
  L: `the top's length, at least D; at most ${asSize(maxL())} (the frame's long rails are cut whole from a ${stickWords()}, R16); on a coffee or end table the frame's open span stays ${maxSpan()} or under (a longer table is a sofa table, which takes cross rails)`,
  D: "the top's depth, at most L; deep enough for the gussets on the short rails (R17) and the lower level between the legs",
  H: `floor to the top of the top; tall enough for the lower level under the frame, and the legs cut whole from a ${stickWords()} (R16)`,
  legs: "2x2 (R1) or 1.5x1.5 legs and frame, the 1-1/2 on coffee and end tables only (standards 1.1, small tables)",
  top_t: `${asSize(v("TOP_T"))} (R17), or ${THICK_TOPS.join(" or ")} (an approved option)`,
  lower: "none, shelf (a butcher block of the top's wood in a low frame), stretcher (a spine stretcher) or steel (a 16 ga shelf on ledgers, R42)",
  low_z: "the low frame's bottom off the floor, with a shelf (wood or steel) only; 0 or more, and the shelf under the top frame",
  stretcher_z: "the stretcher's bottom off the floor, with the stretcher only; 0 or more, and under the top frame",
  color: "the powder coat's colour by name, with finish powder-coat",
}));

/** What a setting left out becomes, for a kind. */
export function defaults(kind: Kind = "coffee"): Omit<Params, "color"> {
  const k = KIND_DEFAULTS[kind];
  return { kind, L: k.L, D: k.D, H: k.H, legs: "2x2", top_wood: "walnut butcher block 1.5", top_t: v("TOP_T"), lower: k.lower, low_z: LOW_Z, stretcher_z: STRETCHER_Z, finish: "raw-permalac" };
}

const KNOWN = ["kind", "L", "D", "H", "legs", "top_wood", "top_t", "lower", "low_z", "stretcher_z", "finish", "color"];

/** The kind and the lower level a design's params give (for intentOf: what the table must have). */
export function lowerOf(p: Record<string, unknown>): { kind: Kind; lower: Lower } {
  const kind = (KINDS as readonly unknown[]).includes(p.kind) ? (p.kind as Kind) : "coffee";
  const lower = (LOWERS as readonly unknown[]).includes(p.lower) ? (p.lower as Lower) : KIND_DEFAULTS[kind].lower;
  return { kind, lower };
}

export function readParams(p: Record<string, unknown>): Params {
  for (const k of Object.keys(p)) if (!KNOWN.includes(k)) throw new Refusal(`The leg table has no setting called "${k}". Its settings: ${KNOWN.join(", ")}.`);
  const kind = p.kind ?? "coffee";
  if (typeof kind !== "string" || !(KINDS as readonly string[]).includes(kind)) throw new Refusal(`Pick the kind of table: ${KINDS.join(", ").replace(/, (?=[^,]*$)/, " or ")}.`);
  const d = defaults(kind as Kind);
  const inches = (k: string, dflt: number): number => {
    const x = p[k] ?? dflt;
    if (typeof x !== "number" || !Number.isFinite(x)) throw new Refusal(`"${k}" is inches, a number.`);
    return x;
  };
  const finish = p.finish ?? d.finish;
  if (typeof finish !== "string" || !FINISHES.includes(finish as Finish)) throw new Refusal(`Pick a finish for the steel: ${FINISHES.join(", ")}.`);
  const color = p.color;
  if (finish === "powder-coat" && (typeof color !== "string" || !color.trim())) throw new Refusal("Name the powder coat's colour (for example \"color\": \"red\").");
  if (finish !== "powder-coat" && color !== undefined) throw new Refusal(`A colour goes with the powder-coat finish only; ${finish} is its own colour.`);
  const legs = p.legs ?? d.legs;
  if (typeof legs !== "string" || !(LEGS as readonly string[]).includes(legs)) throw new Refusal(`Pick the legs: ${LEGS.join(" or ")}.`);
  if (legs === "1.5x1.5" && kind === "sofa") {
    throw new Refusal("A sofa table takes 2x2 legs and frame (R1): the 1-1/2 legs and frame are an option for small tables only, coffee and end tables (standards 1.1). Leave \"legs\" out, or make it 2x2.");
  }
  const top = p.top_wood ?? d.top_wood;
  if (typeof top !== "string" || !TOP_WOODS.includes(top)) {
    throw new Refusal(`A leg table's top is a butcher block (Dave 2026-12-11, "Leg tables 3"). Pick its wood: ${TOP_WOODS.join(", ")}; its thickness is "top_t".`);
  }
  const top_t = p.top_t ?? d.top_t;
  if (typeof top_t !== "number" || !topTs().includes(top_t)) throw new Refusal(`"top_t" is the top's thickness: ${asSize(v("TOP_T"))}, ${THICK_TOPS.join(" or ")} (R17).`);
  const lower = p.lower ?? d.lower;
  if (typeof lower !== "string" || !(LOWERS as readonly string[]).includes(lower)) throw new Refusal(`Pick the lower level: ${LOWERS.join(", ").replace(/, (?=[^,]*$)/, " or ")}.`);
  const shelf = lower === "shelf" || lower === "steel";
  if (p.low_z !== undefined && !shelf) throw new Refusal(`"low_z" is the height of the low frame under a shelf; this table has no low frame (its lower level is ${lower}). Leave it out, or pick lower shelf or steel.`);
  if (p.stretcher_z !== undefined && lower !== "stretcher") throw new Refusal(`"stretcher_z" is the height of the spine stretcher; this table has no stretcher (its lower level is ${lower}). Leave it out, or pick lower stretcher.`);
  return {
    kind: kind as Kind, L: inches("L", d.L), D: inches("D", d.D), H: inches("H", d.H), legs: legs as Params["legs"], top_wood: top, top_t,
    lower: lower as Lower, low_z: inches("low_z", d.low_z), stretcher_z: inches("stretcher_z", d.stretcher_z),
    finish: finish as Finish, ...(finish === "powder-coat" ? { color: (color as string).trim() } : {}),
  };
}

/** The butcher block stock of a 1-1/2 block's wood at a thickness. */
const blockAt = (block15: string, t: number) => (t === v("TOP_T") ? block15 : block15.replace(/ 1\.5$/, ` ${t}`));

/** Centres of n gussets spaced evenly along [a, b], half a pitch at each end (R17, as the case goods space them). */
const spaced = (a: number, b: number, n: number) => Array.from({ length: n }, (_, i) => a + (b - a) / n * (i + 0.5));

export function build(params: Record<string, unknown>): Build {
  const P = readParams(params);
  const { L, D, H } = P;
  const kind = P.kind;
  const s = P.legs === "2x2" ? cutSize("LEG") : 1.5; // leg size (R1; standards 1.1)
  const small = P.legs !== "2x2";
  // The top frame: 2x1 on edge (2 tall, 1 wide) on 2x2 legs, 1.5x1.5 on 1.5 legs (Leg tables 2).
  const frameStock = small ? "tube 1.5x1.5 16ga" : "tube 2x1 16ga";
  const fw = small ? 1.5 : 1, fh = small ? 1.5 : 2;
  // The low frame's rails lie flat between the legs, as wide as the leg (2x1 flat on 2x2 legs, 1.5x1.5 on 1.5 legs, as an earlier table).
  const lowStock = small ? "tube 1.5x1.5 16ga" : "tube 2x1 16ga";
  const lowH = small ? 1.5 : 1;
  // The spine stretcher: 2x2 (Leg tables 4, as an earlier table), the legs' size on 1.5 legs.
  const strStock = small ? "tube 1.5x1.5 16ga" : "tube 2x2 16ga";
  const legStock = small ? "tube 1.5x1.5 16ga" : "tube 2x2 16ga";
  const over = v("TOP_OVERHANG"); // R31
  const tt = P.top_t;
  const zTop = H - tt; // the top's underside: the frame's top
  const zf = zTop - fh; // the frame's underside: the legs' top
  // Each leg's open top gets a 1/8 laser end cap, flush with the OD, under the frame; the leg is 1/8 shorter for it
  // (Dave 2026-12-11, Leg tables sign-off: "Cap them"; R32, as the case goods' leg caps).
  const capT = (() => { const c = stock("plate 1/8"); return c.kind === "sheet" ? c.t : NaN; })();
  const legLen = zf; // the frame's underside: the legs' top with their caps
  const legCut = zf - capT; // the tube itself
  const x0 = over, x1 = L - over, y0 = over, y1 = D - over; // the frame's outside (the legs' outer faces)
  const Lf = x1 - x0, Df = y1 - y0;
  const t11 = (() => { const g = stock("sheet 11ga"); return g.kind === "sheet" ? g.t : NaN; })();
  const t16 = (() => { const g = stock("sheet 16ga"); return g.kind === "sheet" ? g.t : NaN; })();
  const ang = stock("angle 1x1x1/8"), A = ang.kind === "angle" ? ang.a : NaN;
  const G = OUTLINES.gusset;
  const shelf = P.lower === "shelf" || P.lower === "steel";
  const shelfStock = stock(P.top_wood), shelfT = shelfStock.kind === "wood" ? shelfStock.t : NaN;

  // ---- refusals, in plain words
  if (L < D) throw new Refusal(`L is the long side, along the grain of the top (R48): this top is ${fraction(D)}" deep and only ${fraction(L)}" long. Swap them.`);
  if (L > maxL()) throw new Refusal(`The table can be at most ${asSize(maxL())}" long: the frame's long rails are cut whole from a ${stickWords()} (R16).`);
  if (legLen > v("STICK_LENGTH")) throw new Refusal(`The legs would be ${fraction(legLen)}", longer than a ${stickWords()} (R16).`);
  if (legLen <= 0) throw new Refusal(`At ${fraction(H)}" the table is too low for its ${fraction(tt)}" top and ${fraction(fh)}" frame.`);
  const inner = Lf - 2 * fw; // the frame's open length, between the short rails
  if (kind !== "sofa" && inner > maxSpan() + 1e-9) {
    throw new Refusal(`A ${kind} table this long leaves ${fraction(inner)}" open along its frame, over ${maxSpan()}": cross rails keep the span ${maxSpan()} or under on a sofa table only (Dave 2026-12-11, "Leg tables 2"). Make it a sofa table, or shorter, or ask Dave.`);
  }
  // Cross rails (sofa): the fewest that leave every open span 60 or under.
  let nCross = 0;
  if (kind === "sofa") while ((inner - nCross * fw) / (nCross + 1) > maxSpan() + 1e-9) nCross++;
  const bay = (inner - nCross * fw) / (nCross + 1);
  const crossX = Array.from({ length: nCross }, (_, i) => x0 + fw + bay * (i + 1) + fw * i + fw / 2);
  // The lower level must sit under the frame, at or above the floor.
  const wl = x0 + s, wr = x1 - s, yf = y0 + s, yb = y1 - s; // between the legs
  const lowTop = P.low_z + lowH;
  if (shelf) {
    if (P.low_z < 0) throw new Refusal(`"low_z" is the low frame's bottom off the floor: 0 or more.`);
    const shelfTop = P.lower === "shelf" ? lowTop + shelfT : lowTop;
    if (shelfTop > legLen + 1e-9) throw new Refusal(`The table is too low for its shelf: with the low frame at ${fraction(P.low_z)}" the shelf's top is at ${fraction(shelfTop)}", above the top frame's underside at ${fraction(legLen)}". Lower "low_z", or make the table taller.`);
    // A steel shelf's ledgers hang under the low frame's top by the sheet's thickness: they must stay off the floor.
    const ledgerFoot = (P.lower === "steel" ? lowTop - t16 : lowTop) - A;
    if (ledgerFoot < -1e-9) {
      const least = Math.ceil((P.low_z - ledgerFoot) * 16 - 1e-9) / 16;
      throw new Refusal(`With the low frame at ${fraction(P.low_z)}" the steel shelf's ledgers would reach ${fraction(-ledgerFoot)}" under the floor: make "low_z" at least ${fraction(least)}".`);
    }
    if (wr - wl - v("LEDGER_LONG_SHORT") <= 0 || yb - yf - v("LEDGER_UNDER") <= 0) throw new Refusal(`The table is too small for a shelf on ledgers between its legs.`);
  }
  if (P.lower === "stretcher") {
    if (P.stretcher_z < 0) throw new Refusal(`"stretcher_z" is the stretcher's bottom off the floor: 0 or more.`);
    if (P.stretcher_z + s > legLen + 1e-9) throw new Refusal(`The table is too low for its stretcher: at ${fraction(P.stretcher_z)}" its top is at ${fraction(P.stretcher_z + s)}", above the top frame's underside at ${fraction(legLen)}". Lower "stretcher_z", or make the table taller.`);
  }
  if (yb - yf <= 0 || wr - wl <= 0) throw new Refusal(`The table is too small for its legs.`);

  // ---- gussets (R17; Leg tables 3): on each rail's inside face, flush under the top.
  // Coffee and end: 3 on each long rail, 2 on each short. Sofa: about one per 2 ft, rounded up in each open span
  // between the cross rails (so none sits on a cross rail and none is over 2 ft from the next), 2 on each short rail.
  const longSpans = Array.from({ length: nCross + 1 }, (_, i): [number, number] => {
    const a = x0 + fw + i * (bay + fw);
    return [a, a + bay];
  });
  const longAt = kind === "sofa"
    ? longSpans.flatMap(([a, b]) => spaced(a, b, Math.ceil((b - a) / gussetPitch() - 1e-9)))
    : spaced(x0 + fw, x1 - fw, 3);
  const shortAt = spaced(y0 + fw, y1 - fw, 2);
  // They must fit: none over another, none past its span.
  const fits = (at: number[], spans: [number, number][]) => at.every((c, i) => spans.some(([a, b]) => c - G.w / 2 >= a - 1e-9 && c + G.w / 2 <= b + 1e-9)
    && (i === 0 || c - at[i - 1]! >= G.w - 1e-9));
  // Each stands clear of the gussets on the rail it meets at the corner (each 1 deep off that rail's inside face).
  const longFit = longSpans.map(([a, b], i): [number, number] => [i === 0 ? a + G.h : a, i === longSpans.length - 1 ? b - G.h : b]);
  if (!fits(longAt, longFit)) throw new Refusal(`A ${fraction(L)}" top is too short for its gussets on the long rails (R17): make it longer.`);
  const minD = Math.ceil((2 * over + 2 * fw + 4 * G.h + 2 * G.w) * 16 - 1e-9) / 16;
  if (!fits(shortAt, [[y0 + fw + G.h, y1 - fw - G.h]])) throw new Refusal(`A ${fraction(D)}" top is too shallow for 2 gussets on each short rail (R17): make it at least ${fraction(minD)}" deep.`);

  const parts: Part[] = [];
  const notes: Note[] = [];
  /** Where the undersides of these stand, one thing made of them, between the legs (step 2.44i). */
  const offFloor = (role: RegExp) => {
    const up = spanOf(parts, role)[4] - floorOf(parts); // CAD: a box's ends, by index
    return !together(parts, role) || !together(parts, new RegExp(`${role.source}|${UPRIGHTS.source}`), 2) ? DRAWN : dimensionSize(up) === "0" ? "on the floor" : told([up], (s) => `${s} off the floor`);
  };
  const steel = { finish: P.finish, ...(P.color ? { color: P.color } : {}), orderedBy: "Kyle or Tone" as const };
  let n = 0;
  const id = () => `p${++n}`;
  const SQ: EndCut = { angle: 90 };
  const MITRE: EndCut = { angle: 45, long: "+z" }; // the long point on the frame's outside face
  const linear = (role: string, assembly: string, name: string, stockId: string, b: Box, xDir: Vec3, yDir: Vec3, ends: [EndCut, EndCut], where: string): LinearPart => {
    const len = Math.abs(xDir[0]) ? b[1] - b[0] : Math.abs(xDir[1]) ? b[3] - b[2] : b[5] - b[4];
    const part: LinearPart = { id: id(), shape: "linear", role, assembly, name, stock: stockId, process: "saw", where, ...steel, length: len, place: boxFrame(b, xDir, yDir), ends, features: [] };
    parts.push(part);
    return part;
  };
  const sz = small ? "1.5x1.5" : "2x2", fz = small ? "1.5x1.5" : "2x1", lz = small ? "1.5x1.5" : "2x1";

  // ---- legs under the frame, 90/90 both ends, their outer faces on the frame's outside (R31: 1 in from every top edge)
  for (const [k, lx, ly] of [["FL", x0, y0], ["FR", x1 - s, y0], ["BL", x0, y1 - s], ["BR", x1 - s, y1 - s]] as const) {
    linear(`frame.leg.${k}`, "Frame", `${sz} Leg ${k} ${decimal(legCut)}`, legStock, [lx, lx + s, ly, ly + s, 0, legCut], AX.z, AX.x, [SQ, SQ],
      "Leg, under the top frame, a plastic plug in its foot (R32)");
    parts.push({
      id: id(), shape: "sheet", role: `frame.leg.${k}.cap`, assembly: "Frame", name: `1/8 End Cap ${sz} ${k} (top of leg, R32)`,
      laser: "End cap", stock: "plate 1/8", process: "laser", ...steel,
      where: "End cap, welded on the leg's open top, flush with the OD, under the top frame (R32; Dave 2026-12-11)",
      w: s, h: s, r: 0, place: boxFrame([lx, lx + s, ly, ly + s, legCut, zf], AX.x, AX.y), holes: [], notches: [],
    } satisfies SheetPart);
  }

  // ---- the top frame: on edge, directly under the top, mitred 45/45 (R4), outer faces flush with the legs'
  const FRAME_WHERE = `Top frame, ${fz} on edge, mitred 45/45 at the corners (R4), directly under the top`;
  linear("frame.rail.front", "Frame", `${fz} Frame Front - 45 miter both ends, ${decimal(Lf)} LP`, frameStock, [x0, x1, y0, y0 + fw, zf, zTop], AX.x, AX.z, [MITRE, MITRE], FRAME_WHERE);
  linear("frame.rail.back", "Frame", `${fz} Frame Back - 45 miter both ends, ${decimal(Lf)} LP`, frameStock, [x0, x1, y1 - fw, y1, zf, zTop], neg(AX.x), AX.z, [MITRE, MITRE], FRAME_WHERE);
  linear("frame.rail.left", "Frame", `${fz} Frame Left - 45 miter both ends, ${decimal(Df)} LP`, frameStock, [x0, x0 + fw, y0, y1, zf, zTop], neg(AX.y), AX.z, [MITRE, MITRE], FRAME_WHERE);
  linear("frame.rail.right", "Frame", `${fz} Frame Right - 45 miter both ends, ${decimal(Df)} LP`, frameStock, [x1 - fw, x1, y0, y1, zf, zTop], AX.y, AX.z, [MITRE, MITRE], FRAME_WHERE);
  // Cross rails (sofa): 2x1 on edge between the long rails, flush with the frame's top, 90/90.
  crossX.forEach((xc, i) => {
    linear(`frame.cross.${i + 1}`, "Frame", `${fz} Cross Rail ${i + 1} ${decimal(Df - 2 * fw)}`, frameStock, [xc - fw / 2, xc + fw / 2, y0 + fw, y1 - fw, zf, zTop], AX.y, AX.z, [SQ, SQ],
      `Cross rail inside the top frame, on edge, flush with its top: no open span over ${maxSpan()} (as an earlier sofa table)`);
  });

  // ---- the top (R17, R31, R48): butcher block, 1 in over the frame all round, grain along its length, edges eased 1/8
  const top = stock(blockAt(P.top_wood, tt));
  const topPart: PanelPart = {
    id: id(), shape: "panel", role: "top.slab", assembly: "Top", name: `${top.label} Top ${decimal(L)}x${decimal(D)}x${decimal(tt)}`,
    stock: top.id, finish: "stain per job", process: "bought panel", orderedBy: "Brandon",
    where: `Top, bought butcher block cut to size, edges eased ${fraction(v("TOP_EDGE_EASE"))}, grain along the length (R17, R48, R79a)`,
    w: L, h: D, place: boxFrame([0, L, 0, D, zTop, H], AX.x, AX.y), grain: "lengthwise", mirrored: false,
  };
  parts.push(topPart);

  // ---- top gussets: the shop's 11 ga gusset, its long edge welded to the rail's inside face, flush under the top
  const gWhere = "Top gusset, inside the top frame (shop file, rotated slot); 1-1/4 GRK screws up through it into the top (R17)";
  const gusset = (role: string, label: string, b: Box, xDir: Vec3, towardRail: Vec3) => {
    const g: SheetPart = {
      id: id(), shape: "sheet", role, assembly: "Frame", name: `11ga Top Gusset 3.72x1 ${label}`, laser: "Top gusset rotated slot", stock: "sheet 11ga", process: "laser", ...steel,
      where: gWhere, w: G.w, h: G.h, r: 0, place: boxFrame(b, xDir, towardRail), holes: [], notches: [], outline: G,
    };
    parts.push(g);
  };
  const gz0 = zTop - t11;
  longAt.forEach((c, i) => {
    gusset(`top.gusset.front.${i + 1}`, "Front", [c - G.w / 2, c + G.w / 2, y0 + fw, y0 + fw + G.h, gz0, zTop], AX.x, neg(AX.y));
    gusset(`top.gusset.back.${i + 1}`, "Back", [c - G.w / 2, c + G.w / 2, y1 - fw - G.h, y1 - fw, gz0, zTop], AX.x, AX.y);
  });
  shortAt.forEach((c, i) => {
    gusset(`top.gusset.left.${i + 1}`, "Left", [x0 + fw, x0 + fw + G.h, c - G.w / 2, c + G.w / 2, gz0, zTop], neg(AX.y), neg(AX.x));
    gusset(`top.gusset.right.${i + 1}`, "Right", [x1 - fw - G.h, x1 - fw, c - G.w / 2, c + G.w / 2, gz0, zTop], AX.y, AX.x);
  });
  const nGussets = 2 * longAt.length + 2 * shortAt.length;

  // ---- the lower level
  const LOWER = "Lower Shelf";
  if (shelf) {
    // The low frame: rails between the legs, flat, as wide as the leg, its bottom low_z off the floor; they meet legs, so 90/90 butt.
    const LOW_WHERE = `Low frame rail, flat between the legs, its bottom ${fraction(P.low_z)} off the floor`;
    const lz0 = P.low_z;
    linear("low.rail.front", LOWER, `${lz} Low Rail Front ${decimal(wr - wl)}`, lowStock, [wl, wr, y0, y0 + s, lz0, lowTop], AX.x, AX.y, [SQ, SQ], LOW_WHERE);
    linear("low.rail.back", LOWER, `${lz} Low Rail Back ${decimal(wr - wl)}`, lowStock, [wl, wr, y1 - s, y1, lz0, lowTop], AX.x, AX.y, [SQ, SQ], LOW_WHERE);
    linear("low.rail.left", LOWER, `${lz} Low Rail Left ${decimal(yb - yf)}`, lowStock, [x0, x0 + s, yf, yb, lz0, lowTop], AX.y, neg(AX.x), [SQ, SQ], LOW_WHERE);
    linear("low.rail.right", LOWER, `${lz} Low Rail Right ${decimal(yb - yf)}`, lowStock, [x1 - s, x1, yf, yb, lz0, lowTop], AX.y, neg(AX.x), [SQ, SQ], LOW_WHERE);
    // The shelf (R42, Brandon 18 Nov): 1/8 under the depth between the legs, its front edge at the front legs' inside face (as the
    // case goods place theirs, on the face frame); 1/4 off the legs at each end. It fits between the legs, never notched (R42a).
    const sw = wr - wl - 2 * play(), sd = yb - yf - under();
    const steelShelf = P.lower === "steel";
    // A wood shelf sits on the ledgers, their tops flush with the low frame's top (as the case goods' plank floor on the bottom
    // rails); a steel shelf's top is flush with the low frame's top, the ledgers under it (as the case goods' 16 ga floor).
    const ledgerTop = steelShelf ? lowTop - t16 : lowTop;
    if (steelShelf) {
      const sp: SheetPart = {
        id: id(), shape: "sheet", role: "shelf.low", assembly: LOWER, name: `16ga Shelf ${decimal(sw)}x${decimal(sd)}`, laser: "Shelf", stock: "sheet 16ga", process: "laser", ...steel,
        where: "Lower shelf, 16 ga, welded on four angle ledgers, its top flush with the low frame (R42)", w: sw, h: sd, r: 0,
        place: boxFrame([wl + play(), wr - play(), yf, yf + sd, ledgerTop, lowTop], AX.x, AX.y), holes: [], notches: [],
      };
      parts.push(sp);
    } else {
      const wood = stock(P.top_wood);
      // Its grain along its longer side (R48: along the length, as a case's top deeper than wide, DECISIONS 2026-12-08).
      const b: Box = [wl + play(), wr - play(), yf, yf + sd, ledgerTop, ledgerTop + shelfT];
      const deep = sd > sw;
      const sp: PanelPart = {
        id: id(), shape: "panel", role: "shelf.low", assembly: LOWER, name: `${wood.label} Shelf ${decimal(sw)}x${decimal(sd)}x${decimal(shelfT)}`,
        stock: P.top_wood, finish: "stain per job", process: "bought panel", orderedBy: "Brandon",
        where: `Lower shelf, butcher block of the top's wood, grain along its ${deep ? "depth (the longer side)" : "length"}, on four angle ledgers, screwed up through them; never notched (R42, R42a)`,
        ...(deep ? { w: sd, h: sw, place: boxFrame(b, AX.y, neg(AX.x)) } : { w: sw, h: sd, place: boxFrame(b, AX.x, AX.y) }),
        grain: "lengthwise", mirrored: false,
      };
      parts.push(sp);
    }
    // Four 1x1x1/8 angle ledgers welded inside the low frame (Leg tables 5; R42): one under each end, the depth between the legs
    // less 2, centred; one along the front and one along the back in the inch the end ledgers leave, 2 short of the space between
    // the legs (R42's MUST, R64), as the case goods' shelves. Each one's flange at the shelf's underside.
    const endLen = yb - yf - v("LEDGER_UNDER"), ly0 = yf + v("LEDGER_UNDER") / 2;
    const longLen = wr - wl - v("LEDGER_LONG_SHORT"), ls = v("LEDGER_LONG_SHORT") / 2;
    const LEDGER = "1x1x1/8 Angle Shelf Ledger";
    for (const [k, word, ax0, ax1, along, up] of [["L", "Left", wl, wl + A, AX.y, AX.x], ["R", "Right", wr - A, wr, neg(AX.y), neg(AX.x)]] as const) {
      linear(`ledger.low.${k}`, LOWER, `${LEDGER} ${word} ${decimal(endLen)}`, "angle 1x1x1/8", [ax0, ax1, ly0, ly0 + endLen, ledgerTop - A, ledgerTop], along, up, [SQ, SQ],
        `Shelf ledger, under each end, welded to the low rail, the depth between the legs less ${asSize(v("LEDGER_UNDER"))} (R42)`);
    }
    for (const [k, word, ay0, along, up] of [["F", "Front", yf, neg(AX.x), AX.y], ["B", "Back", yb - A, AX.x, neg(AX.y)]] as const) {
      linear(`ledger.low.${k}`, LOWER, `${LEDGER} ${word} ${decimal(longLen)}`, "angle 1x1x1/8", [wl + ls, wr - ls, ay0, ay0 + A, ledgerTop - A, ledgerTop], along, up, [SQ, SQ],
        `Shelf ledger, under the front and back edges, welded to the low rail, ${asSize(v("LEDGER_LONG_SHORT"))} short of the space between the legs (R42)`);
    }
    notes.push(() => {
      const at = (role: RegExp) => boxesOf(parts, role), shelfAt = at(/^shelf\.low$/), legs = together(parts, UPRIGHTS, 2), deep = legs ? roomBetween(at(/^frame\.leg\.F[LR]$/), at(/^frame\.leg\.B[LR]$/), 1) : 0;
      const ends = rooms([at(/^frame\.leg\.[FB]L$/), shelfAt, at(/^frame\.leg\.[FB]R$/)], 0).map((r) => (legs ? r.size : 0));
      return `Lower shelf: ${steelShelf ? "16 ga steel, welded" : `${stock(P.top_wood).label} ${dimensionSize(shelfT)}`} ${dimensionSize(sw)} x ${dimensionSize(sd)} (${told(ends, (s) => `${s} off the legs at each end`, `its ends ${DRAWN}`)}, ${told([deep - sd], (s) => `${s} under the ${told([deep])} between the legs`, `its depth between the legs ${DRAWN}`)}, R42), `
        + `${together(parts, /^(ledger\.low|low\.rail)\./) && together(parts, /^(shelf\.low$|ledger\.low\.)/, 0) ? "" : `placed ${DRAWN}, `}on four 1x1x1/8 angle ledgers (${dimensionSize(longLen)} front and back, ${dimensionSize(endLen)} at the ends) in a low ${lz} frame ${offFloor(/^low\.rail\./)}.`;
    });
  }
  if (P.lower === "stretcher") {
    // A spine stretcher (Leg tables 4 and 7, as an earlier table): 2x2 end rails between each pair of legs, the spine down the middle between them.
    const SW = "Stretcher";
    const z0 = P.stretcher_z, z1 = z0 + s;
    const W = `Spine stretcher, its bottom ${fraction(z0)} off the floor`;
    linear("stretcher.end.L", SW, `${sz} Stretcher End Rail Left ${decimal(yb - yf)}`, strStock, [x0, x0 + s, yf, yb, z0, z1], AX.y, AX.z, [SQ, SQ], `${W}: end rail between the legs`);
    linear("stretcher.end.R", SW, `${sz} Stretcher End Rail Right ${decimal(yb - yf)}`, strStock, [x1 - s, x1, yf, yb, z0, z1], AX.y, AX.z, [SQ, SQ], `${W}: end rail between the legs`);
    linear("stretcher.spine", SW, `${sz} Stretcher Spine ${decimal(wr - wl)}`, strStock, [wl, wr, D / 2 - s / 2, D / 2 + s / 2, z0, z1], AX.x, AX.z, [SQ, SQ], `${W}: spine down the middle, between the end rails`);
  }

  // ---- hardware
  const item = (role: string, stockId: string, qty: number, where: string): void => {
    const st = stock(stockId);
    if (st.kind !== "item") throw new Error(`${stockId} is not a bought item`);
    const it: ItemPart = { id: id(), shape: "item", role, assembly: "Hardware", name: st.label, stock: stockId, finish: "raw", process: "bought", orderedBy: st.orderedBy, where, qty };
    parts.push(it);
  };
  item("top-screws", "screw GRK 1-1/4 T15", v("GUSSET_SCREWS") * nGussets, "top, up through the gussets (R17)");
  // A wood shelf: 4 screws up through its ledgers, 1/8 under (Dave 2026-12-11), the top's GRK 1-1/4 (R17).
  if (P.lower === "shelf") item("shelf-screws", "screw GRK 1-1/4 T15", 4, "shelf, up through the angle ledgers (Leg tables 5; Dave 2026-12-11)");
  item("leg-plugs", small ? "leg plug 1.5x1.5" : "leg plug 2x2", 4, "leg bottoms, the floor protection; no felt or glides (R32)");

  const name = kind === "coffee" ? "Coffee table" : kind === "end" ? "End table" : "Sofa table";
  // Every size between parts is that of the finished table (step 2.44i); a part's own length is as cut.
  const at = (role: RegExp) => boxesOf(parts, role), ease = asSize(v("TOP_EDGE_EASE")), most = maxSpan();
  const pitch = kind === "sofa" ? ` (one per ${dimensionSize(gussetPitch() / IN_PER_FT)} ft, rounded up in each open span)` : "", screws = v("GUSSET_SCREWS") * nGussets;
  /** How far the top stands past the frame, on all four sides. */
  const overFrame = () => {
    const [x0, x1, y0, y1] = boxOf(parts, "top.slab")!, rails = at(RAILS), end = (k: number) => rails.map((b) => b[k]!);
    const past = [Math.min(...end(0)) - x0, x1 - Math.max(...end(1)), Math.min(...end(2)) - y0, y1 - Math.max(...end(3))]; // CAD: a box's ends, by index
    if (!together(parts, RAILS) || !together(parts, /^(top\.slab$|frame\.rail\.)/, 0, 1) || past.some((x) => x < -EPS)) return `over the frame ${DRAWN}`;
    const all = alike(past);
    return all === DRAWN ? `over the frame ${["left", "right", "front", "back"].map((side, k) => (past[k]! < EPS ? `flush ${side}` : told([past[k]!], (s) => `${s}" ${side}`))).join(", ")}` : `${all}" over the frame all round`;
  };
  notes.unshift(
    () => {
      const [fx0, fx1, fy0, fy1] = spanOf(parts, RAILS), frame = together(parts, RAILS) ? by([told([fx1 - fx0]), told([fy1 - fy0])]) : DRAWN;
      return `${name} ${outside(parts, /./).map((x) => told([x])).join(" x ")}: ${top.label} top ${dimensionSize(tt)}, ${overFrame()}, edges eased ${ease}, grain along the length; `
        + `${sz} legs ${together(parts, /^frame\.(leg|rail)\./) ? told(legsOf(parts).map(([, , , , foot, top]) => top - foot)) : DRAWN} under a ${frame === DRAWN ? "" : `${frame} `}${fz} frame on edge${frame === DRAWN ? `, ${DRAWN}` : ""}, mitred 45/45. Steel: ${P.color ? `${P.color} powder coat` : P.finish}.`;
    },
    () => {
      const on = together(parts, /^(top\.gusset|frame\.rail)\./);
      return `${nGussets} gussets: ${on ? `${longAt.length} on each long rail${pitch}, ${shortAt.length} on each short rail` : `placed ${DRAWN}`}; ${screws} GRK 1-1/4 screws.`;
    },
  );
  if (nCross) notes.push(() => {
    const spans = rooms([at(/^frame\.rail\.left$/), ...crossX.map((_, i) => at(new RegExp(`^frame\\.cross\\.${i + 1}$`))), at(/^frame\.rail\.right$/)], 0, at(/^frame\.(rail|cross)\./)).map((r) => (together(parts, /^frame\.(rail|cross)\./, 0) ? r.size : 0));
    return `${nCross} cross rail${nCross === 1 ? "" : "s"} inside the frame: ${nCross + 1} open spans ${told(spans, (s) => `of ${s}`)}${spans.every((s) => s > 0 && s <= most + EPS) ? ` (none over ${most})` : ""}.`;
  });
  if (P.lower === "stretcher") notes.push(() => `Spine stretcher ${offFloor(/^stretcher\./)}: end rails ${dimensionSize(yb - yf)}, spine ${dimensionSize(wr - wl)}.`);
  return withNotes({ parts }, notes);
}

const UPRIGHTS = /^frame\.leg\.[FB][LR]$/;
/** The top frame's four rails. */
export const RAILS = /^frame\.rail\./;
/** Each leg from its foot to its top, FL, FR, BL, BR: with its end cap while that is on it, never with the air between them. */
export const legsOf = (parts: readonly Part[]): Box[] => ["FL", "FR", "BL", "BR"].map((k) => {
  const leg = boxOf(parts, `frame.leg.${k}`)!, cap = boxOf(parts, `frame.leg.${k}.cap`)!;
  return leg.every((x, i) => (i < 4 ? Math.abs(x - cap[i]!) < EPS : true)) && Math.abs(leg[5] - cap[4]) < EPS ? [leg[0], leg[1], leg[2], leg[3], leg[4], cap[5]] : leg; // CAD: a box's ends, by index
});
