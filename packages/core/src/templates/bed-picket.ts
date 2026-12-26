// The all-steel picket bed, first built for Codey Gerarden's Airbnb (v1 r2,
// 18 Nov 2026). It has no house-design doc yet; its sources (HANDOFF 4.2):
//   examples/scripts/codey-airbnb-bed-v1.py, codey-airbnb-bed-king-v1.py (v1)
//   examples/scripts/codey-beds-std-plates-nov18.py (r2: standard 7 ga plates, no king legs)
//   examples/scripts/shop-drawings/codey_beds_assets.py (cut list and notes)
//   DECISIONS.md 2026-12-07 Q7 (footboard default 22), Q8 (finish per bed), Q13 (pickets 90/90, true angle ledger)
//
// World frame: X across the bed, Y from the headboard (0) to the foot, Z up, floor at 0.
import { v } from "../constants.ts";
import { asSize, stickWords } from "../rules/words.ts";
import { live } from "../rules/active.ts";
import { decimal, dimensionSize, EPS, fraction } from "../units.ts";
import { Refusal, shortened, type Build, type CustomerNotes } from "../design.ts";
import {
  cross, faceToward, placement, type Box, type EndCut, type Feature, type Finish, type ItemPart, type LinearPart,
  type Part, type Placement, type SheetPart, type BoardPart, type Vec3, FINISH_WORDS,
} from "../part.ts";
import { stock } from "../stock.ts";
import { alike, AX, boxesOf, boxFrame, boxOf, DRAWN, floorOf, inPlace, neg, outside, rooms, said, shown, told, toLocal, withNotes, type Note } from "./geom.ts";

export const ID = "bed.picket@1";

/** Mattress sizes and the bed W x L that fits them (beds.md "Sizes"). */
export const SIZES = {
  queen: { W: 62.5, L: 85, mattress: "Queen 60 x 80" },
  king: { W: 80, L: 85, mattress: "King 76 x 80" },
  "cal-king": { W: 76, L: 89, mattress: "California king 72 x 84" },
} as const;
export type Size = keyof typeof SIZES;

export const FINISHES: Finish[] = ["gold-satin", "black-matte", "raw-permalac"];

export interface Params {
  size: Size;
  head_h: number;
  foot_h: number;
  rail_z: number;
  pickets: number;
  slats: number;
  finish: Finish;
}

/** Target clear gap between pickets when the count is not given ("same ~3.5" gap", codey-airbnb-bed-king-v1.py). */
const PICKET_GAP_TARGET = 3.5;
const FRAME = 2; // 2x2 posts and rails (R1)
const PICKET = 1; // 1x1 pickets (codey-airbnb-bed-v1.py)

/**
 * The lowest the rails can sit (QA 2026-12-09, M16): the standard side rail plate, 4-1/2 tall, is centred on the 2" rail and,
 * as a sheet part, stays 1/2 off the floor (R67), so rail_z >= 1/2 + 4-1/2 / 2 - 2 / 2 = 1-3/4. Shared by the platform bed.
 */
export const minRailZ = (): number => v("SHEET_OFF_FLOOR") + v("BED_PLATE_SIDE_H") / 2 - FRAME / 2;
/** The tallest board: its posts are cut whole from one 24 ft stick (R16), and a post is the board's full height. */
export const maxH = (): number => v("STICK_LENGTH");
/** Too low a rail, in plain words (both beds). */
export function refuseRailZ(rz: number): void {
  if (rz < minRailZ() - 1e-9) {
    throw new Refusal(`The rails must sit at least ${asSize(minRailZ())}" off the floor: the ${fraction(v("BED_PLATE_SIDE_H"))}" bed plates are centred on the ${FRAME}" rails, `
      + `and a sheet part stays ${fraction(v("SHEET_OFF_FLOOR"))}" off the floor (R67). Raise rail_z from ${fraction(rz)}" to ${asSize(minRailZ())}" or more.`);
  }
}

