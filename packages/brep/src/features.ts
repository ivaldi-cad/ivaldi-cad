// Solid features as data (E1 to E3, docs/V1.md): every operation is replicad's own (extrude, revolve, loft, sweep,
// fillet, chamfer, shell, fuse, cut, intersect, rotate, mirror). This file only turns a stored feature list into calls,
// so the timeline (D6) can keep, edit and replay it, and says in plain words when OCCT refuses a step.
import { Plane, Vector, Solid, cast, draw, drawCircle, getOC, importSTEP, isShape3D, measureVolume, type EdgeFinder, type Sketch, type Drawing, type Shape3D } from "replicad";
import type { DrawnHoleStep, Seg, Vec3 } from "@gerarden-cad/core";
import { BOX_CLEARANCE, Refusal, RECTANGLE_EDGE_COUNT, checkDrillRow, checkHoleMirror, cross, shellCavity, type DrawnShell } from "@gerarden-cad/core";
import { loop, rect, roundRect } from "./draw2d.ts";

type Pt = [number, number];
/** One closed outline, in the feature plane's own inches. */
export type Profile = { rect: [number, number, number, number] } | { circle: { x: number; y: number; r: number } } | { polygon: Pt[] } | { loop: readonly Seg[] } | { slot: { x: number; y: number; w: number; h: number; r: number } };
/** An outline with holes. */
export interface Region { outer: Profile; holes?: Profile[] }
/** A sketch plane: where it sits, its x direction and its normal (the way a positive extrude goes). */
export interface PlaneSpec { origin: Vec3; x: Vec3; normal: Vec3 }
export type Mode = "new" | "join" | "cut" | "intersect";
/** Copies of the tool body: a row (n copies, each one step on from the last) or a turn about an axis (default all the way round). */
export type Copies = { row: { n: number; step: Vec3 } } | { circle: { n: number; origin: Vec3; axis: Vec3; angle?: number } };
export interface Pattern { copies?: Copies; mirror?: { origin: Vec3; normal: Vec3 } }
type Axis = "X" | "Y" | "Z";
type LegacyEdgeSel = "all" | { dir: Axis } | { plane: "XY" | "XZ" | "YZ"; at: number };
/** straightAxis is a world-axis group supported on rectangular box solids. */
export type EdgeSel = LegacyEdgeSel | { straightAxis: Axis };
export type PathStep = { line: Pt } | { arc: { via: Pt; to: Pt } };

export type Feature =
  | { op: "combine"; tool: string; mode: Exclude<Mode, "new"> }
  | ({ op: "extrude"; plane: PlaneSpec; region: Region; depth: number; mode: Mode } & Pattern)
  | ({ op: "revolve"; plane: PlaneSpec; region: Region; axis: { origin: Pt; dir: Pt }; angle?: number; mode: Mode } & Pattern)
  | ({ op: "hole"; plane: PlaneSpec; x: number; y: number; d: number; depth: number | "through"; bore?: { d: number; depth: number }; sink?: { d: number; angle: number } } & Pattern)
  | { op: "drill"; plane: PlaneSpec; depth: number | "through"; circles: { id: string; x: number; y: number; d: number }[]; copies?: DrawnHoleStep["copies"]; mirror?: DrawnHoleStep["mirror"] }
  | { op: "loft"; sections: { plane: PlaneSpec; region: Region }[]; ruled?: boolean; mode: Mode }
  | { op: "sweep"; plane: PlaneSpec; from: Pt; path: PathStep[]; profile: Region; mode: Mode }
  | { op: "fillet"; r: number; edges: EdgeSel }
  | { op: "chamfer"; d: number; edges: EdgeSel }
  | { op: "shell"; thickness: number; open: { plane: "XY" | "XZ" | "YZ"; at: number } | DrawnShell["open"] };

const profile = (p: Profile): Drawing => {
  if ("rect" in p) return rect(...p.rect);
  if ("circle" in p) return drawCircle(p.circle.r).translate(p.circle.x, p.circle.y);
  if ("polygon" in p) {
    const [f, ...rest] = p.polygon;
    if (!f || rest.length < 2) throw new Error("A polygon needs at least 3 corners.");
    return rest.reduce((pen, q) => pen.lineTo(q), draw(f)).close();
  }
  if ("slot" in p) return roundRect(p.slot.w, p.slot.h, p.slot.r).translate(p.slot.x, p.slot.y);
  return loop(p.loop);
};
const region = (r: Region): Drawing => (r.holes ?? []).reduce((d, h) => d.cut(profile(h)), profile(r.outer));
const plane = (p: PlaneSpec) => new Plane([...p.origin], [...p.x], [...p.normal]);

