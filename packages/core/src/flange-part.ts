import { bendNote, bendRow, fittingRow, type BendRow, type BendTable } from "./bend.ts";
import { EPS } from "./drawn-common.ts";
import { profile, thinText, tooThin } from "./cut.ts";
import type { DrawnHole, DrawnNotch, DrawnSlot } from "./drawn.ts";
import { MIN_WEB, type Web } from "./web.ts";
import { flatPattern, type CutSheet, type SheetCutout } from "./flat.ts";
import type { Part } from "./part.ts";
import { Refusal } from "./refusal.ts";
import { activeRules, bendsAsPublished } from "./rules/active.ts";
import { askForBend, bendName, bendWords } from "./rules/bends.ts";
import { Waiting, type RuleSet } from "./rules/load.ts";
import { growth, sheetGeom, type Edge, type Flange } from "./sheet.ts";
import { STOCK } from "./stock.ts";
import { decimal } from "./units.ts";

interface FaceCuts { name?: string; holes?: DrawnHole[]; slots?: DrawnSlot[] }

function cutouts(face: FaceCuts, edge?: Edge) {
  const cuts: { label: string; cut: SheetCutout }[] = [];
  face.holes?.forEach(({ x, y, d }, i) => cuts.push({ label: `hole ${i + 1}`, cut: { x, y, w: d, h: d, r: d / 2, hole: true, edge } }));
  face.slots?.forEach((slot, i) => cuts.push({ label: `slot ${i + 1}`, cut: { ...slot, edge } }));
  return cuts;
}

/** At the printed distance the cut must still leave the laser web beyond the bend tangent. */
const least = (n: number) => Math.ceil((n - EPS) * 1e4) / 1e4; // CAD: four decimal places

function clearBends(who: string, g: CutSheet, label: string, x: number, y: number, w: number, h: number, radius = 0) {
  for (const f of g.flanges) {
    const e = f.flange.edge, side = e === "left" || e === "right";
    const along = e === "bottom" ? x : e === "right" ? y : e === "top" ? g.plate.w - x : g.plate.h - y;
    const reach = (side ? h : w) / 2, across = (side ? w : h) / 2;
    const distance = e === "bottom" ? y : e === "right" ? g.plate.w - x : e === "top" ? g.plate.h - y : x;
    const t = g.row.t, round = radius + MIN_WEB;
    // Distance along the edge to the nearer stopped end (negative outside the run).
    const end = Math.min(f.flange.from ? along - f.a : Infinity, f.flange.to ? f.b - along : Infinity);
    // Offset the relief rectangle by the cut's straight portion, then by its corner
    // radius plus the laser web. At the two bottom corners that offset is circular.
    const gap = Math.max(0, Math.max(end, -end - t) - (reach - radius));
    if (end < 0 && gap >= round - EPS) continue;
    let min = f.setback + MIN_WEB + across;
    if (gap < round - EPS) {
      const depth = f.setback + t + across - radius + Math.sqrt(round ** 2 - gap ** 2);
      min = end < 0 ? depth : Math.max(min, depth);
    }
    if (distance < min - EPS) throw new Refusal(`${who}: ${label} reaches the ${e} bend. Keep its centre at least ${least(min)} in from the ${e} edge.`);
  }
}

/** The laser sees every inner loop as a numbered slot in the developed blank.
 * Return the witness point and the two cut names in the coordinate system the maker used. */
function cutMessage(plate: string, g: CutSheet, web: Web, cuts: ReturnType<typeof cutouts>, flanges: readonly (Flange & FaceCuts)[]) {
  const found = /^slots? (\d+)(?: and (\d+))?/.exec(web.between);
  if (!found) return thinText(plate, web, "");
  const first = cuts[Number(found[1]) - 1]!, second = cuts[Number(found[2]) - 1];
  const label = !second ? first.label : first.cut.hole === second.cut.hole
    ? first.label.replace(" ", "s ") + " and " + second.label.split(" ")[1]
    : first.label + " and " + second.label;
  const e = first.cut.edge;
  const by = (side: Edge) => g.flanges.find(f => f.flange.edge === side);
  const local = (p: readonly [number, number]): [number, number] => {
    const x = p[0] - (by("left")?.grow ?? 0), y = p[1] - (by("bottom")?.grow ?? 0);
    if (!e) return [x, y];
    const d = by(e)!.deduction;
    switch (e) {
      case "bottom": return [x, d - y];
      case "right": return [y, d + x - g.plate.w];
      case "top": return [g.plate.w - x, d + y - g.plate.h];
      case "left": return [g.plate.h - y, d - x];
    }
  };
  const name = e ? flanges.find(f => f.edge === e)?.name ?? e : plate;
  const message = thinText(`"${name}"`, {
    ...web, between: web.between.replace(found[0], label),
    ...(web.at ? { at: local(web.at) } : {}), ...(web.fix ? { fix: web.fix.replace(found[0], label) } : {}),
  }, "");
  return e ? message.replace("from the plate's lower left corner", "on the lip (along the edge, up the outside leg)") : message;
}

