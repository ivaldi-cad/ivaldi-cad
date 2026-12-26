// Solid features as data (E1 to E3, docs/V1.md): every operation is replicad's own (extrude, revolve, loft, sweep,
// fillet, chamfer, shell, fuse, cut, intersect, rotate, mirror). This file only turns a stored feature list into calls,
// so the timeline (D6) can keep, edit and replay it, and says in plain words when OCCT refuses a step.
import { CompoundSketch, EdgeFinder, FaceFinder, Plane, Vector, Solid, cast, draw, drawCircle, getOC, importSTEP, isShape3D, localGC, makeBaseBox, makeLine, makeSolid, makeVertex, measureArea, measureDistanceBetween, type Edge, type Face, type Sketch, type SketchInterface, type Sketches, type Drawing, type Shape3D } from "replicad";
import type { DrawnHoleStep, Seg, Vec3 } from "@gerarden-cad/core";
import { BOX_CLEARANCE, Refusal, fraction, RECTANGLE_EDGE_COUNT, checkDrillRow, checkHoleMirror, cross, shellCavity, type DrawnShell } from "@gerarden-cad/core";
import { loop, rect, roundRect } from "./draw2d.ts";
import { agrees, hollow, mitred, once, outlineOf, sweepWork, workedOut } from "./sweep.ts";
import { checkFeature, coneDepth, fromStart } from "./read.ts";
import { measureVolume } from "./volume.ts";

type Pt = [number, number];
type Pt3 = [number, number, number];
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
function copiesOf<T extends Shape3D | Edge>(tool: T, f: Pattern): T[] {
  let out = [tool];
  const c = f.copies;
  if (c && "row" in c) out = Array.from({ length: c.row.n }, (_, i) => tool.clone().translate(c.row.step.map((v) => v * i) as unknown as [number, number, number]) as T);
  if (c && "circle" in c) out = Array.from({ length: c.circle.n }, (_, i) => tool.clone().rotate((c.circle.angle ?? 360) / c.circle.n * i, [...c.circle.origin], [...c.circle.axis]) as T);
  if (f.mirror) out = out.flatMap((t) => [t, t.clone().mirror([...f.mirror!.normal], [...f.mirror!.origin]) as T]);
  return out;
}

/** An outline's points a hair off its centre line, put on it: turned as drawn they leave a pinhole the modeller cannot close. */
function onAxis(r: Region, { origin: [ox, oy], dir: [dx, dy] }: { origin: Pt; dir: Pt }): Region {
  const put = ([x, y]: readonly [number, number]): [number, number] => {
    const off = ((x - ox) * dy - (y - oy) * dx) / (dx * dx + dy * dy);
    return Math.abs(off) * Math.hypot(dx, dy) <= distanceTolerance ? [x - off * dy, y + off * dx] : [x, y];
  };
  const fix = (p: Profile): Profile => ("loop" in p ? { loop: p.loop.map((g) => ({ ...g, a: put(g.a), b: put(g.b) })) } : p);
  return { outer: fix(r.outer), holes: r.holes?.map(fix) };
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
  if (result.faces.length !== SHELL_FACE_COUNT || !(volume > 0 && volume < original) ||
      Math.abs(volume - expected) > SHELL_VOLUME_TOLERANCE * Math.max(1, expected)) {
    throw new Error("Shell did not leave the requested wall thickness.");
  }
  return result;
}

const SIXTEENTHS = 16; // CAD: the house fraction, sixteenths to the inch
const MOST_EDGES = 60; // CAD: edges the modeller can round quickly enough to try several sizes
/** The next size down that does fit, found by building it, halving the gap each time. */
function largestFit(body: Shape3D, size: number, dress: (d: number) => Shape3D): string {
  const [lo, hi] = body.boundingBox.bounds;
  let fits = 0, fails = Math.ceil(Math.min(size, Math.max(...hi.map((v, k) => v - lo[k]!))) * SIXTEENTHS);
  // shortcut: a part of over MOST_EDGES edges gets no size, because each try can take a second; raise it when rounds build faster.
  if (body.edges.length > MOST_EDGES || fails < 2) return TRY.fillet;
  while (fails - fits > 1) {
    const mid = Math.floor((fits + fails) / 2);
    try { dress(mid / SIXTEENTHS); fits = mid; } catch { fails = mid; }
  }
  return fits ? `The largest that fits, to 1/16 in, is ${fraction(fits / SIXTEENTHS)} in.` // CAD: sizes are tried in sixteenths
    : "Not even 1/16 in fits: an edge picked may be smooth already. Pick other edges."; // CAD: the smallest size tried
}

/** One edge at a slight corner, seen in the corner's own x and y. */
interface Leg {
  /** How far a point lies to the side of the edge, and which way is to the side of it there. */
  beside: (p: Pt) => { by: number; way: Pt };
  /** The place this far back along the edge from the corner, and this far to the side of it. */
  back: (long: number, by: number) => Pt;
  round: boolean;
  /** A copy of a solid moved this far along the edge, towards the corner and on. */
  along: (solid: Shape3D, long: number) => Shape3D;
}
/** A place where two edges that are rounded or bevelled together meet at a slight corner. x runs half way between the two, y to the side and z square to both. */
interface SlightCorner { at: Vec3; x: Pt3; y: Pt3; z: Pt3; turn: number; legs: [Leg, Leg] }
const CLEAR = 1e-6; // CAD: inches; a gap wider than the kernel's own looseness
const SMOOTH = 0.01; // CAD: radians; under this the modeller rounds straight on past a corner, over it and up to about 0.2 it makes nothing sound
/** An angle and a place, as a refusal says them. */
const degrees = (radians: number) => Number(((Math.abs(radians) * 180) / Math.PI).toPrecision(2)); // CAD: degrees in half a turn
const place = (p: readonly number[]) => `(${p.map((v) => Math.round(v * 1e4) / 1e4 || 0).join(", ")})`; // CAD: inches to four places
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sized = (a: Vec3, long: number): Pt3 => { const by = long / Math.hypot(...a); return [a[0] * by, a[1] * by, a[2] * by]; };

function circleOf(edge: Edge): { middle: Vec3; axis: Vec3 } | null {
  if (edge.geomType !== "CIRCLE") return null;
  const [r, clear] = localGC(), oc = getOC();
  try {
    const circle = r(r(new oc.BRepAdaptor_Curve(edge.wrapped)).Circle()), at = r(circle.Location()), way = r(r(circle.Axis()).Direction());
    return { middle: [at.X(), at.Y(), at.Z()], axis: [way.X(), way.Y(), way.Z()] };
  } finally {
    clear();
  }
}

/** The corner where two edges meet, given the way each leaves it. */
function cornerOf(at: Vec3, turn: number, ends: readonly [{ edge: Edge; way: Vec3 }, { edge: Edge; way: Vec3 }]): SlightCorner {
  const rounds = ends.map(({ edge }) => circleOf(edge)), [a, b] = ends;
  const x = sized(plus(b.way, a.way, -1), 1), y = sized(cross(rounds.find((r) => r)?.axis ?? cross(b.way, a.way), x), 1), z = sized(cross(x, y), 1);
  const legs = ends.map(({ way }, k): Leg => {
    const on: Pt = [-dot(way, x), -dot(way, y)], up = Math.sign(on[0]), side: Pt = [-on[1] * up, on[0] * up], round = rounds[k]; // towards the corner, and a quarter turn to the side
    if (!round) return { round: false, beside: ([u, v]) => ({ by: u * side[0] + v * side[1], way: side }), back: (long, by) => [by * side[0] - long * on[0], by * side[1] - long * on[1]], along: (solid, long) => solid.clone().translate(sized(way, -long)) as Shape3D };
    const off = plus(round.middle, at, -1), p = dot(off, x), q = dot(off, y), r = Math.hypot(p, q), left = Math.sign(q);
    const turns = Math.sign(-p * on[1] + q * on[0]); // which way round the middle, from x to y, leads towards the corner
    return {
      round: true,
      beside: ([u, v]) => { const far = Math.hypot(p - u, q - v); return { by: left * (r - far), way: [(left * (p - u)) / far, (left * (q - v)) / far] }; },
      back: (long, by) => { const angle = Math.atan2(-q, -p) - (turns * long) / r, far = r - left * by; return [p + far * Math.cos(angle), q + far * Math.sin(angle)]; },
      along: (solid, long) => solid.clone().rotate((long / r) * (180 / Math.PI), [...round.middle], sized(z, turns)) as Shape3D, // CAD: degrees in half a turn
    };
  }) as [Leg, Leg];
  return { at, x, y, z, turn, legs };
}

