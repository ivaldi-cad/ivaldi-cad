// What is said about one part or one solid, and the words of the lists that name it, for both screens (step S4, piece B4).
import type { CutList } from "@gerarden-cad/core/cutlist";
import { SOLID_MATERIALS, type SolidPart } from "@gerarden-cad/core/solids";

/** What the straps and the slide plates of the cut list are cut from. */
export const STRAPS = "Straps (58 blanks)", SLIDE_PLATES = "Slide plates (one to a Blum mount blank)";

/** Where a part sits on the cut list, in words ("Steel (saw): 2x2 Leg 34-1/2"), or null for a part on no line. */
export function onCutList(cut: CutList, id: string): string | null {
  for (const l of [...cut.steel, ...cut.straps, ...cut.slidePlates]) if (l.ids.includes(id)) return `${l.member} ${l.lengthText}`;
  for (const l of cut.laser) if (l.ids.includes(id)) return `Laser: ${l.material} ${l.sizeText}`;
  for (const l of cut.wood) if (l.ids.includes(id)) return `Wood: ${l.part} ${l.sizeText}`;
  for (const l of cut.mesh) if (l.ids.includes(id)) return `Mesh: ${l.sheet} ${l.sizeText}`;
  for (const l of cut.drawerBoxes) if (l.ids.includes(id)) return `Drawer box ${l.line}`;
  return null;
}

/** What a solid is, but for its material and weight, which can be changed. */
export const solidFacts = (s: SolidPart) => [["Name", s.name], ["Assembly", s.assembly], ["Size", s.sizeText || s.why], ["Volume", s.volume === null ? s.why : `${s.volume.toFixed(2)} cu in`]] as const;
/** What a solid can be made of, each with its word for the list; what it is made of now is there too. */
export const materialsFor = (s: SolidPart) => [...new Set([...SOLID_MATERIALS.keys(), s.material])].map((m) => ({ m, label: `${m}${(SOLID_MATERIALS.get(m) ?? null) === null ? " (no weight known)" : ""}` }));
export const solidWeight = (s: SolidPart) => (s.weightLb === null ? `Not known: ${s.why}` : `${s.weightLb.toFixed(2)} lb`);
/** Checked or not, and whether the shop files have it. why: what is known of each solid that is not checked. */
export const solidChecked = (s: SolidPart, why: ReadonlyMap<string, string>) => `${why.has(s.name) ? `Not checked yet: ${why.get(s.name)}` : "Checked with the other parts"}.${s.bought ? "" : " Not in the shop files yet."}`;

const FLANGED_ENVELOPE_NOTE = "R83 reports overall rule-check bounds in rounded inch fractions. For flanged plates, those bounds are the folded shape.";
/** The note under a check that measures a folded plate as it is folded. */
export const foldedNote = (rule: string, hasFlangedPlate: boolean) => (hasFlangedPlate && rule === "R83" ? FLANGED_ENVELOPE_NOTE : undefined);
export const hasFlanged = (parts: readonly { shape: string; sheetMetal?: unknown }[]) => parts.some((p) => p.shape === "sheet" && !!p.sheetMetal);
