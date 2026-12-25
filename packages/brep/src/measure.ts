// E4: measure, section and interference on a modelled solid (replicad's own measuring and booleans, wired as plain data).
import { measureArea, measureShapeVolumeProperties, type Shape3D } from "replicad";
import { measureVolume } from "./volume.ts";
import { boxOf } from "./solid.ts";
import { runFeatures } from "./features.ts";

type Box = ReturnType<typeof boxOf>;
export interface Measure { volume: number; area: number; box: Box; centre: [number, number, number] }

export const measure = (s: Shape3D): Measure => ({ volume: measureVolume(s), area: measureArea(s), box: boxOf(s), centre: measureShapeVolumeProperties(s).centerOfMass });

/** What two solids share: the volume (0 when apart or only touching) and its box. */
export function interference(a: Shape3D, b: Shape3D): { volume: number; box: Box | null } {
  const common = a.clone().intersect(b.clone());
  const volume = measureVolume(common);
  return volume > 1e-9 ? { volume, box: boxOf(common) } : { volume: 0, box: null }; // CAD: a volume under a billionth of a cubic inch is no overlap
}

const AXIS = { XY: 2, XZ: 1, YZ: 0 } as const;
const BIG = 1000; // CAD: a cutting plane bigger than any part

/** The cut face of the solid on a plane (XY at a height, XZ at a depth, YZ at a length): its area and box, or null if the plane misses. */
export function sectionAt(s: Shape3D, plane: keyof typeof AXIS, at: number): { area: number; box: Box } | null {
  const k = AXIS[plane], box = boxOf(s);
  if (at < box[2 * k]! || at > box[2 * k + 1]!) return null; // beside the part, and maybe farther out than a step may be
  const origin = [0, 0, 0]; origin[k] = at;
  const normal = [0, 0, 0]; normal[k] = 1;
  const x = k === 0 ? [0, 1, 0] : [1, 0, 0];
  // the half of space above the plane, as a block: what is left lies on one side and shows the cut as a flat face
  const above = runFeatures([{ op: "extrude", plane: { origin: origin as [number, number, number], x: x as [number, number, number], normal: normal as [number, number, number] }, region: { outer: { rect: [-BIG, -BIG, BIG, BIG] } }, depth: BIG, mode: "new" }]);
  const low = s.clone().cut(above);
  const cut = low.faces.filter((f) => {
    const c = f.center, n = f.normalAt();
    return f.geomType === "PLANE" && Math.abs(Math.abs([n.x, n.y, n.z][k]!) - 1) < 1e-9 && Math.abs([c.x, c.y, c.z][k]! - at) < 1e-6; // CAD: face-on-plane tolerances
  });
  if (!cut.length) return null;
  const boxes = cut.map((f) => f.boundingBox.bounds as [[number, number, number], [number, number, number]]);
  const lo = [0, 1, 2].map((i) => Math.min(...boxes.map((b) => b[0][i]!)));
  const hi = [0, 1, 2].map((i) => Math.max(...boxes.map((b) => b[1][i]!)));
  return { area: cut.reduce((t, f) => t + measureArea(f), 0), box: [lo[0]!, hi[0]!, lo[1]!, hi[1]!, lo[2]!, hi[2]!] };
}
