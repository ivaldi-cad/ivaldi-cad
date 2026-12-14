// A design file in, everything the screen shows out: parts, meshes, cut list
// and checks, all from the one part list. Runs in the browser; no costs here.
import { buildAround, cutList, intentOf, type CutList, type Part, type StepInfo } from "@gerarden-cad/core";
import { isSolid, look, mesh, runChecks, type Check } from "@gerarden-cad/geom";
import type { Shown } from "./viewer.ts";

export { properties } from "./properties.ts";

export { look };

/**
 * The side the customer stands on, which Iso and the lights face: a bed's Y = 0 is its head end, so a bed is seen
 * from its foot ("back"); everything else from its front, Y = 0 (HANDOFF 3; the renders' showSide says the same).
 */
export type Side = "front" | "back";
export const sideOf = (template: string): Side => (template.startsWith("bed.") ? "back" : "front");

export interface Model { parts: Part[]; shown: Shown[]; cut: CutList; checks: Check[]; side: Side; ms: number;
  /** What became of each drawn step (core steps.ts): the timeline is drawn from this, and a broken step is left out of the piece. */
  steps: StepInfo[] }

/**
 * One checks row for each step that did not build (D6): a broken or waiting step FAILS and says why, a turned-off one is
 * N/A (it is on the list so nobody wonders where the part went; it is not a fault).
 */
export function stepChecks(steps: readonly StepInfo[]): Check[] {
  return steps.filter((s) => s.state !== "built").map((s) => s.state === "off"
    ? { rule: "STEP", name: `Step "${s.name}"`, state: "N/A", measured: "turned off", expected: "" }
    : { rule: "STEP", name: `Step "${s.name}"`, state: "FAIL", measured: s.state === "broken" ? s.why! : `${s.why}`, expected: "the step builds" });
}

export function buildModel(design: unknown): Model {
  const t = performance.now();
  const { parts, design: d, steps } = buildAround(design);
  const shown = parts.filter(isSolid).map((p) => ({ mesh: mesh(p), look: look(p), assembly: p.assembly }));
  const cut = cutList(parts);
  const checks = [...runChecks(parts, intentOf(d)), ...stepChecks(steps)];
  return { parts, shown, cut, checks, side: sideOf(d.template), ms: performance.now() - t, steps };
}
