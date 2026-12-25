import { bendNote, bendRow, type BendTable } from "./bend.ts";
import { EPS } from "./drawn-common.ts";
import { profile, thinText, tooThin } from "./cut.ts";
import type { DrawnHole, DrawnNotch, DrawnSlot } from "./drawn.ts";
import { MIN_WEB } from "./web.ts";
import { flatPattern, type CutSheet, type SheetCutout } from "./flat.ts";
import type { Part } from "./part.ts";
import { Refusal } from "./refusal.ts";
import { activeRules } from "./rules/active.ts";
import type { RuleSet } from "./rules/load.ts";
import { growth, sheetGeom, type Edge, type Flange } from "./sheet.ts";
import { STOCK } from "./stock.ts";
import { decimal } from "./units.ts";

interface FaceCuts { holes?: DrawnHole[]; slots?: DrawnSlot[] }

function cutouts(face: FaceCuts, edge?: Edge) {
  const cuts: { label: string; cut: SheetCutout }[] = [];
  face.holes?.forEach(({ x, y, d }, i) => cuts.push({ label: `hole ${i + 1}`, cut: { x, y, w: d, h: d, r: d / 2, hole: true, edge } }));
  face.slots?.forEach((slot, i) => cuts.push({ label: `slot ${i + 1}`, cut: { ...slot, edge } }));
  return cuts;
}

/** At the printed distance the cut must still leave the laser web beyond the bend tangent. */
const least = (n: number) => Math.ceil((n - EPS) * 1e4) / 1e4; // CAD: four decimal places

function clearBends(who: string, g: CutSheet, label: string, x: number, y: number, w: number, h: number) {
  for (const f of g.flanges) {
    const e = f.flange.edge, side = e === "left" || e === "right";
    const along = e === "bottom" ? x : e === "right" ? y : e === "top" ? g.plate.w - x : g.plate.h - y;
    const reach = (side ? h : w) / 2;
    if ((f.flange.from && along + reach < f.a - g.row.t) || (f.flange.to && along - reach > f.b + g.row.t)) continue;
    const distance = e === "bottom" ? y : e === "right" ? g.plate.w - x : e === "top" ? g.plate.h - y : x;
    const min = f.setback + MIN_WEB + (side ? w : h) / 2;
    if (distance < min - EPS) throw new Refusal(`${who}: ${label} reaches the ${e} bend. Keep its centre at least ${least(min)} in from the ${e} edge.`);
  }
}

/** Build all active flanges together. Saved-step replay must supply the built part for an earlier active drawn plate. `later` lips, further down its list, count for the size of the flat and nothing else. */
export function flangePart(base: Part, flanges: readonly (Flange & FaceCuts)[], table: BendTable, rules: RuleSet = activeRules(), later: readonly Flange[] = [], notches: DrawnNotch[] = []) {
  const who = `"${base.name}"`;
  const stock = STOCK.get(base.stock);
  if (base.shape !== "sheet" || base.process !== "laser" || stock?.kind !== "sheet" || stock.handCut || stock.lbPerSqFt !== undefined || base.diamonds) {
    throw new Refusal(`${who}: flanges need a plate made of solid laser-cut steel.`);
  }
  if (base.r !== 0 || (base.outline && !notches.length) || base.formed || base.notches.length) {
    throw new Refusal(`${who}: flanges need a plain rectangular plate with square corners and no sketch outline or preformed shape.`);
  }
  if (base.sheetMetal) throw new Refusal(`${who}: build all flanges together on the unflanged base.`);
  if (flanges.length === 0) throw new Refusal(`${who}: give the plate at least one flange.`);

  const row = bendRow(table, "steel", stock.t);
  const sheetW = rules.num("LASER_SHEET_W"), sheetL = rules.num("LASER_SHEET_L");
  const fits = (w: number, h: number) => w <= sheetW + EPS && h <= sheetL + EPS;
  const [laterW, laterH] = growth(row, later.filter((l) => !flanges.some((f) => f.edge === l.edge)));
  const plateCuts = cutouts(base), lips = flanges.flatMap(f => cutouts(f, f.edge));
  for (const { label, cut } of lips) {
    const f = flanges.find(f => f.edge === cut.edge)!;
    const min = cut.y + cut.h / 2 + MIN_WEB;
    if (f.height < min - EPS) throw new Refusal(`${who}: ${cut.edge} flange ${label} needs a height of at least ${least(min)} in.`);
  }
  const geom: CutSheet = sheetGeom(row, { w: base.w, h: base.h }, flanges.map(({ holes, slots, ...flange }) => flange), (w, h) => {
    const across = w + laterW, up = h + laterH;
    return fits(across, up) || fits(up, across) ? undefined
      : `${who}: the developed flat at ${decimal(across)} x ${decimal(up)} will not fit the largest sheet the laser takes, ${sheetW} x ${sheetL} either way round.`;
  });
  for (const { label, cut: c } of plateCuts) clearBends(who, geom, label, c.x, c.y, c.w, c.h);
  for (const { label, cut: c } of lips) {
    const f = geom.flanges.find(f => f.flange.edge === c.edge)!;
    const min = f.setback + MIN_WEB + c.h / 2;
    if (c.y < min - EPS) throw new Refusal(`${who}: ${c.edge} flange ${label} reaches the bend. Keep its centre at least ${least(min)} in up the outside leg.`);
    if (c.x - c.w / 2 < f.a + MIN_WEB - EPS || c.x + c.w / 2 > f.b - MIN_WEB + EPS) {
      throw new Refusal(`${who}: ${c.edge} flange ${label} runs into an end or relief. Move it along the lip or lengthen the run.`);
    }
  }
  notches.forEach((n, i) => {
    if (flanges.some(f => f.edge === n.edge)) throw new Refusal(`${who}: notch ${i + 1} is on the ${n.edge} bend. Put it on a free edge.`);
    const x = n.edge === "left" ? n.depth / 2 : n.edge === "right" ? base.w - n.depth / 2 : n.at;
    const y = n.edge === "bottom" ? n.depth / 2 : n.edge === "top" ? base.h - n.depth / 2 : n.at;
    const side = n.edge === "left" || n.edge === "right";
    clearBends(who, geom, `notch ${i + 1}`, x, y, side ? n.depth : n.w, side ? n.w : n.depth);
  });
  if (notches.length) geom.notches = notches;
  if (plateCuts.length || lips.length) geom.cuts = [...plateCuts, ...lips].map(c => c.cut);
  const flat = flatPattern(geom, base.id);
  if (geom.cuts || geom.notches) {
    const web = tooThin(profile({ w: flat.w, h: flat.h, r: 0, holes: [], notches: [], outline: flat.outline }));
    if (web) throw new Refusal(thinText(base.name, web, ""));
  }
  return { ...base, sheetMetal: { flat, geom, bendNote: bendNote(table) } };
}
