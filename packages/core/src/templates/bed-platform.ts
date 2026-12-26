// The platform bed (the Etsy standard, no drawers). Its sources:
//   gfd-design-agent/furniture-types/beds.md "The platform bed" (layout table, king measured)
//   design-standards R20, R32, R34, R36, R43, R48, R48a, R64
//   corrections-log 2026-11-08 (Client G v2: one angle frame per opening, laser end caps on the cap)
//   corrections-log 2026-11-18 (standard 7 ga bed plates, no legs under the spine)
//   Precedent: Standard Queen Bed (Fusion), _geometry/sw_standard_queen_bed.json. No golden yet.
//
// World frame: X across the bed, Y from the headboard (0) to the foot, Z up, floor at 0.
// Both boards show their panels on the +Y side: the headboard's bed side and the
// footboard's outside (beds.md). Each angle frame's flange sits 1" back from that face.
import { v } from "../constants.ts";
import { asSize, stickWords } from "../rules/words.ts";
import { live } from "../rules/active.ts";
import { decimal, dimensionSize, fraction } from "../units.ts";
import { Refusal, shortened, type Build } from "../design.ts";
import {
  cross, faceToward, placement, type Box, type EndCut, type Feature, type Finish, type Grain, type ItemPart,
  type LinearPart, type PanelPart, type Part, type Placement, type SheetPart, type BoardPart, type Vec3,
} from "../part.ts";
import { stock, TOPS_FOR_PANEL } from "../stock.ts";
import { AX, boxesOf, boxFrame, boxOf, by, inRow, neg, outside, rooms, spanOf, together, told, toLocal, withNotes, type Note } from "./geom.ts";
import { FINISHES, minRailZ, railNotes, refuseRailZ, SIZES, slatsIn, type Size } from "./bed-picket.ts";

export const ID = "bed.platform@1";
export { SIZES };

/** Bed panels are diagonal or chevron (R48, R20); vertical grain is for case goods, and the checks fail it on a bed (QA 2026-12-09, M16). */
export const GRAINS: Grain[] = ["chevron", "diagonal"];
/** Panel wood: any 3/4 wood in the stock catalogue (R36). */
export const PANEL_WOODS = Object.keys(TOPS_FOR_PANEL);

export interface Params {
  size: Size;
  head_h: number;
  foot_h: number;
  rail_z: number;
  head_mid_z: number;
  slats: number;
  finish: Finish;
  grain: Grain;
  panel_wood: string;
}

const FRAME = 2; // 2x2 legs and rails (R1)
const INSET = 1; // legs set 1" in from the cap ends (beds.md)
const CAP_H = 1; // 2x1 cap, 2 deep, 1 tall (beds.md)
const REVEAL = 2; // open slot between the top rail and the cap (beds.md, "signature look")
const RECESS = 1; // angle flange face back from the visible face (beds.md, R34)
/** The tallest board: its legs (the board less its cap) are cut whole from one 24 ft stick (R16). */
export const maxH = (): number => v("STICK_LENGTH") + CAP_H;
/** The panel needs room for its two straps (R36): the opening (angle OD) at least 2 straps + 5/8. */
const minOpen = (): number => 2 * v("STRAP_W") + v("PANEL_UNDER");

/** Each setting's house range, shown by "ivaldi templates" (QA 2026-12-09, M16): every limit is one the build or its checks hold it to. */
export const LIMITS: Readonly<Record<string, string>> = live(() => ({
  head_h: `at least head_mid_z + ${fraction(FRAME + minOpen() + FRAME + REVEAL + CAP_H)}" (a panel opening tall enough for its two straps, R36), at most ${asSize(maxH())}" (the legs are cut whole from a ${stickWords()}, R16)`,
  foot_h: `at least rail_z + ${fraction(FRAME + minOpen() + FRAME + REVEAL + CAP_H)}" (a panel opening tall enough for its two straps, R36), at most ${asSize(maxH())}" (the legs are cut whole from a ${stickWords()}, R16)`,
  rail_z: `at least ${asSize(minRailZ())}" (the ${fraction(v("BED_PLATE_SIDE_H"))}" bed plates centred on the rail stay ${fraction(v("SHEET_OFF_FLOOR"))}" off the floor, R67)`,
  head_mid_z: `at least rail_z + ${FRAME}" (above the bottom rail)`,
  slats: "at least 2, up to as many 3\" slats as fit along the side rails",
  grain: "chevron or diagonal (R48, R20: vertical grain is for case goods)",
}));

