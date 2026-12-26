// The wall panel (wall.panel@1): a framed panel that hangs on the wall, "in the same style as" a
// piece, that piece's side panel turned into a wall piece. Built the house way of
// gfd-design-agent/furniture-types/case-goods-common.md, "Wall-hung framed panel" (Dave 2026-12-07):
//   - Frame: a 2x2 16 ga tube picture frame, mitred 45/45, 2 deep (the 2" border matches the legs).
//   - Panel: one mitred 1x1x1/8 angle frame filling the opening, its flange 1" back from the face;
//     3/4 wood behind the flange at angle OD - 5/8 (R34, R43), 5" boards with equal fillers (R48a),
//     on two straps across the back, OD - 3/8, flush with the wood's top and bottom edges (R36).
//   - Hanging: 11 ga plates welded to the back of the top tube with keyhole slots, on 3/8 lags in
//     studs at 16 o.c.; matching 11 ga pads on the bottom tube keep it plumb.
// The doc's own source for the hanging is Client C's dart board panel v2
// (examples/scripts/client-c-dart-panel-v2.py, goldens/wall-panels/): two 2 x 2 plates 16 apart,
// centred, each with a 3/4 head hole 3/4 up and a 3/8 slot up to 1-1/2, over a window in the tube's
// back wall so the lag head sits inside the tube. Those numbers are built here as v2 has them and
// asked of Dave as the house's (docs/phase5/wall-panel-differences.md); the window is not modelled
// (a tube carries only tapped holes so far), and the lags are the installer's.
//
// Z is up: X across the panel, Y back from the face (the face at Y 0, the wall at Y 2 + 11 ga),
// Z up from the panel's bottom edge.
import { Refusal, type Build } from "../design.ts";
import { v } from "../constants.ts";
import { asSize, stickWords } from "../rules/words.ts";
import { live } from "../rules/active.ts";
import { decimal, dimensionSize, EPS, fraction } from "../units.ts";
import { cross, placement, type Box, type EndCut, type Finish, type LinearPart, type PanelPart, type Part, type SheetPart, type Vec3 } from "../part.ts";
import { stock } from "../stock.ts";
import { AX, boxesOf, boxFrame, boxOf, by, DRAWN, inRow, neg, outside, spanOf, together, told, withNotes, type Note } from "./geom.ts";
import { boardWidths, FINISHES, PANEL_WOODS } from "./case-goods.ts";

export const ID = "wall.panel@1";
export const PARAMS = ["W", "H", "label", "finish", "panel_wood"] as const;
export const DEFAULTS = { label: "Wall Panel", finish: "raw-permalac", panel_wood: "walnut 3/4" } as const;

/** The tube frame: 2x2, 2 deep (case-goods-common, wall-hung framed panel). */
const TUBE = 2;
/** The angle frame's flange behind the face (the doc: "flange recessed 1" from the face"). */
const RECESS = 1;
import { KEYHOLE_PLATE, PLATE, PLATES, studOc } from "./keyhole.ts";
export { KEYHOLE_PLATE };

export interface Params { W: number; H: number; label: string; finish: Finish; panel_wood: string }

/** The narrowest panel: two keyhole plates 16 apart on studs, each clear of the frame's mitred corners. */
export const minW = (): number => (PLATES - 1) * studOc() + PLATE + 2 * TUBE;
/** The widest panel (QA 2026-12-09, M16): its two straps run the opening less 3/8 (R36) and are cut from the 58 strap blank (R16). */
export const maxW = (): number => v("STRAP_BLANK") + 2 * TUBE + v("STRAP_UNDER");
/** The shortest panel: its wood (the opening less 5/8) must hold a strap at the top and one at the bottom (R36). */
export const minH = (): number => 2 * TUBE + v("PANEL_UNDER") + 2 * v("STRAP_W");
/** The tallest panel: its side tubes are cut whole from a 24 ft stick (R16). */
export const maxH = (): number => v("STICK_LENGTH");
/** Each setting's house range (QA 2026-12-09, M16): every limit is one the build or its checks hold it to. */
export const LIMITS: Readonly<Record<string, string>> = live(() => ({
  W: `at least ${asSize(minW())}" (two keyhole plates ${studOc()}" apart, clear of the mitred corners), at most ${asSize(maxW())}" (its straps within the ${fraction(v("STRAP_BLANK"))}" strap blank, R36, R16)`,
  H: `at least ${asSize(minH())}" (the wood holds a strap at its top and bottom, R36), at most ${asSize(maxH())}" (the side tubes are cut whole from a ${stickWords()}, R16)`,
}));