/** Tool copies from a feature's row, circle and mirror settings (the tool itself first). */
function copiesOf(tool: Shape3D, f: Pattern): Shape3D[] {
  let out = [tool];
  const c = f.copies;
  if (c && "row" in c) out = Array.from({ length: c.row.n }, (_, i) => tool.clone().translate(c.row.step.map((v) => v * i) as unknown as [number, number, number]));
  if (c && "circle" in c) out = Array.from({ length: c.circle.n }, (_, i) => tool.clone().rotate((c.circle.angle ?? 360) / c.circle.n * i, [...c.circle.origin], [...c.circle.axis]));
  if (f.mirror) out = out.flatMap((t) => [t, t.clone().mirror([...f.mirror!.normal], [...f.mirror!.origin])]);
  return out;
}

const edgesOf = (s: LegacyEdgeSel) => (s === "all" ? undefined : "dir" in s ? (e: EdgeFinder) => e.inDirection(s.dir) : (e: EdgeFinder) => e.inPlane(s.plane, s.at));

const axes = { X: [1, 0, 0], Y: [0, 1, 0], Z: [0, 0, 1] } as const;
const angleTolerance = 1e-7; // CAD: unit-vector tolerance for parallel and perpendicular directions
const distanceTolerance = BOX_CLEARANCE;
const BOX_EDGE_COUNT = 12; // CAD: topology of a rectangular box
const BOX_FACE_COUNT = 6; // CAD: topology of a rectangular box
const SHELL_FACE_COUNT = BOX_FACE_COUNT + (BOX_FACE_COUNT - 1); // outer faces including the rim, plus all but one inside
const SHELL_VOLUME_TOLERANCE = 1e-7; // CAD: relative error for BREP volume against the analytic shell, absolute in cubic inches below one
const BOX_AXIS_EDGE_COUNT = 4; // CAD: four parallel box edges per axis
const EDGE_MIDPOINT = 0.5; // CAD: midpoint parameter on a normalized edge

function isValid(shape: Shape3D): boolean {
  const check = new (getOC().BRepCheck_Analyzer)(shape.wrapped);
  try {
    return check.IsValid();
  } finally {
    check.delete();
  }
}

function boxGeometry(body: Shape3D, unsupported: string) {
  // Six rectangular faces and twelve right-angle edges on one valid solid.
  // Checking distinct incident faces excludes seams and coplanar splits.
  if (!(body instanceof Solid) || !isValid(body)) throw new Error(unsupported);
  const edges = body.edges;
  const faces = body.faces.map((face) => ({ face, edges: face.edges }));
  if (edges.length !== BOX_EDGE_COUNT || faces.length !== BOX_FACE_COUNT ||
      faces.some(({ face, edges }) => face.geomType !== "PLANE" || edges.length !== RECTANGLE_EDGE_COUNT)) throw new Error(unsupported);
  const sides = faces.map(({ face, edges }) => ({ face, edges, normal: face.normalAt().normalized() }));
  for (const edge of edges) {
    const adjacent = sides.filter((side) => side.edges.some((boundary) => boundary.isSame(edge)));
    const [a, b] = adjacent;
    if (edge.geomType !== "LINE" || adjacent.length !== 2 || !a || !b ||
        Math.abs(a.normal.dot(b.normal)) > angleTolerance) throw new Error(unsupported);
  }

  return { edges, sides, faces };
}

