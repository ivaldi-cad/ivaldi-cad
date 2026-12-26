// The standard conference table, 8, 10 or 12 ft (DECISIONS 2026-12-09, Dave's six picks). Its sources:
//   Subframe: Codey's standard 8, 10 and 12 ft subframe prints (shop-drawing-library part 4): 2x1 channel
//     45/45, tall, legs out, L x 26; 2x1 tube 2x (L - 2), 4x 7, 2x 8.
//   Archways, pedestal face, archway support bracket, outer plate and hex foot plates: the Fusion models
//     "Standard 10ft and 12ft Conference Table Archway" v2, "Standard 8ft Conference Table and Pool Table
//     Archway" v2 and "Conference Table Base" v4, read 2026-12-09 (outlines-conference.ts).
//   Where they sit: the NMFR dining table (Fusion), the golden (pick 1).
//   Pedestal build: the shop's powder-coat part sheet ("confrence table parts-powder coat.pdf"): 1/4 front
//     and back plates, 1/8 side wraps, 1/4 feet plates and top plates, 4 in deep after fabrication; Dave
//     2026-11-20 (pedestals are plate shells, tables.md).
//   Hardware counts: ARCHWAY SPECS (17 bolts on 10 and 12 ft, 16 on 8 ft); the assembly instructions.
//   Mounting plates (tables.md, Brandon 2026-12-10): a 1/4 x 4 plate across the subframe over each pedestal,
//     between the channel webs, flush with its bottom, the subframe's inside width long, with 3/4 x 1-1/4 slots
//     along it for the bolts (round 1/2 holes on Client W's table, Dave 2026-12-10); the stringers notch over
//     them, and the cross pieces stand tight beside them on the table's centre side (Dave 2026-12-11).
//   A custom top and subframe on a standard base (Client W's 108 x 38 on the 8 ft base, released 12/10):
//     top_l, top_w, sub_l and sub_w; everything stays centred on the top.
//
// World frame: X along the table (0 at the left end of the top, border included), Y across (0 at the
// front), Z up, floor at 0. Pedestal 1 stands at the left with its bracket arms toward the middle;
// pedestal 2 is the same pedestal turned half round about the table's centre, as in the NMFR model.
import { decimal, dimensionSize, fraction } from "../units.ts";
import { Refusal, type Build } from "../design.ts";
import { FINISH_WORDS, placement, type Box, type ItemBody, type EndCut, type Finish, type ItemPart, type LinearPart, type PanelPart, type Part, type SheetPart, type Vec3 } from "../part.ts";
import { isButcherBlock, slabRefusal, stock, TOP_WOODS as ALL_TOPS } from "../stock.ts";
import { band } from "../band.ts";
import { v } from "../constants.ts";
import { asSize } from "../rules/words.ts";
import { live } from "../rules/active.ts";
import { checkOutline, type Outline, type Seg } from "../outlines.ts";
import {
  ARCHWAY_10, ARCHWAY_8, BRACKET_ARM, BRACKET_ARM_V0, BRACKET_BASE, BRACKET_BASE_AT, FOOT_HEX, OUTER_PLATE, OUTER_PLATE_AT, PEDESTAL,
} from "../outlines-conference.ts";
import { AX, boxesOf, boxFrame, by, DRAWN, extent, neg, outside, roomBetween, rooms, told, withNotes, type Note } from "./geom.ts";
import { FINISHES as HOUSE_FINISHES } from "./bed-picket.ts";

export const ID = "table.conference@1";
/** The house finishes, or a powder coat in a colour named per job (Dave 2026-12-11, Client W's red table). */
export const FINISHES: Finish[] = [...HOUSE_FINISHES, "powder-coat"];
export const PLATE_HOLES = ["slots", "round"] as const;

/** Top length (border included) and subframe length per size (Codey's prints; tables.md). */
export const SIZES = {
  "8ft": { L: 96, sub: 80, arch: "8 ft" },
  "10ft": { L: 120, sub: 96, arch: "10 and 12 ft" },
  "12ft": { L: 144, sub: 120, arch: "10 and 12 ft" },
} as const;
export type Size = keyof typeof SIZES;
export const TOP_WOODS = [...ALL_TOPS];
export const FEET = ["hex"] as const;

export interface Params {
  size: Size; finish: Finish; color?: string; top_wood: string; feet: (typeof FEET)[number];
  /** The top (border OD), the subframe, and the mounting plates' bolt holes. */
  top_l: number; top_w: number; sub_l: number; sub_w: number; plate_holes: (typeof PLATE_HOLES)[number];
}

const maxL = () => v("CONF_TOP_MAX_L"), maxW = () => v("CONF_TOP_MAX_W"); // the largest top (step 2.21, E40)

