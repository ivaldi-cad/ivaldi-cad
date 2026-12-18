// WORKLIST C1: the extrude steps of a drawn list, as the features the kernel builds. A sketch's closed loops (core
// profileOf) are the region; the sketch's own place and plane say where it sits, so a solid is exactly where it was drawn.
import { planeFrame, profileOf, type DrawnSketch, type DrawnStep, type Seg } from "@gerarden-cad/core";
import type { Feature } from "./features.ts";

type DrawnFeature = Feature & { sourceName: string };

/**
 * The features of each modelled part, by the name of the "new" extrude or revolve that starts it (a revolve turns about the sketch's x or y axis); a join or cut goes to the part its
 * "into" names (the list is as core steps.ts walk built it, so that part is there). Build each list with runFeatures.
 * "away" goes the way a plate's thickness goes (-n, n being the sketch's own normal, x cross y), "toward" the other way,
 * "both" half each way.
 */
export function extrudeFeatures(drawn: readonly DrawnStep[]): Record<string, DrawnFeature[]> {
  const sketches = new Map(drawn.filter((s): s is DrawnSketch => s.kind === "sketch").map((s) => [s.name, s]));
  const parts: Record<string, DrawnFeature[]> = Object.create(null);
  for (const e of drawn) {
    if (e.off === true) continue;
    if (e.kind === "shell") {
      const target = parts[e.into];
      if (!target || target.length !== 1 || target[0]?.op !== "extrude") throw new Error(`${e.name}: shell needs an unmodified extrusion.`);
      target.push({ sourceName: e.name, op: "shell", open: e.open, thickness: e.thickness });
      continue;
    }
    if (e.kind === "fillet" || e.kind === "chamfer") {
      const target = parts[e.into];
      if (!target) throw new Error(`${e.name}: "${e.into}" is not an earlier active modelled part.`);
      target.push(e.kind === "fillet"
        ? { sourceName: e.name, op: "fillet", edges: e.edges, r: e.r }
        : { sourceName: e.name, op: "chamfer", edges: e.edges, d: e.d });
      continue;
    }
    if (e.kind !== "extrude" && e.kind !== "revolve" && e.kind !== "hole") continue;
    const sk = sketches.get(e.sketch)!, { x, y } = planeFrame(sk.plane, sk.at, 0);
    const n = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]] as const;
    if (e.kind === "hole") {
      const circles = Object.entries(sk.items).flatMap(([id, item]) => {
        if (!("circle" in item) || item.construction) return [];
        const [x, y] = sk.points[item.circle]!;
        return [{ id, x, y, d: item.d }];
      });
      parts[e.into]!.push({ sourceName: e.name, op: "drill", plane: { origin: sk.at, x, normal: n }, depth: e.depth, circles });
      continue;
    }
    const pr = profileOf(sk), [a, b] = pr.shift;
    const loop = (l: readonly Seg[]) => ({ loop: l });
    const region = { outer: loop(pr.outline.outer), holes: [...pr.outline.holes.map(loop), ...pr.holes.map((h) => ({ circle: { x: h.x, y: h.y, r: h.d / 2 } }))] }; // round holes are kept apart from cut-out loops
    const into = e.op === undefined || e.op === "new" ? e.name : e.into!;
    if (e.kind === "revolve") {
      // The plane sits at the profile's box corner, so the sketch's own origin is at (-a, -b) of it; the axis runs through that.
      const plane = { origin: [0, 1, 2].map((k) => sk.at[k]! + a * x[k]! + b * y[k]!) as unknown as [number, number, number], x: [...x] as [number, number, number], normal: [...n] as [number, number, number] };
      (parts[into] ??= []).push({ sourceName: e.name, op: "revolve", plane, region, axis: { origin: [-a, -b], dir: e.axis === "x" ? [1, 0] : [0, 1] }, angle: e.angle ?? 360, mode: e.op ?? "new" });
      continue;
    }
    // Start at the sketch's box corner, moved back along n by the part of the distance that goes away from n.
    const back = ({ away: e.distance, both: e.distance / 2, toward: 0 })[e.way ?? "away"];
    const origin = [0, 1, 2].map((k) => sk.at[k]! + a * x[k]! + b * y[k]! - back * n[k]!) as unknown as [number, number, number];
    const feature: DrawnFeature = {
      sourceName: e.name, op: "extrude", plane: { origin, x: [...x], normal: [...n] }, depth: e.distance, mode: e.op ?? "new",
      region,
    };
    (parts[into] ??= []).push(feature);
  }
  return parts;
}