/** Each setting's house range, shown by "ivaldi templates" (QA 2026-12-09, M16): every limit is one the build or its checks hold it to. */
export const LIMITS: Readonly<Record<string, string>> = live(() => ({
  head_h: `taller than rail_z + ${2 * FRAME}" (room for the pickets between the rails), at most ${asSize(maxH())}" (the posts are cut whole from a ${stickWords()}, R16)`,
  foot_h: `taller than rail_z + ${2 * FRAME}" (room for the pickets between the rails), at most ${asSize(maxH())}" (the posts are cut whole from a ${stickWords()}, R16)`,
  rail_z: `at least ${asSize(minRailZ())}" (the ${fraction(v("BED_PLATE_SIDE_H"))}" bed plates centred on the rail stay ${fraction(v("SHEET_OFF_FLOOR"))}" off the floor, R67)`,
  pickets: "at least 1, up to as many 1\" pickets as fit across the bed with a gap between each",
  slats: "at least 2, up to as many 3\" slats as fit along the side rails",
}));

export function defaults(size: Size): Omit<Params, "finish"> {
  const W = SIZES[size].W;
  return {
    size,
    head_h: 44, // beds.md
    foot_h: 22, // DECISIONS Q7
    rail_z: 12, // 12" clear under the bed (Codey's sketch)
    pickets: Math.round((W - 2 * FRAME - PICKET_GAP_TARGET) / (PICKET + PICKET_GAP_TARGET)),
    slats: 15, // beds.md, design-standards slats (team)
  };
}

function num(p: Record<string, unknown>, k: string, fallback: number): number {
  const x = p[k] ?? fallback;
  if (typeof x !== "number" || !Number.isFinite(x)) throw new Refusal(`"${k}" must be a number of inches.`);
  return x;
}

export function readParams(p: Record<string, unknown>): Params {
  const known = new Set(["size", "head_h", "foot_h", "rail_z", "pickets", "slats", "finish"]);
  for (const k of Object.keys(p)) if (!known.has(k)) throw new Refusal(`The picket bed has no setting called "${k}".`);
  if (typeof p.size !== "string" || !Object.hasOwn(SIZES, p.size)) {
    throw new Refusal(`Pick a bed size: ${Object.keys(SIZES).join(", ")}${typeof p.size === "string" ? `, not "${shortened(p.size)}"` : ""}.`);
  }
  const size = p.size as Size;
  if (typeof p.finish !== "string" || !FINISHES.includes(p.finish as Finish)) {
    throw new Refusal(`Pick a finish for the steel: ${FINISHES.join(", ")} (DECISIONS Q8: a choice per bed).`);
  }
  const d = defaults(size);
  const out: Params = {
    size,
    head_h: num(p, "head_h", d.head_h),
    foot_h: num(p, "foot_h", d.foot_h),
    rail_z: num(p, "rail_z", d.rail_z),
    pickets: num(p, "pickets", d.pickets),
    slats: num(p, "slats", d.slats),
    finish: p.finish as Finish,
  };
  for (const k of ["pickets", "slats"] as const) {
    if (!Number.isInteger(out[k]) || out[k] < 0) throw new Refusal(`"${k}" must be a whole number.`);
  }
  return out;
}