/** Each setting's house range, shown by "ivaldi templates". */
export const LIMITS: Readonly<Record<string, string>> = live(() => ({
  size: "8, 10 or 12 ft, 42 wide, 31 high: the height is fixed by the pedestal's laser shape; 14 ft is a different build",
  feet: "threaded hex feet; casters are not available yet",
  top_l: `at least the pedestals' outside to outside and at least the subframe, at most ${maxL()}; left out, the size's (96, 120 or 144)`,
  top_w: `at least the subframe and the pedestals' 27, at most ${maxW()}; left out, 42`,
  sub_l: "far enough past each pedestal for its mounting plate inside the channels; left out, the size's (80, 96 or 120)",
  sub_w: "the mounting plate is its inside width, at least 18 to take both bolts; left out, 26",
  plate_holes: "slots, 3/4 x 1-1/4 along the plate, the standard; round 1/2 holes only where a job was drawn so",
  color: "the powder coat's colour by name, with finish powder-coat",
}));

export function defaults(): Omit<Params, "finish" | "top_l" | "sub_l"> {
  return { size: "10ft", top_wood: "walnut slab 1.5", feet: "hex", top_w: 42, sub_w: 26, plate_holes: "slots" };
}

const W_STD = 42; // table width (tables.md)
const BORDER = 1.5; // the steel border round the top (tables.md); its section waits on Kyle, so it is not built
const PLATE_W = 4, PLATE_T = 0.25; // the mounting plate: 1/4 x 4 (tables.md)
const SLOT = { w: 1.25, h: 0.75 }; // its bolt slots, along the plate (tables.md, Brandon 2026-12-10)
const SUB_H = 2; // 2x1 channel and tube stood tall
const PED_Z = 0.5; // pedestal foot above the floor: the hex foot plate (1/4) and its threaded stud (NMFR model)
const PED_D = 4; // the pedestal weldment is 4 deep (powder-coat part sheet)
const P14 = 0.25, P18 = 0.125, P316 = 0.1875; // 1/4 faces, feet and tops; 1/8 wraps; 3/16 bracket (model)
const WRAP_D = PED_D - 2 * P14; // the wraps run between the two faces
/** From each pedestal's inside face to its archway's end (NMFR model: 1.7393). */
const ARCH_GAP = 1.7393;
/** The archway's ends sit 4.7963 off the floor (NMFR model, its 0.0012 float taken out). */
const ARCH_Z = 4.7963;
/** The arms stand 1/2 apart about the table's centre line, each archway outside them (NMFR model: archways 7/8 apart). */
const ARM_GAP = 0.5;

function readParams(p: Record<string, unknown>): Params {
  const known = new Set(["size", "finish", "color", "top_wood", "feet", "top_l", "top_w", "sub_l", "sub_w", "plate_holes"]);
  for (const k of Object.keys(p)) {
    if (!known.has(k)) {
      throw new Refusal(`The conference table has no setting called "${k}".${k === "height" || k === "H" ? " Its height is fixed at 31\": the pedestal is a fixed laser shape." : ""}`);
    }
  }
  if (typeof p.finish !== "string" || !FINISHES.includes(p.finish as Finish)) throw new Refusal(`Pick a finish for the steel: ${FINISHES.join(", ")}.`);
  const color = p.color;
  if (p.finish === "powder-coat" && (typeof color !== "string" || !color.trim())) throw new Refusal("Name the powder coat's colour (for example \"color\": \"red\").");
  if (p.finish !== "powder-coat" && color !== undefined) throw new Refusal(`A colour goes with the powder-coat finish only; ${p.finish} is its own colour.`);
  const d = defaults();
  const size = p.size ?? d.size;
  if (size === "14ft") throw new Refusal("A 14 ft conference table is a different build (split 1.5 boards on a 144 x 32 subframe, tables.md): it is not this template yet. Pick 8ft, 10ft or 12ft.");
  if (typeof size !== "string" || !(size in SIZES)) throw new Refusal(`Pick a size: ${Object.keys(SIZES).join(", ")}.`);
  const top = p.top_wood ?? d.top_wood;
  const noSlab = typeof top === "string" ? slabRefusal(top) : undefined;
  if (noSlab) throw new Refusal(noSlab);
  if (typeof top !== "string" || !TOP_WOODS.includes(top)) throw new Refusal(`Pick a top: ${TOP_WOODS.join(" or ")}.`);
  const feet = p.feet ?? d.feet;
  if (feet === "casters") throw new Refusal("Casters are an option on this table, but no caster size is in the house docs yet (its height sets the table's): ask Kyle which caster, then it can be added. Threaded hex feet for now.");
  if (feet !== "hex") throw new Refusal(`Pick the feet: ${FEET.join(", ")}.`);
  const inches = (k: string, dflt: number): number => {
    const v = p[k] ?? dflt;
    if (typeof v !== "number" || !Number.isFinite(v) || v <= 0) throw new Refusal(`${k} is inches, a number over 0.`);
    return v;
  };
  const S = SIZES[size as Size];
  const top_l = inches("top_l", S.L), top_w = inches("top_w", d.top_w), sub_l = inches("sub_l", S.sub), sub_w = inches("sub_w", d.sub_w);
  const holes = p.plate_holes ?? d.plate_holes;
  if (!PLATE_HOLES.includes(holes as never)) throw new Refusal(`Pick the mounting plates' bolt holes: ${PLATE_HOLES.join(" or ")}.`);
  return {
    size: size as Size, finish: p.finish as Finish, ...(p.finish === "powder-coat" ? { color: (color as string).trim() } : {}), top_wood: top, feet,
    top_l, top_w, sub_l, sub_w, plate_holes: holes as Params["plate_holes"],
  };
}