/** A shape the modeller hands over, as one of ours. That takes a handle of its own, so the one handed over is let go. */
function owned(raw: Parameters<typeof cast>[0]) {
  try { return cast(raw); } finally { raw.delete(); }
}

interface Chains { chain: Edge[]; corners: SlightCorner[] }
/** Every edge the modeller rounds or bevels for the ones picked, since it goes on along edges that run on smoothly, and the slight corners it takes for smooth (roadmap step 2.46b). */
function chainsOf(body: Shape3D, op: "fillet" | "chamfer", size: number, edges: readonly Edge[]): Chains {
  const oc = getOC(), maker = op === "fillet" ? new oc.BRepFilletAPI_MakeFillet(body.wrapped) : new oc.BRepFilletAPI_MakeChamfer(body.wrapped);
  const chain: Edge[] = [], corners: SlightCorner[] = [];
  try {
    for (const e of edges) maker.Add(size, e.wrapped);
    for (let c = 1; c <= maker.NbContours(); c++) {
      const run = Array.from({ length: maker.NbEdges(c) }, (_, i) => owned(maker.Edge(c, i + 1)) as Edge);
      chain.push(...run);
      if (run.length < 2) continue;
      const ends = run.map((edge) => [0, 1].map((end) => ({ edge, at: edge.pointAt(end).toTuple(), way: sized(edge.tangentAt(end).toTuple(), end ? -1 : 1) })));
      for (const [i, own] of ends.entries()) for (const a of own) for (const b of ends.slice(i + 1).flat()) {
        if (Math.hypot(...plus(a.at, b.at, -1)) > CLEAR) continue;
        const turn = Math.atan2(Math.hypot(...cross(b.way, a.way)), -dot(a.way, b.way));
        if (turn * size >= CLEAR) corners.push(cornerOf(a.at, turn, [a, b]));
      }
    }
    return { chain, corners };
  } finally {
    maker.delete();
  }
}

/** Where the mitre of a slight corner stands this far to the side, as far from the one edge as from the other, and the way it goes on. */
function mitreAt({ legs: [a, b] }: SlightCorner, y: number): { at: Pt; way: Pt } {
  let x = 0;
  for (let step = 0; ; step++) {
    const u = a.beside([x, y]), v = b.beside([x, y]);
    if (step === 8) return { at: [x, y], way: [u.way[0] + v.way[0], u.way[1] + v.way[1]] }; // CAD: a count; each step doubles the figures that are right
    x += (v.by - u.by) / (u.way[0] - v.way[0]);
  }
}

/** A solid of its own, which shares nothing with the first. */
function copied(shape: Shape3D): Shape3D {
  const [r, clear] = localGC(), oc = getOC();
  try { return owned(r(new oc.BRepBuilderAPI_Transform(shape.wrapped, r(new oc.gp_Trsf()), true, false)).Shape()) as Shape3D; } finally { clear(); }
}

/** The faces along which solids that were parted meet, each of them twice. */
function partings(pieces: readonly Shape3D[]): Face[] {
  const all = pieces.flatMap((piece, of) => piece.faces.map((face) => ({ of, face, middle: face.center.toTuple(), area: measureArea(face) })));
  return all.filter((a) => all.some((b) => a.of !== b.of && Math.hypot(...plus(a.middle, b.middle, -1)) < CLEAR && Math.abs(a.area - b.area) < CLEAR)).map(({ face }) => face);
}

/** A small block on one leg of a slight corner, from an end square to the leg up to the mitre. filled: what the block holds once the part, with the blocks taken out, is moved on along the leg as far as the mitre and past it. */
interface Block { solid: Shape3D; filled: (part: Shape3D) => Shape3D[] }

/** The two blocks round the corners on one mitre, reaching this far past them to the side. */
function blocksAt(corners: readonly SlightCorner[], size: number, past: number): Block[] {
  const c = corners[0]!, spots = corners.map(({ at }) => plus(at, c.at, -1)), reach = (way: Vec3) => { const all = spots.map((s) => dot(s, way)); return [Math.min(...all) - past, Math.max(...all) + past] as const; };
  const [near, far] = reach(c.y), [low, high] = reach(c.z), half = Math.max(-near, far) * c.turn + size / 50; // CAD: twice as far as the mitre leans, and a little
  // As far from a straight edge as from a round one is a parabola, which the ways it leaves its two ends along give exactly.
  const { at: p, way: u } = mitreAt(c, near), { at: q, way: v } = mitreAt(c, far), by = ((q[0] - p[0]) * v[1] - (q[1] - p[1]) * v[0]) / (u[0] * v[1] - u[1] * v[0]);
  return c.legs.map((leg) => {
    const [from, to] = [leg.beside(p).by, leg.beside(q).by], [e, f] = [leg.back(half, from), leg.back(half, to)];
    const pen = c.legs.some((l) => l.round) ? draw(p).quadraticBezierCurveTo(q, [p[0] + by * u[0], p[1] + by * u[1]]) : draw(p).lineTo(q);
    const outline = leg.round ? pen.threePointsArcTo(f, leg.back(half / 2, to)).lineTo(e).threePointsArcTo(p, leg.back(half / 2, from)) : pen.lineTo(f).lineTo(e); // CAD: half way along
    const solid = (outline.close().sketchOnPlane(new Plane(plus(c.at, c.z, low), c.x, c.z)) as Sketch).extrude(high - low) as Shape3D;
    return { solid, filled: (part) => leg.along(part, 2 * half).intersect(solid, { simplify: false }).solids };
  });
}

/** The corners, those on one mitre together when their blocks would meet. */
function mitresOf(corners: readonly SlightCorner[], past: number): SlightCorner[][] {
  let mitres: SlightCorner[][] = [];
  for (const c of corners) {
    // Corners on one mitre share its blocks when those would meet.
    const joins = ([m, ...more]: SlightCorner[]) => {
      const off = plus(c.at, m!.at, -1);
      return [m!, ...more].some((o) => Math.hypot(...plus(c.at, o.at, -1)) < 3 * past) && Math.hypot(...cross(c.x, m!.x)) < c.turn && Math.abs(dot(off, m!.x) - mitreAt(m!, dot(off, m!.y)).at[0]) < CLEAR; // CAD: a little more than two blocks reach
    };
    const same = mitres.filter(joins);
    mitres = [...mitres.filter((m) => !same.includes(m)), [...same.flat(), c]];
  }
  return mitres;
}

/** A slight corner that could not be rounded or bevelled over, by its place. */
class HardCorner extends Error {
  constructor({ at, turn }: SlightCorner) { super(`Two of them meet at ${place(at)} and turn there by only ${degrees(turn)} degrees, and the modeller cannot carry the shape round so slight a corner. Take that turn out, or keep the part plain beside it.`); }
}

const TOO_BIG = "too big for the edges themselves, slight corner or not";
/** Whether an edge runs along one of these. */
const liesOn = (e: Edge, chain: readonly Edge[]) => { const on = [0, 0.5, 1].map((t) => makeVertex(e.pointAt(t).toTuple())); return chain.some((whole) => on.every((v) => measureDistanceBetween(v, whole) < CLEAR)); }; // CAD: the two ends and the middle

/**
 * Rounds or bevels over slight corners (roadmap step 2.46b). The modeller takes such a corner for smooth and ends both rounds on
 * one arc, square to the first edge and not on the mitre, with a loose edge to hide the gap: a cut or a join after it then fails, or
 * is out. So a small block is taken out on each side of the mitre, and what is left is rounded, which ends each round square to its
 * edge. That is moved on along each leg to fill its block again, and the skins are sewn together with the partings left out.
 */
function dressCorners(body: Shape3D, op: "fillet" | "chamfer", size: number, runs: Chains): Shape3D {
  const worst = runs.corners.reduce((a, b) => (b.turn > a.turn ? b : a));
  if (worst.turn < SMOOTH) {
    let fits = false;
    try { fits = isValid(body[op](size, (finder) => finder.inList(runs.chain))); } catch { /* it does not fit */ }
    if (!fits) throw new Refusal(TOO_BIG);
  }
  for (const past of [3.1 * size, 1.1 * size]) { // CAD: clear of the round on most edges, then only just, for a part with something close to the corner
    try { return dressAround(body, op, size, runs, past); } catch { /* the modeller could not, so another width, and then words */ }
  }
  if (worst.turn >= SMOOTH && !fitsApart(body, op, size, runs)) throw new Refusal(TOO_BIG);
  throw new HardCorner(worst);
}