export function build(params: Record<string, unknown>): Build {
  const P = readParams(params);
  const { W, L } = SIZES[P.size];
  const T7 = v("WALL_7GA");
  const RZ = P.rail_z;
  const finish = P.finish;
  const parts: Part[] = [];
  const notes: Note[] = [];

  // ---- refusals, in plain words
  const picketH = (H: number) => H - FRAME - (RZ + FRAME);
  refuseRailZ(RZ);
  for (const [board, H] of [["headboard", P.head_h], ["footboard", P.foot_h]] as const) {
    if (H > maxH() + 1e-9) throw new Refusal(`The ${board} can be at most ${asSize(maxH())}" tall: its posts are cut whole from a ${stickWords()} (R16), and ${fraction(H)}" is longer.`);
  }
  if (picketH(P.foot_h) <= 0) {
    throw new Refusal(`The footboard is too short for pickets: with the rails at ${fraction(RZ)}" it must be taller than ${fraction(RZ + 2 * FRAME)}".`);
  }
  if (picketH(P.head_h) <= 0) {
    throw new Refusal(`The headboard is too short for pickets: with the rails at ${fraction(RZ)}" it must be taller than ${fraction(RZ + 2 * FRAME)}".`);
  }
  const gap = (W - 2 * FRAME - P.pickets * PICKET) / (P.pickets + 1);
  if (P.pickets < 1 || gap <= 0) throw new Refusal(`${P.pickets} pickets do not fit across a ${fraction(W)}" bed.`);
  const ys = FRAME + T7, ye = L - FRAME - T7; // side rails run between the plates
  const railLen = ye - ys;
  if (P.slats < 2) throw new Refusal(`A bed needs at least 2 slats.`);
  const pitch = (railLen - 3) / (P.slats - 1);
  if (pitch < 3) throw new Refusal(`${P.slats} slats 3" wide do not fit on ${fraction(railLen)}" rails.`);

  const steel = { finish, orderedBy: "Kyle or Tone" as const };
  let n = 0;
  const id = () => `p${++n}`;

  const linear = (
    role: string, assembly: string, name: string, stockId: string, b: Box, along: "x" | "y" | "z", yDir: Vec3,
    ends: [EndCut | Vec3, EndCut | Vec3], where: string, features: Feature[] = [],
  ): LinearPart => {
    const place = boxFrame(b, AX[along], yDir);
    const len = along === "x" ? b[1] - b[0] : along === "y" ? b[3] - b[2] : b[5] - b[4];
    const end = (e: EndCut | Vec3): EndCut => ("angle" in e ? e : { angle: 45, long: faceToward(place, e) });
    const part: LinearPart = {
      id: id(), shape: "linear", role, assembly, name, stock: stockId, process: "saw", where, ...steel,
      length: len, place, ends: [end(ends[0]), end(ends[1])], features,
    };
    parts.push(part);
    return part;
  };
  const SQ: EndCut = { angle: 90 };

  // Tapped 1/4-20 hole on a member's face at a world point (posts and bottom rails, codey_beds_assets.py notes).
  const tapped = (place: Placement, faceDir: Vec3, at: Vec3): Feature => {
    const face = faceToward(place, faceDir);
    const l = toLocal(place, at);
    return { kind: "tapped hole", thread: "1/4-20", face, at: l[0], across: face.endsWith("y") ? l[2] : l[1] };
  };

  // ---- head and foot boards: inverted-U 2x2 frame mitred at the top corners, bottom rail, 1x1 pickets
  for (const [assembly, y0, H, inward] of [["Headboard", 0, P.head_h, 1], ["Footboard", L - FRAME, P.foot_h, -1]] as const) {
    const y1 = y0 + FRAME;
    const r = assembly.toLowerCase();
    const inFace: Vec3 = [0, inward, 0];
    const postWhere = `${assembly} post (45 at the top, square at the floor)`;
    for (const [side, x0, out] of [["L", 0, -1], ["R", W - FRAME, 1]] as const) {
      const box: Box = [x0, x0 + FRAME, y0, y1, 0, H];
      const post = linear(`${r}.post.${side}`, assembly, `2x2 Post ${side} ${assembly} - 45 miter at top, ${decimal(H)} LP`,
        "tube 2x2 16ga", box, "z", AX.x, [SQ, [out, 0, 0]], postWhere);
      // 4 tapped holes per post on the inside face, 1-3/4 above and below the rail centre, 1/2 and 1-1/2 in from the outside face
      const yFace = inward > 0 ? y1 : y0;
      for (const dz of [-1.75, 1.75]) for (const dx of [0.5, 1.5]) {
        const x = out < 0 ? x0 + dx : x0 + FRAME - dx;
        post.features.push(tapped(post.place, inFace, [x, yFace, RZ + 1 + dz]));
      }
    }
    linear(`${r}.top-rail`, assembly, `2x2 Top Rail ${assembly} - 45 miter both ends, ${decimal(W)} LP`, "tube 2x2 16ga",
      [0, W, y0, y1, H - FRAME, H], "x", AX.y, [[0, 0, 1], [0, 0, 1]], "Top rail, headboard + footboard (long point)");
    const bottom = linear(`${r}.bottom-rail`, assembly, `2x2 Bottom Rail ${assembly} ${decimal(W - 2 * FRAME)}`, "tube 2x2 16ga",
      [FRAME, W - FRAME, y0, y1, RZ, RZ + FRAME], "x", AX.y, [SQ, SQ], "Bottom rail, headboard + footboard (between the posts)");
    // 2 tapped holes for the spine plate, 1-3/4 each side of the bed centre, 1/2 up from the rail bottom
    for (const dx of [-1.75, 1.75]) bottom.features.push(tapped(bottom.place, inFace, [W / 2 + dx, inward > 0 ? y1 : y0, RZ + 0.5]));
    const ph = picketH(H);
    for (let i = 0; i < P.pickets; i++) {
      const x = FRAME + gap * (i + 1) + i * PICKET;
      linear(`${r}.picket.${i + 1}`, assembly, `1x1 Picket ${assembly} ${decimal(ph)}`, "tube 1x1 16ga",
        [x, x + PICKET, y0 + 0.5, y1 - 0.5, RZ + FRAME, H - FRAME], "z", AX.x, [SQ, SQ], `${assembly} picket`);
    }
    notes.push(() => `${assembly}: ${told([outside(parts, new RegExp(`^${r}\\.`))[2]])} tall, ${P.pickets} pickets 1x1 x ${dimensionSize(ph)}, ${told(gapsOf(parts, r), (s) => `${s} clear between`, `spacing ${DRAWN}`)}`);
  }

  // ---- side rails with the standard 7 ga side rail plate on each end, angle slat ledgers inside
  const sheet = (role: string, assembly: string, name: string, laser: string, b: Box, xDir: Vec3, yDir: Vec3, w: number, h: number,
    holes: SheetPart["holes"], notches: SheetPart["notches"], where: string): SheetPart => {
    const part: SheetPart = {
      id: id(), shape: "sheet", role, assembly, name, laser, stock: "sheet 7ga", process: "laser", where, ...steel,
      w, h, r: v("BED_PLATE_CORNER_R"), place: boxFrame(b, xDir, yDir), holes, notches,
    };
    parts.push(part);
    return part;
  };
  const HD = v("BED_PLATE_HOLE_D"), NR = v("BED_PLATE_NOTCH_R");
  const sw = v("BED_PLATE_SIDE_W"), sh = v("BED_PLATE_SIDE_H");
  const sideHoles = [-0.5, 0.5].flatMap((dx) => [-1.75, 1.75].map((dy) => ({ x: sw / 2 + dx, y: sh / 2 + dy, d: HD })));
  const sideNotches = [0, sw].flatMap((x) => [-1, 1].map((dy) => ({ x, y: sh / 2 + dy, r: NR })));
  const RAILS = "Side Rails";
  for (const [side, x0, inX] of [["L", 0, 1], ["R", W - FRAME, -1]] as const) {
    linear(`side-rail.${side}`, RAILS, `2x2 Side Rail ${side} ${decimal(railLen)}`, "tube 2x2 16ga",
      [x0, x0 + FRAME, ys, ye, RZ, RZ + FRAME], "y", AX.z, [SQ, SQ], "Side rail L + R (7ga std side rail plate welded on both ends)");
    const zc = RZ + FRAME / 2;
    for (const [end, y0] of [["head", FRAME], ["foot", ye]] as const) {
      sheet(`side-plate.${side}.${end}`, RAILS, `7ga Std Bed Plate - Side Rail ${decimal(sw)}x${decimal(sh)} (4 holes ${asSize(v("BED_PLATE_HOLE_D"))}) - Side ${side} ${end}`, "Std Bed Plate Side Rail",
        [x0, x0 + sw, y0, y0 + T7, zc - sh / 2, zc + sh / 2], AX.x, AX.z, sw, sh, sideHoles, sideNotches,
        `STD side rail plate (shop file), 4 x ${asSize(v("BED_PLATE_HOLE_D"))} holes`);
    }
    // True 1x1x1/8 angle (DECISIONS Q13): corner on the rail's inside face at the flange top, flange toward the bed
    // centre, leg down. Local x runs along Y; local y (flange) points inward; local z (leg) points down.
    const ax0 = inX > 0 ? x0 + FRAME : x0;
    const xDir: Vec3 = inX > 0 ? AX.y : neg(AX.y);
    const corner: Vec3 = [ax0, inX > 0 ? ys : ye, RZ + 1];
    const place = placement(corner, xDir, [inX, 0, 0]);
    const ledger: LinearPart = {
      id: id(), shape: "linear", role: `ledger.${side}`, assembly: RAILS, name: `1x1x1/8 Angle Slat Ledger ${side} ${decimal(railLen)}`,
      stock: "angle 1x1x1/8", process: "saw", where: "Slat ledger, inside each side rail", ...steel,
      length: railLen, place, ends: [SQ, SQ], features: [],
    };
    if (cross(place.x, place.y)[2] !== -1) throw new Error("ledger leg must point down");
    parts.push(ledger);
  }

  // ---- centre spine, 2x1 laid flat, the standard 7 ga spine plate on each end; no legs under it (Brandon, 2026-11-17)
  const SPINE = "Slats and Spine";
  linear("spine", SPINE, `2x1 Center Spine (flat) ${decimal(railLen)}`, "tube 2x1 16ga",
    [W / 2 - 1, W / 2 + 1, ys, ye, RZ, RZ + 1], "y", AX.x, [SQ, SQ], "Center spine, laid flat (2\" wide), 7ga std spine plate welded on both ends");
  const pw = v("BED_PLATE_SPINE_W"), ph = v("BED_PLATE_SPINE_H");
  for (const [end, y0] of [["head", FRAME], ["foot", ye]] as const) {
    sheet(`spine-plate.${end}`, SPINE, `7ga Std Bed Plate - Center Spine ${decimal(v("BED_PLATE_SPINE_W"))}x${decimal(v("BED_PLATE_SPINE_H"))} (2 holes ${asSize(v("BED_PLATE_HOLE_D"))}) - ${end}`, "Std Bed Plate Center Spine",
      [W / 2 - pw / 2, W / 2 + pw / 2, y0, y0 + T7, RZ, RZ + ph], AX.x, AX.z, pw, ph,
      [-1.75, 1.75].map((dx) => ({ x: pw / 2 + dx, y: ph / 2, d: HD })),
      [-1, 1].flatMap((dx) => [0, ph].map((y) => ({ x: pw / 2 + dx, y, r: NR }))),
      `STD center spine plate (shop file), 2 x ${asSize(v("BED_PLATE_HOLE_D"))} holes`);
  }

  // ---- pine slats, loose on the ledgers, flush with the rail tops
  const gapEnd = v("BED_SLAT_END_GAP");
  const slatLen = W - 2 * FRAME - 2 * gapEnd;
  for (let i = 0; i < P.slats; i++) {
    const y = ys + i * pitch;
    const b: Box = [FRAME + gapEnd, W - FRAME - gapEnd, y, y + 3, RZ + 1, RZ + 2];
    const slat: BoardPart = {
      id: id(), shape: "board", role: `slat.${i + 1}`, assembly: SPINE, name: `Pine Slat 3x1 x ${decimal(slatLen)}`,
      stock: "pine 3x1", finish: "pine-raw", process: "bought", orderedBy: "Brandon", where: "raw, loose on the ledgers",
      length: slatLen, place: boxFrame(b, AX.x, AX.y),
    };
    parts.push(slat);
  }

  // ---- hardware (no geometry): 4 bolts per side plate into the posts, 2 per spine plate into the bottom rails
  const item = (role: string, stockId: string, qty: number, where: string): void => {
    const s = stock(stockId);
    if (s.kind !== "item") throw new Error(`${stockId} is not a bought item`);
    const it: ItemPart = {
      id: id(), shape: "item", role, assembly: "Hardware", name: s.label, stock: stockId, finish: "raw", process: "bought",
      orderedBy: s.orderedBy, where, qty,
    };
    parts.push(it);
  };
  item("bolts", "bolt 1/4-20x3/4 + lock washer", 4 * 4 + 2 * 2, "16 rail plates to posts + 4 spine plates to bottom rails");
  item("leg-plugs", "leg plug 2x2", 4, "posts");

  notes.push(...railNotes(parts, railLen, P.slats, slatLen));
  notes.push(`Mattress: ${SIZES[P.size].mattress}. Finish: ${finish}. Slats stay raw pine. Bolts raw.`);

  return withNotes({ parts }, notes);
}