function shellBox(body: Shape3D, open: DrawnShell["open"], thickness: number): Shape3D {
  const unsupported = "Shell needs a world-axis rectangular box with one matching face.";
  const { faces } = boxGeometry(body, unsupported);
  const dimensions = (["X", "Y", "Z"] as const).map((axis, i) => {
    const direction = new Vector([...axes[axis]]);
    const pair = faces.map(f => f.face).filter(f => f.normalAt().cross(direction).Length <= angleTolerance);
    if (pair.length !== 2) throw new Error(unsupported);
    const coordinate = (face: typeof pair[number]) => face.center.toTuple()[i]!;
    pair.sort((a, b) => coordinate(a) - coordinate(b));
    return { axis, length: coordinate(pair[1]!) - coordinate(pair[0]!), pair };
  });
  const end = dimensions.find(d => d.axis === open.axis);
  if (!end || (open.side !== "min" && open.side !== "max")) throw new Error(unsupported);
  const [w, h] = dimensions.filter(d => d !== end).map(d => d.length);
  const cavity = shellCavity("Shell", thickness, w!, h!, end.length);
  const face = end.pair[open.side === "max" ? 1 : 0]!;
  const original = measureVolume(body);
  const expected = original - cavity;
  const result = body.shell(thickness, finder => finder.inList([face]));
  const volume = measureVolume(result);
  if (result.solids.length !== 1 || result.faces.length !== SHELL_FACE_COUNT || !isValid(result) || !(volume > 0 && volume < original) ||
      Math.abs(volume - expected) > SHELL_VOLUME_TOLERANCE * Math.max(1, expected)) {
    throw new Error("Shell did not produce one valid solid with the requested wall thickness.");
  }
  return result;
}

function dressEdges(body: Shape3D, op: "fillet" | "chamfer", size: number, selector: EdgeSel): Shape3D {
  if (selector === "all" || !("straightAxis" in selector)) return body[op](size, edgesOf(selector));
  const unsupported = "Straight axis groups require a rectangular box solid.";
  const { edges } = boxGeometry(body, unsupported);
  const axis = selector.straightAxis;
  const direction = new Vector([...axes[axis]]);
  const selected = edges.filter((edge) => edge.tangentAt(EDGE_MIDPOINT).normalized().cross(direction).Length <= angleTolerance);
  if (!selected.length) throw new Error(`No eligible straight edges parallel to ${axis}.`);
  if (selected.length !== BOX_AXIS_EDGE_COUNT) throw new Error(unsupported);

  // Dressing both ends of each transverse edge needs room for two setbacks.
  const transverse = edges.filter((edge) => !selected.includes(edge));
  const maxSize = Math.min(...transverse.map((edge) => edge.length)) / 2;
  if (!Number.isFinite(size) || size <= distanceTolerance || size >= maxSize - distanceTolerance) {
    throw new Error(`Use a positive size above ${distanceTolerance} inches and smaller than half the shortest transverse edge (${maxSize} inches before tolerance).`);
  }

  // Save each supporting line before the finder takes ownership of the selected edges.
  const lines = selected.map((edge) => ({ point: edge.startPoint, tangent: edge.tangentAt(EDGE_MIDPOINT).normalized() }));
  const result = body[op](size, (finder) => finder.inList(selected));
  // Replicad can return the one dressed solid wrapped in a compound.
  if (result.solids.length !== 1 || !isValid(result)) throw new Error("The straight axis group did not produce a valid solid.");
  const retained = result.edges.some((edge) => {
    if (edge.geomType !== "LINE") return false;
    const start = edge.startPoint, end = edge.endPoint;
    return lines.some(({ point, tangent }) =>
      start.sub(point).cross(tangent).Length <= distanceTolerance &&
      end.sub(point).cross(tangent).Length <= distanceTolerance);
  });
  if (retained) throw new Error("The modeller did not replace every edge in the straight axis group.");
  return result;
}