/** Whether each side of the slight corners takes this size alone, with the block on the other side taken out: right across the part, or near the edge only. If not, the corners are not to blame. */
function fitsApart(body: Shape3D, op: "fillet" | "chamfer", size: number, { chain, corners }: Chains): boolean {
  const [low, high] = boxIn(body);
  return [Math.hypot(...high.map((v, k) => v - low[k]!)), 3.1 * size].some((past) => { // CAD: clear of the round, as in dressCorners
    try {
      const blocks = mitresOf(corners, past).flatMap((m) => blocksAt(m, size, past));
      return [0, 1].every((side) => withTools("Cut", body, blocks.filter((_, i) => i % 2 === side).map((b) => b.solid), false).solids.every((piece) => {
        const own = piece.edges.filter((e) => liesOn(e, chain));
        return !own.length || isValid(piece[op](size, (finder) => finder.inList(own)));
      }));
    } catch {
      return false;
    }
  });
}

/** The same, with blocks that reach this far past the corners to the side. Throws when what comes out is not one sound solid. */
function dressAround(body: Shape3D, op: "fillet" | "chamfer", size: number, { chain, corners }: Chains, past: number): Shape3D {
  const blocks = mitresOf(corners, past).flatMap((m) => blocksAt(m, size, past));
  const left = withTools("Cut", body, blocks.map((b) => b.solid), false).solids, volumeOf = (list: readonly Shape3D[]) => list.reduce((sum, s) => sum + measureVolume(s), 0);
  const carried = (from: readonly Shape3D[]) => blocks.flatMap((b) => from.flatMap(b.filled));
  // What is carried on must fill the very space that was taken out, block by block. By volume alone a hole could be filled and another copied in.
  const taken = blocks.flatMap((b) => {
    const was = withTools("Common", body, [b.solid], false).solids, now = left.flatMap(b.filled), whole = volumeOf(was);
    const both = volumeOf(was.flatMap((w) => now.flatMap((n) => withTools("Common", w, [n], false).solids)));
    if (Math.max(Math.abs(volumeOf(now) - whole), Math.abs(both - whole)) > NO_CUT_IN3) throw new Error("the part changes too near the corner");
    return now;
  });
  const seams = partings([...left, ...taken]).flatMap((f) => f.edges);
  const picked = (piece: Shape3D) => piece.edges.filter((e) => !seams.some((s) => s.isSame(e)) && liesOn(e, chain));
  const long = (list: readonly Edge[]) => list.reduce((sum, e) => sum + e.length, 0);
  if (Math.abs(long([...left, ...taken].flatMap(picked)) - long(chain)) > CLEAR * (chain.length + 1)) throw new Error("part of an edge is missing");
  const dressed = left.map((piece) => { const own = picked(piece); return own.length ? piece[op](size, (finder) => finder.inList(own)) : piece; });
  const pieces = [...dressed, ...carried(dressed)];
  // Sewing and tidying change the faces they are given, and some of these are the part's own: use copies, so the step before stays as it was.
  const volume = volumeOf(pieces), copies = pieces.map(copied), gone = partings(copies), sewn = makeSolid(copies.flatMap((s) => s.faces).filter((f) => !gone.some((g) => g.isSame(f))));
  // Tidied, the seams the blocks left are gone. Left in, they would trip the next cut.
  const made = sewn.simplify();
  if (!(made instanceof Solid && isValid(made) && agrees(measureVolume(made), volume))) throw new Error("the pieces do not make one solid");
  return made;
}