/** A question for the shop, separate from the laser's minimum web. */
export function bendClearanceNotes(parts: readonly Part[]) {
  const cut = parts.filter(p => {
    if (p.shape !== "sheet" || !p.sheetMetal) return false;
    const g: CutSheet = p.sheetMetal.geom;
    return g.cuts?.length || g.notches?.length;
  });
  return cut.length ? [{ rule: "Note", name: "Hole clearance at bends", state: "N/A" as const,
    measured: "There is no shop rule yet for how near a hole may be to a bend. Only the bend and laser web are checked.",
    expected: "", parts: cut.map(p => p.id) }] : [];
}

/** The row a sheet bends by, and the note its flat carries. A shop's own set has its own rows and never the table's: what it has not given stops here. */
function rowOf(who: string, t: number, table: BendTable, rules: RuleSet): { row: BendRow; note: string; min?: number | undefined } {
  if (bendsAsPublished(rules)) return { row: bendRow(table, "steel", t), note: bendNote(table) };
  const own = fittingRow(rules.bends.rows, "steel", t);
  if (!own) { const name = bendName({ material: "steel", t }); throw new Waiting(`${who}: ${rules.name} has not given ${name} yet (its own bend row for steel ${t} in thick), and this needs it. ${askForBend(name)}`, name); }
  const { min_flange, ...bent } = own, { material, inside_r, k } = own;
  return { row: { material, t: own.t, inside_r, k }, min: min_flange, note: `Bend row of ${rules.name} (${rules.id}@${rules.version}), ${material} ${own.t} in thick: ${bendWords(bent)}.` };
}

/** Build all active flanges together. `table`: the published rows, for the built-in rules alone. Saved-step replay must supply the built part for an earlier active drawn plate. `later` lips, further down its list, count for the size of the flat and nothing else. */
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

  const { row, note, min: shortest } = rowOf(who, stock.t, table, rules);
  const short = shortest === undefined ? undefined : flanges.find((f) => f.height < shortest - EPS);
  if (short) throw new Refusal(`${who}: the ${short.edge} flange is ${decimal(short.height)} in high, and ${rules.name}'s shortest for steel ${stock.t} in thick is ${shortest}.`);
  const sheetW = rules.num("LASER_SHEET_W"), sheetL = rules.num("LASER_SHEET_L");
  const fits = (w: number, h: number) => w <= sheetW + EPS && h <= sheetL + EPS;
  const [laterW, laterH] = growth(row, later.filter((l) => !flanges.some((f) => f.edge === l.edge)));
  const plateCuts = cutouts(base), lips = flanges.flatMap(f => cutouts(f, f.edge));
  for (const { label, cut } of lips) {
    const f = flanges.find(f => f.edge === cut.edge)!;
    const min = cut.y + cut.h / 2 + MIN_WEB;
    if (f.height < min - EPS) throw new Refusal(`${who}: ${cut.edge} flange ${label} needs a height of at least ${least(min)} in.`);
  }
  const geom: CutSheet = sheetGeom(row, { w: base.w, h: base.h }, flanges.map(({ name, holes, slots, ...flange }) => flange), (w, h) => {
    const across = w + laterW, up = h + laterH;
    return fits(across, up) || fits(up, across) ? undefined
      : `${who}: the developed flat at ${decimal(across)} x ${decimal(up)} will not fit the largest sheet the laser takes, ${sheetW} x ${sheetL} either way round.`;
  });
  for (const { label, cut: c } of plateCuts) clearBends(who, geom, label, c.x, c.y, c.w, c.h, c.r);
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
  const cuts = [...plateCuts, ...lips];
  if (cuts.length) geom.cuts = cuts.map(c => c.cut);
  const flat = flatPattern(geom, base.id);
  if (geom.cuts || geom.notches) {
    const web = tooThin(profile({ w: flat.w, h: flat.h, r: 0, holes: [], notches: [], outline: flat.outline }));
    if (web) throw new Refusal(cutMessage(base.name, geom, web, cuts, flanges));
  }
  return { ...base, sheetMetal: { flat, geom, bendNote: note } };
}