export function defaults(size: Size): Omit<Params, "finish"> {
  return {
    size,
    head_h: 44, // beds.md
    foot_h: 22, // beds.md (king z 21-22, queen 22)
    rail_z: 6, // 6" clear under the bed (Etsy listing 791841350)
    head_mid_z: 16, // headboard mid rail z 16-18 (beds.md)
    slats: 15, // beds.md
    grain: "chevron", // beds.md, R48 (diagonal / chevron), mirrored left and right (R20)
    panel_wood: "walnut 3/4",
  };
}

function num(p: Record<string, unknown>, k: string, fallback: number): number {
  const x = p[k] ?? fallback;
  if (typeof x !== "number" || !Number.isFinite(x)) throw new Refusal(`"${k}" must be a number of inches.`);
  return x;
}

export function readParams(p: Record<string, unknown>): Params {
  const known = new Set(["size", "head_h", "foot_h", "rail_z", "head_mid_z", "slats", "finish", "grain", "panel_wood"]);
  for (const k of Object.keys(p)) if (!known.has(k)) throw new Refusal(`The platform bed has no setting called "${k}".`);
  if (typeof p.size !== "string" || !Object.hasOwn(SIZES, p.size)) throw new Refusal(`Pick a bed size: ${Object.keys(SIZES).join(", ")}${typeof p.size === "string" ? `, not "${shortened(p.size)}"` : ""}.`);
  const size = p.size as Size;
  if (typeof p.finish !== "string" || !FINISHES.includes(p.finish as Finish)) {
    throw new Refusal(`Pick a finish for the steel: ${FINISHES.join(", ")}.`);
  }
  const d = defaults(size);
  const grain = p.grain ?? d.grain;
  if (grain === "vertical") throw new Refusal(`A bed's panels are diagonal or chevron (R48, R20); vertical grain is for case goods. Pick a panel pattern: ${GRAINS.join(" or ")}.`);
  if (typeof grain !== "string" || !GRAINS.includes(grain as Grain)) throw new Refusal(`Pick a panel pattern: ${GRAINS.join(", ")}.`);
  const wood = p.panel_wood ?? d.panel_wood;
  if (typeof wood !== "string" || !PANEL_WOODS.includes(wood)) throw new Refusal(`Pick a panel wood: ${PANEL_WOODS.join(", ")}.`);
  const out: Params = {
    size,
    head_h: num(p, "head_h", d.head_h),
    foot_h: num(p, "foot_h", d.foot_h),
    rail_z: num(p, "rail_z", d.rail_z),
    head_mid_z: num(p, "head_mid_z", d.head_mid_z),
    slats: num(p, "slats", d.slats),
    finish: p.finish as Finish,
    grain: grain as Grain,
    panel_wood: wood,
  };
  if (!Number.isInteger(out.slats) || out.slats < 0) throw new Refusal(`"slats" must be a whole number.`);
  return out;
}