function dressEdges(body: Shape3D, op: "fillet" | "chamfer", size: number, selector: EdgeSel): Shape3D {
  if (selector === "all" || !("straightAxis" in selector)) {
    const pick = edgesOf(selector), edges = pick ? pick(new EdgeFinder()).find(body) : body.edges;
    const dress = (d: number) => {
      const runs = chainsOf(body, op, d, edges);
      return checked(body, runs.corners.length ? dressCorners(body, op, d, runs) : body[op](d, edgesOf(selector)), { op, r: d, d, edges: selector });
    };
    let where = "";
    try { return dress(size); } catch (e) {
      if (e instanceof HardCorner) where = ` ${e.message}`;
      else if (e instanceof Error && !(e instanceof Refusal)) throw e;
    }
    let last: unknown; // why the smallest size tried does not fit, when none does
    const largest = largestFit(body, size, (d) => { try { return dress(d); } catch (e) { last = e; throw e; } });
    if (!where && !largest.startsWith("The largest") && last instanceof HardCorner) where = ` A smaller size fits the edges, but a corner stops it. ${last.message}`;
    throw new Refusal(`a ${op} of ${size} in does not fit on every edge picked.${where}${where && !largest.startsWith("The largest") ? "" : ` ${largest}`}`);
  }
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
  if (size >= maxSize - distanceTolerance) {
    throw new Error(`Use a size smaller than half the shortest transverse edge (${maxSize} inches before tolerance).`);
  }

  // Save each supporting line before the finder takes ownership of the selected edges.
  const lines = selected.map((edge) => ({ point: edge.startPoint, tangent: edge.tangentAt(EDGE_MIDPOINT).normalized() }));
  const result = body[op](size, (finder) => finder.inList(selected));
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

function drillRow(body: Shape3D, f: Extract<Feature, { op: "drill" }>): Shape3D {
  checkDrillRow("Hole row", f.copies, f.circles.length, f.depth, f.plane.normal);
  const { x, y, d } = f.circles[0]!;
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
  const result = copiesOf(holeTool(() => body, f.plane, x, y, d, "through"), { copies: f.copies }).reduce((b, t) => b.cut(t), body);
  const thickness = Math.abs(ends[0]!.face.center.sub(ends[1]!.face.center).dot(axis));
  const expected = n * Math.PI * (d / 2) ** 2 * thickness;
  const removed = measureVolume(body) - measureVolume(result);
  if (!(Math.abs(removed - expected) <= expected * 1e-7)) { // CAD: relative cut volume tolerance
    throw new Error("The hole row did not cut every through hole.");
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

const volumes = new WeakMap<Shape3D, number>();
/** A solid's volume, measured once: each step's result is the next step's start, and a part with many holes takes a while. */
const volumeIn = (s: Shape3D) => {
  let v = volumes.get(s);
  if (v === undefined) volumes.set(s, v = measureVolume(s));
  return v;
};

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
  const [lo, hi] = boxIn(part());
  const projection = (high: boolean) => p.normal.reduce((sum, v, j) =>
    sum + v * (((v >= 0) === high ? hi : lo)[j]! - p.origin[j]!), 0);
  const start = projection(true) + 1; // CAD: extend one inch past each bound to clear both sides
  return holeCircle(p, x, y, d, start).extrude(start - projection(false) + 1) as Shape3D;
}

/** One boolean between a part and many tools at once. Finished as replicad finishes its own cut. */
function withTools(op: "Fuse" | "Cut" | "Common", body: Shape3D, tools: Shape3D[], tidy = true): Shape3D {
  const oc = getOC();
  const args = new oc.NCollection_List_TopoDS_Shape(), list = new oc.NCollection_List_TopoDS_Shape();
  const builder = new oc[`BRepAlgoAPI_${op}`]();
  try {
    args.Append(body.wrapped);
    for (const tool of tools) list.Append(tool.wrapped);
    builder.SetArguments(args);
    builder.SetTools(list);
    builder.Build();
    if (builder.HasErrors()) throw new Error(`Could not ${op.toLowerCase()} the solids together`);
    if (tidy) builder.SimplifyResult(true, true, 0.001); // CAD: the angle tolerance replicad simplifies with, radians
    return owned(builder.Shape()) as Shape3D;
  } finally {
    builder.delete();
    list.delete();
    args.delete();
  }
}

/** The kernel's join, cut or intersect, with flush faces tidied into one. When the tidying spoils the solid, the untidied one is kept (E10). */
function united(a: Shape3D, b: Shape3D, how: "fuse" | "cut" | "intersect"): Shape3D {
  const tidied = a[how](b);
  return isValid(tidied) ? tidied : a[how](b, { simplify: false });
}

type Box = readonly [low: readonly number[], high: readonly number[]];
const boxes = new WeakMap<Shape3D, Box>();
/** A solid's box, measured once, as its volume is. */
const boxIn = (s: Shape3D): Box => {
  let b = boxes.get(s);
  if (!b) boxes.set(s, b = s.boundingBox.bounds);
  return b;
};
const NEAR = 0.001; // CAD: inches a box may be out; the kernel's edges are loose by less than this where round faces cross
const inside = ([lo, hi]: Box, [from, to]: Box) => lo.every((v, k) => v >= from[k]! - NEAR && hi[k]! <= to[k]! + NEAR);

type Combine = Exclude<Mode, "new">;
const none = 1e-9; // CAD: a volume under a billionth of a cubic inch is no overlap

/** What an answer for these two solids may be at all. */
function limits(target: Shape3D, tool: Shape3D, size: number) {
  const kept = volumeIn(target), used = volumeIn(tool), smaller = Math.min(kept, used), within = boxIn(target), by = boxIn(tool);
  const rounding = Math.max(1e-4 * smaller, Math.min(1e-6 * size, smaller / 10)); // CAD: the most that agrees() below ever allows
  // What two solids share is never bigger than the smaller one, and never reaches outside either.
  const shareable = (volume: number) => volume > none && volume <= smaller + rounding;
  const sharedBy = (piece: Shape3D, volume: number) => shareable(volume) && inside(boxIn(piece), within) && inside(boxIn(piece), by);
  /** Could this be the join, the cut or the common piece at all? Any answer that could not is thrown away. */
  const possible = (how: Combine, made: Shape3D, volume: number) => {
    if (how === "intersect") return sharedBy(made, volume);
    const [least, most] = how === "join" ? [Math.max(kept, used), kept + used] : [kept - used, kept];
    if (how === "cut" && Math.abs(volume) <= none) return least <= rounding; // nothing left, which checked() says in words
    if (!(volume > none && volume >= least - rounding && volume <= most + rounding)) return false;
    return inside(boxIn(made), how === "cut" ? within : [within[0].map((v, k) => Math.min(v, by[0][k]!)), within[1].map((v, k) => Math.max(v, by[1][k]!))])
      && (how === "cut" || (inside(within, boxIn(made)) && inside(by, boxIn(made))));
  };
  return { shareable, sharedBy, possible };
}

/** Do their boxes alone show a gap, or only a touch, between the two? With `touch` below 0 a touch is not enough. */
const boxesApart = (a: Shape3D, b: Shape3D, touch = CLEAR) => { const [low, high] = boxIn(a), [from, to] = boxIn(b); return low.some((v, k) => v > to[k]! - touch || from[k]! > high[k]! - touch); };
/** Is there surely a gap, or only a touch, between the two? */
const knownApart = (a: Shape3D, b: Shape3D): boolean => boxesApart(a, b) || measureDistanceBetween(a, b) > CLEAR;

const plus = (a: Vec3, b: Vec3, times = 1): [number, number, number] => [a[0] + times * b[0], a[1] + times * b[1], a[2] + times * b[2]];
/** A round tool: a point on its axis, the way it runs (one inch long) and the radius of its widest part, counterbore and countersink counted. */
interface Round { at: Vec3; along: Vec3; r: number }
const roundAt = (p: PlaneSpec, x: number, y: number, d: number): Round => {
  const up = cross(p.normal, p.x);
  return { at: p.origin.map((v, k) => v + x * p.x[k]! + y * up[k]!) as unknown as Vec3, along: p.normal, r: d / 2 };
};
/** The round tools of a Hole step: an inch of its axis is copied as the hole itself is. */
const roundsOf = (p: PlaneSpec, x: number, y: number, d: number, f: Pattern): Round[] => {
  const { at, along, r } = roundAt(p, x, y, d);
  return copiesOf(makeLine([...at], plus(at, along)), f).map((l) => { const a = l.startPoint.toTuple(); return { at: a, along: plus(l.endPoint.toTuple(), a, -1), r }; });
};
/** How far a point stands outside a round tool, were it endless. */
const outside = ({ at, along, r }: Round, point: Vec3) => Math.hypot(...cross(plus(point, at, -1), along)) - r;
const SAME_WAY = 1e-10; // CAD: two axes this close to one direction part by less than CLEAR over the longest hole there may be

/**
 * The tools of one step that reach no other tool, cut in one operation: the circles of a drawn Hole step (roadmap step 2.13)
 * and the copies of any cut (2.46f). It answers only when it can show that each takes something out, and gives back the part
 * and the tools still to cut. Otherwise null. `rounds`: the same tools when all are round holes. Along one direction those are
 * told apart by their axes; the kernel is asked only for other shapes, once a pair, since each answer takes as long as a small cut.
 * shortcut: tools that reach one another are still cut one by one, because one operation over crossing tools is slower
 * (20 stacked circles: 1 s against 0.3 s); group them if drawings with many of those get slow.
 */
function cutClear(body: Shape3D, tools: readonly Shape3D[], rounds?: readonly Round[]): { body: Shape3D; rest: Shape3D[] } | null {
  if (tools.length < 2) return null;
  try {
    const parallel = rounds?.every((o) => Math.hypot(...cross(o.along, rounds[0]!.along)) <= SAME_WAY) ? rounds : undefined;
    const apart = (i: number, j: number) => parallel ? outside(parallel[i]!, parallel[j]!.at) > parallel[j]!.r + CLEAR
      : boxesApart(tools[i]!, tools[j]!, -CLEAR) || measureDistanceBetween(tools[i]!, tools[j]!) > CLEAR;
    const reaches = tools.map(() => false);
    for (let i = 0; i < tools.length; i++) for (let j = i + 1; j < tools.length; j++) if (!(reaches[i] && reaches[j]) && !apart(i, j)) reaches[i] = reaches[j] = true;
    const free = tools.map((_, i) => i).filter((i) => !reaches[i]), clear = free.map((i) => tools[i]!);
    if (clear.length < 2) return null;
    // The tools are apart, so one intersection holds the pieces each of them takes out.
    const taken = clear.map(() => 0);
    for (const piece of withTools("Common", body, clear).solids) {
      let own: number | undefined;
      if (parallel) {
        const on = piece.edges[0]!.startPoint.toTuple(), gaps = free.map((i) => outside(parallel[i]!, on));
        own = gaps.indexOf(Math.min(...gaps));
      } else {
        const within = clear.map((_, i) => i).filter((i) => inside(boxIn(piece), boxIn(clear[i]!)));
        own = within.length > 1 ? within.find((i) => !knownApart(clear[i]!, piece)) : within[0];
      }
      if (own === undefined) return null;
      taken[own] = taken[own]! + measureVolume(piece);
    }
    if (!taken.every((v) => v > NO_CUT_IN3)) return null;
    const result = withTools("Cut", body, clear);
    // Two operations must agree: what came out is the sum of what each tool was seen to take.
    const left = measureVolume(result), expected = taken.reduce((a, b) => a + b);
    if (!(left > 0 && isValid(result) && Math.abs(measureVolume(body) - left - expected) <= expected * 1e-7)) return null; // CAD: relative cut volume tolerance
    return { body: result, rest: tools.filter((_, i) => reaches[i]) };
  } catch {
    return null;
  }
}

/** The other ways to ask for a combine when the first way fails a check: the tool in two halves across X, Y or Z, then the two swapped. */
const WAYS = ["x", "y", "z", "swapped"] as const;
const KERNEL = { fuse: "Fuse", cut: "Cut", intersect: "Common" } as const;
/** One kernel operation, left untidied when tidying breaks it. Never with the kernel's fuzzy value: faces a hair apart would count as one, every check would agree, and the hair would be lost. */
function asked(a: Shape3D, b: Shape3D, how: keyof typeof KERNEL): Shape3D {
  const tidied = withTools(KERNEL[how], a, [b]);
  return isValid(tidied) ? tidied : withTools(KERNEL[how], a, [b], false);
}
/** The solid cut in two through its middle, across X, Y or Z (k 0, 1 or 2). */
function halves(s: Shape3D, k: number): [Shape3D, Shape3D] {
  const [lo, hi] = boxIn(s), size = lo.map((v, j) => hi[j]! - v + 2); // an inch clear all round
  const at = lo.map((v, j) => (v + hi[j]! + (j === k ? size[j]! : 0)) / 2 - (j === 2 ? size[j]! : 0) * 0.5); // CAD: makeBaseBox stands on its base, so Z starts half a box down
  const far = makeBaseBox(size[0]!, size[1]!, size[2]!).translate(at[0]!, at[1]!, at[2]!) as Shape3D;
  return [s.intersect(far), s.cut(far)];
}

/**
 * A combine that failed a check, asked for in other ways (roadmap step 2.25). An answer is kept only when the join, the cut and
 * what is left of the tool all agree with what the two share, to 1 part in 10,000, and no way of asking finds that they share more.
 */
function combineAgain(target: Shape3D, tool: Shape3D, mode: Combine): Shape3D | null {
  const kept = volumeIn(target), used = volumeIn(tool), size = Math.max(kept, used), { sharedBy, possible } = limits(target, tool, size);
  const attempt = <T,>(make: () => T): T | null => { try { return make(); } catch { return null; } }; // the kernel throws on some ways; the next may do
  const ask = WAYS.map((way) => {
    if (way === "swapped") {
      return {
        shared: () => asked(tool, target, "intersect"), join: () => asked(tool, target, "fuse"),
        cut: () => asked(target, asked(tool, target, "intersect"), "cut"), rest: () => measureVolume(asked(tool, target, "cut")),
      };
    }
    let two: [Shape3D, Shape3D] | undefined;
    const half = () => (two ??= halves(tool, WAYS.indexOf(way)));
    const oneThenOther = (how: "fuse" | "cut") => asked(asked(target, half()[0], how), half()[1], how);
    return {
      shared: () => asked(asked(target, half()[0], "intersect"), asked(target, half()[1], "intersect"), "fuse"), join: () => oneThenOther("fuse"),
      cut: () => oneThenOther("cut"), rest: () => half().reduce((sum, h) => sum + measureVolume(asked(h, target, "cut")), 0),
    };
  });
  const found = (make: () => Shape3D) => attempt(() => { const piece = make(), volume = measureVolume(piece); return sharedBy(piece, volume) ? { piece, volume } : null; });
  const shares = ask.map((way) => found(way.shared));
  const most = Math.max(...[...shares, found(() => united(target, tool, "intersect")), found(() => united(tool, target, "intersect"))].map((s) => s?.volume ?? 0));
  for (const [i, share] of shares.entries()) {
    if (!share || most > share.volume * (1 + 1e-4)) continue; // CAD: 1 part in 10,000
    const made = attempt(() => {
      const join = ask[i]!.join(), cut = ask[i]!.cut(), joined = measureVolume(join), left = measureVolume(cut), rest = ask[i]!.rest();
      // Against the smallest piece there is, so none can go missing. Too small a piece beside the whole cannot be checked.
      const least = Math.min(...[share.volume, left, rest].filter((v) => v > none)), near = 1e-4 * least + 1e-10 * size; // CAD: relative volume errors
      const agree = near <= least / 2 && Math.abs(joined - (kept + used - share.volume)) <= near && Math.abs(left - (kept - share.volume)) <= near && Math.abs(rest - (used - share.volume)) <= near;
      return agree && possible("join", join, joined) && possible("cut", cut, left) ? { join, cut, intersect: share.piece }[mode] : null;
    });
    if (made && !(mode === "join" && made.solids.length > 1 && target.solids.length === 1 && tool.solids.length === 1)) return made;
  }
  return null;
}

/** Join, cut or intersect two solids. misses: the step's own words for a tool that takes nothing out. When the kernel's first answer fails a check, it is asked in other ways; when none is sound, the first refusal stands. */
function combineSolids(target: Shape3D, tool: Shape3D, toolName: string, mode: Combine, misses?: string): Shape3D {
  try {
    return combineOnce(target, tool, toolName, mode, misses);
  } catch (e) {
    const made = e instanceof Refusal && !knownApart(target, tool) && combineAgain(target, tool, mode);
    if (!made) throw e;
    return made.solids.length === 1 ? made.solids[0]! : made;
  }
}

/** The kernel's own operation. A change of nothing or of the wrong volume is refused; checked() looks at what is left. */
function combineOnce(target: Shape3D, tool: Shape3D, toolName: string, mode: Combine, misses?: string): Shape3D {
  const kept = volumeIn(target), used = volumeIn(tool), common = united(target, tool, "intersect"), first = measureVolume(common);
  const size = mode === "join" ? Math.max(kept, used) : kept, { shareable, sharedBy, possible } = limits(target, tool, size);
  // The kernel can miss what two round solids share one way round and find it the other, so ask both before saying they are apart.
  let overlap = first, apart = false;
  if (!sharedBy(common, first)) {
    const other = united(tool, target, "intersect"), second = measureVolume(other);
    apart = Math.abs(first) <= none && Math.abs(second) <= none;
    overlap = apart ? 0 : sharedBy(other, second) ? second : NaN; // NaN agrees with nothing
  }
  const unsure = () => new Refusal(`no sound shared piece was found between ${toolName} and the part. If they should overlap, move or resize one of them a little, or make them in another order.`);
  if (apart && mode !== "join" && !knownApart(target, tool)) throw misses ? new Refusal(misses) : unsure();
  if (apart && mode === "cut") throw new Refusal(misses ?? `${toolName} does not overlap the part it cuts, so nothing would be taken out. Move one until they overlap.`);
  if (apart && mode === "intersect") throw new Refusal(`${toolName} does not overlap the part, so keeping only what they share leaves nothing. Move one until they overlap.`);
  const made = mode === "join" ? united(target, tool, "fuse") : mode === "cut" ? united(target, tool, "cut") : common;
  const result = made.solids.length === 1 ? made.solids[0]! : made;
  // Two whole solids that share steel are one part, so a join that leaves them apart is the modeller's failure, not a gap.
  if (mode === "join" && result.solids.length > 1 && target.solids.length === 1 && tool.solids.length === 1) {
    if (apart && !knownApart(target, tool)) throw unsure();
    if (overlap > none) throw new Refusal(`${toolName} and the part share steel, but the modeller could not make one sound part of them. Move one of them a little, or make them in another order.`);
  }
  // Two operations must agree. Take the measured change first: added to a big volume, a small overlap is lost in rounding.
  const volume = volumeIn(result), failed = `the ${mode} did not produce one valid solid of the expected volume.`;
  if (!possible(mode, result, volume)) throw new Refusal(failed);
  const left = mode === "intersect" ? measureVolume(target.cut(tool)) : volume;
  const noise = 1e-14 * size; // CAD: relative rounding in a measured volume
  const agrees = (shared: number) => {
    const [got, expected] = mode === "join" ? [volume - kept, used - shared] : [kept - left, shared];
    // The volume error the kernel leaves where two curved faces cross: a share of the smaller solid, or of the whole part when
    // that is under a tenth of what each solid brings, so neither one can go missing.
    const brings = Math.min(expected, mode === "join" ? kept - shared : Infinity) / 10; // CAD: a tenth, so a lost piece never passes
    const curved = Math.max(1e-4 * Math.min(kept, used), Math.min(1e-6 * size, brings)); // CAD: relative volume errors, measured in the step 2.19 sweep
    // Under half the change, so a result that did not change never passes. A join may add nothing: the tool can be wholly inside.
    const limit = mode === "join" && expected <= noise ? curved : Math.min(curved, expected / 2);
    if (limit < noise) throw new Refusal(`one of the two solids, or what they share, is too small beside the other to check the ${mode}. Resize or move one of the two.`);
    return Math.abs(got - expected) <= limit;
  };
  // The kernel now and then gets what they share wrong and the join or cut right, so when those disagree a third one settles it.
  const third = () => {
    const how = mode === "join" ? "cut" : "join", made = how === "cut" ? target.cut(tool) : target.fuse(tool), volume = measureVolume(made);
    const shared = how === "cut" ? kept - volume : kept + used - volume;
    return possible(how, made, volume) && shareable(shared) ? shared : NaN;
  };
  if (!agrees(overlap) && (mode === "intersect" || !agrees(third()))) throw new Refusal(failed);
  return result;
}

/** What to try when a step does not come out, by its kind. */
const TRY: Record<Feature["op"], string> = {
  combine: "Move or resize one of the two.",
  extrude: "Check the outline and the distance.",
  revolve: "Keep the whole outline on one side of its centre line.",
  hole: "Move the hole or change its size.",
  drill: "Move the holes or change their size.",
  loft: "Put the sections in order, each on a plane of its own.",
  sweep: "Use wider bends or a smaller outline, and keep the path clear of itself.",
  fillet: "Try a smaller size or other edges.",
  chamfer: "Try a smaller size or other edges.",
  shell: "Use a thinner wall.",
};

/**
 * The one check on what every step made (roadmap step 2.23): one valid solid, with something in it, its volume moved the way
 * the step says. A round or bevel may go either way, because one on an inside corner adds.
 */
function checked(prior: Shape3D | null, made: Shape3D, f: Feature, toolName = "the new shape"): Shape3D {
  const [solid, ...others] = made instanceof Solid ? [made] : made.solids, mode = "mode" in f ? f.mode : f.op;
  if (!solid) throw new Refusal(`the ${mode} leaves nothing: ${toolName} covers the whole part. ${f.op === "combine" ? "Swap the two" : "Move it"}, or make it smaller.`);
  if (others.length) {
    throw new Refusal(mode === "join" ? `${toolName} does not touch the part along a face, so they cannot be one part. Move one until they meet or overlap.`
      : `the ${mode === "new" ? f.op : mode} leaves ${others.length + 1} separate pieces, and a part must be one piece. ${TRY[f.op]}`);
  }
  const volume = volumeIn(solid);
  if (!(volume > 0) || !isValid(solid)) throw new Refusal(`the ${f.op} did not produce one valid solid. ${TRY[f.op]}`);
  if (!prior) return solid;
  const moved = volume - volumeIn(prior), removes = mode === "cut" || f.op === "hole" || f.op === "drill" || f.op === "shell";
  // A tube rounded inside and out can lose as much as it gains, so a round that nets to nothing still counts when it made faces.
  if (removes ? !(moved < -NO_CUT_IN3) : (f.op === "fillet" || f.op === "chamfer") && !(Math.abs(moved) > NO_CUT_IN3) && solid.faces.length === prior.faces.length) {
    throw new Refusal(`the ${f.op} ${removes ? "took nothing out of" : "changed nothing on"} the part. ${TRY[f.op]}`);
  }
  return solid;
}

/**
 * A sweep or a loft can run through itself and still read as valid, with the doubled part counted twice or taken away. Every
 * bit of a sound solid's skin has the outside on one side and the inside on the other, so count the skins out from both.
 * shortcut: it looks from about 1,000 places, half spread evenly over the skin and half where it bends, so a very small crossing
 * on a very long part can pass; look from more if one does.
 */
function crossesItself(body: Shape3D): boolean {
  sweepWork.searched++;
  const { vertices: v, triangles: t } = body.mesh({ tolerance: 0.001, angularTolerance: 0.1 }); // CAD: inches and radians, finer than a wall of 1/64 in
  const at = (k: number) => new Float64Array([v[3 * t[k]!]!, v[3 * t[k]! + 1]!, v[3 * t[k]! + 2]!]); // CAD: three coordinates a corner
  const tris = Array.from({ length: t.length / 3 }, (_, i) => { // CAD: three corners a triangle
    const a = at(3 * i), b = at(3 * i + 1), c = at(3 * i + 2); // CAD: three corners a triangle
    const e = b.map((x, k) => x - a[k]!), g = c.map((x, k) => x - a[k]!);
    return { a, e, g, n: [e[1]! * g[2]! - e[2]! * g[1]!, e[2]! * g[0]! - e[0]! * g[2]!, e[0]! * g[1]! - e[1]! * g[0]!] as const };
  });
  // Looking along a direction no drawing uses, so a line of sight does not run along a face or through an edge.
  const [dx, dy, dz] = [0.5377, 0.3619, 0.7615]; // CAD: a direction, no unit
  // Looked at along that direction the skin is flat, so a grid laid over it gives the few triangles that can lie on a line of sight.
  const cells = new Map<number, typeof tris>(), across = Math.hypot(dx, dy), WIDE = 4096; // CAD: more cells than a side of the grid has
  const flat = (x: number, y: number, z: number) => [(dy * x - dx * y) / across, (dx * dz * x + dy * dz * y) / across - across * z] as const;
  const spots = tris.map(({ a, e, g }) => [a, a.map((v, k) => v + e[k]!), a.map((v, k) => v + g[k]!)].map((p) => flat(p[0]!, p[1]!, p[2]!)));
  const [lowU, lowV, highU, highV] = spots.flat().reduce(([p, q, r, s], [u, v]) => [Math.min(p, u), Math.min(q, v), Math.max(r, u), Math.max(s, v)], [Infinity, Infinity, -Infinity, -Infinity]);
  const cell = Math.max(highU - lowU, highV - lowV) / 128; // CAD: cells along the longer side
  const column = (u: number) => Math.floor((u - lowU) / cell) + 1, row = (v: number) => Math.floor((v - lowV) / cell) + 1; // CAD: one spare cell all round
  spots.forEach((spot, i) => {
    const us = spot.map(([u]) => u), vs = spot.map(([, v]) => v), loose = 1e-6; // CAD: inches, far more than rounding
    for (let c = column(Math.min(...us) - loose); c <= column(Math.max(...us) + loose); c++) {
      for (let r = row(Math.min(...vs) - loose); r <= row(Math.max(...vs) + loose); r++) {
        const at = c * WIDE + r, held = cells.get(at);
        if (held) held.push(tris[i]!); else cells.set(at, [tris[i]!]);
      }
    }
  });
  /** Skins crossed on the way out, less those crossed on the way in: 1 inside, 0 outside. */
  const depth = (x: number, y: number, z: number) => {
    let count = 0;
    const [u, v] = flat(x, y, z);
    for (const { a, e, g, n } of cells.get(column(u) * WIDE + row(v)) ?? []) {
      const facing = dx * n[0] + dy * n[1] + dz * n[2];
      if (facing === 0) continue;
      const px = a[0]! - x, py = a[1]! - y, pz = a[2]! - z;
      if ((px * n[0] + py * n[1] + pz * n[2]) / facing <= 0) continue;
      const qx = dy * pz - dz * py, qy = dz * px - dx * pz, qz = dx * py - dy * px;
      const u = -(g[0]! * qx + g[1]! * qy + g[2]! * qz) / facing, w = (e[0]! * qx + e[1]! * qy + e[2]! * qz) / facing;
      if (u >= 0 && w >= 0 && u + w <= 1) count += Math.sign(facing);
    }
    return count;
  };
  /** Whether the place u, w on a flat piece of skin lacks the outside in front of it or the inside behind. */
  const wrong = ({ a, e, g, n }: (typeof tris)[number], u: number, w: number) => {
    const size = Math.hypot(...n);
    if (size < 1e-9) return false; // CAD: a sliver with no clear facing, square inches
    const off = (side: number) => depth(...([0, 1, 2].map((k) => a[k]! + u * e[k]! + w * g[k]! + (side * 1e-6 / size) * n[k]!) as [number, number, number])); // CAD: a millionth of an inch off the skin
    return off(1) !== 0 || off(-1) !== 1;
  };
  const PLACES = 500; // CAD: places to look from, for each of the two ways of spreading them
  const every = Math.ceil(tris.length / PLACES), step = tris.reduce((sum, { n }) => sum + Math.hypot(...n), 0) / PLACES;
  let i = 0, due = step / 2;
  return tris.some((tri, k) => {
    if (k % every === 0 && wrong(tri, 1 / 3, 1 / 3)) return true; // CAD: the middle of a triangle
    for (due -= Math.hypot(...tri.n); due < 0; due += step) {
      const u = (++i * 0.7549) % 1, w = (i * 0.5698) % 1; // CAD: spreads the places evenly, and the same way every time
      if (u + w > 1 ? wrong(tri, 1 - u, 1 - w) : wrong(tri, u, w)) return true;
    }
    return false;
  });
}

/** Refuses, by its number, a hole that a sweep cannot bring out right (roadmap step 2.29). Each outline is compared as a slab 1 in thick, so its volume is its area. */
function checkHoles({ outer: outline, holes: drawn = [] }: Region): void {
  if (!drawn.length) return;
  const slab = (d: Drawing) => { const flat = d.sketchOnPlane() as Sketch, wire = flat.wire.clone(), solid = flat.extrude(1) as Shape3D; return { wire, solid, area: measureVolume(solid) }; };
  const outer = slab(profile(outline)), holes = drawn.map((h) => slab(profile(h)));
  const alike = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * b; // CAD: relative, more than the modeller is out by
  const touch = (a: typeof outer, b: typeof outer) => measureDistanceBetween(a.wire, b.wire) <= distanceTolerance;
  /** Flush along a side, a hole is a notch: one outline is left, of the right size, and shorter by the side they share. Touching at a point it leaves none, or one as long as both, or the drawing loses it. */
  const isNotch = (i: number) => {
    try {
      const left = slab(profile(outline).cut(profile(drawn[i]!))), hole = holes[i]!;
      return alike(left.area, outer.area - hole.area) && left.wire.length < outer.wire.length + hole.wire.length - 0.001; // CAD: a shared side under 0.0005 in is a touch
    } catch { return false; }
  };
  holes.forEach((hole, i) => {
    const name = `hole ${i + 1}`, within = measureVolume(united(outer.solid, hole.solid, "intersect"));
    if (within <= 1e-6 * hole.area) throw new Refusal(`${name} is outside the outline. Move it inside, or take it away.`); // CAD: relative, more than the modeller is out by
    if (alike(within, outer.area)) throw new Refusal(`${name} covers the whole outline, so nothing would be left. Make it smaller.`);
    if (alike(within, hole.area) && touch(outer, hole) && !isNotch(i)) throw new Refusal(`${name} touches the edge of the outline, which leaves no wall there. Move it in or make it smaller, or run it over the edge to make a notch.`);
    holes.slice(0, i).forEach((other, j) => {
      const both = measureVolume(united(other.solid, hole.solid, "intersect")), pair = [`hole ${j + 1}`, name];
      if (alike(both, hole.area) || alike(both, other.area)) throw new Refusal(`${(alike(both, hole.area) ? pair.reverse() : pair).join(" is inside ")}. Take one of them away.`);
      if (both <= 1e-6 * hole.area && touch(other, hole)) throw new Refusal(`${pair.join(" touches ")}, which leaves no wall between them. Move them apart, or let them overlap.`); // CAD: relative, more than the modeller is out by
    });
  });
}

/** One sweep, standing at the start of its path on the flat, made as the drawing asks or refused in words. */
function sweptAlone(path: PathStep[], f: Extract<Feature, { op: "sweep" }>, sound: (t: Shape3D) => Shape3D): Shape3D {
  checkHoles(f.profile);
  const cutInside = "Sweep the outside alone, then cut the inside with a sweep of its own.";
  let prof: Drawing;
  try {
    prof = region(f.profile);
  } catch (e) {
    if (!f.profile.holes?.length) throw e;
    throw new Refusal(`the modeller could not take the holes out of the outline. ${cutInside}`);
  }
  /** The outline's closed curves on a plane: the outside first, then each hole. */
  const loops = (pl?: Plane, from = prof): Sketch[] => {
    const flat = (from as unknown as { sketchOnPlane(p?: Plane): SketchInterface | Sketches }).sketchOnPlane(pl), pieces = "sketches" in flat && !(flat instanceof CompoundSketch) ? flat.sketches : [flat];
    if (pieces.length > 1) throw new Refusal(`the holes cut the outline into ${pieces.length} pieces, and a part must be one piece. Move them or make them smaller.`);
    return pieces[0] instanceof CompoundSketch ? pieces[0].sketches : [pieces[0] as Sketch];
  };
  const pinched = (d: Drawing) => loops(undefined, d).some((l) => !isValid(l.extrude(1) as Shape3D));
  if (f.profile.holes?.length && pinched(prof)) {
    const at = f.profile.holes.findIndex((h) => { try { return pinched(region({ outer: f.profile.outer, holes: [h] })); } catch { return false; } });
    throw new Refusal(at < 0 ? "the holes meet the edge or one another at a point, which leaves no wall there. Move them apart, or let them overlap."
      : `hole ${at + 1} meets the edge at a point, which leaves no wall there. Move it in, or run it further over the edge.`);
  }
  const asWorked = (t: Shape3D, volume: number) => t instanceof Solid && isValid(t) && agrees(volumeIn(t), volume);
  // A sweep takes one closed curve, so the outside and each hole are swept alone. The outline is already drawn square to the
  // start of the path, and left there: the library's default has the modeller turn it again, on a bend sometimes back to front.
  const [outside, ...inside] = loops().map((l, k) => {
    const line = outlineOf(l.extrude(1) as Shape3D), along = (steps: PathStep[], from: readonly [number, number]) => {
      const pen = steps.reduce((q, s) => ("line" in s ? q.lineTo(s.line) : q.threePointsArcTo(s.arc.to, s.arc.via)), draw([...from]));
      return (pen.done().sketchOnPlane() as Sketch).sweepSketch((pl) => loops(pl)[k]!, { forceProfileSpineOthogonality: false }) as Shape3D;
    };
    return { line, make: () => { sweepWork.swept++; return mitred(path, line, along, asWorked) ?? along(path, [0, 0]); } };
  });
  const lines = [outside!, ...inside].map((l) => l.line), worked = workedOut(path, lines);
  const tubeVolume = worked && inside.length ? worked.slice(1).reduce((left, v) => left - v, worked[0]!) : null;
  let made = outside!.make();
  // Clear of itself by the drawing, and of the volume the drawing gives: nothing is left to look for.
  if (!worked || !asWorked(made, worked[0]!)) made = sound(made);
  if (!inside.length) return made;
  if (tubeVolume !== null) {
    try {
      const tube = hollow([made, ...inside.map((l) => l.make())], path, lines);
      if (tube && asWorked(tube, tubeVolume)) return tube;
    } catch { /* the modeller could not put the skins together, so the inside is cut out below */ }
  }
  try {
    for (const hole of inside) { sweepWork.cut++; made = combineSolids(made, hole.make(), "the hole", "cut"); }
    return checked(null, made, f);
  } catch {
    throw new Refusal(`the outside comes out, but the modeller could not take the hole out of it. ${cutInside}`);
  }
}

const THROUGH_ITSELF = "runs through itself";
const endsOf = (path: PathStep[]): Pt[] => path.map((s) => ("line" in s ? s.line : s.arc.to));
/** Which way each piece of a path heads where it starts and where it ends, in radians. */
function headsOf(path: PathStep[]): [number, number][] {
  const ends = endsOf(path), way = (a: Pt, b: Pt) => Math.atan2(b[1] - a[1], b[0] - a[0]);
  return path.map((s, i) => { const a = ends[i - 1] ?? [0, 0], b = ends[i]!, along = way(a, b); if ("line" in s) return [along, along]; const bow = nearest(way(a, s.arc.via) - way(s.arc.via, b)); return [along + bow, along - bow]; });
}
/** An angle without its whole turns. */
const nearest = (off: number) => off - 2 * Math.PI * Math.round(off / (2 * Math.PI)); // CAD: a whole turn

/** Two pieces of a path that meet, moved to start at (0, 0), the second turned by this much about where they meet. */
function pairOf(path: PathStep[], i: number, next: number, by: number): [PathStep, PathStep] {
  const ends = endsOf(path), from = ends[i - 1] ?? [0, 0], c = ends[i]!;
  return [[path[i]!, 0], [path[next]!, by]].map(([s, a]) => {
    const by = a as number, put = (p: Pt): Pt => { const x = p[0] - c[0], y = p[1] - c[1]; return [c[0] - from[0] + x * Math.cos(by) - y * Math.sin(by), c[1] - from[1] + x * Math.sin(by) + y * Math.cos(by)]; }, step = s as PathStep;
    return "line" in step ? { line: put(step.line) } : { arc: { via: put(step.arc.via), to: put(step.arc.to) } };
  }) as [PathStep, PathStep];
}

/** Which two pieces of a path run through each other, in words, or nothing. Each is swept alone, so a corner that cannot be swept does not hide it. */
function crossing(path: PathStep[], swept: (path: PathStep[]) => Shape3D): string {
  const heads = headsOf(path), ends = endsOf(path), closed = Math.hypot(...ends.at(-1)!) <= CLEAR;
  /** How far the path turns in all from the start of one piece to the end of another. Under a quarter turn it cannot come back on itself, and pieces that overlap there do so by their square ends alone. */
  const turned = (i: number, j: number) => heads.slice(i, j + 1).reduce((sum, [from, to], k) => sum + Math.abs(to - from) + (k ? Math.abs(nearest(from - heads[i + k - 1]![1])) : 0), 0);
  const alone = path.map((_, i) => { try { const [x, y] = ends[i - 1] ?? [0, 0]; return swept([pairOf(path, i, i, 0)[0]]).translate(x, y, 0) as Shape3D; } catch { return null; } }); // a bend too tight in itself says so elsewhere
  /** Two that meet overlap a little there, so they are swept as one, with the turn between them taken out. Only a bend of over half a turn can come back on its neighbour. */
  const meets = (i: number, j: number) => { try { swept(pairOf(path, i, j, heads[i]![1] - heads[j]![0])); return false; } catch (e) { return e instanceof Refusal && e.message.includes(THROUGH_ITSELF); } };
  const shares = (a: Shape3D, b: Shape3D) => boxIn(a)[0].every((v, k) => v < boxIn(b)[1][k]! && boxIn(b)[0][k]! < boxIn(a)[1][k]!) && withTools("Common", a, [b], false).solids.reduce((sum, s) => sum + measureVolume(s), 0) > NO_CUT_IN3;
  for (const [i, a] of alone.entries()) for (const [j, b] of alone.entries()) {
    if (!a || !b || j <= i || turned(i, j) < Math.PI / 2 || (closed && i === 0 && j === path.length - 1)) continue;
    if (j === i + 1 ? turned(i, j) > Math.PI && meets(i, j) : shares(a, b)) return `the sweep ${THROUGH_ITSELF}: piece ${i + 1} of the path crosses piece ${j + 1}. ${TRY.sweep}`;
  }
  return "";
}

const MOST_TRIED = 12; // CAD: a count of corners
/**
 * The corner that keeps a path from being swept, in words (roadmap step 2.46c). It is one where the two pieces that meet cannot be
 * swept on their own, and can once the turn between them is taken out. Empty when no corner is to blame, as when the path crosses itself.
 * shortcut: it looks at the first 12 corners, a quarter of a second each; look at more if longer paths are refused with no corner named.
 */
function cornerInTheWay(path: PathStep[], start: Pt, swept: (path: PathStep[]) => unknown): string {
  const ends = endsOf(path), heads = headsOf(path);
  const works = (pair: PathStep[]) => { try { swept(pair); return true; } catch { return false; } };
  const closed = path.length > 1 && Math.hypot(...ends.at(-1)!) <= CLEAR; // back at its start, so the last piece meets the first
  for (let i = 0, tried = 0; i < path.length - (closed ? 0 : 1) && tried < MOST_TRIED; i++) {
    const next = (i + 1) % path.length, turn = nearest(heads[next]![0] - heads[i]![1]);
    if (Math.abs(turn) < CLEAR) continue;
    tried++;
    const c = ends[i]!;
    if (!works(pairOf(path, i, next, 0)) && works(pairOf(path, i, next, -turn))) return ` Corner ${i + 1} of the path, at ${place([c[0] + start[0], c[1] + start[1]])}, is in the way: it turns by ${degrees(turn)} degrees. Take that turn out, and its two pieces can be swept.`;
  }
  return "";
}

const ONE_LONG = 1e-12; // CAD: far over the rounding of a direction worked out, far under one typed
/** A plane whose x and normal are one inch long and square, since distances are measured along them. One that is so already is left as it is, to the last digit. */
function trued(p: PlaneSpec): PlaneSpec {
  const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const unit = (a: Vec3): Vec3 => { const long = Math.hypot(...a); return Math.abs(long - 1) <= ONE_LONG ? a : a.map((v) => v / long) as unknown as Vec3; };
  const normal = unit(p.normal), x = unit(p.x), lean = dot(x, normal);
  return { ...p, normal, x: Math.abs(lean) <= ONE_LONG ? x : unit(x.map((v, k) => v - lean * normal[k]!) as unknown as Vec3) };
}
/** The step with every plane in it made true: the one place they come from. */
function onTruePlane<F extends Feature>(f: F): F {
  if ("sections" in f) return { ...f, sections: f.sections.map((s) => ({ ...s, plane: trued(s.plane) })) };
  return "plane" in f ? { ...f, plane: trued(f.plane) } : f;
}

/** Applies one feature to the part so far (null before the first). A refusal names the step and says what to change. */
function applyStep(prior: Shape3D | null, given: Feature, i: number, tool?: Shape3D, first?: Feature): Shape3D {
  checkFeature(given, i);
  const f = onTruePlane(given), base = first && onTruePlane(first);
  const name = `Step ${i + 1} (${f.op})`;
  const toolName = f.op === "combine" ? f.tool : f.op === "hole" ? "the hole" : "the new shape";
  let body = prior;
  const need = (): Shape3D => {
    if (!body) throw new Error(`${name} needs a part to work on: start with a new part (an extrude, a revolve, a loft or a sweep).`);
    return body;
  };
  const combine = (tools: Shape3D[], mode: Mode, rounds?: Round[]) => {
    if (mode === "new") {
      if (body) throw new Error(`${name}: this design already has its one new part; join, cut or intersect with it instead.`);
      body = tools.reduce((a, t) => united(a, t, "fuse"));
      return;
    }
    const whole = need(), oneByOne = (from: Shape3D, list: Shape3D[]) => list.reduce((b, t) => combineSolids(b, t, toolName, mode), from);
    const quick = mode === "cut" ? cutClear(whole, tools, rounds) : null;
    try {
      body = quick ? oneByOne(quick.body, quick.rest) : oneByOne(whole, tools);
    } catch (e) {
      if (!quick) throw e;
      body = oneByOne(whole, tools); // in the order given, so it is refused as it always was
    }
  };
  const sound = (t: Shape3D) => {
    checked(null, t, f);
    if (crossesItself(t)) throw new Refusal(`the ${f.op} ${THROUGH_ITSELF}. ${TRY[f.op]}`);
    return t;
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
        const t = region(onAxis(f.region, f.axis)).sketchOnPlane(plane(f.plane)).revolve(world(f.axis.dir, null), { origin: world(f.axis.origin, f.plane.origin), angle: f.angle }) as Shape3D;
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
          const run = coneDepth(f.sink.d, f.d, f.sink.angle);
          if (!(f.sink.d > f.d)) throw new Error(`${name}: a countersink must be wider than the hole (${f.sink.d} against ${f.d}).`);
          const ring = (k: number, d: number) => holeCircle(f.plane, f.x, f.y, d, k);
          t = t.fuse(ring(0, f.sink.d).loftWith([ring(-run, f.d)], { ruled: true }) as Shape3D);
        }
        combine(copiesOf(t, f), "cut", roundsOf(f.plane, f.x, f.y, Math.max(f.d, f.bore?.d ?? 0, f.sink?.d ?? 0), f));
        break;
      }
      case "drill": {
        if ("copies" in f && "mirror" in f) throw new Error("Choose either copies (Row) or Mirror, never both.");
        if (f.copies !== undefined) { body = drillRow(need(), f); break; }
        // Keep the entire drawn step together so a missed circle leaves the prior body intact.
        const whole = need();
        const circles = "mirror" in f ? mirroredCircles(whole, f, i === 1 ? base : undefined) : f.circles;
        const oneByOne = (from: Shape3D, list: typeof circles) => {
          let result = from;
          for (const { id, x, y, d } of list) {
            result = combineSolids(result, holeTool(() => result, f.plane, x, y, d, f.depth), `circle ${id}`, "cut", `circle ${id} does not cut the target part. Check its centre, sketch plane, and depth.`);
            if (volumeIn(result) <= 0) throw new Error(`${name}: circle ${id} removes the whole target part. Use a smaller diameter or depth.`);
          }
          return result;
        };
        const tools = circles.map(({ x, y, d }) => holeTool(() => whole, f.plane, x, y, d, f.depth));
        const quick = cutClear(whole, tools, circles.map(({ x, y, d }) => roundAt(f.plane, x, y, d)));
        let result: Shape3D;
        try {
          result = quick ? oneByOne(quick.body, circles.filter((_, i) => quick.rest.includes(tools[i]!))) : oneByOne(whole, circles);
        } catch (e) {
          if (!quick) throw e;
          result = oneByOne(whole, circles); // in the order drawn, so the refusal names the circle at fault
        }
        body = result;
        break;
      }
      case "loft": {
        const [first, ...rest] = f.sections.map((s) => region(s.region).sketchOnPlane(plane(s.plane)) as Sketch);
        if (!first || rest.length === 0) throw new Error("A loft needs at least two sections.");
        combine([sound(first.loftWith(rest, { ruled: f.ruled }) as Shape3D)], f.mode);
        break;
      }
      case "sweep": {
        const path = fromStart(f.path, f.from);
        const { shape, volume } = once(JSON.stringify([path, f.profile]), plane(f.plane), f.from, () => {
          try {
            const made = sweptAlone(path, f, sound);
            return { shape: made, volume: volumeIn(made) };
          } catch (e) {
            const why = e instanceof Refusal ? e.message : `the modeller could not make this shape. ${TRY.sweep}`;
            const corner = /^corner \d/.test(why) ? "" : cornerInTheWay(path, f.from, (pair) => sweptAlone(pair, f, sound));
            const crosses = corner || /^corner \d/.test(why) ? crossing(path, (piece) => sweptAlone(piece, { ...f, profile: { outer: f.profile.outer } }, sound)) : "";
            throw crosses ? new Refusal(crosses) : corner ? new Refusal(why + corner) : e;
          }
        });
        volumes.set(shape, volume);
        combine([shape], f.mode);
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
        if ("axis" in o) { body = shellBox(need(), o, f.thickness); break; }
        if (!new FaceFinder().inPlane(o.plane, o.at).find(need()).length) throw new Refusal(`the part has no flat face at ${o.at} in to open (${o.plane} plane).`);
        body = need().shell(f.thickness, (fc) => fc.inPlane(o.plane, o.at));
        break;
      }
    }
    return checked(prior, body!, f, toolName);
  } catch (e) {
    // The kernel throws a bare code, which tells a person nothing.
    const why = e instanceof Error ? e.message : "no reason given";
    if (e instanceof Refusal) throw new Error(`${name}: ${why}`);
    if (!(e instanceof Error) && f.op !== "combine") throw new Error(`${name}: the modeller could not make this shape. ${TRY[f.op]}`);
    if (f.op === "combine") throw new Error(`${name}: the modeller could not ${f.mode} ${f.tool} (${why}). Move or resize one of the two.`);
    throw new Error(why.startsWith("Step ") ? why : `${name}: the modeller refused it (${why}). Try a smaller size or a different edge.`);
  }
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
    steps.push({ feature, status: "ok", volume: volumeIn(body) });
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
