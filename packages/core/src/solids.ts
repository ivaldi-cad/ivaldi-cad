// The solids a design has (made with Extrude or Revolve). Step 2.8b: each is a part with a size, a material and a weight, in
// the parts list, the count and the total. Step 2.8c: the overlap and floating checks cover one the modeller has looked at.
// Step 2.8a: no shop file covers one yet, and this is the one set of words every screen, command and file says so with.
// Step 2.4a: a part bought with its supplier's STEP file goes with them, marked as bought: it is checked and weighed as a solid
// is, and listed with the bought items (cutlist.ts), never as something to make.
import type { DrawnBought } from "./bought.ts";
import { v } from "./constants.ts";
import type { DrawnStep } from "./drawn.ts";
import { WEIGHT_COVERS, type Box, type Part } from "./part.ts";
import { Refusal } from "./refusal.ts";
import { activeRules, live } from "./rules/active.ts";
import { fractionWithDecimal } from "./units.ts";

/**
 * The solids a drawn list may have, as a build takes it (a step that is off, or rolled back, is off there): each new extrude
 * and revolve. Only the modeller knows which of them a Combine used up (server solids.ts solidsLeftOut), and its answer is
 * the one that counts. Where it was not asked, this names those too: too many, never too few.
 */
export function activeSolids(drawn: readonly DrawnStep[] = []): string[] {
  return drawn.filter((s) => !s.off && (s.kind === "extrude" || s.kind === "revolve") && (s.op ?? "new") === "new").map((s) => s.name);
}

/** The bought parts that are on. Their shapes are in their suppliers' files, so only the modeller knows those (server bought.ts). */
export const activeBought = (drawn: readonly DrawnStep[] = []): DrawnBought[] => drawn.filter((s) => s.kind === "bought" && !s.off) as DrawnBought[];

/** "1 solid not checked yet". */
export const solidsNotCheckedText = (names: readonly string[]) => `${names.length} solid${names.length === 1 ? "" : "s"} not checked yet`;
/** Each name with why it is not checked, where that is known: "Block: Cut 2 does not build: ...". An older job record has names only. */
export const withWhy = (names: readonly string[], why: Readonly<Record<string, string>> = {}): string[] => names.map((n) => (Object.hasOwn(why, n) ? `${n}: ${why[n]}` : n));
/** "1 solid not checked yet (Extrude 1)", with the reason after the name where it is known. */
export const solidsNotCheckedNamed = (names: readonly string[], why?: Readonly<Record<string, string>>) => `${solidsNotCheckedText(names)} (${withWhy(names, why).join("; ")})`;
/** "1 solid is not in the cut list yet: Extrude 1." */
export const solidsNotInText = (names: readonly string[], where: string) =>
  `${names.length} ${names.length === 1 ? "solid is" : "solids are"} not in ${where} yet: ${names.join(", ")}.`;
/** Why nothing can be made from a design with no parts: nothing is drawn, or only solids are. */
export const nothingToMake = (item: string, solids: readonly string[], what: string) => new Refusal(solids.length
  ? `${item} has only solids (${solids.join(", ")}), and its ${what} cannot be made from solids yet.`
  : `${item} has nothing drawn yet: draw its parts, then make its ${what}.`);

// ---- step 2.8b: a solid as a part

/** What a solid can be made of, and its weight in lb per cubic inch: null where no figure is sourced yet, so none is guessed. */
export const SOLID_MATERIALS: ReadonlyMap<string, number | null> = live(() => new Map<string, number | null>([
  ["steel", v("STEEL_DENSITY")],
  ["aluminum", 0.0975], // CAD: estimate, 6061, 2.70 g/cc, the Aluminum Association's typical figure on the ASM 6061-T6 data sheet, read 2026-12-24
  ["pine", v("PINE_DENSITY")], ["black walnut", v("WALNUT_DENSITY")], ["red oak", v("RED_OAK_DENSITY")], ["white oak", v("WHITE_OAK_DENSITY")], ["sugar maple", v("MAPLE_DENSITY")],
  ["stainless steel", 0.29], // CAD: estimate, 304 (UNS S30400), 8.03 g/cc typical, the mill's data sheet, read 2026-12-24: https://www.ulbrich.com/uploads/data-sheets/304-Stainless-Steel-Wire-UNS-S30400-Wire.pdf
  ["brass", null],
]));
/** A solid with no material named is steel, as every one was before materials could be picked. A bought part with none is not guessed at. */
export const materialOf = (step: DrawnStep | undefined): string => ((step as { material?: string } | undefined)?.material ?? (step?.kind === "bought" ? "not known" : "steel")).toLowerCase();
/**
 * A drawn list with one solid made of another material: one of the solids there are, as the modeller has them. What a Join
 * used up is the same solid now, so it follows. Steel leaves the step as an older file has it.
 */