// ---- how the shop's notes and the customer's lines measure the finished bed (steps 2.44g and 2.44h)

/** The uprights a bed stands on: a picket bed's posts, a platform bed's legs. */
const POSTS = /^(head|foot)board\.(post|leg)\.[LR]$/;

/** The shop's notes of the side rails and the slats, the same on every bed. `lie`: what else a bed asks of its slats. */
export const railNotes = (parts: readonly Part[], railLen: number, slats: number, slatLen: number, lie: (parts: readonly Part[]) => boolean = () => true): Note[] => [
  () => {
    const floor = floorOf(parts), rails = boxesOf(parts, /^side-rail\./), [from, to] = [4, 5].map((k) => alike(rails.map((b) => b[k]! - floor))); // CAD: a box's ends, by index
    return `Side rails 2x2 x ${dimensionSize(railLen)} at ${[from, to].includes(DRAWN) || !inPlace(rails, 2, boxesOf(parts, POSTS)) ? `the heights ${DRAWN}` : `${from}-${to}"`} (${told([clearUnder(parts)], (s) => `${s}" clear under the bed`, `clear height ${DRAWN}`)})`;
  },
  () => {
    const { between, resting, level } = slatsIn(parts);
    return `${slats} pine slats 3x1 x ${dimensionSize(slatLen)}, ${between && resting && lie(parts) ? `loose on 1x1x1/8 angle ledgers inside the rails${level ? ", flush with the rail tops" : ""}` : `placed ${DRAWN}`}`;
  },
];