function drillRow(body: Shape3D, f: Extract<Feature, { op: "drill" }>, i: number): Shape3D {
  checkDrillRow("Hole row", f.copies, f.circles.length, f.depth, f.plane.normal);
  const { x, y, d } = f.circles[0]!;
  if (!Number.isFinite(d) || d <= 0) throw new Error("A hole row needs a finite diameter above 0.");
  const { sides } = boxGeometry(body, "A hole row requires a rectangular box solid.");
  const { n, step } = f.copies!.row;
  if (Math.hypot(...step) <= d + distanceTolerance) throw new Error("Holes in a row must not touch or overlap.");
  const axis = new Vector([...f.plane.normal]), across = new Vector([...f.plane.x]);
  const first = new Vector([...f.plane.origin]).add(across.multiply(x)).add(axis.cross(across).multiply(y));
  const pitch = new Vector([...step]);
  // Check the whole circle against each side plane. A tangent cut still removes the full volume.
  const ends = sides.filter(({ normal }) => normal.cross(axis).Length <= angleTolerance);
  if (ends.length !== 2) throw new Error("Drill a row perpendicular to a rectangular box face.");
  for (const side of sides) {
    if (ends.includes(side)) continue;
    const offset = side.face.center.sub(first).dot(side.normal), advance = pitch.dot(side.normal);
    for (let j = 0; j < n; j++) {
      if (!(offset - j * advance > d / 2 + distanceTolerance)) throw new Error(`Hole row instance ${j + 1} touches an edge, clips or misses the target.`);
    }
  }
  const result = applyStep(body, { op: "hole", plane: f.plane, x, y, d, depth: "through", copies: f.copies }, i);
  const thickness = Math.abs(ends[0]!.face.center.sub(ends[1]!.face.center).dot(axis));
  const expected = n * Math.PI * (d / 2) ** 2 * thickness;
  const removed = measureVolume(body) - measureVolume(result);
  if (result.solids.length !== 1 || !isValid(result) || !(Math.abs(removed - expected) <= expected * 1e-7)) { // CAD: relative cut volume tolerance
    throw new Error("The hole row did not cut every through hole in one valid solid.");
  }
  return result;
}

/** Project the uncut box into the Hole sketch. Both circles must clear all four sides before either cut. */
function mirroredCircles(body: Shape3D, drill: Extract<Feature, { op: "drill" }>, base?: Feature) {
  const { plane, circles, mirror } = drill;
  checkHoleMirror("Hole", mirror);
  const seed = circles[0];
  if (!seed || circles.length !== 1 || drill.depth !== "through" || "row" in drill || "copies" in drill) {
    throw new Error("Mirror needs one through circle without a pattern.");
  }
  const unsupported = "Mirror needs a plain rectangular extrude aligned with the Hole sketch.";
  if (base?.op !== "extrude" || base.mode !== "new" || base.copies || base.mirror ||
      base.plane.normal.some((v, k) => v !== plane.normal[k])) throw new Error(unsupported);
  const { edges } = boxGeometry(body, unsupported);
  const copy = { ...seed, [mirror.axis]: 2 * mirror.at - seed[mirror.axis] };
  if (Math.abs(copy[mirror.axis] - seed[mirror.axis]) <= seed.d + distanceTolerance) {
    throw new Error("Mirror holes must not overlap or touch.");
  }
  const pair = [seed, copy];
  const origin = new Vector([...plane.origin]);
  for (const axis of ["x", "y"] as const) {
    const direction = new Vector([...(axis === "x" ? plane.x : cross(plane.normal, plane.x))]);
    const parallel = edges.filter((edge) => edge.tangentAt(EDGE_MIDPOINT).normalized().cross(direction).Length <= angleTolerance);
    if (parallel.length !== BOX_AXIS_EDGE_COUNT) throw new Error(unsupported);
    const ends = edges.flatMap((edge) => [edge.startPoint, edge.endPoint]).map((point) => point.sub(origin).dot(direction));
    const clearance = seed.d / 2 + distanceTolerance;
    if (!pair.every((c) => c[axis] > Math.min(...ends) + clearance && c[axis] < Math.max(...ends) - clearance)) {
      throw new Error("Keep both Mirror holes strictly inside the rectangular part, clear of its edges.");
    }
  }
  return pair;
}

const NO_CUT_IN3 = 1e-9; // CAD: ignore volume noise in a non-intersecting cut (cubic inches)

/** Sketched on the flipped plane, k inches out from the face, because a hole goes along minus the normal. */
function holeCircle(p: PlaneSpec, x: number, y: number, d: number, k: number): Sketch {
  const origin = p.origin.map((v, j) => v + k * p.normal[j]!) as unknown as Vec3;
  const down = p.normal.map((v) => -v) as unknown as Vec3;
  // Local y runs the other way on the flipped plane: negate it so y is the given plane's own y.
  return drawCircle(d / 2).translate(x, -y).sketchOnPlane(plane({ ...p, origin, normal: down })) as Sketch;
}

/** The cylinder a hole takes out: from the face inward, or clear through the part. */
function holeTool(part: () => Shape3D, p: PlaneSpec, x: number, y: number, d: number, depth: number | "through"): Shape3D {
  if (depth !== "through") return holeCircle(p, x, y, d, 0).extrude(depth) as Shape3D;
  const [lo, hi] = part().boundingBox.bounds;
  const projection = (high: boolean) => p.normal.reduce((sum, v, j) =>
    sum + v * (((v >= 0) === high ? hi : lo)[j]! - p.origin[j]!), 0);
  const start = projection(true) + 1; // CAD: extend one inch past each bound to clear both sides
  return holeCircle(p, x, y, d, start).extrude(start - projection(false) + 1) as Shape3D;
}