export function withMaterial(drawn: readonly DrawnStep[], there: readonly string[], name: string, material: string): DrawnStep[] {
  if (!there.includes(name)) throw new Refusal(`There is no solid called "${name}" to give a material. The solids: ${there.join(", ") || "none"}.`);
  const same = new Set([name]);
  for (const s of drawn.toReversed()) if (s.kind === "combine" && s.op === "join" && !s.off && same.has(s.into) && !there.includes(s.tool)) same.add(s.tool);
  return drawn.map((d) => {
    if (d.kind === "bought" && same.has(d.name)) { const { weight: _, ...rest } = d; return { ...rest, material }; }
    if (!same.has(d.name) || (d.kind !== "extrude" && d.kind !== "revolve")) return d;
    const { material: _, ...rest } = d;
    return material.toLowerCase() === "steel" ? rest : { ...rest, material };
  });
}

/** Checks the materials of a drawn list whose steps are right in themselves; checkDrawn ends with it. */
export function checkMaterials(drawn: readonly DrawnStep[]): void {
  for (const s of drawn) {
    if (s.off) continue;
    const { material } = s as { material?: unknown };
    if (material !== undefined) {
      if (typeof material !== "string" || !material.trim() || material !== material.trim()) throw new Refusal(`"${s.name}": "material" is what it is made of, like "steel" or "aluminum", not ${JSON.stringify(material)}.`);
      if ("op" in s && (s.op ?? "new") !== "new") throw new Refusal(`"${s.name}" is a ${s.op} into "${(s as { into?: string }).into}", so it has no material of its own; give the material to "${(s as { into?: string }).into}".`);
    }
    if (s.kind !== "combine" || s.op !== "join") continue;
    const [a, b] = [s.into, s.tool].map((n) => materialOf(drawn.find((x) => x.name === n)));
    if (a !== b) throw new Refusal(`"${s.name}" joins "${s.into}", which is ${a}, and "${s.tool}", which is ${b}. One solid is one material: give both the same, or keep them apart.`);
  }
}

/** How a solid meets another part, worked out by the modeller on the real shapes. a is the solid's id; b is a part's or another solid's. */
export interface SolidMeet { a: string; b: string;
  /** What they share, cu in, and how far one goes into the other, in. */
  volume: number; depth: number;
  touch: boolean;
  /** One stands level on the other, which is all that holds a loose board. */
  bears: boolean }
/** What the checks found of one solid. */
export interface SolidCheck { meets: SolidMeet[];
  /** What is wrong with its surface, when it is not one sound solid. */
  bad?: string;
  /** Why it is not wholly checked. Left out when it is. */
  why?: string;
  /** It goes into something by so near the limit that it may be over: no shop file is made until that is settled. */
  near?: true }

/** A solid in the parts list. weightLb is null when it is not known, and why says so: a weight is never guessed. */
export interface SolidPart { id: string; name: string; assembly: string; material: string; volume: number | null; box: Box | null; sizeText: string; weightLb: number | null; why?: string;
  /** How it is made: "laser, 11 ga" where the shop run cuts it (shop solids.ts flatOf), else by its steps (cutlist.ts howMade), or "not known": never a guess. */
  made: string;
  /** A step of it was refused or waits, so it is not what was drawn: named, but not counted, sized or weighed. */
  unbuilt?: true;
  /** The supplier's file, for a part that is bought: it is listed to buy, never to make. */
  bought?: DrawnBought["file"];
  /** Why the modeller could not look at a bought part: its file is missing, or its surface is bad. */
  notChecked?: string;
  check?: SolidCheck }
/** What the kernel measured of one solid; volume is null when it could not be built. unbuilt says which step was refused or waits, and why. used: the solids a Combine that built used up in it. bad: what is wrong with a bought part's surface: the person cannot mend it, so it is not checked, and its volume is not trusted. */
export interface SolidMeasure { name: string; volume: number | null; box: Box | null; unbuilt?: string | undefined; bad?: string | undefined; made?: string | undefined; used?: readonly string[]; check?: SolidCheck }