export function readParams(p: Record<string, unknown>): Params {
  for (const k of Object.keys(p)) if (!(PARAMS as readonly string[]).includes(k)) throw new Refusal(`A wall panel has no setting called "${k}". Its settings: ${PARAMS.join(", ")}.`);
  const num = (k: "W" | "H") => {
    const x = p[k];
    if (typeof x !== "number" || !Number.isFinite(x) || x <= 0) throw new Refusal(`Give "${k}", the panel's ${k === "W" ? "width" : "height"} in inches.`);
    return x;
  };
  const W = num("W"), H = num("H");
  // Two plates 16 apart, centred, each clear of the mitred corners (on the top tube's straight run).
  if (W < minW() - 1e-9) throw new Refusal(`A wall panel is at least ${asSize(minW())}" wide: its two keyhole plates go ${studOc()}" apart on studs, each clear of the frame's mitred corners.`);
  if (W > maxW() + 1e-9) {
    throw new Refusal(`A wall panel is at most ${asSize(maxW())}" wide: its two straps run the width less ${fraction(2 * TUBE + v("STRAP_UNDER"))}" and are cut from the ${fraction(v("STRAP_BLANK"))}" strap blank (R36, R16); ${fraction(W)}" is wider.`);
  }
  // The wood (the opening less 5/8) must hold its two straps (R36).
  if (H < minH() - 1e-9) throw new Refusal(`A wall panel is at least ${asSize(minH())}" tall: its wood must hold a strap at the top and one at the bottom (R36).`);
  if (H > maxH() + 1e-9) throw new Refusal(`A wall panel is at most ${asSize(maxH())}" tall: its side tubes are cut whole from a ${stickWords()} (R16); ${fraction(H)}" is taller.`);
  const label = p.label ?? DEFAULTS.label;
  if (typeof label !== "string" || !label.trim()) throw new Refusal(`"label" is the name the parts carry, for example "Dart Panel".`);
  const finish = p.finish ?? DEFAULTS.finish;
  if (typeof finish !== "string" || !FINISHES.includes(finish as Finish)) throw new Refusal(`Pick a finish for the steel: ${FINISHES.join(", ")}.`);
  const panel = p.panel_wood ?? DEFAULTS.panel_wood;
  if (typeof panel !== "string" || !PANEL_WOODS.includes(panel)) throw new Refusal(`Pick a panel wood: ${PANEL_WOODS.join(", ")}.`);
  return { W, H, label: label.trim(), finish: finish as Finish, panel_wood: panel };
}

/** The shop's body name for a panel board of each wood ("Walnut Plank 3/4"). */
const PLANK: Readonly<Record<string, string>> = {
  "walnut 3/4": "Walnut", "ebony oak 3/4": "Ebony Oak", "jacobean oak 3/4": "Jacobean Oak", "white oak 3/4": "White Oak", "red oak 3/4": "Red Oak", "maple 3/4": "Maple",
};