/** One boolean between a part and many tools at once. Finished as replicad finishes its own cut. */
function withTools(op: "Cut" | "Common", body: Shape3D, tools: Shape3D[]): Shape3D {
  const oc = getOC();
  const args = new oc.NCollection_List_TopoDS_Shape(), list = new oc.NCollection_List_TopoDS_Shape();
  const builder = new oc[`BRepAlgoAPI_${op}`]();
  try {
    args.Append(body.wrapped);
    for (const tool of tools) list.Append(tool.wrapped);
    builder.SetArguments(args);
    builder.SetTools(list);
    builder.Build();
    if (builder.HasErrors()) throw new Error(`Could not ${op.toLowerCase()} the holes together`);
    builder.SimplifyResult(true, true, 0.001); // CAD: the angle tolerance replicad simplifies with, radians
    return cast(builder.Shape()) as Shape3D;
  } finally {
    builder.delete();
    list.delete();
    args.delete();
  }
}

/**
 * The circles of one step that reach no other circle, cut in one operation (roadmap step 2.13). It answers only when it can
 * show that each takes something out, and gives back the part and the circles still to cut. Otherwise null.
 * shortcut: circles that reach one another are still cut one by one, because one operation over crossing tools is slower
 * (20 stacked circles: 1 s against 0.3 s); group them if drawings with many of those get slow.
 */
function cutClear<C extends { x: number; y: number; d: number }>(body: Shape3D, p: PlaneSpec, depth: number | "through", circles: C[]): { body: Shape3D; rest: C[] } | null {
  const clear = circles.filter((c) => !circles.some((o) => o !== c && Math.hypot(o.x - c.x, o.y - c.y) <= (o.d + c.d) / 2));
  if (clear.length < 2) return null;
  try {
    const tools = clear.map(({ x, y, d }) => holeTool(() => body, p, x, y, d, depth));
    // The tools are apart, so one intersection holds the pieces each of them takes out.
    const taken = clear.map(() => 0);
    const { origin, xDir, yDir } = plane(p);
    for (const piece of withTools("Common", body, tools).solids) {
      const at = piece.edges[0]!.startPoint.sub(origin), x = at.dot(xDir), y = at.dot(yDir);
      const gap = (c: C) => Math.hypot(c.x - x, c.y - y) - c.d / 2;
      const own = clear.reduce((best, c, i) => (gap(c) < gap(clear[best]!) ? i : best), 0);
      taken[own] = taken[own]! + measureVolume(piece);
    }
    if (!taken.every((v) => v > NO_CUT_IN3)) return null;
    const result = withTools("Cut", body, tools);
    // Two operations must agree: what came out is the sum of what each circle was seen to take.
    const left = measureVolume(result), expected = taken.reduce((a, b) => a + b);
    if (!(left > 0 && isValid(result) && Math.abs(measureVolume(body) - left - expected) <= expected * 1e-7)) return null; // CAD: relative cut volume tolerance
    return { body: result, rest: circles.filter((c) => !clear.includes(c)) };
  } catch {
    return null;
  }
}

