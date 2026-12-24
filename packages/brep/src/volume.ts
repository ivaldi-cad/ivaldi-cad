import { getOC, measureVolume as quickVolume, type Shape3D } from "replicad";

const FINE = 1e-12; // CAD: relative error asked of the measuring; at 1e-9 it still stops too early on some crossing rounds

/** Is every edge a straight line or a circle? Walked by hand: shape.edges compares each edge with all the others, which is slow on a plate full of holes. */
function plainEdges(shape: Shape3D): boolean {
  const oc = getOC(), { TopAbs_EDGE, TopAbs_SHAPE } = oc.TopAbs_ShapeEnum, { GeomAbs_Line, GeomAbs_Circle } = oc.GeomAbs_CurveType;
  const walk = new oc.TopExp_Explorer(shape.wrapped, TopAbs_EDGE, TopAbs_SHAPE), curve = new oc.BRepAdaptor_Curve();
  try {
    for (; walk.More(); walk.Next()) {
      const found = walk.Current();
      let edge: ReturnType<typeof oc.TopoDS.Edge> | undefined;
      try {
        edge = oc.TopoDS.Edge(found);
        curve.Initialize(edge);
      } finally {
        edge?.delete();
        found.delete();
      }
      const type = curve.GetType();
      if (type !== GeomAbs_Line && type !== GeomAbs_Circle) return false;
    }
    return true;
  } finally {
    curve.delete();
    walk.delete();
  }
}

/** A solid's volume. Where an edge is not a straight line or a circle, as where two rounds cross, the quick sum drifts, so it is measured finely. */
export function measureVolume(shape: Shape3D): number {
  if (plainEdges(shape)) return quickVolume(shape);
  const oc = getOC(), props = new oc.GProp_GProps();
  try {
    // Never VolumePropertiesGK, the Gauss-Kronrod one: it hangs for good on ordinary parts.
    oc.BRepGProp.VolumeProperties(shape.wrapped, props, FINE, false, false);
    return props.Mass();
  } finally {
    props.delete();
  }
}
