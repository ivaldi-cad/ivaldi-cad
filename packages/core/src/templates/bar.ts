// The bar (case.bar@1): a fridge, freezer and sink bar on the case builder of
// case-goods.ts, built the house way (DECISIONS 2026-12-08, Client C wet bar
// v8: "a) The template builds the house way"). Its parameters are the case
// builder's own; a bay may also hold an appliance:
//   { "w": 25, "appliance": { "kind": "fridge" } }
//   { "w": 25, "appliance": { "kind": "fridge", "model": "XO XOU24BCGSX", "w": 24, "h": 34.25 } }
// An appliance bay is an open front with the face frame's rails, its 16 ga floor
// and a divider behind each stile; nothing is built across it (no header, false
// front or filler: the gap above vents). The appliance is the customer's: it is
// held, never bought or modelled.
//
// A client's choices that leave the house (Client C v8; Dave 2026-12-10: settings, off unless a
// job asks, each printed as the client's choice): "top_flush_ends" and "no_toe" on the carcass, and
// an appliance "on_floor": the bay has no front rails and no floor, the appliance stands on the room
// floor; the stiles beside it run floor to top, a 2x1 depth rail top and bottom ties each to the back
// frame, and a gusset on each rail beside the bay holds the top's front, 8 back (her v7 note).
// An end bay on the room floor may also be "enclosure": true, Client B's fridge bay as his base v8 r2 r3
// builds it (Dave 2026-12-10, "His bay as built"): the end stile stays, it and the stile beside the bay run to
// the floor, and so does the back stile behind that; no depth rails; the divider beside it runs to 1/2 off
// the floor; a 16 ga HRPO liner each side, a 1x1x1/8 angle surround and a 1/8 x 1/2 flat header in front of
// the face frame, and a 16 ga HRPO back panel with 16 vent slots where the back frame's end stile would be.
//
// Gussets (step 2.31): on a bar with an appliance on the room floor, every gusset is clear of every part, or the bar is
// refused in words with what works (the back gussets' "gusset_x", or a deeper bar). No house rule moves a back or side
// gusset. A front gusset over a sink moves to the side rail (Dave, 9 Dec), judged on the gussets the bar places.
//
// Not built (DECISIONS 2026-12-10): a sink's cut-out and plumbing opening (the shop cuts the top to the
// sink), a false face (a door over the sink bay meets standards section 10 on a bar), seating brackets
// (R55) and a foot rail.
//
// Sources: gfd-design-agent/furniture-types/bars.md ("Rules and defaults specific
// to bars": the fridge opening and freezer bay, Dave 2026-11-10 and 2026-11-11;
// "Ask per job": the fridge make and model), case-goods-common.md through
// case-goods.ts; golden: Client C's wet bar v8 (goldens/bars/).
import { Refusal, type Build, type CustomerNotes, type Override } from "../design.ts";
import { v } from "../constants.ts";
import { asSize } from "../rules/words.ts";
import { decimal, dimensionSize, EPS, fraction } from "../units.ts";
import { OUTLINES, checkOutline, type Outline, type P2, type Seg } from "../outlines.ts";
import { cutSize, stock } from "../stock.ts";
import { worldBox, type Box, type LinearPart, type Part, type SheetPart, type Vec3 } from "../part.ts";
import { an, AX, boxesOf, boxFrame, DRAWN, floorOf, neg, roomBetween, said, told, withNotes, type Note } from "./geom.ts";
import { boxFootprint, draft, CASE_PARAMS, DEFAULTS, PARAMS as CARCASS_PARAMS, depthBetween, frameOf, gussetCentres, gussetFootprint, gussetsPerRail, make, readCarcass, shifted, type Footprint, type Carcass, type Frame, type Own } from "./case-goods.ts";
import { customer as caseCustomer } from "./console.ts";
import { bayOpenings, readCase, shelfHeights, type CaseParams } from "./case-goods.ts";

export const ID = "case.bar@1";
/** Every setting a bar takes: the case builder's; a bay's "appliance" is read here. */
export const PARAMS = CASE_PARAMS;
/** What an appliance bay holds (bars.md: an under-counter fridge or fridge drawers; a freezer the same, Client C v3). */
export const KINDS = ["fridge", "freezer"] as const;
export type Kind = (typeof KINDS)[number];