/** A line run of the pedestal's outline, its first and last pieces shortened where a foot or top plate takes their ends. */
function trimmed(run: Seg[], by: number): Seg[] {
  const cut = (s: Seg, atStart: boolean): Seg => {
    if (s.kind !== "line") throw new Error("a wrap run must start and end on a straight");
    const d = [s.b[0] - s.a[0], s.b[1] - s.a[1]], l = Math.hypot(d[0]!, d[1]!), u = [d[0]! / l * by, d[1]! / l * by];
    return atStart ? { kind: "line", a: [s.a[0] + u[0]!, s.a[1] + u[1]!], b: s.b } : { kind: "line", a: s.a, b: [s.b[0] - u[0]!, s.b[1] - u[1]!] };
  };
  const out = run.slice();
  out[0] = cut(out[0]!, true);
  out[out.length - 1] = cut(out[out.length - 1]!, false);
  return out;
}

const outlineOf = (id: string, source: string, raw: { w: number; h: number; outer: readonly Seg[]; holes: readonly (readonly Seg[])[] }): Outline => {
  const o: Outline = { id, source, ...raw };
  checkOutline(o);
  return o;
};

export function build(params: Record<string, unknown>): Build {
  const P = readParams(params);
  // The pedestals stand on bought feet, so no rule can lift them: a shop that wants more is told, not given a table its own check fails.
  if (PED_Z < v("SHEET_OFF_FLOOR") - 1e-9) throw new Refusal(`The conference table's pedestals stand ${asSize(PED_Z)}" off the floor on their hex feet, and the shop's rule keeps a sheet part ${asSize(v("SHEET_OFF_FLOOR"))}" up (SHEET_OFF_FLOOR, R67), so this table cannot be built by it.`); // CAD: how close two sizes must be to be one
  const L = P.top_l, sub = P.sub_l, W = P.top_w, SUB_W = P.sub_w;
  const custom = L !== SIZES[P.size].L || W !== W_STD || sub !== SIZES[P.size].sub || SUB_W !== 26;
  const ARCH = P.size === "8ft" ? ARCHWAY_8 : ARCHWAY_10;
  const archSrc = P.size === "8ft" ? "Standard 8ft Conference Table and Pool Table Archway v2 (Fusion)" : "Standard 10ft and 12ft Conference Table Archway v2 (Fusion)";
  const parts: Part[] = [];
  const notes: Note[] = [];
  const steel = { finish: P.finish, ...(P.color ? { color: P.color } : {}), orderedBy: "Kyle or Tone" as const };
  let n = 0;
  const id = () => `p${++n}`;
  const SQ: EndCut = { angle: 90 };
  const Xc = L / 2, Yc = W / 2;

  // ---- pedestals: pedestal-local (a, u, v) = depth from the outside face, across from the front, up from its foot
  const span = ARCH.w + 2 * ARCH_GAP; // between the two inside faces
  const pedY0 = Yc - PEDESTAL.w / 2;
  const frames = [1, 2].map((k) => {
    const sgn = k === 1 ? 1 : -1;
    const outX = k === 1 ? Xc - span / 2 - PED_D : Xc + span / 2 + PED_D;
    const at = (a: number, u: number, v: number): Vec3 => [outX + sgn * a, k === 1 ? pedY0 + u : W - pedY0 - u, PED_Z + v];
    return { k, at, A: [sgn, 0, 0] as Vec3, U: [0, sgn, 0] as Vec3, V: AX.z };
  });
  // The custom sizes must still sit on the base: the top over the pedestals, the subframe under the top and over both
  // pedestals with each mounting plate inside its channels, the plate long enough to take both bolts.
  const pedOO = span + 2 * PED_D + 2 * P14; // outside to outside of the outer plates
  const pedC = span / 2 + PED_D / 2; // each pedestal's centre from the table's
  if (L > maxL()) throw new Refusal(`top_l can be at most ${maxL()}, the longest top this table is built with.`);
  if (W > maxW()) throw new Refusal(`top_w can be at most ${maxW()}, the widest top this table is built with.`);
  if (L < pedOO) throw new Refusal(`top_l ${fraction(L)} is shorter than the pedestals, ${fraction(pedOO)} outside to outside on the ${P.size.replace("ft", " ft")} base.`);
  if (W < PEDESTAL.w) throw new Refusal(`top_w ${fraction(W)} is narrower than the pedestals (${fraction(PEDESTAL.w)}).`);
  if (sub > L || SUB_W > W) throw new Refusal(`The subframe (${fraction(sub)} x ${fraction(SUB_W)}) must fit under the top (${fraction(L)} x ${fraction(W)}).`);
  if (sub / 2 - 1 < pedC + PLATE_W / 2) throw new Refusal(`sub_l ${fraction(sub)} is too short: each mounting plate, ${PLATE_W} wide over a pedestal ${fraction(2 * pedC)} apart, must sit inside the channels (at least ${fraction(2 * (pedC + PLATE_W / 2 + 1))}).`);
  if (SUB_W - 2 < 18) throw new Refusal(`sub_w ${fraction(SUB_W)} is too narrow: the mounting plate (its inside width) must take both pedestal bolts, at least 18 long.`);
  const sheet = (role: string, assembly: string, name: string, laser: string, stockId: string, place: ReturnType<typeof placement>,
    w: number, h: number, where: string, extra: Partial<SheetPart> = {}): SheetPart => {
    const part: SheetPart = {
      id: id(), shape: "sheet", role, assembly, name, laser, stock: stockId, process: "laser", where, ...steel,
      w, h, r: 0, holes: [], notches: [], place, ...extra,
    };
    parts.push(part);
    return part;
  };

  const feet: ItemBody[] = [];
  const face = outlineOf("conference pedestal face", "Conference Table Base v4 (Fusion), pedestal face", PEDESTAL);
  const segs = PEDESTAL.outer;
  const flatAt = (s: Seg, v: number) => s.kind === "line" && Math.abs(s.a[1] - v) < 1e-6 && Math.abs(s.b[1] - v) < 1e-6;
  const ends = segs.map((s) => flatAt(s, 0) || flatAt(s, PEDESTAL.h)); // the foot and top ends, under their plates
  const runs: Seg[][] = [];
  for (let i = 0; i < segs.length; i++) {
    if (!ends[i]) continue;
    const run: Seg[] = [];
    for (let j = (i + 1) % segs.length; !ends[j]; j = (j + 1) % segs.length) run.push(segs[j]!);
    runs.push(run);
  }
  if (runs.length !== 4) throw new Error(`the pedestal outline gave ${runs.length} wrap runs, not 4`);
  const runName = (r: Seg[]) => {
    const mu = r.reduce((m, s) => m + (s.a[0] + s.b[0]) / 2 / r.length, 0), mv = r.reduce((m, s) => m + (s.a[1] + s.b[1]) / 2 / r.length, 0);
    return mv < 3 ? "bottom" : mv > PEDESTAL.h - 3 ? "top" : mu < PEDESTAL.w / 2 ? "left" : "right";
  };
  const wraps = [
    ...runs.map((r) => ({ name: runName(r), band: band(`wrap ${runName(r)}`, trimmed(r, P14), P18, "left") })),
    // Round the window: the window is a hole (clockwise), so its left is the shell's inside.
    { name: "window", band: band("wrap window", PEDESTAL.holes[0]!, P18, "left", true) },
  ];
  const plates = segs.filter((_, i) => ends[i]).map((s) => {
    const u0 = Math.min(s.a[0], s.b[0]), u1 = Math.max(s.a[0], s.b[0]);
    const foot = Math.abs(s.a[1]) < 1e-6;
    return { foot, u0, w: u1 - u0, side: (u0 + u1) / 2 < PEDESTAL.w / 2 ? "left" : "right" };
  });

  for (const f of frames) {
    const asm = `Pedestal ${f.k}`;
    const where = `Pedestal ${f.k}, 1/4 plate shell 4 deep (powder-coat part sheet)`;
    for (const [side, a0] of [["outer", 0], ["inner", PED_D - P14]] as const) {
      sheet(`pedestal.${f.k}.face.${side}`, asm, `1/4 Pedestal Face ${side === "outer" ? "Outside" : "Inside"} 36x27`, "Conference pedestal face", "plate 1/4",
        placement(f.at(a0, 0, 0), f.U, f.V), PEDESTAL.w, PEDESTAL.h, `${where}: ${side === "outer" ? "outside" : "inside"} face, hourglass with its window`, { outline: face });
    }
    for (const p of plates) {
      const kind = p.foot ? "foot" : "top";
      const v = p.foot ? P14 : PEDESTAL.h; // the plate's top face; it is 1/4 thick downward
      const holes = p.foot ? [] : [{ x: p.w / 2, y: 2.25 - P14, d: 0.5 }]; // the model's 1/2 hole for the subframe bolt
      sheet(`pedestal.${f.k}.${kind}.${p.side}`, asm, `1/4 Pedestal ${p.foot ? "Foot" : "Top"} Plate ${decimal(p.w)}x${decimal(WRAP_D)}`,
        p.foot ? "Conference pedestal foot plate" : "Conference pedestal top plate", "plate 1/4",
        placement(f.at(P14, p.u0, v), f.U, f.A), p.w, WRAP_D,
        `${where}: ${kind} plate${p.foot ? " (the hex foot threads in)" : ", 1/2 hole for the subframe bolt"}`, { holes });
    }
    for (const w of wraps) {
      const b = w.band;
      sheet(`pedestal.${f.k}.wrap.${w.name}`, asm, `1/8 Pedestal Side Wrap ${w.name} ${decimal(b.length)}x${decimal(WRAP_D)}`, "Conference pedestal side wrap", "plate 1/8",
        placement(f.at(P14, b.at[0], b.at[1]), f.U, f.V), b.length, WRAP_D,
        `${where}: 1/8 side wrap${w.name === "window" ? " round the window" : ""}, cut ${fraction(b.length)} x ${fraction(WRAP_D)} and rolled to the outline`,
        { formed: { outline: b.outline, depth: WRAP_D } });
    }
    // The archway support bracket (powder-coat sheet: "weldment = 18.50 x 6"): its base plate on the inside face, two arms.
    const base = outlineOf("bracket base", "Conference Table Base v4 (Fusion), bracket base plate", BRACKET_BASE);
    sheet(`pedestal.${f.k}.bracket.base`, asm, `3/16 Archway Bracket Base Plate ${decimal(BRACKET_BASE.w)}x${decimal(BRACKET_BASE.h)}`, "Conference archway bracket base", "plate 3/16",
      placement(f.at(PED_D, BRACKET_BASE_AT[0], BRACKET_BASE_AT[1]), f.U, f.V), BRACKET_BASE.w, BRACKET_BASE.h,
      `Pedestal ${f.k}, archway support bracket (welded): base plate on the inside face`, { outline: base });
    const arm = outlineOf("bracket arm", "Conference Table Base v4 (Fusion), bracket arm", BRACKET_ARM);
    const uMid = PEDESTAL.w / 2;
    for (const [side, uFace] of [["a", uMid - ARM_GAP / 2], ["b", uMid + ARM_GAP / 2 + P316]] as const) {
      // Thickness runs toward -u from uFace; local x out from the base plate, y up.
      sheet(`pedestal.${f.k}.bracket.arm.${side}`, asm, `3/16 Archway Bracket Arm ${decimal(BRACKET_ARM.w)}x${decimal(BRACKET_ARM.h)}`, "Conference archway bracket arm", "plate 3/16",
        placement(f.at(PED_D + P316, uFace, BRACKET_ARM_V0), f.A, f.V), BRACKET_ARM.w, BRACKET_ARM.h,
        `Pedestal ${f.k}, archway support bracket (welded): arm, the archways bolt either side`, { outline: arm });
    }
    const outer = outlineOf("outer plate", "Conference Table Base v4 (Fusion), outer plate", OUTER_PLATE);
    sheet(`pedestal.${f.k}.outer-plate`, asm, `1/4 Pedestal Outer Plate ${decimal(OUTER_PLATE.w)}x${decimal(OUTER_PLATE.h)}`, "Conference pedestal outer plate", "plate 1/4",
      placement(f.at(-P14, OUTER_PLATE_AT[0], OUTER_PLATE_AT[1]), f.U, f.V), OUTER_PLATE.w, OUTER_PLATE.h,
      `Pedestal ${f.k}, decorative outer plate on the outside face (bolted with the bracket)`, { outline: outer });
    // The threaded hex feet screw into the foot plates (assembly instructions: feet or casters in the same
    // holes), so they are bought hardware, not part of the weldment. Each one's hex pad, 4.56 x 4.80 x 1/4
    // (Conference Table Base v4), stands on the floor centred under its foot; its stud's size waits on Kyle.
    for (const p of plates.filter((x) => x.foot)) {
      const c = f.at(PED_D / 2, p.u0 + p.w / 2, 0);
      feet.push({ name: `Hex foot pad ${FOOT_HEX.w.toFixed(2)}x${FOOT_HEX.h.toFixed(2)}x1/4, pedestal ${f.k} ${p.side}`, what: "foot",
        box: [c[0] - FOOT_HEX.h / 2, c[0] + FOOT_HEX.h / 2, c[1] - FOOT_HEX.w / 2, c[1] + FOOT_HEX.w / 2, 0, P14] });
    }
  }

  // ---- twin archways, 1/4, bolted either side of the bracket arms, their ends ARCH_GAP from each inside face
  const archway = outlineOf(`archway ${SIZES[P.size].arch}`, archSrc, ARCH);
  const ax0 = Xc - ARCH.w / 2;
  for (const [side, yOut] of [["front", Yc - ARM_GAP / 2 - P316], ["back", Yc + ARM_GAP / 2 + P316 + P14]] as const) {
    // Thickness runs toward -Y from yOut.
    sheet(`archway.${side}`, "Archways", `1/4 Archway ${SIZES[P.size].arch} ${decimal(ARCH.w)}x${decimal(ARCH.h)}`, `Conference archway ${SIZES[P.size].arch}`, "plate 1/4",
      placement([ax0, yOut, ARCH_Z], AX.x, AX.z), ARCH.w, ARCH.h, `Archways: ${side}, bolted through both brackets and at the middle`, { outline: archway });
  }

  // ---- subframe (Codey's print): channel perimeter sub x 26, tall, legs out, 45/45; 2x1 tube stringers and cross pieces, tall
  const x0 = Xc - sub / 2, x1 = Xc + sub / 2, y0 = Yc - SUB_W / 2, y1 = Yc + SUB_W / 2;
  const z0 = PED_Z + PEDESTAL.h, z1 = z0 + SUB_H;
  const linear = (role: string, name: string, stockId: string, b: Box, xDir: Vec3, ends: [EndCut, EndCut], where: string): void => {
    const len = Math.abs(xDir[0]) ? b[1] - b[0] : b[3] - b[2];
    const part: LinearPart = {
      id: id(), shape: "linear", role, assembly: "Subframe", name, stock: stockId, process: "saw", where, ...steel,
      length: len, place: boxFrame(b, xDir, AX.z), ends, features: [],
    };
    parts.push(part);
  };
  const M: EndCut = { angle: 45, long: "+z" }; // the flange tips are the outside
  const CH = "channel 2x1x1/8";
  linear("subframe.channel.front", `2x1x1/8 Channel Front - 45 miter both ends, ${decimal(sub)} LP`, CH, [x0, x1, y0, y0 + 1, z0, z1], AX.x, [M, M], "Subframe perimeter, tall, legs out (45/45)");
  linear("subframe.channel.back", `2x1x1/8 Channel Back - 45 miter both ends, ${decimal(sub)} LP`, CH, [x0, x1, y1 - 1, y1, z0, z1], neg(AX.x), [M, M], "Subframe perimeter, tall, legs out (45/45)");
  linear("subframe.channel.left", `2x1x1/8 Channel Left - 45 miter both ends, ${decimal(SUB_W)} LP`, CH, [x0, x0 + 1, y0, y1, z0, z1], neg(AX.y), [M, M], "Subframe perimeter, tall, legs out (45/45)");
  linear("subframe.channel.right", `2x1x1/8 Channel Right - 45 miter both ends, ${decimal(SUB_W)} LP`, CH, [x1 - 1, x1, y0, y1, z0, z1], AX.y, [M, M], "Subframe perimeter, tall, legs out (45/45)");
  // Inside across (the subframe's width less 2): 7, a stringer, the middle, a stringer, 7 (the print's 4x 7 and 2x 8 on 26).
  const yi = y0 + 1, sA = yi + 7, mid = SUB_W - 2 - 16, sB = sA + 1 + mid;
  // The mounting plates: across the subframe over each pedestal's centre, between the channel webs, flush with the bottom.
  const mounts = frames.map((f) => ({ f, xc: f.at(PED_D / 2, 0, 0)[0] }));
  const plateLen = SUB_W - 2;
  for (const { f, xc } of mounts) {
    // The bolts land on the pedestal's top-plate holes (their y in the world), each a 1/2 hole or a slot along the plate.
    const boltYs = parts.filter((p): p is SheetPart => p.shape === "sheet" && p.role.startsWith(`pedestal.${f.k}.top.`))
      .map((p) => p.place.o[1] + p.place.x[1] * (p.holes[0]!.x) + p.place.y[1] * (p.holes[0]!.y)).sort((a, b) => a - b);
    const along = boltYs.map((y) => y - yi);
    const round = P.plate_holes === "round";
    const label = round ? "2x 1/2 holes" : "2x 3/4 x 1-1/4 slots";
    sheet(`subframe.plate.${f.k}`, "Subframe", `1/4 Mounting Plate ${decimal(plateLen)}x${PLATE_W} (${label})`, "Conference mounting plate", "plate 1/4",
      placement([xc - PLATE_W / 2, yi, z0 + PLATE_T], AX.y, AX.x), plateLen, PLATE_W,
      `Subframe mounting plate over pedestal ${f.k}: between the channel webs, flush with the bottom; ${round ? "1/2 holes" : "slots along the plate"} for the 2 bolts to the pedestal`,
      round ? { holes: along.map((x) => ({ x, y: PLATE_W / 2, d: 0.5 })) } : { slots: along.map((x) => ({ x, y: PLATE_W / 2, w: SLOT.w, h: SLOT.h, r: SLOT.h / 2 })) });
  }
  for (const [k, y] of [["front", sA], ["back", sB]] as const) {
    // Notched over each plate: the plate's width, its thickness up from the bottom face (local -y: the tube stands tall, local y up).
    const notches = mounts.map(({ xc }) => ({ kind: "notch" as const, face: "-y" as const, at: xc - PLATE_W / 2 - (x0 + 1), length: PLATE_W, depth: PLATE_T }));
    const part: LinearPart = {
      id: id(), shape: "linear", role: `subframe.stringer.${k}`, assembly: "Subframe", name: `2x1 Stringer ${k === "front" ? "Front" : "Back"} ${decimal(sub - 2)}, notched over the 2 mounting plates`,
      stock: "tube 2x1 16ga", process: "saw", where: "Subframe stringer, tall, notched 4 x 1/4 over each mounting plate", ...steel,
      length: sub - 2, place: boxFrame([x0 + 1, x1 - 1, y, y + 1, z0, z1], AX.x, AX.z), ends: [SQ, SQ], features: notches,
    };
    parts.push(part);
  }
  // Two rows of cross pieces, one beside each mounting plate on the table's centre side (Dave 2026-12-11).
  for (const { f, xc } of mounts) {
    const xa = f.k === 1 ? xc + PLATE_W / 2 : xc - PLATE_W / 2 - 1;
    for (const [k, ya, yb] of [["front", yi, sA], ["mid", sA + 1, sB], ["back", sB + 1, y1 - 1]] as const) {
      linear(`subframe.cross.${f.k}.${k}`, `2x1 Cross ${decimal(yb - ya)}`, "tube 2x1 16ga", [xa, xa + 1, ya, yb, z0, z1], AX.y, [SQ, SQ],
        "Subframe cross piece, one row tight beside each mounting plate, on the table's centre side");
    }
  }

  // ---- top: walnut slab or butcher block 1.5 on the subframe, inside where the 1.5 border will go
  const top = stock(P.top_wood), block = isButcherBlock(P.top_wood);
  const tt = top.kind === "wood" ? top.t : NaN;
  const tw = L - 2 * BORDER, td = W - 2 * BORDER;
  const topPart: PanelPart = {
    id: id(), shape: "panel", role: "top.slab", assembly: "Top", name: `${top.label} Top ${decimal(tw)}x${decimal(td)}x${decimal(tt)}`,
    stock: P.top_wood, finish: "stain per job", process: block ? "bought panel" : "wood shop", orderedBy: "Brandon",
    where: block ? "Top, bought butcher block cut to size, grain along the length" : "Top, solid slab cut to size, grain along the length",
    w: tw, h: td, place: boxFrame([BORDER, L - BORDER, BORDER, W - BORDER, z1, z1 + tt], AX.x, AX.y), grain: "lengthwise", mirrored: false,
  };
  parts.push(topPart);

  // ---- hardware (ARCHWAY SPECS; the assembly instructions)
  const item = (role: string, stockId: string, qty: number, where: string, bodies?: ItemBody[]): void => {
    const s = stock(stockId);
    if (s.kind !== "item") throw new Error(`${stockId} is not a bought item`);
    const it: ItemPart = { id: id(), shape: "item", role, assembly: "Hardware", name: s.label, stock: stockId, finish: "raw", process: "bought", orderedBy: s.orderedBy, where, qty, ...(bodies ? { bodies } : {}) };
    parts.push(it);
  };
  // The archway's round bolt holes less the 6 at each end: its middle bolts (5 on the 10/12 ft archway, 4 on the 8 ft).
  const middle = ARCH.holes.filter((h) => h.length === 2).length - 12;
  item("archway-bolts", "bolt archway", 12 + middle, `6 through each bracket arm and both archways, ${middle} through the archways' middles with a spacer between`);
  item("bracket-bolts", "bolt pedestal bracket", 2 * BRACKET_BASE.holes.length, "8 a pedestal: the bracket and the outer plate either side of it");
  item("subframe-bolts", "bolt subframe", 4, "2 a pedestal: up through the pedestal's top plates into the mounting plate");
  item("feet", "foot hex threaded", 4, "2 a pedestal, threaded into the foot plates", feet);

  const archLen = dimensionSize(ARCH.w);
  const steelNote = P.color ? `${P.color} powder coat` : P.finish;
  const base = P.size.replace("ft", " ft");
  // Every size between parts is that of the finished table (step 2.44i). A part's own is as cut, and the top's with its border as set: the border is not built yet.
  const as = new Map(parts.flatMap((p) => (p.shape === "item" ? [] : [[p, p.place.o] as const])));
  /** Whether the parts with these roles still stand where they were built. */
  const stand = (role: RegExp) => [...as].every(([p, o]) => !role.test(p.role) || p.place.o.every((x, i) => x === o[i]));
  const at = (role: RegExp) => boxesOf(parts, role), high = () => told([outside(parts, /./)[2]], (s) => `${s} high`, `height ${DRAWN}`);
  notes.push(() => custom
    ? `Custom conference table on the standard ${base} base: top ${dimensionSize(L)} x ${dimensionSize(W)} with the border, wood ${dimensionSize(tw)} x ${dimensionSize(td)} x ${dimensionSize(tt)}, ${high()}. Steel: ${steelNote}.`
    : `${base} standard conference table: top ${dimensionSize(L)} x ${W} with the border, wood ${dimensionSize(tw)} x ${dimensionSize(td)} x ${dimensionSize(tt)}, ${high()}. Steel: ${steelNote}.`);
  notes.push(() => {
    const gaps = rooms([at(/^pedestal\.1\.face\.inner$/), at(/^archway\./), at(/^pedestal\.2\.face\.inner$/)], 0, at(/^(pedestal|archway)\./)).map((r) => r.size);
    // Between a pedestal's two faces, and the faces themselves.
    const deep = [["outer", "inner"], ["inner", "outer"]].map(([low, up], k) => roomBetween(at(new RegExp(`^pedestal\\.${k + 1}\\.face\\.${low}$`)), at(new RegExp(`^pedestal\\.${k + 1}\\.face\\.${up}$`)), 0, at(new RegExp(`^pedestal\\.${k + 1}\\.`))));
    return `Twin 1/4 archways ${archLen} long, ${told(gaps)} from each pedestal's inside face; pedestals 36 x 27 ${told(deep.map((x) => (x > 0 ? x + 2 * P14 : 0)), (s) => `x ${s} plate shells`, `plate shells, their depth ${DRAWN},`)} on threaded hex feet.`;
  });
  notes.push(() => `Subframe ${by(([0, 1, 2] as const).map((way) => told([extent(parts, /^subframe\.channel\./, way)])))}${custom && stand(/^(subframe\.channel\.|top\.slab$)/) ? ", centred under the top" : ""}: 2x1x1/8 channel, tall, legs out, 45/45; 2x1 tube stringers and cross pieces (Codey's print).`);
  notes.push(() => {
    const there = stand(/^(subframe\.|pedestal\.\d\.top\.)/);
    return `Mounting plates: 2x 1/4 x 4 x ${dimensionSize(plateLen)} across the subframe${there ? " over each pedestal, between the channel webs and flush with its bottom" : `, placed ${DRAWN}`}, ${P.plate_holes === "round" ? "2 round 1/2 holes each (as this job was drawn)" : "2 slots 3/4 x 1-1/4 each, along the plate"}; the stringers notch 4 x 1/4 over them${there ? "; the cross pieces stand tight beside them on the table's centre side. Locate them from the pedestal spacing, not a jig (tables.md)" : ""}.`;
  });
  notes.push("Not built yet, waiting on Kyle: the 1.5 steel border round the top (its section), the archway spacers, bolt sizes, and the tapped hole size for the feet.");
  // ---- the customer's notes for the approval set, in their words (no gauges, cuts or rule codes)
  const steelWords = P.color ? `${P.color} ${FINISH_WORDS[P.finish]}` : FINISH_WORDS[P.finish];
  const wood = `${top.label.toLowerCase().replace(/s*1.5$/, "")}`;
  const customer = {
    spec: [
      `Overall ${fraction(L)}" L x ${fraction(W)}" W x 31" H.`,
      `Top: ${wood}, 1-1/2" thick, in a steel border.`,
      "Twin steel archways run between two steel pedestals and bolt to them.",
      "Stands on threaded leveling feet.",
      `Steel: ${steelWords}. Top: ${wood}.`,
    ],
    confirm: [
      custom ? `Table size (${fraction(L)}" x ${fraction(W)}" shown).` : `Table size (${base} shown, ${L}" x ${W}").`,
      `Top (${wood} shown).`,
      "Feet (threaded leveling feet shown; casters on request).",
      `Finish: ${steelWords}, or another colour?`,
    ],
  };
  return withNotes({ parts, customer }, notes);
}
