// What is said about one part or one solid, and the words of the lists that name it, for both screens (step S4, piece B4).
import type { CutList } from "@gerarden-cad/core/cutlist";
import type { DrawnStep } from "@gerarden-cad/core/drawn";
import type { Part } from "@gerarden-cad/core/part";
import { checkMaterials, SOLID_MATERIALS, weightCovers, withMaterial, type SolidPart } from "@gerarden-cad/core/solids";
import { fraction, fractionWithDecimal } from "@gerarden-cad/core/units";
import { properties } from "./properties.ts";

/** What the straps and the slide plates of the cut list are cut from. */
export const STRAPS = "Straps (58 blanks)", SLIDE_PLATES = "Slide plates (one to a Blum mount blank)";

/** Where a part sits on the cut list, in words ("Steel (saw): 2x2 Leg 34-1/2"), or null for a part on no line. */
export function onCutList(cut: CutList, id: string): string | null {
  for (const l of [...cut.steel, ...cut.straps, ...cut.slidePlates]) if (l.ids.includes(id)) return `${l.member} ${l.lengthText}`;
  for (const l of cut.laser) if (l.ids.includes(id)) return `Laser: ${l.material} ${l.sizeText}`;
  for (const l of cut.wood) if (l.ids.includes(id)) return `Wood: ${l.part} ${l.sizeText}`;
  for (const l of cut.mesh) if (l.ids.includes(id)) return `Mesh: ${l.sheet} ${l.sizeText}`;
  for (const l of cut.drawerBoxes) if (l.ids.includes(id)) return `Drawer box ${l.line}`;
  for (const l of cut.hardware) if (l.ids.includes(id)) return `Hardware: ${l.item}`;
  for (const s of cut.solids ?? []) if (s.id === id) return `Modelled solids: ${[s.name, s.sizeText].filter(Boolean).join(" ")}`;
  return null;
}

/** The facts of a part, its length and size as the cut list writes them: one that is off the sixteenths has its decimal beside it. */
export const partFacts = (p: Part): [string, string][] => [
  ...properties(p).map(([k, v]): [string, string] => k === "Length" && "length" in p ? [k, v.replace(fraction(p.length), fractionWithDecimal(p.length))]
    : k === "Size" && "w" in p ? [k, `${fractionWithDecimal(p.w)} x ${fractionWithDecimal(p.h)}`] : [k, v]),
  ...(p.shape === "item" ? [["Weight", "Not known, so not in the total"] as [string, string]] : []),
];
/** "204 parts, 3 hidden but counted". One that is not built as drawn is not counted; a hidden one is, and it is weighed too. */
export const partCount = (parts: number, hidden: number) => `${parts} part${parts === 1 ? "" : "s"}${hidden ? `, ${hidden} hidden but counted` : ""}`;

/** What a solid is, but for its material and weight, which can be changed. */
export const solidFacts = (s: SolidPart) => [["Name", s.name], ["Assembly", s.assembly], ["Size", s.sizeText || s.why], ["Volume", s.volume === null ? s.why : `${s.volume.toFixed(2)} cu in`]] as const;
/** What a solid can be made of, each with its word for the list; what it is made of now is there too. */
export const materialsFor = (s: SolidPart) => [...new Set([...SOLID_MATERIALS.keys(), s.material])].map((m) => ({ m, label: `${m}${(SOLID_MATERIALS.get(m) ?? null) === null ? " (no weight known)" : ""}` }));
/** Why a solid cannot be made of this, in plain words; undefined when it can. there: the solids there are. */
export function materialRefused(drawn: readonly DrawnStep[], there: readonly string[], name: string, material: string): string | undefined {
  try { checkMaterials(withMaterial(drawn, there, name, material)); } catch (e) { return (e as Error).message; }
}
export const solidWeight = (s: SolidPart) => (s.weightLb === null ? `Not known: ${s.why}` : `${s.weightLb.toFixed(2)} lb`);
/** What a total covers, whenever something in the design has no weight; empty when everything has one. */
export const totalCovers = (parts: readonly Part[], solids: readonly SolidPart[] = []) => (parts.some((p) => p.shape === "item") || solids.some((s) => s.weightLb === null) ? `, ${weightCovers(solids)}` : "");
const FEW = 5; // CAD: names said of a line that stands for many parts
/** "P1, P2, P3, P4, P5 and 195 more": the names of a cut list line, so that the line and its card are in sight together. */
export function firstFew(where: string): string {
  const [, all, bent = ""] = /^(.*?)( \(bent\))?$/s.exec(where)!, names = all!.split(", ");
  return names.length <= 2 * FEW ? where : `${names.slice(0, FEW).join(", ")} and ${names.length - FEW} more${bent}`;
}
/** Checked or not. why: what is known of each solid that is not checked. */
export const solidChecked = (s: SolidPart, why: ReadonlyMap<string, string>) => `${why.has(s.name) ? `Not checked yet: ${why.get(s.name)!.replace(/\.$/, "")}` : "Checked with the other parts"}.`;

const FLANGED_ENVELOPE_NOTE = "R83 reports overall rule-check bounds in rounded inch fractions. For flanged plates, those bounds are the folded shape.";
/** The note under a check that measures a folded plate as it is folded. */
export const foldedNote = (rule: string, hasFlangedPlate: boolean) => (hasFlangedPlate && rule === "R83" ? FLANGED_ENVELOPE_NOTE : undefined);
export const hasFlanged = (parts: readonly { shape: string; sheetMetal?: unknown }[]) => parts.some((p) => p.shape === "sheet" && !!p.sheetMetal);