export function build(params: Record<string, unknown>): Build {
  const P = readParams(params);
  const { W, L } = SIZES[P.size];
  const T7 = v("WALL_7GA");
  const TA = v("ANGLE_T");
  const plate = stock("plate 1/8");
  if (plate.kind !== "sheet") throw new Error("plate 1/8 must be sheet stock");
  const ET = plate.t;
  const RZ = P.rail_z;
  const UNDER = v("PANEL_UNDER") / 2, SUNDER = v("STRAP_UNDER") / 2;
  const PT = v("PANEL_T"), SW = v("STRAP_W");
  const parts: Part[] = [];
  const notes: Note[] = [];

  // ---- refusals, in plain words
  refuseRailZ(RZ);
  for (const [board, H] of [["headboard", P.head_h], ["footboard", P.foot_h]] as const) {
    if (H > maxH() + 1e-9) throw new Refusal(`The ${board} can be at most ${asSize(maxH())}" tall: its legs (the board less its ${CAP_H}" cap) are cut whole from a ${stickWords()} (R16), and ${fraction(H)}" is taller.`);
  }
  const topRailZ = (H: number) => H - CAP_H - REVEAL - FRAME;
  const minOD = minOpen(); // the two straps must fit on the panel (R36): 2 x SW + 2 x UNDER
  const opening = (board: string, lo: number, H: number, what: string): number => {
    const h = topRailZ(H) - lo;
    if (h < minOD) {
      throw new Refusal(`The ${board} is too short for its panel: ${what} leaves ${fraction(Math.max(h, 0))}" between the rails, `
        + `and the panel needs ${fraction(minOD)}" for its top and bottom straps. Make the ${board} at least ${fraction(lo + minOD + FRAME + REVEAL + CAP_H)}" tall.`);
    }
    return h;
  };
  if (P.head_mid_z < RZ + FRAME) {
    throw new Refusal(`The headboard mid rail must sit above the bottom rail: put it at ${fraction(RZ + FRAME)}" or higher.`);
  }
  const headOpen = opening("headboard", P.head_mid_z + FRAME, P.head_h, `with the mid rail at ${fraction(P.head_mid_z)}"`);
  const footOpen = opening("footboard", RZ + FRAME, P.foot_h, `with the rails at ${fraction(RZ)}"`);
  const ys = FRAME + T7, ye = L - FRAME - T7; // side rails run between the plates
  const sideLen = ye - ys;
  if (P.slats < 2) throw new Refusal(`A bed needs at least 2 slats.`);
  const pitch = (sideLen - 3) / (P.slats - 1);
  if (pitch < 3) throw new Refusal(`${P.slats} slats 3" wide do not fit on ${fraction(sideLen)}" rails.`);

  const steel = { finish: P.finish, orderedBy: "Kyle or Tone" as const };
  let n = 0;
  const id = () => `p${++n}`;
  const SQ: EndCut = { angle: 90 };

  const linear = (
    role: string, assembly: string, name: string, stockId: string, b: Box, along: "x" | "y" | "z", yDir: Vec3,
    where: string, features: Feature[] = [],
  ): LinearPart => {
    const place = boxFrame(b, AX[along], yDir);
    const len = along === "x" ? b[1] - b[0] : along === "y" ? b[3] - b[2] : b[5] - b[4];
    const part: LinearPart = {
      id: id(), shape: "linear", role, assembly, name, stock: stockId, process: "saw", where, ...steel,
      length: len, place, ends: [SQ, SQ], features,
    };
    parts.push(part);
    return part;
  };
  const sheet = (role: string, assembly: string, name: string, laser: string, stockId: string, b: Box, xDir: Vec3, yDir: Vec3,
    w: number, h: number, r: number, holes: SheetPart["holes"], notches: SheetPart["notches"], where: string): SheetPart => {
    const part: SheetPart = {
      id: id(), shape: "sheet", role, assembly, name, laser, stock: stockId, process: "laser", where, ...steel,
      w, h, r, place: boxFrame(b, xDir, yDir), holes, notches,
    };
    parts.push(part);
    return part;
  };
  const tapped = (place: Placement, faceDir: Vec3, at: Vec3): Feature => {
    const face = faceToward(place, faceDir);
    const l = toLocal(place, at);
    return { kind: "tapped hole", thread: "1/4-20", face, at: l[0], across: face.endsWith("y") ? l[2] : l[1] };
  };

  // One mitred 1x1x1/8 angle frame filling an opening (beds.md; R34), the wood panel
  // behind its flange (OD - 5/8, R34/R43) and two straps behind the wood at its top
  // and bottom edges (OD - 3/8, R36/R64).
  const panelSet = (assembly: string, side: "L" | "R", x0: number, x1: number, z0: number, z1: number, yFront: number) => {
    const r = assembly.toLowerCase();
    const back: Vec3 = neg(AX.y);
    const odW = x1 - x0, odH = z1 - z0;
    const members: [string, Vec3, Vec3, number, number, "x" | "z"][] = [
      ["Bottom", [0, 0, 1], [x0, yFront, z0], x0, x1, "x"],
      ["Top", [0, 0, -1], [x0, yFront, z1], x0, x1, "x"],
      ["Left", [1, 0, 0], [x0, yFront, z0], z0, z1, "z"],
      ["Right", [-1, 0, 0], [x1, yFront, z0], z0, z1, "z"],
    ];
    for (const [pos, inward, corner, a, b, along] of members) {
      const xDir = cross(back, inward);
      const i = along === "x" ? 0 : 2;
      const o: number[] = [...corner];
      o[i] = xDir[i]! > 0 ? a : b;
      const len = b - a;
      const part: LinearPart = {
        id: id(), shape: "linear", role: `${r}.frame.${side}.${pos.toLowerCase()}`, assembly,
        name: `1x1x1/8 Angle Frame ${assembly} ${side} ${pos} - 45 miter both ends, ${decimal(len)} LP`,
        stock: "angle 1x1x1/8", process: "saw", where: `Panel frame, ${r} (long point = opening)`, ...steel,
        length: len, place: placement(o as unknown as Vec3, xDir, back),
        ends: [{ angle: 45, long: "-z" }, { angle: 45, long: "-z" }], features: [],
      };
      parts.push(part);
    }
    const w = odW - 2 * UNDER, h = odH - 2 * UNDER;
    const yWood = yFront - TA;
    const wood = stock(P.panel_wood);
    const panel: PanelPart = {
      id: id(), shape: "panel", role: `${r}.panel.${side}`, assembly,
      name: `${wood.label} Panel ${assembly} ${side} ${decimal(w)} x ${decimal(h)}`,
      stock: P.panel_wood, finish: "stain per job", process: "wood shop", orderedBy: "Brandon",
      where: `Panel, ${r} (angle OD - ${asSize(v("PANEL_UNDER"))}), ${P.grain}, mirrored left and right`,
      w, h, place: boxFrame([x0 + UNDER, x1 - UNDER, yWood - PT, yWood, z0 + UNDER, z1 - UNDER], AX.x, AX.z),
      grain: P.grain, mirrored: side === "R",
    };
    parts.push(panel);
    const yStrap = yWood - PT;
    const sLen = odW - 2 * SUNDER;
    for (const [pos, zb] of [["Bottom", z0 + UNDER], ["Top", z1 - UNDER - SW]] as const) {
      const strap = linear(`${r}.strap.${side}.${pos.toLowerCase()}`, assembly,
        `1/8x1.5 Strap ${assembly} ${side} ${pos} ${decimal(sLen)}`, "strap 1/8x1.5",
        [x0 + SUNDER, x1 - SUNDER, yStrap - 0.125, yStrap, zb, zb + SW], "x", AX.z,
        `Panel strap, ${r} (angle OD - ${asSize(v("STRAP_UNDER"))}), top and bottom edge of the panel`);
      if (cross(strap.place.x, strap.place.y)[1] !== -1) throw new Error("strap thickness must run toward the back");
    }
  };

  // ---- head and foot boards
  const railLen = W - 2 * INSET - 2 * FRAME;
  const capLen = W - 2 * ET;
  const boards = [
    { assembly: "Headboard", y0: 0, H: P.head_h, inward: 1, rails: [["Bottom", RZ], ["Mid", P.head_mid_z], ["Top", topRailZ(P.head_h)]] as const, panelZ0: P.head_mid_z + FRAME, open: headOpen },
    { assembly: "Footboard", y0: L - FRAME, H: P.foot_h, inward: -1, rails: [["Bottom", RZ], ["Top", topRailZ(P.foot_h)]] as const, panelZ0: RZ + FRAME, open: footOpen },
  ];
  for (const { assembly, y0, H, inward, rails, panelZ0, open } of boards) {
    const y1 = y0 + FRAME;
    const r = assembly.toLowerCase();
    const inFace: Vec3 = [0, inward, 0];
    const yIn = inward > 0 ? y1 : y0;
    // Legs, under the cap, 1" in from its ends; 4 tapped holes each for the side rail plate
    for (const [side, x0, out] of [["L", INSET, -1], ["R", W - INSET - FRAME, 1]] as const) {
      const leg = linear(`${r}.leg.${side}`, assembly, `2x2 Leg ${side} ${assembly} ${decimal(H - CAP_H)}`, "tube 2x2 16ga",
        [x0, x0 + FRAME, y0, y1, 0, H - CAP_H], "z", AX.x, `${assembly} leg (under the cap)`);
      for (const dz of [-1.75, 1.75]) for (const dx of [0.5, 1.5]) {
        const x = out < 0 ? x0 + dx : x0 + FRAME - dx;
        leg.features.push(tapped(leg.place, inFace, [x, yIn, RZ + 1 + dz]));
      }
    }
    // Cap 2x1 (2 deep, 1 tall), 1/8 laser end cap welded on each open end (R32)
    linear(`${r}.cap`, assembly, `2x1 Cap ${assembly} ${decimal(capLen)} (1/8 end caps both ends)`, "tube 2x1 16ga",
      [ET, W - ET, y0, y1, H - CAP_H, H], "x", AX.y, "Cap, headboard + footboard (1/8 end cap welded on both ends)");
    for (const [side, x0] of [["L", 0], ["R", W - ET]] as const) {
      sheet(`${r}.end-cap.${side}`, assembly, `End Cap 2x1 1/8 Laser - ${assembly} ${side}`, "End Cap", "plate 1/8",
        [x0, x0 + ET, y0, y1, H - CAP_H, H], AX.y, AX.z, FRAME, CAP_H, 0, [], [], "End cap on the 2x1 cap (R32)");
    }
    // Rails between the legs
    for (const [pos, z] of rails) {
      const rail = linear(`${r}.rail.${pos.toLowerCase()}`, assembly, `2x2 Rail ${assembly} ${pos} ${decimal(railLen)}`, "tube 2x2 16ga",
        [INSET + FRAME, W - INSET - FRAME, y0, y1, z, z + FRAME], "x", AX.y, "Rail, headboard + footboard (between the legs)");
      // 2 tapped holes in the bottom rail for the spine plate, 1-3/4 each side of the bed centre, 1/2 up
      if (pos === "Bottom") for (const dx of [-1.75, 1.75]) rail.features.push(tapped(rail.place, inFace, [W / 2 + dx, yIn, RZ + 0.5]));
    }
    // Centre post between the two panels
    const z1 = topRailZ(H);
    linear(`${r}.center-post`, assembly, `2x2 Center Post ${assembly} ${decimal(z1 - panelZ0)}`, "tube 2x2 16ga",
      [W / 2 - 1, W / 2 + 1, y0, y1, panelZ0, z1], "z", AX.x, `${assembly} center post (between the panels)`);
    // Two panel openings, flange 1" back from the +Y face
    const yFront = y1 - RECESS;
    panelSet(assembly, "L", INSET + FRAME, W / 2 - 1, panelZ0, z1, yFront);
    panelSet(assembly, "R", W / 2 + 1, W - INSET - FRAME, panelZ0, z1, yFront);
    const odW = (railLen - FRAME) / 2;
    // The board and its angle frames as they stand (step 2.44i); the wood and the straps are one part each, which no move makes larger.
    const od = (way: 0 | 2) => told(["L", "R"].map((side) => { const role = new RegExp(`^${r}\\.frame\\.${side}\\.`), b = spanOf(parts, role); return together(parts, role) ? b[2 * way + 1]! - b[2 * way]! : 0; }));
    notes.push(() => `${assembly}: ${told([outside(parts, new RegExp(`^${r}\\.`))[2]])} tall, 2 panels, angle OD ${by([od(0), od(2)])}, `
      + `wood ${dimensionSize(odW - 2 * UNDER)} x ${dimensionSize(open - 2 * UNDER)}, straps ${dimensionSize(odW - 2 * SUNDER)}`);
  }

  // ---- side rails in line with the legs, standard 7 ga side rail plate on each end, angle slat ledgers inside
  const HD = v("BED_PLATE_HOLE_D"), NR = v("BED_PLATE_NOTCH_R"), CR = v("BED_PLATE_CORNER_R");
  const sw = v("BED_PLATE_SIDE_W"), sh = v("BED_PLATE_SIDE_H");
  const sideHoles = [-0.5, 0.5].flatMap((dx) => [-1.75, 1.75].map((dy) => ({ x: sw / 2 + dx, y: sh / 2 + dy, d: HD })));
  const sideNotches = [0, sw].flatMap((x) => [-1, 1].map((dy) => ({ x, y: sh / 2 + dy, r: NR })));
  const RAILS = "Side Rails";
  for (const [side, x0, inX] of [["L", INSET, 1], ["R", W - INSET - FRAME, -1]] as const) {
    linear(`side-rail.${side}`, RAILS, `2x2 Side Rail ${side} ${decimal(sideLen)}`, "tube 2x2 16ga",
      [x0, x0 + FRAME, ys, ye, RZ, RZ + FRAME], "y", AX.z, "Side rail L + R (7ga std side rail plate welded on both ends)");
    const zc = RZ + FRAME / 2;
    for (const [end, y0] of [["head", FRAME], ["foot", ye]] as const) {
      sheet(`side-plate.${side}.${end}`, RAILS, `7ga Std Bed Plate - Side Rail ${decimal(sw)}x${decimal(sh)} (4 holes ${asSize(v("BED_PLATE_HOLE_D"))}) - Side ${side} ${end}`, "Std Bed Plate Side Rail", "sheet 7ga",
        [x0, x0 + sw, y0, y0 + T7, zc - sh / 2, zc + sh / 2], AX.x, AX.z, sw, sh, CR, sideHoles, sideNotches,
        `STD side rail plate (shop file), 4 x ${asSize(v("BED_PLATE_HOLE_D"))} holes`);
    }
    // 1x1x1/8 angle: corner on the rail's inside face, flange top at the rail centre (z 7 on a 6" rail), leg down
    const ax0 = inX > 0 ? x0 + FRAME : x0;
    const place = placement([ax0, inX > 0 ? ys : ye, RZ + 1], inX > 0 ? AX.y : neg(AX.y), [inX, 0, 0]);
    if (cross(place.x, place.y)[2] !== -1) throw new Error("ledger leg must point down");
    parts.push({
      id: id(), shape: "linear", role: `ledger.${side}`, assembly: RAILS, name: `1x1x1/8 Angle Slat Ledger ${side} ${decimal(sideLen)}`,
      stock: "angle 1x1x1/8", process: "saw", where: "Slat ledger, inside each side rail", ...steel,
      length: sideLen, place, ends: [SQ, SQ], features: [],
    });
  }

  // ---- centre spine, 2x1 flat at the bottom of the bottom rails, standard 7 ga spine plates, no legs under it
  const SPINE = "Slats and Spine";
  linear("spine", SPINE, `2x1 Center Spine (flat) ${decimal(sideLen)}`, "tube 2x1 16ga",
    [W / 2 - 1, W / 2 + 1, ys, ye, RZ, RZ + 1], "y", AX.x, "Center spine, laid flat (2\" wide), 7ga std spine plate welded on both ends");
  const pw = v("BED_PLATE_SPINE_W"), ph = v("BED_PLATE_SPINE_H");
  for (const [end, y0] of [["head", FRAME], ["foot", ye]] as const) {
    sheet(`spine-plate.${end}`, SPINE, `7ga Std Bed Plate - Center Spine ${decimal(v("BED_PLATE_SPINE_W"))}x${decimal(v("BED_PLATE_SPINE_H"))} (2 holes ${asSize(v("BED_PLATE_HOLE_D"))}) - ${end}`, "Std Bed Plate Center Spine", "sheet 7ga",
      [W / 2 - pw / 2, W / 2 + pw / 2, y0, y0 + T7, RZ, RZ + ph], AX.x, AX.z, pw, ph, CR,
      [-1.75, 1.75].map((dx) => ({ x: pw / 2 + dx, y: ph / 2, d: HD })),
      [-1, 1].flatMap((dx) => [0, ph].map((y) => ({ x: pw / 2 + dx, y, r: NR }))),
      `STD center spine plate (shop file), 2 x ${asSize(v("BED_PLATE_HOLE_D"))} holes`);
  }

  // ---- pine slats between the side rails (beds.md: 74 on a king), loose on the ledgers, flush with the rail tops
  const slatLen = W - 2 * INSET - 2 * FRAME;
  for (let i = 0; i < P.slats; i++) {
    const y = ys + i * pitch;
    const slat: BoardPart = {
      id: id(), shape: "board", role: `slat.${i + 1}`, assembly: SPINE, name: `Pine Slat 3x1 x ${decimal(slatLen)}`,
      stock: "pine 3x1", finish: "pine-raw", process: "bought", orderedBy: "Brandon", where: "raw, loose on the ledgers",
      length: slatLen, place: boxFrame([INSET + FRAME, W - INSET - FRAME, y, y + 3, RZ + 1, RZ + 2], AX.x, AX.y),
    };
    parts.push(slat);
  }

  // ---- hardware: 4 bolts per side plate into the legs, 2 per spine plate into the bottom rails
  const item = (role: string, stockId: string, qty: number, where: string): void => {
    const s = stock(stockId);
    if (s.kind !== "item") throw new Error(`${stockId} is not a bought item`);
    const it: ItemPart = {
      id: id(), shape: "item", role, assembly: "Hardware", name: s.label, stock: stockId, finish: "raw", process: "bought",
      orderedBy: s.orderedBy, where, qty,
    };
    parts.push(it);
  };
  item("bolts", "bolt 1/4-20x3/4 + lock washer", 4 * 4 + 2 * 2, "16 rail plates to legs + 4 spine plates to bottom rails");
  item("leg-plugs", "leg plug 2x2", 4, "legs");

  notes.push(...railNotes(parts, sideLen, P.slats, slatLen, slatsLie));
  notes.push(`Mattress: ${SIZES[P.size].mattress}. Steel: ${P.finish}. Panels: ${stock(P.panel_wood).label}, ${P.grain}, mirrored left and right (R20); stain per job. Slats raw pine. Bolts raw.`);
  return withNotes({ parts }, notes);
}

/** Whether every slat lies on both ledgers, between the rails, and none over another. */
const slatsLie = (parts: readonly Part[]): boolean => {
  const { between, resting } = slatsIn(parts);
  return between && resting && ["L", "R"].every((s) => inRow(boxesOf(parts, /^slat\./), [boxOf(parts, `ledger.${s}`)!], 1));
};

/** The room between each slat and the next, from the head, as the shop's drawing lists it: 0 where they touch, or while one does not lie as `slatsLie` has it. */
export const slatRooms = (parts: readonly Part[]): number[] => {
  const lie = slatsLie(parts);
  return rooms(boxesOf(parts, /^slat\./).sort((a, b) => a[2] - b[2]).map((b) => [b]), 1, boxesOf(parts, /^(slat|side-rail)\./)).map((r) => (lie ? r.size : 0)); // CAD: a box's ends, by index
};