/** What one bought part weighs: as typed, or worked out from its material and a volume that can be trusted. Null, with why, when it is not known. */
export function boughtWeight(step: Pick<DrawnBought, "weight" | "material">, m?: Pick<SolidMeasure, "volume" | "bad" | "unbuilt">): { weightLb: number; why?: undefined } | { weightLb: null; why: string } {
  if (step.weight !== undefined) return { weightLb: step.weight };
  const not = (why?: string) => ({ weightLb: null, why: `weight not known${why ? `: ${why}` : ""}` }), { material } = step;
  if (material === undefined) return not();
  const density = SOLID_MATERIALS.get(material.toLowerCase()), left = m?.unbuilt ?? m?.bad;
  if (!density) return not(`no known density for ${material}`);
  return left ? not(left) : !m || m.volume === null ? not("not worked out yet") : { weightLb: m.volume * density };
}

export const solidId = (name: string) => `solid:${name}`;
/** With the exact decimal beside a size that is no sixteenth, as the exported list has it (shop solids.ts solidSizes). */
const sizeOf = (box: Box | null) => (box ? [0, 2, 4].map((i) => fractionWithDecimal(box[i + 1]! - box[i]!)).join(" x ") : ""); // CAD: a box is x0 x1 y0 y1 z0 z1
/** bought: the step of a bought part, whose weight may be typed. */
export function solidPart(name: string, material: string, m?: SolidMeasure, bought?: DrawnBought): SolidPart {
  if (bought) {
    const left = m?.unbuilt ?? m?.bad, box = m?.box ?? null;
    return { id: solidId(name), name, assembly: "Bought", material, volume: left ? null : m?.volume ?? null, box, sizeText: sizeOf(box), ...boughtWeight(bought, m), made: "bought", bought: bought.file,
      ...(left ? { notChecked: left } : m?.check ? { check: m.check } : {}) };
  }
  const density = SOLID_MATERIALS.get(material) ?? null, left = m?.unbuilt, volume = left ? null : m?.volume ?? null, box = left ? null : m?.box ?? null;
  const why = !m ? "not weighed yet" : left ? left : volume === null ? "it could not be built" : density === null ? `no known density for ${material}` : undefined;
  return {
    id: solidId(name), name, assembly: "Modelled", material, volume, box, sizeText: sizeOf(box),
    weightLb: volume === null || density === null ? null : volume * density, ...(why ? { why } : {}), made: (volume !== null && m?.made) || "not known",
    ...(left ? { unbuilt: true as const } : {}), ...(m?.check && volume !== null ? { check: m.check } : {}),
  };
}
/** Why a solid is not checked, or not wholly; undefined when it is. One nobody has looked at is never checked. */
const notChecked = (s: SolidPart): string | undefined => s.notChecked ?? (s.check ? s.check.why : s.volume === null && s.why !== "not weighed yet" ? s.why : "the solid modeller has not looked at it");
/** The solids the checks do not cover, by name and with why: what is left out of an answer when there are none. */
export function solidsNotChecked(solids: readonly SolidPart[]): { names: string[]; why: Record<string, string> } {
  const left = solids.flatMap((s) => { const why = notChecked(s); return why === undefined ? [] : [[s.name, why] as const]; });
  return { names: left.map(([n]) => n), why: Object.fromEntries(left) };
}
/** How many of them are parts: one that is not built as drawn is named and not counted. */
export const countSolids = (solids: readonly SolidPart[] = []): number => solids.filter((s) => !s.unbuilt).length;

// The solids go with a build's parts list, not in it: everything that draws, cuts or quotes a job reads the list as parts
// cut from stock, and a solid is not one until step 2.8d. What counts, weighs and checks asks solidsWith.
const beside = new WeakMap<readonly Part[], readonly DrawnStep[]>();
export const keepSolids = (parts: readonly Part[], drawn: readonly DrawnStep[]): void => { beside.set(parts, drawn); };

