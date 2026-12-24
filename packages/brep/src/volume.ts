import { getOC, localGC, measureVolume as quickVolume, type Shape3D } from "replicad";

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

const SLANT = 1e-9; // CAD: less than this is rounding, not a slant

/**
 * Does an edge run at a slant over the grid of a round face, as a flat cut on a ball does when it is off the ball's own axis?
 * The quick sum drifts there too. A straight or round edge on a flat, a cylinder or a cone always follows the grid, so those
 * faces are passed over, and an ordinary part pays next to nothing for this.
 */
function slantedEdge(shape: Shape3D): boolean {
  const oc = getOC(), { TopAbs_FACE, TopAbs_EDGE, TopAbs_SHAPE } = oc.TopAbs_ShapeEnum, { GeomAbs_Plane, GeomAbs_Cylinder, GeomAbs_Cone } = oc.GeomAbs_SurfaceType;
  const [r, clear] = localGC();
  try {
    const surface = r(new oc.BRepAdaptor_Surface());
    for (const faces = r(new oc.TopExp_Explorer(shape.wrapped, TopAbs_FACE, TopAbs_SHAPE)); faces.More(); faces.Next()) {
      const face = r(oc.TopoDS.Face(r(faces.Current())));
      surface.Initialize(face, false);
      const type = surface.GetType();
      if (type === GeomAbs_Plane || type === GeomAbs_Cylinder || type === GeomAbs_Cone) continue;
      for (const edges = r(new oc.TopExp_Explorer(face, TopAbs_EDGE, TopAbs_SHAPE)); edges.More(); edges.Next()) {
        const flat = r(new oc.BRepAdaptor_Curve2d(r(oc.TopoDS.Edge(r(edges.Current()))), face));
        const a = r(flat.Value(flat.FirstParameter())), b = r(flat.Value(flat.LastParameter()));
        if (flat.GetType() !== oc.GeomAbs_CurveType.GeomAbs_Line || Math.min(Math.abs(b.X() - a.X()), Math.abs(b.Y() - a.Y())) > SLANT) return true;
      }
    }
    return false;
  } finally {
    clear();
  }
}

const SAME_CORNER = 1e-4; // CAD: ends further apart than this are not one corner; the widest seen in 15,000 solids is 3e-6
const NO_GAP = 1e-13; // CAD: rounding, too small to change a volume
const LOOKS = [1, 2, 3, 4, 5, 6]; // CAD: the places along an edge, in sevenths, looked at for a gap; the smallest real one seen is 5e-8 in
const STRIPS = 256; // CAD: strips in Simpson's rule, about four to each piece of the longest crossing edge seen

/** The area under f from a to b, by Simpson's rule. */
function sum(f: (t: number) => number, a: number, b: number): number {
  let total = 0;
  for (let i = 0; i <= STRIPS; i++) total += (i % STRIPS === 0 ? 1 : i % 2 ? 4 : 2) * f(a + ((b - a) * i) / STRIPS); // CAD: Simpson's weights
  return (total * (b - a)) / STRIPS / 3; // CAD: Simpson's rule
}

/**
 * What the kernel's sum leaves out where round faces cross (roadmap step 2.32). There an edge is known two ways, as a curve in
 * space and as a curve laid flat, in (u, v), on each of its faces, and the two are up to a few millionths of an inch apart. So:
 * - Laid flat, one edge does not end quite where the next one starts. The kernel adds a face up along its outline, at each place
 *   all of the face from its least u to there, so that small step counts for the whole width: 0.000018 cu in on a disc 8 ft across.
 * - Two faces do not quite meet along the edge. The strip between counts for its distance from the middle of the part.
 * Both are measured here as the kernel does, about the same middle, so with them the skin is closed.
 */