/** Between the posts and the pickets of a board, left to right. */
function gapsOf(parts: readonly Part[], board: string): number[] {
  const at = (role: string) => boxesOf(parts, new RegExp(`^${board}\\.${role}$`)).map((b) => [b]);
  return rooms([...at("post\\.L"), ...at("picket\\.\\d+"), ...at("post\\.R")], 0, boxesOf(parts, new RegExp(`^${board}\\.`))).map((r) => r.size);
}

/** The lowest thing under the bed, above the floor. The posts and the side rail plates at them stand beside it, as does a leg drawn to the floor, and what has left the bed. */
export function clearUnder(parts: readonly Part[]): number {
  const floor = floorOf(parts), posts = boxesOf(parts, POSTS), low = (role: RegExp) => boxesOf(parts, role).filter((b) => inPlace([b], 2, posts)).map((b) => b[4] - floor); // CAD: a box's ends, by index
  return Math.min(...low(/^(?!(head|foot)board\.(post|leg)\.|side-plate\.|drawn\.)/), ...low(/^drawn\./).filter((z) => z > EPS));
}

/** Whether every slat is between the side rails, over the ledgers at them; rests on those; and is level with the rails' tops. */
export function slatsIn(parts: readonly Part[]): { between: boolean; resting: boolean; level: boolean } {
  const slats = boxesOf(parts, /^slat\./), sides = ["L", "R"].map((s) => [boxOf(parts, `side-rail.${s}`)!, boxOf(parts, `ledger.${s}`)!] as const), [l, r] = [sides[0]![0], sides[1]![0]];
  const every = (test: (s: Box, rail: Box, ledger: Box) => boolean) => slats.every((s) => sides.every(([rail, ledger]) => test(s, rail, ledger)));
  return {
    between: sides.every((side) => inPlace(side, 1)) && slats.every((s) => s[0] > l[1] - EPS && s[1] < r[0] + EPS) && every((s, b) => s[2] > b[2] - EPS && s[3] < b[3] + EPS && s[4] < b[5] && s[5] > b[4]), // CAD: a box's ends, by index
    resting: every((s, _, b) => Math.abs(s[4] - b[5]) < EPS && s[0] < b[1] && s[1] > b[0]), // CAD: a box's ends, by index
    level: every((s, b) => Math.abs(s[5] - b[5]) < EPS), // CAD: a box's ends, by index
  };
}