/** Join, cut or intersect two solids with the kernel's own operation. Anything but one whole solid of the right volume is refused. */
function combineSolids(target: Shape3D, tool: Shape3D, toolName: string, mode: Exclude<Mode, "new">): Shape3D {
  const kept = measureVolume(target), used = measureVolume(tool), common = target.intersect(tool), overlap = measureVolume(common);
  const apart = !(overlap > 1e-9); // CAD: a volume under a billionth of a cubic inch is no overlap
  if (apart && mode === "cut") throw new Refusal(`${toolName} does not overlap the part it cuts, so nothing would be taken out. Move one until they overlap.`);
  if (apart && mode === "intersect") throw new Refusal(`${toolName} does not overlap the part, so keeping only what they share leaves nothing. Move one until they overlap.`);
  const result = mode === "join" ? target.fuse(tool) : mode === "cut" ? target.cut(tool) : common;
  const [solid, ...others] = result.solids;
  if (!solid) throw new Refusal(`the ${mode} leaves nothing: ${toolName} covers the whole part. Swap the two, or make ${toolName} smaller.`);
  if (others.length) {
    throw new Refusal(apart ? `${toolName} does not touch the part along a face, so they cannot be one part. Move one until they meet or overlap.`
      : `the ${mode} leaves ${others.length + 1} separate pieces, and a part must be one piece. Move or resize one of the two.`);
  }
  // Two operations must agree. Take the measured change first: added to a big volume, a small overlap is lost in rounding.
  const volume = measureVolume(solid);
  const [got, expected] = mode === "join" ? [volume - kept, used - overlap] : [kept - (mode === "cut" ? volume : measureVolume(target.cut(tool))), overlap];
  const noise = 1e-14 * (mode === "join" ? Math.max(kept, used) : kept); // CAD: relative rounding in a measured volume
  const curved = 1e-4 * Math.min(kept, used); // CAD: relative error the kernel leaves where two curved faces cross
  // Under half the change, so a result that did not change never passes. A join may add nothing: the tool can be wholly inside.
  const limit = mode === "join" && expected <= noise ? curved : Math.min(curved, expected / 2);
  if (limit < noise) throw new Refusal(`one of the two solids, or what they share, is too small beside the other to check the ${mode}. Resize or move one of the two.`);
  if (!isValid(solid) || !(Math.abs(got - expected) <= limit)) throw new Refusal(`the ${mode} did not produce one valid solid of the expected volume.`);
  return solid;
}