function leftOut(shape: Shape3D): number {
  const oc = getOC(), { TopAbs_FACE, TopAbs_EDGE, TopAbs_VERTEX, TopAbs_SHAPE } = oc.TopAbs_ShapeEnum, { TopAbs_FORWARD, TopAbs_REVERSED } = oc.TopAbs_Orientation;
  const [r, clear] = localGC();
  try {
    // The kernel's middle: the average of the corners, each counted once for every edge of every face that meets there.
    const at = [0, 0, 0];
    let corners = 0, total = 0;
    for (const walk = r(new oc.TopExp_Explorer(shape.wrapped, TopAbs_VERTEX, TopAbs_SHAPE)); walk.More(); walk.Next(), corners++) {
      const p = r(oc.BRep_Tool.Pnt(r(oc.TopoDS.Vertex(r(walk.Current())))));
      [p.X(), p.Y(), p.Z()].forEach((v, k) => { at[k]! += v; });
    }
    const middle = r(new oc.gp_Pnt(...(at.map((v) => v / corners) as [number, number, number])));
    const p = r(new oc.gp_Pnt()), du = r(new oc.gp_Vec()), dv = r(new oc.gp_Vec());
    /** The volume from the middle to a small piece of skin at p with sides a and b. */
    const cone = (a: typeof du, b: typeof dv) => r(new oc.gp_Vec(middle, p)).DotCross(a, b) / 3; // CAD: a cone holds a third of its base times its height
    for (const faces = r(new oc.TopExp_Explorer(shape.wrapped, TopAbs_FACE, TopAbs_SHAPE)); faces.More(); faces.Next()) {
      const face = r(oc.TopoDS.Face(r(faces.Current()))), starts: [number, number][] = [], ends: [number, number][] = [];
      let missed = 0;
      for (const edges = r(new oc.TopExp_Explorer(r(face.Oriented(TopAbs_FORWARD)), TopAbs_EDGE, TopAbs_SHAPE)); edges.More(); edges.Next()) {
        const edge = r(oc.TopoDS.Edge(r(edges.Current()))), way = edge.Orientation();
        if (way !== TopAbs_FORWARD && way !== TopAbs_REVERSED) continue; // an edge lying inside the face bounds nothing
        const flat = r(new oc.BRepAdaptor_Curve2d(edge, face)), a = r(flat.Value(flat.FirstParameter())), b = r(flat.Value(flat.LastParameter()));
        (way === TopAbs_FORWARD ? starts : ends).push([a.X(), a.Y()]);
        (way === TopAbs_FORWARD ? ends : starts).push([b.X(), b.Y()]);
        if (oc.BRep_Tool.Degenerated(edge)) continue; // the tip of a cone has no curve in space
        const curve = r(new oc.BRepAdaptor_Curve(edge));
        const onFace = r(new oc.BRepAdaptor_Curve(edge, face));
        const first = curve.FirstParameter(), last = curve.LastParameter();
        // Most edges have no gap at all, and adding up nothing is slow: 50 blocks with every edge rounded took 10 s, not 0.6.
        const parts = LOOKS.length + 1;
        if (LOOKS.every((i) => { const t = first + ((last - first) * i) / parts; return r(curve.Value(t)).Distance(r(onFace.Value(t))) < NO_GAP; })) continue;
        const strip = sum((t) => { curve.D1(t, p, du); return cone(r(new oc.gp_Vec(r(onFace.Value(t)), p)), du); }, first, last);
        missed += way === TopAbs_FORWARD ? strip : -strip;
      }
      const surface = r(new oc.BRepAdaptor_Surface(face, true)), least = surface.FirstUParameter();
      // A round face comes back to where it started, and its edges may be laid at either end of the turn.
      const [turnU, turnV] = [surface.IsUPeriodic() ? surface.UPeriod() : Infinity, surface.IsVPeriodic() ? surface.VPeriod() : Infinity];
      const apart = (d: number, turn: number) => (turn === Infinity ? d : d - turn * Math.round(d / turn));
      for (const [u, v] of ends) {
        const gap = ([x, y]: [number, number]) => Math.hypot(apart(x - u, turnU), apart(y - v, turnV)), next = starts.reduce((best, s) => (gap(s) < gap(best) ? s : best));
        starts.splice(starts.indexOf(next), 1);
        const step = apart(next[1] - v, turnV);
        if (Math.abs(step) > NO_GAP && gap(next) < SAME_CORNER) missed += step * sum((x) => { surface.D1(x, v, p, du, dv); return cone(du, dv); }, least, u);
      }
      total += face.Orientation() === TopAbs_FORWARD ? missed : -missed;
    }
    return total;
  } finally {
    clear();
  }
}

/** A solid's volume. Where an edge is not a straight line or a circle, as where two rounds cross, or runs at a slant over a round face, the quick sum drifts, so it is measured finely and what that leaves out is added. */
export function measureVolume(shape: Shape3D): number {
  if (plainEdges(shape) && !slantedEdge(shape)) return quickVolume(shape);
  const oc = getOC(), props = new oc.GProp_GProps();
  try {
    // Never VolumePropertiesGK, the Gauss-Kronrod one: it hangs for good on ordinary parts.
    oc.BRepGProp.VolumeProperties(shape.wrapped, props, FINE, false, false);
    return props.Mass() + leftOut(shape);
  } finally {
    props.delete();
  }
}
