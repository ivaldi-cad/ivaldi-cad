import { bendNote, bendRow, type BendTable } from "./bend.ts";
import { EPS } from "./drawn-common.ts";
import { flatPattern } from "./flat.ts";
import type { Part } from "./part.ts";
import { Refusal } from "./refusal.ts";
import { activeRules } from "./rules/active.ts";
import type { RuleSet } from "./rules/load.ts";
import { growth, sheetGeom, type Flange } from "./sheet.ts";
import { STOCK } from "./stock.ts";
import { decimal } from "./units.ts";

/** Build all active flanges together. Saved-step replay must supply the built part for an earlier active drawn plate. `later` lips, further down its list, count for the size of the flat and nothing else. */
export function flangePart(base: Part, flanges: readonly Flange[], table: BendTable, rules: RuleSet = activeRules(), later: readonly Flange[] = []) {
  const who = `"${base.name}"`;
  const stock = STOCK.get(base.stock);
  if (base.shape !== "sheet" || base.process !== "laser" || stock?.kind !== "sheet" || stock.handCut || stock.lbPerSqFt !== undefined || base.diamonds) {
    throw new Refusal(`${who}: flanges need a plate made of solid laser-cut steel.`);
  }
  if (base.r !== 0 || base.outline || base.formed) {
    throw new Refusal(`${who}: flanges need a plain rectangular plate with square corners and no sketch outline or preformed shape.`);
  }
  if (base.holes.length || base.slots?.length || base.notches.length) {
    throw new Refusal(`${who}: flanges on plates with holes, slots or notches are not supported.`);
  }
  if (base.sheetMetal) throw new Refusal(`${who}: build all flanges together on the unflanged base.`);
  if (flanges.length === 0) throw new Refusal(`${who}: give the plate at least one flange.`);

  const row = bendRow(table, "steel", stock.t);
  const sheetW = rules.num("LASER_SHEET_W"), sheetL = rules.num("LASER_SHEET_L");
  const fits = (w: number, h: number) => w <= sheetW + EPS && h <= sheetL + EPS;
  const [laterW, laterH] = growth(row, later.filter((l) => !flanges.some((f) => f.edge === l.edge)));
  const geom = sheetGeom(row, { w: base.w, h: base.h }, flanges.map((flange) => ({ ...flange })), (w, h) => {
    const across = w + laterW, up = h + laterH;
    return fits(across, up) || fits(up, across) ? undefined
      : `${who}: the developed flat at ${decimal(across)} x ${decimal(up)} will not fit the largest sheet the laser takes, ${sheetW} x ${sheetL} either way round.`;
  });
  const flat = flatPattern(geom, base.id);
  return { ...base, sheetMetal: { flat, geom, bendNote: bendNote(table) } };
}