export function build(params: Record<string, unknown>): Build {
  const P = readParams(params);
  const parts: Part[] = [];
  let n = 0;
  const id = () => `p${++n}`;
  const steel = { finish: P.finish, orderedBy: "Kyle or Tone" as const };
  const MITRE: EndCut = { angle: 45, long: "-z" }, SQ: EndCut = { angle: 90 };
  const TA = v("ANGLE_T"), PT = v("PANEL_T"), U = v("PANEL_UNDER") / 2, SU = v("STRAP_UNDER") / 2, STW = v("STRAP_W");
  const strapT = (() => { const s = stock("strap 1/8x1.5"); return s.kind === "strap" ? s.t : NaN; })();
  const t11 = (() => { const s = stock("sheet 11ga"); return s.kind === "sheet" ? s.t : NaN; })();
  const wood = stock(P.panel_wood);
  const plankName = `${PLANK[P.panel_wood] ?? (wood.kind === "wood" ? wood.species : "Wood")} Plank ${fraction(PT)}`;
  const N: Vec3 = AX.y, Z: Vec3 = AX.z;

  // A mitred frame of four members in the front plane (R4): each member's outer edge on the outside size, its depth running
  // back from `face` (as the case builder's side panels).
  const frame4 = (stockId: string, a0: number, a1: number, z0: number, z1: number, face: number, rolePrefix: string, name: (pos: string, len: number) => string, assembly: string, where: string) => {
    const members: [string, Vec3][] = [["Bottom", Z], ["Top", neg(Z)], ["Left", AX.x], ["Right", neg(AX.x)]];
    for (const [pos, inward] of members) {
      const xDir = cross(N, inward);
      let a: number, z: number, len: number;
      if (pos === "Bottom" || pos === "Top") { len = a1 - a0; z = pos === "Bottom" ? z0 : z1; a = xDir[0] > 0 ? a0 : a1; }
      else { len = z1 - z0; a = pos === "Left" ? a0 : a1; z = xDir[2] > 0 ? z0 : z1; }
      const part: LinearPart = {
        id: id(), shape: "linear", ...steel, features: [], role: `${rolePrefix}.${pos.toLowerCase()}`, assembly, name: name(pos, len), stock: stockId, process: "saw",
        where, length: len, place: placement([a, face, z], xDir, N), ends: [MITRE, MITRE],
      };
      parts.push(part);
    }
  };

  // ---- the tube frame: 2x2 16 ga, mitred 45/45, 2 deep, the face at Y 0
  frame4("tube 2x2 16ga", 0, P.W, 0, P.H, 0, "frame.tube", (pos, len) => `2x2 Tube - ${P.label} ${pos} ${decimal(len)} LP`, "Frame", "Wall panel frame, mitred 45/45");

  // ---- the angle frame filling the opening, flange 1" back from the face (R34)
  const a0 = TUBE, a1 = P.W - TUBE, z0 = TUBE, z1 = P.H - TUBE;
  frame4("angle 1x1x1/8", a0, a1, z0, z1, RECESS, "panel.frame", (pos, len) => `1x1x1/8 Angle - ${P.label} ${pos} ${decimal(len)} LP`, "Panel", "Wall panel angle frame, flange at the front (R34)");

  // ---- the wood behind the flange at angle OD - 5/8 (R43), 5" boards centred (R48a), vertical grain (R48)
  const pa0 = a0 + U, pa1 = a1 - U, pz0 = z0 + U, pz1 = z1 - U;
  const inPanel = (x0: number, x1: number, zb: number, zt: number, d0: number, d1: number): Box => [x0, x1, RECESS + d0, RECESS + d1, zb, zt];
  let a = pa0;
  boardWidths(pa1 - pa0).forEach((bw, k) => {
    const plank: PanelPart = {
      id: id(), shape: "panel", role: `panel.plank.${k + 1}`, assembly: "Panel", name: `${plankName} - ${P.label} ${decimal(bw)}x${decimal(pz1 - pz0)}`,
      stock: P.panel_wood, finish: "stain per job", process: "wood shop", orderedBy: "Brandon",
      where: `Panel board, wall panel (angle OD - ${asSize(v("PANEL_UNDER"))}, ${asSize(v("BOARD_W"))}" boards centred, R48a)`,
      w: bw, h: pz1 - pz0, place: boxFrame(inPanel(a, a + bw, pz0, pz1, TA, TA + PT), AX.x, Z), grain: "vertical", mirrored: false,
    };
    parts.push(plank);
    a += bw;
  });

  // ---- two straps across the back, OD - 3/8, flush with the wood's bottom and top edges (R36)
  const len = a1 - a0 - 2 * SU;
  for (const [pos, zb] of [["Bottom", pz0], ["Top", pz1 - STW]] as const) {
    parts.push({
      id: id(), shape: "linear", ...steel, features: [], role: `panel.strap.${pos.toLowerCase()}`, assembly: "Panel", name: `1/8x1.5 Strap ${pos} - ${P.label} ${decimal(len)}`,
      stock: "strap 1/8x1.5", process: "saw", where: "Wall panel strap, top + bottom (R36)", length: len,
      place: boxFrame(inPanel(a0 + SU, a1 - SU, zb, zb + STW, TA + PT, TA + PT + strapT), AX.x, Z), ends: [SQ, SQ],
    });
  }

  // ---- hanging: keyhole plates welded to the back of the top tube, 16 apart on studs and centred; pads on the bottom tube
  const xs = Array.from({ length: PLATES }, (_, k) => P.W / 2 + (k - (PLATES - 1) / 2) * studOc());
  const back = (x: number, zb: number): Box => [x - PLATE / 2, x + PLATE / 2, TUBE, TUBE + t11, zb, zb + PLATE];
  xs.forEach((x, k) => {
    const plate: SheetPart = {
      id: id(), shape: "sheet", role: `hang.plate.${k + 1}`, assembly: "Mounting", name: `11ga Mounting Plate - keyhole 2x2 (x ${decimal(x)})`,
      laser: "Keyhole plate", stock: "sheet 11ga", process: "laser", ...steel,
      where: "Keyhole plate, back of the top tube, on a stud (3/8 lag, installer)",
      w: PLATE, h: PLATE, r: 0, place: boxFrame(back(x, P.H - TUBE), AX.x, Z), holes: [], notches: [], outline: KEYHOLE_PLATE,
    };
    const pad: SheetPart = {
      id: id(), shape: "sheet", role: `hang.pad.${k + 1}`, assembly: "Mounting", name: `11ga Spacer Pad 2x2 - bottom (x ${decimal(x)})`,
      laser: "Spacer pad", stock: "sheet 11ga", process: "laser", ...steel,
      where: "Spacer pad, back of the bottom tube (keeps the panel plumb)",
      w: PLATE, h: PLATE, r: 0, place: boxFrame(back(x, 0), AX.x, Z), holes: [], notches: [],
    };
    parts.push(plate, pad);
  });

  // Every size between parts is that of the finished panel (step 2.44i); a board's or a strap's own is as cut.
  /** Width and height of these, one thing made of them, while they stand together with what they are in. */
  const face = (role: RegExp, still: boolean) => { const [x0, x1, , , z0, z1] = spanOf(parts, role); return still ? by([told([x1 - x0]), told([z1 - z0])]) : DRAWN; };
  const under = asSize(v("PANEL_UNDER")), widths = boardWidths(pa1 - pa0).map(dimensionSize).join(" + ");
  const notes: Note[] = [
    () => {
      const [w, deep, h] = outside(parts, /./), still = together(parts, /^panel\.frame\./), back = still && together(parts, /^(panel\.frame|frame\.tube)\./, 1) ? spanOf(parts, /^panel\.frame\./)[2] - spanOf(parts, /^frame\.tube\./)[2] : 0; // CAD: a box's ends, by index
      return `Wall panel ${told([w])} W x ${told([h])} H x ${told([deep])} off the wall; 2x2 16 ga tube frame mitred 45/45; angle frame ${face(/^panel\.frame\./, still)} with its flange ${told([back], (s) => `${s}" back from the face`)}.`;
    },
    () => {
      const still = together(parts, /^panel\.(plank|frame)\./), flush = together(parts, /^panel\.(plank|strap)\./);
      return `Panel: ${face(/^panel\.plank\./, still)} ${plankName.toLowerCase()}${still ? ` (angle OD - ${under})` : ""}, ${widths}, grain vertical; two straps ${dimensionSize(len)}, ${flush ? "flush with its top and bottom edges" : `placed ${DRAWN}`} (R36).`;
    },
    () => {
      const plates = boxesOf(parts, /^hang\.plate\./), pads = boxesOf(parts, /^hang\.pad\./), left = Math.min(...boxesOf(parts, /^frame\.tube\./).map((b) => b[0]));
      const on = (bs: readonly Box[], what: string, tube: string) => together(parts, new RegExp(`^(hang\\.${what}\\.|frame\\.tube\\.${tube}$)`), 0) && inRow(bs, [boxOf(parts, `frame.tube.${tube}`)!], 0);
      const at = on(plates, "plate", "top") ? plates.map((b) => (b[0] + b[1]) / 2 - left).sort((a, b) => a - b) : [0, 0], places = at.map((x) => told([x]));
      return `Hangs on ${PLATES} keyhole plates ${told(at.slice(1).map((x, i) => x - at[i]!), (s) => `${s}" apart`)}${places.includes(DRAWN) ? "" : ` (at x ${places.join(" and ")})`}, 3/8 lags in studs by the installer; ${PLATES} pads ${on(pads, "pad", "bottom") ? "on the bottom tube" : DRAWN}.`;
    },
  ];
  return withNotes({ parts }, notes);
}