export interface Appliance {
  kind: Kind;
  /** The client's appliance, when given ("XO XOU24BCGSX"). */
  model?: string;
  /** The size held: the client's appliance (or its maker's rough-in), else the house hold 25 x 35. */
  w: number;
  h: number;
  /** True when the client gave the size. */
  given: boolean;
  /** The client's choice: the appliance stands on the room floor, with no front rails or floor in its bay (Client C v8). */
  onFloor: boolean;
  /** The client's choice, on an end bay on the room floor: Client B's enclosure (liners, surround, header, a vented back). */
  enclosure: boolean;
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const num = (x: unknown) => typeof x === "number" && Number.isFinite(x) && x > 0;
/** Up to the next sixteenth (a minimum size must not round down). */
const ceil16 = (x: number) => Math.ceil(x * 16 - 1e-9) / 16;
const andList = (xs: string[]) => xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;

/** Steel finishes flush with the bottom rail. A plank sits on top of it. */
function barOpening(f: Frame, params: Record<string, unknown>): number {
  const wood = stock((params.panel_wood ?? DEFAULTS.panel_wood) as string);
  return f.zt - f.zb - (params.floor === "plank" && wood.kind === "wood" ? wood.t : 0);
}

/** The bar's appliances by bay (undefined where a bay holds none), and the case parameters without them. */
export function readBar(params: Record<string, unknown>): { caseParams: Record<string, unknown>; appliances: (Appliance | undefined)[] } {
  const bays = params.bays;
  if (!Array.isArray(bays) || !bays.every(isObj)) return { caseParams: params, appliances: [] };
  const appliances = bays.map((b, i) => (b.appliance === undefined ? undefined : readAppliance(b, i + 1)));
  if (!appliances.some(Boolean)) return { caseParams: params, appliances };
  appliances.forEach((a, i) => {
    if (a?.enclosure && i !== 0 && i !== bays.length - 1) throw new Refusal(`Bay ${i + 1}: an "enclosure" is built on an end bay only, as Client B's fridge bay (Dave 2026-12-10).`);
  });
  // The enclosure is built against the back stile beside its bay, which a one-bay bar does not have.
  if (bays.length === 1 && appliances[0]!.enclosure) throw new Refusal(`Bay 1's ${appliances[0]!.kind} is in an "enclosure", which is built at the end of a bar beside another bay (Client B's fridge bay), so a one-bay bar is not decided: add a bay beside it, or ask Dave.`);
  if (bays.length > 1 && params.dividers !== true) {
    throw new Refusal(`An appliance bay is closed off by a 16 ga divider behind each of its stiles (bars.md): set "dividers": true.`);
  }
  // The clear opening, from the bay's finished floor to the underside of the top rail.
  const carcassIn: Record<string, unknown> = {};
  for (const k of CARCASS_PARAMS) if (params[k] !== undefined) carcassIn[k] = params[k];
  const C = readCarcass(carcassIn);
  const f = frameOf(C);
  // An appliance on the room floor under a case on casters, or beside a framed back, leaves Client B kitchen 8 and 9: not decided.
  const floorBay = appliances.findIndex((a) => a?.onFloor);
  if (floorBay >= 0 && C.casters) throw new Refusal(`Bay ${floorBay + 1}'s ${appliances[floorBay]!.kind} stands on the room floor, but the bar is on casters, which lift its frame off the floor: an appliance on the room floor under a case on casters is not decided. Ask Dave.`);
  if (floorBay >= 0 && params.back === "framed") throw new Refusal(`Bay ${floorBay + 1}'s ${appliances[floorBay]!.kind} stands on the room floor, which changes the back frame: a framed back beside it is not decided. Ask Dave.`);
  // When all the appliances fit but none leaves a front rail, shortening the case alone cannot work.
  // floorConflicts offers a complete frame instead, including its end stiles.
  const allFitOnFloor = appliances.every((a, i) => a?.onFloor && a.w <= (bays[i]!.w as number));
  if (floorBay >= 0 && C.gusset_rails === "sides" && !allFitOnFloor) throw new Refusal(`Bay ${floorBay + 1}'s ${appliances[floorBay]!.kind} stands on the room floor, but the bar is deeper (${fraction(C.D)}") than it is wide (${fraction(C.W)}"), so its top gussets go on the side rails, and where they go beside an appliance on the room floor is not decided: make it at most ${fraction(C.W)}" deep, or ask Dave.`);
  appliances.forEach((a, i) => {
    if (!a) return;
    // On the room floor nothing is built across the bay's front: clear from the floor to the top's underside (in an enclosure, to its header).
    const clear = a.enclosure ? f.fh - cutSize("ENCLOSURE_HEADER") : a.onFloor ? f.fh : barOpening(f, params);
    // In an enclosure, the clear width is inside the surround.
    const bw = (bays[i]!.w as number) - (a.enclosure ? 2 * v("ENCLOSURE_INSET") : 0);
    if (a.given && bw < a.w - 1e-9) throw new Refusal(`Bay ${i + 1} is ${fraction(bw)}" wide, narrower than the ${fraction(a.w)}" ${a.kind} it holds.`);
    if (!a.given && bw < a.w - 1e-9) {
      throw new Refusal(`Bay ${i + 1} is ${fraction(bw)}" wide; a ${a.kind} bay holds a ${fraction(a.w)}" opening (bars.md) unless the client gives the appliance: make it ${fraction(a.w)}", or give the ${a.kind}'s model, "w" and "h".`);
    }
    if (a.h > clear + 1e-9) {
      const need = ceil16(C.H + a.h - clear);
      if (a.onFloor) throw new Refusal(`Bay ${i + 1} holds a ${a.kind} ${fraction(a.h)}" tall on the room floor, but the top's underside is ${fraction(clear)}" up: make the bar at least ${fraction(need)}" tall.`);
      throw new Refusal(a.given
        ? `Bay ${i + 1} holds a ${a.kind} ${fraction(a.h)}" tall, but the opening is ${fraction(clear)}" from the floor to the top rail: make the bar at least ${fraction(need)}" tall.`
        : `Bay ${i + 1} holds a ${a.kind} ${fraction(a.h)}" tall (the house hold, ${fraction(v("APPLIANCE_HOLD_W"))} x ${fraction(v("APPLIANCE_HOLD_H"))}, bars.md), but the opening is ${fraction(clear)}" from the floor to the top rail: make the bar at least ${fraction(need)}" tall, or give the ${a.kind}'s own size.`);
    }
  });
  // An end bay on the room floor has no end stile, so its opening runs to the leg: the case builder's bay is 2 narrower.
  const SW = v("STILE_W");
  const caseParams = { ...params, bays: bays.map((b, i) => {
    const { appliance: _a, ...rest } = b;
    const end = i === 0 || i === bays.length - 1;
    return appliances[i]?.onFloor && !appliances[i]!.enclosure && end ? { ...rest, w: (b.w as number) - SW * (bays.length === 1 ? 2 : 1) } : rest;
  }) };
  return { caseParams, appliances };
}

function readAppliance(b: Record<string, unknown>, bay: number): Appliance {
  const x = b.appliance;
  if (!isObj(x)) throw new Refusal(`Bay ${bay}: "appliance" is { "kind": "fridge" or "freezer" }, with "model", "w" and "h" when the client gives the appliance.`);
  for (const k of Object.keys(x)) if (!["kind", "model", "w", "h", "on_floor", "enclosure"].includes(k)) throw new Refusal(`Bay ${bay}: "appliance" has no setting called "${k}".`);
  if (x.on_floor !== undefined && x.on_floor !== true && x.on_floor !== false) throw new Refusal(`Bay ${bay}: the appliance's "on_floor" is true (the client's choice: it stands on the room floor) or left out.`);
  const onFloor = x.on_floor === true;
  if (x.enclosure !== undefined && x.enclosure !== true && x.enclosure !== false) throw new Refusal(`Bay ${bay}: the appliance's "enclosure" is true (Client B's fridge bay: liners, a surround, a header and a vented back) or left out.`);
  const enclosure = x.enclosure === true;
  if (enclosure && !onFloor) throw new Refusal(`Bay ${bay}: an "enclosure" goes with "on_floor": true (Client B's fridge bay, Dave 2026-12-10).`);
  if (!(KINDS as readonly unknown[]).includes(x.kind)) {
    throw new Refusal(`Bay ${bay}: "appliance" "kind" is "fridge" or "freezer" (bars.md); no other appliance is held yet.`);
  }
  const kind = x.kind as Kind;
  for (const k of ["door", "drawers"] as const) if (b[k] !== undefined) throw new Refusal(`Bay ${bay} holds a ${kind}: it takes no ${k === "door" ? "door" : "drawers"}.`);
  if (b.shelves !== undefined) throw new Refusal(`Bay ${bay} holds a ${kind}: it takes no shelves.`);
  if (x.model !== undefined && (typeof x.model !== "string" || !x.model.trim())) throw new Refusal(`Bay ${bay}: the appliance's "model" is its make and model, as text.`);
  const given = x.model !== undefined || x.w !== undefined || x.h !== undefined;
  if (!given) return { kind, w: v("APPLIANCE_HOLD_W"), h: v("APPLIANCE_HOLD_H"), given, onFloor, enclosure };
  if (!num(x.w) || !num(x.h)) throw new Refusal(`Bay ${bay}: a named appliance needs its "w" and "h" in inches (its size, or its maker's rough-in).`);
  const a: Appliance = { kind, w: x.w as number, h: x.h as number, given, onFloor, enclosure };
  if (typeof x.model === "string") a.model = x.model.trim();
  return a;
}

/**
 * An end bay's enclosure (Client B base v8 r2 r3, Dave 2026-12-10, "His bay as built"), after onTheFloor: the end stile
 * to the floor; the back stile beside the bay to the floor and the back frame's end stile gone, its bottom rail starting past
 * the bay; the divider 1/2 off the floor (R67); a 16 ga HRPO liner each side, its face ENCLOSURE_INSET into the opening; a
 * 1x1x1/8 angle surround in front of the face frame, floor to the top; a 1/8 x 1/2 flat header between the surround's angles
 * at the top; and a 16 ga HRPO back panel on the back of the back frame with 16 vent slots, 1/2 off the floor.
 */
function enclose(parts: Part[], f: Frame, bays: Record<string, unknown>[], appliances: (Appliance | undefined)[]): void {
  const SW = v("STILE_W"), n = bays.length, IN = v("ENCLOSURE_INSET"), HD = v("ENCLOSURE_HEADER"), off = v("SHEET_OFF_FLOOR");
  const t16 = (() => { const s = stock("sheet 16ga"); return s.kind === "sheet" ? s.t : NaN; })();
  const ang = stock("angle 1x1x1/8"), A = ang.kind === "angle" ? ang.a : NaN;
  const flat = stock("strap 1/8x1/2"), FT = flat.kind === "strap" ? flat.t : NaN;
  const open: [number, number][] = [];
  let x = f.ix0 + SW;
  for (const b of bays) { open.push([x, x + (b.w as number)]); x += (b.w as number) + SW; }
  const byRole = (r: string) => parts.find((p) => p.role === r);
  const ids = new Set(parts.map((p) => p.id));
  let next = parts.length;
  const id = () => { while (ids.has(`p${++next}`)); ids.add(`p${next}`); return `p${next}`; };
  const reshape = (p: LinearPart, b: Box, name: string) => { const u = p.place.x; p.length = u[2] !== 0 ? b[5] - b[4] : u[0] !== 0 ? b[1] - b[0] : b[3] - b[2]; p.place = boxFrame(b, p.place.x, p.place.y); p.name = name; };
  for (let i = 0; i < n; i++) {
    const a = appliances[i];
    if (!a?.enclosure) continue;
    const left = i === 0, [o0, o1] = open[i]!, K = a.kind.charAt(0).toUpperCase() + a.kind.slice(1);
    const k = left ? i + 2 : i + 1; // the stile beside the bay
    // The end stile, floor to the top's underside.
    const end = byRole(left ? "face.stile.L" : "face.stile.R") as LinearPart;
    const eb = worldBox(end);
    reshape(end, [eb[0], eb[1], eb[2], eb[3], 0, f.fh], `2x1 Stile ${left ? "L" : "R"} ${decimal(f.fh)}`);
    end.where = `Stile at the end, floor to the top's underside, beside the ${a.kind}'s enclosure (Client B base v8 r2)`;
    // The back stile beside the bay to the floor; the back frame's end stile gone; its bottom rail from the stile on.
    const bs = byRole(`back.stile.${k}`) as LinearPart, bb = worldBox(bs);
    reshape(bs, [bb[0], bb[1], bb[2], bb[3], 0, bb[5]], `2x1 Back Stile ${k} ${decimal(bb[5])}`);
    bs.where = `Back stile beside the ${a.kind}'s enclosure, to the floor (Client B base v8 r2)`;
    const gone = parts.findIndex((p) => p.role === (left ? "back.stile.L" : "back.stile.R"));
    if (gone >= 0) parts.splice(gone, 1);
    const br = byRole("back.rail.bottom") as LinearPart, rb = worldBox(br);
    const nb: Box = left ? [bb[1], rb[1], rb[2], rb[3], rb[4], rb[5]] : [rb[0], bb[0], rb[2], rb[3], rb[4], rb[5]];
    reshape(br, nb, `2x1 Back Bottom Rail ${decimal(nb[1] - nb[0])}`);
    // The divider beside it, 1/2 off the floor.
    const dx = left ? o1 + SW / 2 : o0 - SW / 2;
    const dv = parts.find((p): p is SheetPart => p.shape === "sheet" && /^divider\./.test(p.role) && Math.abs((worldBox(p)[0] + worldBox(p)[1]) / 2 - dx) < 1e-6);
    if (dv) {
      const d = worldBox(dv), db: Box = [d[0], d[1], d[2], d[3], off, d[5]];
      dv.h = db[5] - db[4];
      dv.place = boxFrame(db, dv.place.x, dv.place.y);
      dv.name = `16ga Divider ${K} ${decimal(dv.w)}x${decimal(dv.h)} (${asSize(v("SHEET_OFF_FLOOR"))} off floor)`;
      dv.where = `Divider beside the ${a.kind}'s enclosure, ${asSize(v("SHEET_OFF_FLOOR"))} off the floor (R67; Client B base v8 r2)`;
    }
    const proto = end, sheetProto = dv ?? (parts.find((p) => p.shape === "sheet") as SheetPart);
    const sheet = (role: string, name: string, laser: string, where: string, b: Box, xDir: Vec3, outline?: Outline) => {
      const w = xDir === AX.y ? b[3] - b[2] : b[1] - b[0], h = b[5] - b[4];
      const sp: SheetPart = { ...sheetProto, id: id(), role, assembly: "Appliance Enclosure", name, laser, where, w, h, r: 0, place: boxFrame(b, xDir, AX.z), holes: [], notches: [] };
      if (outline) sp.outline = outline; else delete sp.outline;
      parts.push(sp);
    };
    const linear = (role: string, name: string, st: string, where: string, b: Box, along: Vec3, yDir: Vec3) => {
      const len = along[0] !== 0 ? b[1] - b[0] : b[5] - b[4];
      parts.push({ ...proto, id: id(), role, assembly: "Appliance Enclosure", name, stock: st, where, length: len, place: boxFrame(b, along, yDir), ends: [{ angle: 90 }, { angle: 90 }], features: [] });
    };
    const lh = f.fh - off, ld = (f.backY - 1) - f.faceY;
    sheet(`appliance.${i + 1}.liner.L`, `16ga HRPO ${K} Liner L ${decimal(ld)}x${decimal(lh)} (${asSize(v("SHEET_OFF_FLOOR"))} off floor)`, `${K} liner L`, `Liner, 16 ga HRPO, the ${a.kind}'s left side (Client B base v8 r2)`,
      [o0 + IN - t16, o0 + IN, f.faceY, f.backY - 1, off, f.fh], AX.y);
    sheet(`appliance.${i + 1}.liner.R`, `16ga HRPO ${K} Liner R ${decimal(ld)}x${decimal(lh)} (${asSize(v("SHEET_OFF_FLOOR"))} off floor)`, `${K} liner R`, `Liner, 16 ga HRPO, the ${a.kind}'s right side (Client B base v8 r2)`,
      [o1 - IN, o1 - IN + t16, f.faceY, f.backY - 1, off, f.fh], AX.y);
    // The surround: heel on the face frame at the opening's edge, one leg on the frame, one returning along the opening.
    const sy0 = f.faceY - A, sy1 = f.faceY;
    linear(`appliance.${i + 1}.surround.L`, `1x1x1/8 Angle - ${K} Surround Left ${decimal(f.fh)} (square cut)`, "angle 1x1x1/8", `Surround, the ${a.kind}'s left edge, floor to the top (Client B base v8 r2)`,
      [o0 + IN - A, o0 + IN, sy0, sy1, 0, f.fh], AX.z, neg(AX.x));
    linear(`appliance.${i + 1}.surround.R`, `1x1x1/8 Angle - ${K} Surround Right ${decimal(f.fh)} (square cut)`, "angle 1x1x1/8", `Surround, the ${a.kind}'s right edge, floor to the top (Client B base v8 r2)`,
      [o1 - IN, o1 - IN + A, sy0, sy1, 0, f.fh], neg(AX.z), AX.x);
    linear(`appliance.${i + 1}.header`, `1/8x1/2 Flat - ${K} Surround Header ${decimal(o1 - o0 - 2 * IN)}`, "strap 1/8x1/2", `Header, the ${a.kind}'s surround, across its top (Client B base v8 r2)`,
      [o0 + IN, o1 - IN, sy0, sy0 + FT, f.fh - HD, f.fh], AX.x, AX.z);
    // The back panel, where the back frame's end stile was: from the inside of the leg to the back stile beside the bay.
    const px0 = left ? f.ix0 : bb[1], px1 = left ? bb[0] : f.ix1;
    const vents = 4 * v("VENT_ROWS"); // CAD: each row is two slots, and the rows are at both the top and the bottom
    sheet(`appliance.${i + 1}.back`, `16ga HRPO ${K} Back Panel ${decimal(px1 - px0)}x${decimal(lh)} (${vents} vent slots ${decimal(v("VENT_SLOT_W"))}x${decimal(v("VENT_SLOT_H"))}, ${asSize(v("SHEET_OFF_FLOOR"))} off floor)`, `${K} back panel`,
      `Back panel, 16 ga HRPO, behind the ${a.kind}, vented (Client B base v8 r2)`, [px0, px1, f.backY, f.backY + t16, off, f.fh], AX.x, ventedBack(px1 - px0, lh));
  }
}

/** The enclosure's back panel: w x h with 16 slots 6 x 1/2 in two columns, four rows at each end (Client B's laser file). */
function ventedBack(w: number, h: number): Outline {
  const SWd = v("VENT_SLOT_W"), SH = v("VENT_SLOT_H"), G = v("VENT_COL_GAP"), N = v("VENT_ROWS"), P = v("VENT_ROW_PITCH"), E = v("VENT_EDGE");
  const rect = (x0: number, y0: number, x1: number, y1: number, ccw: boolean): Seg[] => {
    const pts: P2[] = ccw ? [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] : [[x0, y0], [x0, y1], [x1, y1], [x1, y0]];
    return pts.map((a, k) => ({ kind: "line" as const, a, b: pts[(k + 1) % 4]! }));
  };
  const xs = [w / 2 - G / 2 - SWd, w / 2 + G / 2];
  const ys = Array.from({ length: N }, (_, k) => E + P * k).flatMap((y) => [y, h - y - SH]).sort((p, q) => p - q);
  const o: Outline = { id: "enclosure back panel", source: "Client B base v8 r2: HRPO Fridge Back Panel (16 vent slots 6x0.5, 1-2 off floor) 34 x 20.5 - 16ga.dxf",
    w, h, outer: rect(0, 0, w, h, true), holes: ys.flatMap((y) => xs.map((x0) => rect(x0, y, x0 + SWd, y + SH, false))) };
  checkOutline(o);
  return o;
}

/** The bar's own parts on the case (appliances on the room floor), and what it refuses of them (step 2.31). */
function floorParts(caseParams: Record<string, unknown>, appliances: (Appliance | undefined)[], judge: Own["judge"] = () => undefined): Own {
  const bays = caseParams.bays as Record<string, unknown>[];
  return { onFloor: (i) => !!appliances[i]?.onFloor,
    backCentres: (c, saved) => backCentres(c, saved, true),
    rework: (c) => { onTheFloor(c.parts, c.frame, bays, appliances); enclose(c.parts, c.frame, bays, appliances); }, judge };
}

/** A gusset, or a hutch's carrier rail, that would run into another part. */
interface Hit { g: Part; x: Part; past?: true }
/** What the overlap check lets by (interference.ts PENETRATION_IN), so a bar that passes it still opens. */
const LET_BY = 0.002; // CAD: tolerance

const movesOn = (p: Part, saved: readonly Override[]) => saved.filter((o) => o.part === p.role || o.part === p.name);
/** A part seen from above with its height, where the saved moves leave it: a gusset's shape, a box, or a bought item's bodies. */
function footprints(p: Part, saved: readonly Override[]): Footprint[] {
  const at = p.shape === "item" ? (p.bodies ?? []).map((b) => boxFootprint(b.box)) : [p.shape === "sheet" && p.outline?.id === "top gusset" ? gussetFootprint(p) : boxFootprint(worldBox(p))];
  return at.map((f) => shifted(f, movesOn(p, saved)));
}
const into = (a: Footprint[], b: Footprint[]) => a.some((x) => b.some((y) => depthBetween(x, y) > LET_BY));

function hits(parts: readonly Part[], saved: readonly Override[]): Hit[] {
  const movers = parts.filter((p) => p.role.startsWith("top.gusset.") || p.role === "hutch.carrier");
  const shapes = new Map(parts.map((p) => [p, footprints(p, saved)]));
  return movers.flatMap((g, i) => parts.flatMap((x) => {
    // Each pair once; a part the design moves itself is left to the overlap check; the sinks' own rules judge the case's gussets and rail.
    if (x === g || movers.indexOf(x) > -1 && movers.indexOf(x) < i || movesOn(g, saved).length || movesOn(x, saved).length) return [];
    if (/^sink\./.test(x.role) && !/^top\.gusset\.(side\.[LR]$|depth\.)/.test(g.role)) return [];
    const a = shapes.get(g)!, b = shapes.get(x)!;
    if (into(a, b)) return [{ g, x }];
    // In a very shallow frame the whole gusset can be beyond the back rail.
    // R17 still needs its long edge supported all the way to the end.
    if (x.role === "back.rail.top" && /^top\.gusset\.(side\.[LR]$|depth\.)/.test(g.role)
        && a[0]!.y[1] > b[0]!.y[0] + 0.0005) return [{ g, x, past: true }]; // CAD: R17 rail tolerance
    return [];
  }));
}

/** A gusset or a part it runs into, in words. */
function called(p: Part, appliances: (Appliance | undefined)[]): string {
  const at = (q: Part) => { const b = worldBox(q as SheetPart); return fraction((b[0] + b[1]) / 2); };
  const held = (bay: number) => `${appliances[bay]?.kind} in bay ${bay + 1}`;
  const side = (s: string) => (s === "L" ? "left" : "right");
  let m: RegExpExecArray | null;
  if (/^top\.gusset\.back\./.test(p.role)) return `the back top gusset at ${at(p)}"`;
  if (/^top\.gusset\.front\./.test(p.role)) return `the front top gusset at ${at(p)}"`;
  if ((m = /^top\.gusset\.side\.([LR])$/.exec(p.role))) return `the top gusset on the ${side(m[1]!)} side rail beside the ${held(m[1] === "L" ? 0 : appliances.length - 1)}`;
  if ((m = /^top\.gusset\.depth\.(\d+)\.([LR])$/.exec(p.role))) return `the top gusset on the depth rail at stile ${m[1]} beside the ${held(Number(m[1]) - (m[2] === "L" ? 2 : 1))}`;
  if ((m = /^top\.gusset\.side\.([LR])\./.exec(p.role))) return `the top gusset moved onto the ${side(m[1]!)} side rail to clear a sink`;
  if ((m = /^depth\.rail\.(\d+)\.(top|bottom)$/.exec(p.role))) return `the ${m[2]} depth rail at stile ${m[1]} beside the ${held(appliances[Number(m[1]) - 2]?.onFloor ? Number(m[1]) - 2 : Number(m[1]) - 1)}`;
  if ((m = /^appliance\.(\d+)\.(?:liner\.([LR])|back)$/.exec(p.role))) {
    const [, bay, liner] = m;
    return `the ${appliances[Number(bay) - 1]!.kind}'s ${liner ? `${side(liner)} liner` : "back panel"} in bay ${bay}`;
  }
  if (p.role === "back.rail.top") return "the back top rail";
  if (p.role === "hutch.carrier") return "the hutch's carrier rail";
  return `"${p.name}"`;
}

/** The back gussets' centres, each the nearest to where it stands that is clear of everything, or nothing when they do not fit. */
function backCentres(c: Pick<Carcass, "parts" | "frame">, saved: readonly Override[], avoidSinks: boolean): number[] | undefined {
  const back = c.parts.filter((p): p is SheetPart => /^top\.gusset\.back\./.test(p.role)).sort((a, b) => worldBox(a)[0] - worldBox(b)[0]);
  if (!back.length) return undefined;
  const b0 = worldBox(back[0]!), from = (b0[0] + b0[1]) / 2, shape = gussetFootprint(back[0]!);
  const near = c.parts.filter((p) => !p.role.startsWith("top.gusset.back.") && (avoidSinks || !p.role.startsWith("sink."))).flatMap((p) => footprints(p, saved))
    .filter((f) => f.z[0] < shape.z[1] && f.z[1] > shape.z[0] && f.y[0] < shape.y[1] && f.y[1] > shape.y[0]);
  const centres = back.map((g) => { const b = worldBox(g); return (b[0] + b[1]) / 2; });
  return gussetCentres(c.frame, centres, (x) => {
    const there = shifted(shape, [{ move: [x - from, 0, 0] }]);
    return !near.some((f) => depthBetween(there, f) > LET_BY);
  });
}

/** The farthest a deeper bar is tried. */
const DEEPER_BY = 16; // CAD: the search's reach

/**
 * What to do about gussets that run into something: the back gussets' centres that work, else the depth that does (with
 * centres when both are needed). Each is built and judged before it is named; a refusal that then follows (a sink on a back
 * gusset) is said after it, so the whole of what works is named at once.
 */
function whatWorks(params: Record<string, unknown>, saved: readonly Override[], found: readonly Hit[]): string {
  const built = (p: Record<string, unknown>) => {
    try { const r = readBar(p); return make(r.caseParams, saved, floorParts(r.caseParams, r.appliances)); } catch (e) { if (e instanceof Refusal) return undefined; throw e; }
  };
  const after = (p: Record<string, unknown>) => {
    try { build(p, saved); return ""; } catch (e) { if (e instanceof Refusal) return ` Then: ${e.message}`; throw e; }
  };
  if (found.some((h) => h.g.role === "hutch.carrier" || h.x.role === "hutch.carrier")) {
    const { hutch: _h, ...without } = params;
    return `a hutch over an appliance on the room floor is not decided: leave "hutch" out, or ask Dave.${after(without)}`;
  }
  const { D, W } = params as { D: number; W: number };
  // What works k sixteenths deeper: the depth alone, else with the back gussets' centres.
  const at = (k: number) => {
    const d = k ? Math.floor(D * 16 + 1e-9 + k) / 16 : D; // CAD: sixteenths
    const deeper = { ...params, D: d }, as = built(deeper);
    if (!as) return undefined;
    const say = `make the bar at least ${fraction(d)}" deep`;
    if (k && !hits(as.parts, saved).length) return () => `${say}.${after(deeper)}`;
    // If the bowl cannot fit between the rows, try to clear it and the appliance
    // framing with one set of centres. Otherwise keep the usual sink-place search.
    const room = as.frame.backY - as.frame.faceY - 2 - 2 * OUTLINES.gusset.h;
    const tight = as.parts.some((p) => p.shape === "item" && p.role.startsWith("sink.") && p.bodies?.some(({ box }) => box[3] - box[2] > room)); // CAD: box's y ends
    const xs = (tight ? backCentres(as, saved, true) : undefined) ?? backCentres(as, saved, false);
    const moved = xs && { ...deeper, gusset_x: xs }, there = moved && built(moved);
    if (!there || hits(there.parts, saved).length) return undefined;
    const centres = `put the back gussets' centres ("gusset_x") at ${andList(xs!.map((x) => `${fraction(x)}"`))}.`;
    return () => `${k ? `${say} and ${centres}` : centres}${after(moved!)}`;
  };
  // Deeper is never worse, up to as deep as wide: out by doubling steps, then halve back to the least that works.
  const most = Math.max(0, Math.min(DEEPER_BY * 16, Math.floor((W - D) * 16 + 1e-9))); // CAD: sixteenths
  let low = 0, high = 0, works = at(0);
  for (let k = 16; !works && low < most; k *= 2) { // CAD: from an inch
    high = Math.min(k, most);
    works = at(high);
    if (!works) low = high;
  }
  if (!works) return "no depth or gusset place clears it: ask Dave.";
  while (high - low > 1) {
    const mid = (low + high) >> 1, there = at(mid);
    if (there) { high = mid; works = there; } else low = mid;
  }
  return works();
}

/** These conflicts have no approved joint or split run. Try the explicit alternative and report any further edits too.
 * Each retry removes a floor conflict, a backer or the top run. It never changes the requested build. */
function floorConflicts(params: Record<string, unknown>, caseParams: Record<string, unknown>, appliances: (Appliance | undefined)[], saved: readonly Override[]) {
  const n = appliances.length, all = appliances.every((a) => a?.onFloor);
  const enclosed = appliances.findIndex((a) => a?.enclosure);
  const shared = appliances.flatMap((a, i) => a?.onFloor && !a.enclosure && (appliances[i - 1]?.enclosure || appliances[i + 1]?.enclosure) ? [i] : []);
  if (!all && !shared.length && !(enclosed >= 0 && params.back === "closed") && !params.lights) return;
  const P = readCase(caseParams), f = frameOf(readCarcass(P.carcass));
  const offer = (why: string, changes: Record<string, unknown>) => {
    try { build({ ...params, ...changes }, saved); }
    catch (e) { if (e instanceof Refusal) throw new Refusal(`${why} Then: ${e.message}`); throw e; }
    throw new Refusal(why);
  };
  if (all || shared.length) {
    let W = f.W, H = f.H;
    const bays = (params.bays as Record<string, unknown>[]).map((b, i) => {
      if (!all && !shared.includes(i)) return b;
      const a = appliances[i]!;
      if (!a.enclosure) W += v("STILE_W") * (Number(i === 0) + Number(i === n - 1));
      H = Math.max(H, ceil16(f.H + a.h - barOpening(f, params)));
      return { ...b, appliance: { ...(b.appliance as object), on_floor: false, enclosure: false } };
    });
    const why = [
      ...(all ? ["Every bay on the room floor leaves no front rails to carry the top gussets or support the floor (R17, R32, R42)"] : []),
      ...(n === 2 && appliances.every((a) => a?.enclosure) ? ["The back bottom rail would end inside the shared back stile"] : []),
      ...shared.map((i) => `The enclosure divider would run into the bottom depth rail beside bay ${i + 1}`),
    ];
    const which = all ? "every bay" : `bay ${andList(shared.map((i) => String(i + 1)))}`;
    offer(`${why.join(". ")}. That frame is not decided. To use the bar floor, set "on_floor" and "enclosure" to false in ${which} and make the bar ${asSize(W)}" wide and ${asSize(H)}" tall.`, { W, H, bays });
  }
  if (enclosed >= 0 && P.back === "closed")
    offer(`The backer would cover the vented back panel in bay ${enclosed + 1}. A split backer is not decided. Keep the ${asSize(f.W)}" width and set "back" to "open".`, { back: "open" });
  const runs = P.lights?.runs;
  if (runs && (runs === "all" ? !P.drawer_row : runs.includes("top"))) {
    const keep = runs === "all" ? shelfHeights(P) : runs.filter((r): r is number => typeof r === "number");
    const at = appliances.findIndex((a) => a?.onFloor);
    const obstacle = enclosed >= 0 ? `enclosure liner in bay ${enclosed + 1}` : `top depth rail beside bay ${at + 1}`;
    const edit = keep.length ? `set the lights' "runs" to [${keep.join(", ")}]` : 'leave "lights" out';
    offer(`The LED strip under the top would cross the ${obstacle}. A split run is not decided (R63). Keep the ${asSize(f.W)}" width and ${edit}.`,
      { lights: keep.length ? { ...(params.lights as object), runs: keep } : undefined });
  }
}

export function build(params: Record<string, unknown>, saved: readonly Override[] = []): Build {
  const { caseParams, appliances } = readBar(params);
  if (appliances.some((a) => a?.onFloor)) floorConflicts(params, caseParams, appliances, saved);
  const own = appliances.some((a) => a?.onFloor) ? floorParts(caseParams, appliances, (parts) => {
    const found = hits(parts, saved);
    if (!found.length) return undefined;
    return () => {
      const first = found.filter((h, i) => found.findIndex((o) => o.g === h.g) === i);
      const why = first.map((h) => `${called(h.g, appliances)} would run ${h.past ? "past" : "into"} ${called(h.x, appliances)}`);
      return `${why.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(". ")}: ${whatWorks(params, saved, found)}`;
    };
  }) : undefined;
  const c = draft(caseParams, saved, own);
  const choices: string[] = [];
  if (params.top_flush_ends === true) choices.push(`the top flush with the legs at the ends (R31 puts it ${asSize(v("TOP_OVERHANG"))}" past them)`);
  if (params.no_toe === true) choices.push(`every bottom rail on the floor, no toe (R32 sets them ${asSize(v("TOE"))}" up)`);
  if (appliances.some((a) => a?.onFloor)) {
    choices.push(`the ${appliances.filter((a) => a?.onFloor).map((a) => a!.kind).join(" and ")} on the room floor, with no front rails or floor in ${appliances.filter((a) => a?.onFloor).length === 1 ? "its bay" : "their bays"} (bars.md builds them on a 16 ga floor)`);
    for (const a of appliances) if (a?.enclosure) choices.push(`the ${a.kind} in its enclosure (Client B base v8 r2, Dave 2026-12-10): 16 ga HRPO liners, a 1x1x1/8 angle surround, a 1/8 x 1/2 header and a vented 16 ga HRPO back`);
  }
  if (choices.length) c.lines.push(`The client's choices, each leaving a house rule (Dave, 2026-12-10: settings, off unless a job asks): ${choices.join("; ")}.`);
  if (!appliances.some(Boolean)) return withNotes({ parts: c.parts }, c.lines);
  // The case calls an appliance's bay open: here it is called by what it holds.
  const lead = /^(Bays left to right: )([^;]*)/;
  const named = (n: string) => n.replace(lead, (_, start: string, list: string) => start + list.split(", ").map((w, i) => (appliances[i] ? w.replace("open", appliances[i]!.kind) : w)).join(", "));
  const notes: Note[] = c.lines.map((n) => (typeof n === "string" ? n : () => named(n()))), P = readCase(caseParams);
  appliances.forEach((a, i) => {
    if (!a) return;
    const what = a.given ? `${a.kind}${a.model ? ` ${a.model}` : ""} (${dimensionSize(a.w)} W x ${dimensionSize(a.h)} H)` : a.kind;
    const hold = () => {
      const { w, h } = held(P, c.parts, a, i), inside = a.enclosure ? " inside the surround" : "";
      return `${told([w], (s) => `HOLD ${s} in OPENING${inside}`, `HOLD the OPENING${inside} ${DRAWN}`)}, ${told([h], (s) => `${s}" clear from the floor to the ${a.enclosure ? "header (on the room floor, in its enclosure)" : a.onFloor ? "top's underside (on the room floor)" : "top rail"}`, `its clear height ${DRAWN}`)}`;
    };
    notes.push(() => `Bay ${i + 1}, ${what}: ${hold()}`
      + `${a.given ? "" : ` (the hold: ${dimensionSize(a.w)} W x ${dimensionSize(a.h)} H, bars.md)`}.`);
  });
  if (appliances.some((a) => a && !a.enclosure)) notes.push("No header, false front or filler above an appliance: the gap above it stays open and vents (bars.md). Check the appliance's front vent clears the bottom rail.");
  if (appliances.some((a) => a?.enclosure)) notes.push(`An enclosed appliance vents through the ${4 * v("VENT_ROWS")} slots of its back panel: check its maker's clearances against the enclosure.`); // CAD: two slots a row, at the top and the bottom
  return withNotes({ parts: c.parts }, notes);
}

/**
 * The opening a bay holds for its appliance, between the parts as they stand: its width, and its clear height, under all that
 * comes over the bay and above all that comes under it, on the case's floor the back rails too.
 */
function held(P: CaseParams, parts: readonly Part[], a: Appliance, i: number): { w: number; h: number } {
  const { x0, x1, size } = bayOpenings(P, parts, true)[i]!, floor = floorOf(parts), rail = a.onFloor ? "face\\.rail" : "(face|back)\\.rail";
  const across = (roles: string) => boxesOf(parts, new RegExp(`^(${roles})(\\.|$)`)).filter((b) => b[0] < x1 - EPS && b[1] > x0 + EPS);
  const over = across(`${rail}\\.top|top\\.slab|appliance\\.${i + 1}\\.header`), below = [[-Infinity, Infinity, -Infinity, Infinity, floor, floor] as Box, ...across(`${rail}\\.bottom|floor`)];
  return { w: size, h: roomBetween(below, over, 2, boxesOf(parts, /^frame\.leg\.[FB][LR]$/)) };
}

/** The approval set's notes: the case's, with each appliance bay named and its hold given, and the make and model asked (bars.md "Ask per job"). */
export function customer(params: Record<string, unknown>, parts: readonly Part[] = build(params).parts): CustomerNotes {
  const { caseParams, appliances } = readBar(params);
  const base = caseCustomer(caseParams, parts, appliances.map((a) => a?.kind));
  const full = appliances.map((a, i) => ({ a, i })).filter((x): x is { a: Appliance; i: number } => !!x.a), P = readCase(caseParams);
  if (!full.length) return base;
  const inch = (x: number) => `${fraction(x)}"`;
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  // The opening held. Its height is told where the house holds it, or where it is lower than the appliance.
  const opening = (a: Appliance, i: number, after = "") => {
    const room = held(P, parts, a, i), w = said([room.w]), h = said([Math.min(a.h, room.h)]);
    return [w, h].includes(DRAWN) ? `an opening${after} ${DRAWN}` : an(`${w} W${a.given && room.h > a.h - EPS ? "" : ` x ${h} H`} opening${after}`);
  };
  const hold = (a: Appliance, i: number) => `${opening(a, i)}${a.given ? ` for your ${a.model ?? a.kind} (${inch(a.w)} W x ${inch(a.h)} H)` : ""}`;
  const same = full.every(({ a, i }) => !a.given && hold(a, i) === hold(full[0]!.a, full[0]!.i));
  const spec = [...base.spec];
  const line = same
    ? `${full.map(({ a }) => `${a.kind} bay`).join(full.length === 2 ? " and " : ", ").replace(/^./, (s) => s.toUpperCase())}, ${full.length === 1 ? "holding" : "each holding"} ${hold(full[0]!.a, full[0]!.i)} for your under-counter ${full.length === 1 ? full[0]!.a.kind : "appliance"}; nothing above it, so it vents.`
    : full.map(({ a, i }) => `${cap(a.kind)} bay holding ${hold(a, i)}; nothing above it, so it vents.`).join(" ");
  const unit = caseParams.wall_unit || caseParams.hutch ? 1 : 0; // its line stands between the size and the top
  spec.splice(2 + unit, 0, line);
  const confirm = [...base.confirm];
  const asks = full.map(({ a, i }) => a.given
    ? `Your ${a.kind}: ${a.model ?? "the size given"} (${inch(a.w)} W x ${inch(a.h)} H; ${opening(a, i, " held")}).`
    : `Your ${a.kind}'s make and model (${opening(a, i, " held")}).`);
  confirm.splice(Math.max(confirm.length - 1, 0), 0, ...asks);
  return { spec, confirm };
}

/**
 * An appliance on the room floor (the client's choice, Client C v8): its bay loses the face frame's
 * rails and its floor; an end bay loses its end stile; each stile beside it runs from the floor to the
 * top's underside and is tied to the back frame by a 2x1 depth rail top and bottom; and the top's front
 * over it is held by a gusset on each rail beside the bay, ON_FLOOR_GUSSET_Y back (her v7 note). The
 * front top rail's gussets are spaced again on what is left of it (R17).
 */
function onTheFloor(parts: Part[], f: Frame, bays: Record<string, unknown>[], appliances: (Appliance | undefined)[]): void {
  const SW = v("STILE_W"), n = bays.length, G = OUTLINES.gusset;
  const on = (i: number) => !!appliances[i]?.onFloor;
  // Each bay's opening as the case builder laid it out: end stile, bay, stile, bay, ..., end stile.
  const open: [number, number][] = [];
  let x = f.ix0 + SW;
  for (const b of bays) { open.push([x, x + (b.w as number)]); x += (b.w as number) + SW; }
  const drop = (pred: (p: Part) => boolean) => { for (let k = parts.length - 1; k >= 0; k--) if (pred(parts[k]!)) parts.splice(k, 1); };
  const byRole = (r: string) => parts.find((p) => p.role === r);
  const ids = new Set(parts.map((p) => p.id));
  let next = parts.length;
  const id = () => { while (ids.has(`p${++next}`)); ids.add(`p${next}`); return `p${next}`; };
  const linear = (proto: LinearPart, role: string, name: string, b: Box, along: "x" | "y" | "z", yDir: Vec3, where: string) => {
    const len = along === "x" ? b[1] - b[0] : along === "y" ? b[3] - b[2] : b[5] - b[4];
    parts.push({ ...proto, id: id(), role, name, where, length: len, place: boxFrame(b, AX[along], yDir), features: [] });
  };
  const topRail = byRole("face.rail.top") as LinearPart, botRail = byRole("face.rail.bottom") as LinearPart;
  const gusset = byRole("top.gusset.front.1") as SheetPart;
  const gz = worldBox(gusset);
  // The floor, the end stile and the front rails of every bay on the floor.
  for (let i = 0; i < n; i++) {
    if (!on(i)) continue;
    const [a, b] = open[i]!;
    drop((p) => /^floor\.\d+$/.test(p.role) && p.shape !== "item" && worldBox(p)[0] < b - 1e-6 && worldBox(p)[1] > a + 1e-6);
    if (i === 0 && !appliances[i]!.enclosure) drop((p) => p.role === "face.stile.L");
    if (i === n - 1 && !appliances[i]!.enclosure) drop((p) => p.role === "face.stile.R");
  }
  drop((p) => p.role === "face.rail.top" || p.role === "face.rail.bottom" || p.role.startsWith("top.gusset.front."));
  // A floor beside a bay on the room floor has nothing beyond its divider: 1/4 off it, as off a side (R42).
  const play = v("FLOOR_END_PLAY");
  for (const fl of parts.filter((p): p is SheetPart => p.shape === "sheet" && /^floor\.\d+$/.test(p.role))) {
    const b = worldBox(fl), i = open.findIndex(([a, e]) => (b[0] + b[1]) / 2 > a && (b[0] + b[1]) / 2 < e);
    if (i < 0) continue;
    const face = (k: number, side: 0 | 1) => { const d = parts.find((p) => /^divider\./.test(p.role) && p.shape !== "item" && Math.abs((worldBox(p)[0] + worldBox(p)[1]) / 2 - k) < 1e-6); return d && d.shape !== "item" ? worldBox(d)[side] : undefined; };
    const x0 = i > 0 && on(i - 1) ? (face(open[i]![0] - SW / 2, 1) ?? b[0]) + play : b[0];
    const x1 = i < n - 1 && on(i + 1) ? (face(open[i]![1] + SW / 2, 0) ?? b[1]) - play : b[1];
    if (x0 === b[0] && x1 === b[1]) continue;
    fl.w = x1 - x0;
    fl.name = fl.name.replace(/ [\d.]+x([\d.]+)$/, (_m, d: string) => ` ${decimal(fl.w)}x${d}`);
    fl.where = `${fl.where}; ${asSize(v("FLOOR_END_PLAY"))} off the divider beside an appliance on the room floor (R42)`;
    fl.place = { ...fl.place, o: [x0, fl.place.o[1], fl.place.o[2]] };
  }
  // The front rails over each run of bays that are not on the floor, stile to stile (or leg to stile), and their gussets (R17).
  let g = 0;
  for (let i = 0; i < n; ) {
    if (on(i)) { i++; continue; }
    let j = i;
    while (j + 1 < n && !on(j + 1)) j++;
    const x0 = i === 0 ? f.ix0 : open[i]![0], x1 = j === n - 1 ? f.ix1 : open[j]![1], len = x1 - x0, k = i === 0 && j === n - 1 ? "" : `.${i + 1}`;
    linear(topRail, `face.rail.top${k}`, `1x1 Front Top Rail ${decimal(len)}`, [x0, x1, f.faceY, f.faceY + 1, f.zt, f.fh], "x", AX.y, "Top rail, front, over the bays not on the floor");
    linear(botRail, `face.rail.bottom${k}`, `2x1 Front Bottom Rail ${decimal(len)}`, [x0, x1, f.faceY, f.faceY + 1, f.toe, f.zb], "x", AX.z, "Bottom rail, front, under the bays not on the floor");
    const m = gussetsPerRail(len), pitch = len / m;
    if (pitch < G.w - LET_BY) {
      const over = Array.from({ length: j - i + 1 }, (_, q) => String(i + q + 1));
      const [s, verb] = over.length > 1 ? ["s", "make one of them"] : ["", "make it"];
      throw new Refusal(`The front rail over bay${s} ${andList(over)} is ${fraction(len)}" long, too short for its ${m} top gussets side by side (R17): ${verb} at least ${fraction(ceil16(m * G.w - len))}" wider, and the bar with it.`);
    }
    for (let q = 0; q < m; q++) {
      const cx = x0 + pitch * (q + 0.5), dx = cx - (gz[0] + gz[1]) / 2;
      const o = gusset.place.o;
      parts.push({ ...gusset, id: id(), role: `top.gusset.front.${++g}`, name: "11ga Top Gusset 3.72x1 Front", place: { ...gusset.place, o: [o[0] + dx, o[1], o[2]] } });
    }
    i = j + 1;
  }
  // The stiles beside a bay on the floor run floor to top; a depth rail top and bottom ties each to the back frame.
  const y0 = f.faceY + 1, y1 = f.backY - 1;
  for (let s = 0; s < n - 1; s++) {
    if (!on(s) && !on(s + 1)) continue;
    const st = byRole(`face.stile.${s + 2}`) as LinearPart, sx = open[s]![1];
    drop((p) => p === st);
    linear(st, `face.stile.${s + 2}`, `2x1 Stile ${s + 2} ${decimal(f.fh)}`, [sx, sx + SW, f.faceY, f.faceY + 1, 0, f.fh], "z", AX.x, "Stile beside an appliance on the room floor, floor to the top's underside");
    // An enclosure has no depth rails (Client B's fridge bay): its divider and liner close the bay.
    if (![s, s + 1].some((k) => on(k) && !appliances[k]!.enclosure)) continue;
    linear(st, `depth.rail.${s + 2}.top`, `2x1 Top Depth Rail ${s + 2} ${decimal(y1 - y0)}`, [sx, sx + SW, y0, y1, f.zt, f.fh], "y", AX.x, "Depth rail, top, stile to the back frame beside an appliance on the room floor");
    linear(st, `depth.rail.${s + 2}.bottom`, `2x1 Bottom Depth Rail ${s + 2} ${decimal(y1 - y0)}`, [sx, sx + SW, y0, y1, f.toe, f.toe + 1], "y", AX.x, "Depth rail, bottom, stile to the back frame beside an appliance on the room floor");
  }
  // A gusset on each rail beside a bay on the floor, on the bay's side, ON_FLOOR_GUSSET_Y back from the top's front edge.
  const y = v("ON_FLOOR_GUSSET_Y");
  for (let i = 0; i < n; i++) {
    if (!on(i)) continue;
    const [a, b] = open[i]!;
    const left = i === 0 ? { x: f.fx0 + 2, label: "Side L", role: "top.gusset.side.L" } : { x: a, label: `Depth Rail ${i + 1}`, role: `top.gusset.depth.${i + 1}.R` };
    const right = i === n - 1 ? { x: f.fx1 - 2, label: "Side R", role: "top.gusset.side.R" } : { x: b, label: `Depth Rail ${i + 2}`, role: `top.gusset.depth.${i + 2}.L` };
    for (const [m, isLeft] of [[left, true], [right, false]] as const) {
      // An enclosure has no depth rail to carry a gusset on its inner side.
      if (appliances[i]!.enclosure && m.role.startsWith("top.gusset.depth.")) continue;
      const box: Box = isLeft ? [m.x, m.x + G.h, y - G.w / 2, y + G.w / 2, gz[4], gz[5]] : [m.x - G.h, m.x, y - G.w / 2, y + G.w / 2, gz[4], gz[5]];
      parts.push({ ...gusset, id: id(), role: m.role, name: `11ga Top Gusset 3.72x1 ${m.label}`,
        where: "Top gusset on the rail beside an appliance on the room floor, holding the top's front where there is no front rail (Client C v7 note)",
        place: isLeft ? boxFrame(box, neg(AX.y), neg(AX.x)) : boxFrame(box, AX.y, AX.x) });
    }
  }
}
