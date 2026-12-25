// What the flat pattern of a folded part shows and says (step S4, piece B6), once for both screens. It draws the very flat the
// laser file is made from (part.sheetMetal.flat), and works out no size of its own.
import type { Part } from "@gerarden-cad/core";
import type { DrawnStep } from "@gerarden-cad/core/drawn";
import type { FlatPattern } from "@gerarden-cad/core/flat";
import { sweep, type Seg } from "@gerarden-cad/core/outlines";
import { decimal } from "@gerarden-cad/core/units";

export function pathOf(loop: readonly Seg[]): string {
  const start = loop[0];
  if (!start) return "";
  return [`M ${start.a.join(" ")}`, ...loop.map((segment) => {
    const end = segment.b.join(" ");
    if (segment.kind === "line") return `L ${end}`;
    const radius = Math.hypot(segment.a[0] - segment.c[0], segment.a[1] - segment.c[1]);
    return `A ${radius} ${radius} 0 ${Number(Math.abs(sweep(segment)) > Math.PI)} ${Number(segment.ccw)} ${end}`;
  }), "Z"].join(" ");
}
export const flatPath = (flat: FlatPattern): string => [flat.outline.outer, ...flat.outline.holes].map(pathOf).join(" ");
export const flatSize = (flat: FlatPattern): string => `${+flat.w.toFixed(3)} × ${+flat.h.toFixed(3)} in`; // CAD: displayed precision only; SVG uses the original dimensions
/** A bend's way and angle. */
export const bendWords = ({ way, angle }: { way: string; angle: number }): string => `${way} ${decimal(angle)}°`;

type Built = readonly ({ state: string } | undefined)[] | undefined;
type Folded = readonly { mesh: { id: string }; name: string }[] | undefined;
/** What the flat is shown of: the picked part, or the only folded one. The flat itself only when the folded part of this very design is in. */
export function flatOf({ selected, model, currentSteps, modelled }: { selected: string | null | undefined; model: { parts: readonly Part[] } | null | undefined; currentSteps: Built; modelled: { folded?: Folded } }) {
  const folded = currentSteps ? modelled.folded : undefined;
  const target = selected ?? (folded?.length === 1 ? folded[0]!.mesh.id : undefined);
  const part = model?.parts.find((item) => item.id === target);
  const sheet = part?.shape === "sheet" && folded?.some((item) => item.mesh.id === part.id && item.name === part.where)
    ? part.sheetMetal : undefined;
  return { folded, target, part, sheet };
}
/** The name of the flange step that makes each bend line, or its edge. */
export const bendNames = (flat: FlatPattern, plate: string, drawn: readonly DrawnStep[], currentSteps: Built): string[] =>
  flat.bends.map(({ edge }) => drawn.find((step, i) =>
    step.kind === "flange" && step.plate === plate && step.edge === edge &&
    currentSteps?.[i]?.state === "built")?.name ?? edge);