// A build and its checks are plain arithmetic and cannot wait for the kernel, so what the kernel measured and found (server
// solids.ts) is kept here under the exact steps and parts it looked at: change either and it is not known any more. A solid
// nobody has measured has no weight and says so; it never reads as 0 lb, nor as checked.
const measured = new Map<string, readonly SolidMeasure[]>();
const KEEP = 32; // CAD: how many designs' measures are kept, so a server that runs for weeks does not grow
/** Every step that builds, its sketch and sizes with it, and the parts beside them: they decide the shapes. A solid's material is left out: it changes the weight, not the measure. */
const shapeKey = (parts: readonly Part[], rules = activeRules().key) => JSON.stringify([rules, (beside.get(parts) ?? []).filter((s) => !s.off).map((s) => ({ ...s, material: undefined })), parts]);
/** list: what the kernel found, or nothing when it failed: then what an earlier look found does not stand either. rules: the key of the set it looked under, when another may be on by now. */
export function rememberSolids(parts: readonly Part[], list?: readonly SolidMeasure[], rules?: string): void {
  const key = shapeKey(parts, rules);
  measured.delete(key);
  if (list) measured.set(key, list);
  if (measured.size > KEEP) measured.delete(measured.keys().next().value!);
}

/** The solids of a drawn list as parts, by what the kernel measured: its own list, then any that is on and it gave no answer for, which reads as not looked at. */
export function solidsMeasured(drawn: readonly DrawnStep[], known: readonly SolidMeasure[] = []): SolidPart[] {
  const said = new Set(known.flatMap((m) => [m.name, ...(m.used ?? [])]));
  return [...known.map((m) => m.name), ...[...activeSolids(drawn), ...activeBought(drawn).map((b) => b.name)].filter((n) => !said.has(n))].map((n) => {
    const step = drawn.find((s) => s.name === n);
    return solidPart(n, materialOf(step), known.find((m) => m.name === n), step?.kind === "bought" ? step : undefined);
  });
}
/** The solids of the design a parts list was built from. */
export function solidsWith(parts: readonly Part[]): SolidPart[] {
  const drawn = beside.get(parts) ?? [];
  return activeSolids(drawn).length || activeBought(drawn).length ? solidsMeasured(drawn, measured.get(shapeKey(parts))) : [];
}
export const solidsWeight = (solids: readonly SolidPart[]): number => solids.reduce((n, s) => n + (s.weightLb ?? 0), 0);
/** The weight of a cut list without its solids: a shop file leaves them out (step 2.8d), so it weighs only what it lists. */
export const stockWeight = (cut: { weightLb: number; solids?: readonly SolidPart[] }): number => cut.weightLb - solidsWeight(cut.solids ?? []);
/**
 * "7.35 lb"; or with one nobody can weigh "0.54 lb for the parts that are weighed, 1 solid not weighed (Block: no known density for brass)",
 * or without the reason; or "weight not known, 1 solid not weighed ..." when nothing is weighed. A design with a solid reads to 0.01 lb.
 */
export function weightText(weightLb: number, solids: readonly SolidPart[] = [], reason = true): string {
  const left = (what: string, bought: boolean) => {
    const none = solids.filter((s) => s.weightLb === null && !!s.bought === bought);
    return none.length ? `, ${none.length} ${what}${none.length === 1 ? "" : "s"} not weighed${reason ? ` (${none.map((s) => `${s.name}: ${s.why}`).join("; ")})` : ""}` : "";
  };
  const lb = `${weightLb.toFixed(solids.length ? 2 : 1)} lb`, missing = left("solid", false) + left("bought part", true);
  return !missing ? lb : `${weightLb > 0 ? `${lb} for the parts that are weighed` : "weight not known"}${missing}`;
}
/** How a solid is made, for a person to read. */
export const madeText = (made: string): string => (made === "not known" ? "not decided yet" : made);
/** What a total covers: "steel and wood only", and the solids by whatever they are made of when there are any, and the bought parts whose file is here. */
export function weightCovers(solids: readonly SolidPart[] = []): string {
  const more = [...(solids.some((s) => !s.bought) ? ["solids"] : []), ...(solids.some((s) => s.bought) ? ["parts from a supplier's file"] : [])];
  return more.length ? `${["steel", "wood", ...more.slice(0, -1)].join(", ")} and ${more.at(-1)} only` : WEIGHT_COVERS;
}
/** The same as a line of its own: "Weight: 7.35 lb", or "Weight not known, 1 solid not weighed ...". */
export const weightLine = (weightLb: number, solids?: readonly SolidPart[]): string => `Weight: ${weightText(weightLb, solids)}`.replace(/^Weight: weight/, "Weight");
