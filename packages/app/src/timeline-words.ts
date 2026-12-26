// What the timeline says of a step, once for both screens (step S4, piece B6).
import type { Part } from "@gerarden-cad/core";
import type { DrawnStep } from "@gerarden-cad/core/drawn";

/** The bend a built flange makes, and what became of its folded shape. */
export function flangeFacts({ model, modelled }: { model: { parts: readonly Part[] } | null | undefined; modelled: { folded?: readonly { mesh: { id: string } }[] | undefined; pending: boolean } }, d: DrawnStep, built: boolean) {
  const flange = d.kind === "flange" && built ? d : undefined;
  const sheet = flange && model?.parts.find((part) => part.where === flange.plate);
  const bend = sheet?.shape === "sheet" ? sheet.sheetMetal?.flat.bends.find(({ edge }) => edge === flange?.edge) : undefined;
  const folded = sheet && modelled.folded?.some((part) => part.mesh.id === sheet.id);
  const bendNote = sheet?.shape === "sheet" ? sheet.sheetMetal?.bendNote : undefined;
  const status = folded ? `Folded preview. ${bendNote ?? ""}`
    : modelled.pending ? "Building folded preview."
    : "The folded shape is unavailable in the preview. Use the timeline marker to inspect the part before the bend.";
  return { bend, status };
}
/** Why a bought part is not there: its file is not in yet. Undefined when it is, or when no answer is in. */
export const noFile = (committed: { parts: readonly { name: string; unbuilt?: string | undefined }[] } | null | undefined, d: DrawnStep) =>
  d.kind === "bought" && !d.off && committed?.parts.find((p) => p.name === d.name)?.unbuilt;
export const WAITS_FILE = "waiting for its file";
/** As the server says it when it refuses to make anything of such a file (server.ts, Changed). */
export const CHANGED = "This file has changed since you opened it. Open it again";
export const KEEPS = "Steps after it are out of the view; saving keeps every step.";
export const REVERSE = "Reverse the bend direction";
/** The part a move by hand is about, found as core finds it: by its role, or else by its name. */
export const movedPart = ({ model }: { model: { parts: readonly Part[] } | null | undefined }, key: string) => model?.parts.find((p) => p.role === key) ?? model?.parts.find((p) => p.name === key);
export const movedName = (i: number) => `Move ${i + 1}`;
/** Another version of the piece, or the open one again when it was changed elsewhere: opened, after a question when work would be lost. */
export function openVersion(c: { pick: number; outdated: unknown; mayLeave: () => boolean; setPick: (i: number) => void }, i: number): void {
  if ((i !== c.pick || c.outdated) && c.mayLeave()) c.setPick(i);
}