/** The customer's notes for the approval set, in their words (no gauges, cuts or rule codes). `parts`, the finished bed (build.ts hands them in, moved and drawn ones too), give every size. */
export function customer(params: Record<string, unknown>, parts: readonly Part[] = build(params).parts): CustomerNotes {
  const P = readParams(params), inch = (x: number) => `${fraction(x)}"`, at = (role: RegExp) => boxesOf(parts, role);
  // Heights are off the floor the bed stands on, as the drawing has them: that of a post let down under it.
  const [W, L] = outside(parts, /./), [head, foot] = [/^headboard\./, /^footboard\./].map((board) => inch(outside(parts, board)[2]));
  const gaps = ["headboard", "footboard"].flatMap((board) => gapsOf(parts, board)), low = [clearUnder(parts)];
  // The room for the mattress: on the side rails, or between them where one stands over the slats; and between the two boards.
  const [mw, ml] = SIZES[P.size].mattress.match(/\d+(\.\d+)?/g)!.map(Number), slats = at(/^slat\./), [l, r] = [boxOf(parts, "side-rail.L")!, boxOf(parts, "side-rail.R")!];
  const over = (rail: Box) => slats.every((s) => rail[5] > s[5] + EPS); // CAD: a box's ends, by index
  const lacks = ([
    [(over(r) ? r[0] : r[1]) - (over(l) ? l[1] : l[0]), mw!, `${over(l) || over(r) ? "between" : "across"} the side rails`],
    [Math.min(...at(/^footboard\./).map((b) => b[2])) - Math.max(...at(/^headboard\./).map((b) => b[3])), ml!, "between the headboard and the footboard"], // CAD: a box's ends, by index
  ] as const).filter(([room, need]) => room < need - EPS).map(([room, , where]) => said([room], (s) => `only ${s} ${where}`, `the room ${where} is as drawn`));
  const but = lacks.length ? `, but ${lacks.join(" and ")}` : "";
  const { between, level } = slatsIn(parts);
  const mattress = SIZES[P.size].mattress.replace(/(\d+(?:\.\d+)?) x (\d+(?:\.\d+)?)$/, (_, a: string, b: string) => `${a}" x ${b}"`);
  const steelWords = FINISH_WORDS[P.finish];
  return {
    spec: [
      `Overall ${inch(W)} W x ${inch(L)} L; headboard ${head} tall, footboard ${foot} tall.`,
      `${but ? "Made for" : "Fits"} a ${mattress} mattress${but}.`,
      `All steel frame: ${P.pickets} square pickets on the headboard and on the footboard, ${said(gaps, (s) => `${s} apart`)}.`,
      said(low, (s) => `${s} clear under the bed.`, "Clear height under the bed as drawn."),
      `${P.slats} pine slats${between ? ` rest inside the side rails${level ? ", level with the rail tops" : ""}` : ", as drawn"}.`,
      `Headboard, footboard, side rails and center spine bolt together.`,
      `Steel: ${steelWords}. Slats: raw pine.`,
    ],
    confirm: [
      `Mattress size ${shown(mattress + but)}.`,
      `Headboard height (${head} shown).`,
      `Footboard height (${foot} shown).`,
      `Clear height under the bed ${shown(said(low))}.`,
      `Finish: ${steelWords}, or another colour?`,
    ],
  };
}
