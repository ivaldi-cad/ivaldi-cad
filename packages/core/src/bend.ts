// Bend defaults for sheet metal (WORKLIST F1). The shop has no bend table and forms at an outside shop (Dave, 14-15 Dec 2026), so the
// engine starts from published K factors (bends.json, dated and sourced) and the shop
// replaces a row from a test bend (calibrateFromTestBend). Lengths in inches, angles in degrees
// from flat (90 is square). Sizes are outside sizes. Pure: safe in a browser.
import { Refusal } from "./refusal.ts";

export interface BendRow { readonly material: string; readonly t: number; readonly inside_r: number; readonly k: number; readonly source?: string }
export interface BendTable { readonly format: "ivaldi-bends@1"; readonly date: string; readonly name: string; readonly status: string; readonly source: string; readonly rows: readonly BendRow[] }

const FORMAT = "ivaldi-bends@1";
const KEYS = ["material", "t", "inside_r", "k", "source"];
const TOP = ["format", "date", "name", "status", "source", "rows"];
// Compare code points so minification cannot embed the forbidden character in the browser bundle.
const EM_CODE = 0x2014;
const pos = (n: unknown) => typeof n === "number" && Number.isFinite(n) && n > 0 && n <= 2; // CAD: sanity bound, a sheet is never over 2 in thick

const checkK = (k: number, who: string): number => {
  // K runs 0 to 0.5: the neutral line lies inside the material.
  if (!(k >= 0 && k <= 0.5)) throw new Refusal(`${who}: K factor ${k} is outside 0 to 0.5, so the row is wrong.`); // CAD: the neutral line lies inside the material
  return k;
};
const checkRow = (r: unknown, i: number): BendRow => {
  const who = `Bend row ${i + 1}`;
  if (typeof r !== "object" || r === null || Array.isArray(r)) throw new Refusal(`${who} is not an object.`);
  for (const key of Object.keys(r)) if (!KEYS.includes(key)) throw new Refusal(`${who} has "${key}", which a bend row does not have.`);
  const x = r as Record<string, unknown>;
  if (typeof x.material !== "string" || !x.material) throw new Refusal(`${who} needs a material.`);
  if (!pos(x.t)) throw new Refusal(`${who} (${x.material}) needs a thickness in inches above 0 and up to 2.`);
  if (!pos(x.inside_r)) throw new Refusal(`${who} (${x.material} ${x.t}) needs an inside radius in inches above 0 and up to 2.`);
  if (typeof x.k !== "number") throw new Refusal(`${who} (${x.material} ${x.t}) needs a K factor.`);
  checkK(x.k, `${who} (${x.material} ${x.t})`);
  return Object.freeze({ ...x }) as unknown as BendRow;
};

/** Reads a bend table (data, never code) and refuses a bad row by number and material. */
export function loadBendTable(raw: unknown): BendTable {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) throw new Refusal("The bend table is not an object.");
  const o = raw as Record<string, unknown>;
  for (const key of Object.keys(o)) if (!TOP.includes(key)) throw new Refusal(`The bend table has "${key}", which it does not have.`);
  if (o.format !== FORMAT) throw new Refusal(`The bend table's format must be "${FORMAT}".`);
  if ([...JSON.stringify(o)].some((ch) => ch.codePointAt(0) === EM_CODE)) throw new Refusal("The bend table holds a long dash; write a plain hyphen or a comma.");
  for (const key of ["date", "name", "status", "source"]) if (typeof o[key] !== "string" || !o[key]) throw new Refusal(`The bend table needs a "${key}" so every number says where it came from and when.`);
  if (!Array.isArray(o.rows) || !o.rows.length) throw new Refusal("The bend table has no rows.");
  const rows = o.rows.map(checkRow);
  const seen = new Set<string>();
  for (const r of rows) {
    const id = `${r.material} ${r.t}`;
    if (seen.has(id)) throw new Refusal(`The bend table has ${id} twice.`);
    seen.add(id);
  }
  return Object.freeze({ ...(o as unknown as BendTable), rows: Object.freeze(rows) });
}

/** Two thicknesses closer than this, in inches, are one sheet. */
export const SHEET_APART = 0.001; // CAD: a thousandth of an inch
/** Are these two thicknesses one sheet? Exactly SHEET_APART is two: the hair keeps 0.051 less 0.05, which a computer makes a little under 0.001, from counting as closer. */
export const sameSheet = (a: number, b: number): boolean => Math.abs(a - b) < SHEET_APART - 1e-9; // CAD: far under the fourth decimal

