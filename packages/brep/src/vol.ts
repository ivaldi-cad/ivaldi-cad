import { getOC, measureVolume as plain, type Shape3D } from "replicad";
const SIMPLE = new Set(["LINE", "CIRCLE"]);
export const crossing = (s: Shape3D) => s.edges.some((e) => !SIMPLE.has(e.geomType));
export const EPS = 1e-12;
export function measureVolume(s: Shape3D): number {
  if (!crossing(s)) return plain(s);
  const oc: any = getOC(), p = new oc.GProp_GProps();
  try { oc.BRepGProp.VolumeProperties(s.wrapped, p, EPS, false, false); return p.Mass(); } finally { p.delete(); }
}
