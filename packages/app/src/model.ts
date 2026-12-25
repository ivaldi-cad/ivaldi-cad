// A design file in, everything the screen shows out: parts, meshes, cut list
// and checks, all from the one part list. Runs in the browser; no costs here.
import { activeBought, activeSolids, buildAround, cutList, intentOf, type CutList, type Part, type StepInfo } from "@gerarden-cad/core";
import { isSolid, look, mesh, checksAbout, pieces, stepChecks, vertices, type AboutCheck } from "@gerarden-cad/geom";
import { boxOf } from "./explode.ts";
import type { Shown } from "./viewer.ts";

export { properties } from "./properties.ts";

export { look };

/**
 * The side the customer stands on, which Iso and the lights face: a bed's Y = 0 is its head end, so a bed is seen
 * from its foot ("back"); everything else from its front, Y = 0 (HANDOFF 3; the renders' showSide says the same).
 */
export type Side = "front" | "back";
export const sideOf = (template: string): Side => (template.startsWith("bed.") ? "back" : "front");

export interface Model { parts: Part[]; shown: Shown[]; cut: CutList; checks: AboutCheck[]; side: Side; ms: number;
  /** What became of each drawn step (core steps.ts): the timeline is drawn from this, and a broken step is left out of the piece. */
  steps: StepInfo[];
  /** The solids the parts, cut list and checks leave out (core solids.ts). */
  solids: string[] }

export function buildModel(design: unknown): Model {
  const t = performance.now();
  const { parts, design: d, steps } = buildAround(design);
  const shown = parts.filter(isSolid).map((p) => ({ mesh: mesh(p), look: look(p), assembly: p.assembly,
    walls: p.shape === "linear" ? pieces(p).map(({ poly }) => boxOf(vertices(poly).flat())) : undefined }));
  const cut = cutList(parts);
  const checks = [...checksAbout(parts, intentOf(d)), ...stepChecks(steps)];
  return { parts, shown, cut, checks, side: sideOf(d.template), ms: performance.now() - t, steps, solids: [...activeSolids(d.drawn), ...activeBought(d.drawn).map((b) => b.name)] };
}