/** The row for a material and thickness (within a thousandth of an inch), or none. Where two rows fit, neither is picked. */
export function fittingRow<T extends BendRow>(rows: readonly T[], material: string, t: number): T | undefined {
  const fit = rows.filter((r) => r.material === material && sameSheet(r.t, t));
  if (fit.length > 1) throw new Refusal(`The bend table has two rows that fit ${material} ${t} in thick, ${fit.map((r) => r.t).join(" and ")}, so its flat size would be a guess. Take out one of them.`);
  return fit[0];
}

/** The row for a material and thickness, or a refusal naming both. */
export function bendRow(table: BendTable, material: string, t: number): BendRow {
  const row = fittingRow(table.rows, material, t);
  if (!row) throw new Refusal(`The bend table has no row for ${material} ${t} in thick, so its flat size would be a guess. Add the row, or make a test bend.`);
  return row;
}

const rad = (deg: number) => (deg * Math.PI) / 180;
const angleOk = (deg: number) => { if (!(deg > 0 && deg < 180)) throw new Refusal(`A bend angle must be above 0 and under 180 degrees, not ${deg}.`); return deg; };

/** Length of the neutral line through the bend. */
export const bendAllowance = (row: BendRow, deg: number): number => rad(angleOk(deg)) * (row.inside_r + row.k * row.t);
/** From the outside face of one leg to the bend's tangent, measured to the virtual sharp. */
export const outsideSetback = (row: BendRow, deg: number): number => (row.inside_r + row.t) * Math.tan(rad(angleOk(deg)) / 2);
/** What two outside legs overshoot the flat by: flat = legA + legB - deduction. */
export const bendDeduction = (row: BendRow, deg: number): number => 2 * outsideSetback(row, deg) - bendAllowance(row, deg);

/** The K a 90 degree bend deduction comes from: BD = 2 x setback less allowance, solved for K. */
export const deductionK = (insideR: number, t: number, deduction90: number): number => {
  const ossb = (insideR + t) * Math.tan(Math.PI / 4); // CAD: a 90 degree bend, half angle 45
  return (((2 * ossb - deduction90) / (Math.PI / 2)) - insideR) / t;
};

export interface TestBend { readonly flat: number; readonly legA: number; readonly legB: number; readonly angle?: number; readonly insideR?: number }

/**
 * A row worked back from one test bend: cut a strip `flat` long, bend it, measure both outside
 * legs. K comes from the overshoot; a measured inside radius replaces the row's. The row says it
 * came from a test bend, so it outranks the published default.
 */
export function calibrateFromTestBend(row: BendRow, bend: TestBend, today: string): BendRow {
  const angle = angleOk(bend.angle ?? 90);
  const r = bend.insideR ?? row.inside_r;
  if (![bend.flat, bend.legA, bend.legB, r].every((n) => Number.isFinite(n) && n > 0)) throw new Refusal("A test bend needs the flat length, both outside legs and the inside radius, all above 0.");
  const ossb = (r + row.t) * Math.tan(rad(angle) / 2);
  const ba = 2 * ossb - (bend.legA + bend.legB - bend.flat);
  const k = checkK((ba / rad(angle) - r) / row.t, `Test bend on ${row.material} ${row.t}`);
  return Object.freeze({ material: row.material, t: row.t, inside_r: r, k, source: `test bend, ${today}` });
}

/** The line every flat pattern, DXF and test card carries until a bend is calibrated: where its numbers came from and that they are not the shop's. */
export const bendNote = (t: Pick<BendTable, "name" | "date" | "status">, calibrated = false): string =>
  calibrated ? `Bend table "${t.name}", ${t.date}: calibrated from a test bend.` : `Bend table "${t.name}", ${t.date}: ${t.status}, published numbers, not calibrated. Check the first part against a test bend.`;

export interface ChartRow { readonly material: string; readonly t: number; readonly inside_r: number; /** K factor, or the 90 degree bend deduction: a forming shop's chart gives one or the other. */ readonly k?: number; readonly deduction90?: number }

/**
 * A bend table from a forming shop's chart: each row gives the inside radius and either K or the 90 degree bend deduction (K is
 * worked back from the deduction). Every row is checked as any bend row is, and the table says whose chart it is and from when.
 */
export function bendTableFromChart(meta: { name: string; date: string; source: string }, rows: readonly ChartRow[]): BendTable {
  return loadBendTable({
    format: FORMAT, ...meta, status: "forming shop chart",
    rows: rows.map((r, i) => {
      if ((r.k === undefined) === (r.deduction90 === undefined)) throw new Refusal(`Chart row ${i + 1} (${r.material} ${r.t}) needs a K factor or a bend deduction, not both and not neither.`);
      if (r.k !== undefined) return { material: r.material, t: r.t, inside_r: r.inside_r, k: r.k };
      return { material: r.material, t: r.t, inside_r: r.inside_r, k: deductionK(r.inside_r, r.t, r.deduction90!) };
    }),
  });
}