/** Applies one feature to the part so far (null before the first). A refusal names the step and says what to change. */
function applyStep(prior: Shape3D | null, f: Feature, i: number, tool?: Shape3D, base?: Feature): Shape3D {
  const name = `Step ${i + 1} (${f.op})`;
  let body = prior;
  const need = (): Shape3D => {
    if (!body) throw new Error(`${name} needs a part to work on: start with a new part (an extrude, a revolve, a loft or a sweep).`);
    return body;
  };
  const combine = (tools: Shape3D[], mode: Mode) => {
    if (mode === "new") {
      if (body) throw new Error(`${name}: this design already has its one new part; join, cut or intersect with it instead.`);
      body = tools.reduce((a, t) => a.fuse(t));
      return;
    }
    let b = need();
    for (const t of tools) b = mode === "join" ? b.fuse(t) : mode === "cut" ? b.cut(t) : b.intersect(t);
    body = b;
  };
  try {
    switch (f.op) {
      case "combine": {
        if (!tool) throw new Refusal(f.tool + " is unavailable, broken or already consumed.");
        body = combineSolids(need(), tool, f.tool, f.mode);
        break;
      }
      case "extrude":
        combine(copiesOf(region(f.region).sketchOnPlane(plane(f.plane)).extrude(f.depth) as Shape3D, f), f.mode);
        break;
      case "revolve": {
        // The axis is given in the plane's own inches; replicad wants it in world inches.
        const X = f.plane.x, N = f.plane.normal, Y = cross(N, X);
        const world = (a: Pt, base: Vec3 | null): [number, number, number] => [0, 1, 2].map((k) => (base ? base[k]! : 0) + a[0] * X[k]! + a[1] * Y[k]!) as [number, number, number];
        const t = region(f.region).sketchOnPlane(plane(f.plane)).revolve(world(f.axis.dir, null), { origin: world(f.axis.origin, f.plane.origin), angle: f.angle }) as Shape3D;
        combine(copiesOf(t, f), f.mode);
        break;
      }
      case "hole": {
        if (f.bore && f.bore.d <= f.d) throw new Error(`${name}: a counterbore must be wider than the hole (${f.bore.d} against ${f.d}).`);
        if (f.bore && typeof f.depth === "number" && f.bore.depth >= f.depth) throw new Error(`${name}: a counterbore must not be deeper than the hole (${f.bore.depth} against ${f.depth}).`);
        let t = holeTool(need, f.plane, f.x, f.y, f.d, f.depth);
        if (f.bore) t = t.fuse(holeTool(need, f.plane, f.x, f.y, f.bore.d, f.bore.depth));
        if (f.sink) {
          // A cone as wide as the sink at the face, narrowing to the hole at the depth its angle gives.
          const run = (f.sink.d - f.d) / 2 / Math.tan((f.sink.angle * Math.PI) / 360);
          if (!(f.sink.d > f.d)) throw new Error(`${name}: a countersink must be wider than the hole (${f.sink.d} against ${f.d}).`);
          const ring = (k: number, d: number) => holeCircle(f.plane, f.x, f.y, d, k);
          t = t.fuse(ring(0, f.sink.d).loftWith([ring(-run, f.d)], { ruled: true }) as Shape3D);
        }
        combine(copiesOf(t, f), "cut");
        break;
      }
      case "drill": {
        if ("copies" in f && "mirror" in f) throw new Error("Choose either copies (Row) or Mirror, never both.");
        if (f.copies !== undefined) return drillRow(need(), f, i);
        // Keep the entire drawn step together so a missed circle leaves the prior body intact.
        const whole = need();
        const circles = "mirror" in f ? mirroredCircles(whole, f, i === 1 ? base : undefined) : f.circles;
        const oneByOne = (from: Shape3D, list: typeof circles) => {
          let result = from, volume = measureVolume(from);
          for (const { id, x, y, d } of list) {
            const cut = applyStep(result, { op: "hole", plane: f.plane, depth: f.depth, x, y, d }, i);
            const remaining = measureVolume(cut);
            if (remaining <= 0) throw new Error(`${name}: circle ${id} removes the whole target part. Use a smaller diameter or depth.`);
            if (volume - remaining <= NO_CUT_IN3) {
              throw new Error(`${name}: circle ${id} does not cut the target part. Check its centre, sketch plane, and depth.`);
            }
            result = cut;
            volume = remaining;
          }
          return result;
        };
        const quick = cutClear(whole, f.plane, f.depth, circles);
        let result: Shape3D;
        try {
          result = quick ? oneByOne(quick.body, quick.rest) : oneByOne(whole, circles);
        } catch (e) {
          if (!quick) throw e;
          result = oneByOne(whole, circles); // in the order drawn, so the refusal names the circle at fault
        }
        if (f.mirror && (result.solids.length !== 1 || !isValid(result))) {
          throw new Error("Mirror did not produce one valid solid.");
        }
        body = result;
        break;
      }
      case "loft": {
        const [first, ...rest] = f.sections.map((s) => region(s.region).sketchOnPlane(plane(s.plane)) as Sketch);
        if (!first || rest.length === 0) throw new Error("A loft needs at least two sections.");
        combine([first.loftWith(rest, { ruled: f.ruled }) as Shape3D], f.mode);
        break;
      }
      case "sweep": {
        const pen = f.path.reduce((q, s) => ("line" in s ? q.lineTo(s.line) : q.threePointsArcTo(s.arc.to, s.arc.via)), draw(f.from));
        const spine = pen.done().sketchOnPlane(plane(f.plane)) as Sketch;
        const prof = region(f.profile);
        combine([spine.sweepSketch((pl, o) => (prof as unknown as { sketchOnPlane(p: Plane, o?: unknown): Sketch }).sketchOnPlane(pl, o)) as Shape3D], f.mode);
        break;
      }
      case "fillet":
        body = dressEdges(need(), f.op, f.r, f.edges);
        break;
      case "chamfer":
        body = dressEdges(need(), f.op, f.d, f.edges);
        break;
      case "shell": {
        const o = f.open;
        body = "axis" in o ? shellBox(need(), o, f.thickness) : need().shell(f.thickness, (fc) => fc.inPlane(o.plane, o.at));
        break;
      }
    }
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    if (f.op === "combine") throw new Error(`${name}: ${e instanceof Refusal ? why : `the modeller could not ${f.mode} ${f.tool} (${why}). Move or resize one of the two.`}`);
    throw new Error(why.startsWith("Step ") ? why : `${name}: the modeller refused it (${why}). Try a smaller size or a different edge.`);
  }
  return body!;
}

/** Builds a feature list into one solid, in inches. The first step that fails throws, naming itself. */
export function runFeatures(list: readonly Feature[]): Shape3D {
  const body = list.reduce<Shape3D | null>((b, f, i) => applyStep(b, f, i, undefined, list[0]), null);
  if (!body) throw new Error("No features: start with a new part.");
  return body;
}

