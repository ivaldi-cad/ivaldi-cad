// WORKLIST C1: the extrude steps of a drawn list, as the features the kernel builds. A sketch's closed loops (core
// profileOf) are the region; the sketch's own place and plane say where it sits, so a solid is exactly where it was drawn.
import { planeFrame, profileOf, type DrawnExtrude, type Seg, type DrawnSketch, type DrawnStep } from "@gerarden-cad/core";
import type { Feature } from "./features.ts";

/**
 * One feature per extrude step that is on, in order. "away" goes the way a plate's thickness goes (-n, n being the
 * sketch's own normal, x cross y), "toward" the other way, "both" half each way. A refusal from the steps (core steps.ts
 * walk) is not repeated here: hand it the built list.
 */
export function extrudeFeatures(drawn: readonly DrawnStep[]): Feature[] {
  const sketches = new Map(drawn.filter((s): s is DrawnSketch => s.kind === "sketch").map((s) => [s.name, s]));
  return drawn.filter((s): s is DrawnExtrude => s.kind === "extrude" && s.off !== true).map((e): Feature => {
    const sk = sketches.get(e.sketch)!, P = planeFrame(sk.plane, sk.at, 0), pr = profileOf(sk);
    const [a, b] = pr.shift, x = P.x, y = P.y;
    const n = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]] as const;
    // Start at the sketch's box corner, moved back along n by the part of the distance that goes away from n.
    const back = ({ away: e.distance, both: e.distance / 2, toward: 0 })[e.way ?? "away"];
    const origin = [0, 1, 2].map((k) => sk.at[k]! + a * x[k]! + b * y[k]! - back * n[k]!) as unknown as [number, number, number];
    const loop = (l: readonly Seg[]) => ({ loop: l });
    return {
      op: "extrude", plane: { origin, x: [...x], normal: [...n] }, depth: e.distance, mode: e.op ?? "new",
      region: { outer: loop(pr.outline.outer), holes: [...pr.outline.holes.map(loop), ...pr.holes.map((h) => ({ circle: { x: h.x, y: h.y, r: h.d / 2 } }))] }, // round holes are kept apart from cut-out loops
    };
  });
}
