import { getOC, measureVolume as quickVolume, type Shape3D } from "replicad";

const PLAIN = new Set(["LINE", "CIRCLE"]);
const FINE = 1e-12; // CAD: relative error asked of the measuring; at 1e-9 it still stops too early on some crossing rounds

/** A solid's volume. Where an edge is not a straight line or a circle, as where two rounds cross, the quick sum drifts, so it is measured finely. */
export function measureVolume(shape: Shape3D): number {
  if (shape.edges.every((e) => PLAIN.has(e.geomType))) return quickVolume(shape);
  const oc = getOC(), props = new oc.GProp_GProps();
  try {
    // Never VolumePropertiesGK, the Gauss-Kronrod one: it hangs for good on ordinary parts.
    oc.BRepGProp.VolumeProperties(shape.wrapped, props, FINE, false, false);
    return props.Mass();
  } finally {
    props.delete();
  }
}