export type StepStatus = "ok" | "broken" | "skipped" | "rolled back";
export interface StepResult<F extends Feature = Feature> { feature: F; status: StepStatus; message?: string; volume?: number }
export interface Replay<F extends Feature = Feature> { steps: StepResult<F>[]; /** The part after the last good step at or before the marker; null if none built. */ body: Shape3D | null }

/**
 * The timeline's engine (D6): builds the list step by step. `upTo` is the roll-back marker (index of the last step
 * to build; later ones show as "rolled back" and stay in the list). The first step that fails is "broken" with its
 * plain-words reason; the part stays as the step before it left it, and every later step is "skipped" and names it.
 */
export function replay<F extends Feature>(list: readonly F[], opts: { upTo?: number } = {}): Replay<F> {
  const last = opts.upTo ?? list.length - 1;
  if (list.length > 0 && (last < 0 || last >= list.length)) throw new Error(`There is no step ${last + 1} in this list of ${list.length}.`);
  const result: Replay<F> = { steps: [], body: null };
  list.forEach((feature, i) => {
    if (i > last) result.steps.push({ feature, status: "rolled back" });
    else replayStep(result, feature);
  });
  return result;
}

/** Advance one part, committing only after the kernel has returned a measurable body. */
export function replayStep<F extends Feature>(result: Replay<F>, feature: F, tool?: Shape3D): void {
  const { steps } = result;
  const previous = steps.at(-1);
  if (previous?.status === "broken" || previous?.status === "skipped") {
    const message = previous.status === "skipped" ? previous.message : "Not built: step " + steps.length + " failed first.";
    steps.push({ feature, status: "skipped", message });
    return;
  }
  try {
    const body = applyStep(result.body, feature, steps.length, tool, steps[0]?.feature);
    steps.push({ feature, status: "ok", volume: measureVolume(body) });
    result.body = body;
  } catch (e) {
    steps.push({ feature, status: "broken", message: e instanceof Error ? e.message : String(e) });
  }
}

const checkStep = (list: readonly Feature[], i: number) => {
  if (!Number.isInteger(i) || i < 0 || i >= list.length) throw new Error(`There is no step ${i + 1} in this list of ${list.length}.`);
};
/** Pure list edits for the timeline: each gives a new list and leaves the old one alone. */
export const replaceStep = (list: readonly Feature[], i: number, f: Feature): Feature[] => { checkStep(list, i); return list.map((g, k) => (k === i ? f : g)); };
export const removeStep = (list: readonly Feature[], i: number): Feature[] => { checkStep(list, i); return list.filter((_, k) => k !== i); };
export const insertStep = (list: readonly Feature[], i: number, f: Feature): Feature[] => {
  if (i < 0 || i > list.length) throw new Error(`There is no place ${i + 1} in this list of ${list.length}.`);
  return [...list.slice(0, i), f, ...list.slice(i)];
};
export const moveStep = (list: readonly Feature[], from: number, to: number): Feature[] => {
  checkStep(list, from); checkStep(list, to);
  const rest = removeStep(list, from);
  return insertStep(rest, to, list[from]!);
};

/** One solid read from a STEP file: its volume and box in inches, as the model counts. */
export interface StepSolid { shape: Shape3D; volume: number; box: [number, number, number, number, number, number] }

/**
 * STEP in (I3): replicad's own reader. OCCT turns every file into its working unit (millimetres, which a STEP export of
 * ours puts back), so each solid is scaled to inches here. A file with no solid in it is refused.
 */
export async function stepIn(file: Blob): Promise<StepSolid[]> {
  getOC().Interface_Static.SetCVal("xstep.cascade.unit", "MM");
  let shape;
  try { shape = await importSTEP(file); } catch (e) { throw new Error(`This is not a STEP file the modeller can read (${e instanceof Error ? e.message : String(e)}).`); }
  const list = ("solids" in shape ? (shape as unknown as { solids: Shape3D[] }).solids : isShape3D(shape) ? [shape] : []) as Shape3D[];
  if (list.length === 0) throw new Error("This STEP file holds no solid parts (surfaces or wires only), so there is nothing to bring in.");
  return list.map((s) => {
    const shape = s.scale(1 / 25.4, [0, 0, 0]);
    const [[x0, y0, z0], [x1, y1, z1]] = shape.boundingBox.bounds as [[number, number, number], [number, number, number]];
    return { shape, volume: measureVolume(shape), box: [x0, x1, y0, y1, z0, z1] };
  });
}
