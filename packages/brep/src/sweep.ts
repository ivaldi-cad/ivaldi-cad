// A sweep without the waiting (roadmap step 2.43). Nearly all of a bent sweep's time went on looking for places where it runs
// through itself, on a fine mesh, and on cutting the inside out of a tube. A path is flat, all lines and arcs, so both can be
// worked out instead: whether the swept strip stays clear of itself, and the volume, which the modeller's own must match.
// What cannot be worked out here goes the long way round, in features.ts.
import { Solid, Vector, addHolesInFace, cast, getOC, localGC, makeSolid, measureShapeVolumeProperties, type Face, type Plane, type Shape3D } from "replicad";
import type { PathStep } from "./features.ts";

type Pt = readonly [number, number];
/** One closed outline of a profile: its area and its middle, x to the right of the path and y up from the path's plane. */
export interface Outline { area: number; x: number; y: number; low: number; high: number }

const CLEAR = 1e-6; // CAD: inches; a gap wider than the kernel's own looseness
const SMOOTH = 1e-5; // CAD: radians; a drawn arc meets its line this closely
const PIECE = Math.PI / 6; // CAD: radians; a bend is compared in pieces this wide, so the straight-sided shape round each is close
const AGREES = 1e-7; // CAD: relative error allowed between a volume measured and the one worked out

interface Run { a: Pt; b: Pt; /** Which way it heads at each end, in radians. */ start: number; end: number; long: number; bend?: { c: Pt; r: number; turn: number } }

const toward = (p: Pt, angle: number, by: number): Pt => [p[0] + Math.cos(angle) * by, p[1] + Math.sin(angle) * by];
const wrapped = (angle: number) => angle - 2 * Math.PI * Math.round(angle / (2 * Math.PI)); // CAD: a whole turn

function runsOf(path: readonly PathStep[]): Run[] {
  let a: Pt = [0, 0];
  return path.map((s) => {
    const from = a;
    if ("line" in s) {
      const way = Math.atan2(s.line[1] - from[1], s.line[0] - from[0]);
      a = s.line;
      return { a: from, b: s.line, start: way, end: way, long: Math.hypot(s.line[0] - from[0], s.line[1] - from[1]) };
    }
    const { via, to } = s.arc, [vx, vy, tx, ty] = [via[0] - from[0], via[1] - from[1], to[0] - from[0], to[1] - from[1]];
    const twice = 2 * (vx * ty - vy * tx), v = vx * vx + vy * vy, t = tx * tx + ty * ty;
    const c: Pt = [from[0] + (ty * v - vy * t) / twice, from[1] + (vx * t - tx * v) / twice], r = Math.hypot(from[0] - c[0], from[1] - c[1]);
    const left = Math.sign(twice), at = (p: Pt) => Math.atan2(p[1] - c[1], p[0] - c[0]), whole = 2 * Math.PI; // CAD: a whole turn
    const turn = left * ((((at(to) - at(from)) * left) % whole + whole) % whole), quarter = left * Math.PI / 2; // CAD: a quarter turn
    a = to;
    return { a: from, b: to, start: at(from) + quarter, end: at(to) + quarter, long: r * Math.abs(turn), bend: { c, r, turn } };
  });
}

/** Whether a straight line has all of one shape on one side and all of the other on the other, with a gap. Both have only outward corners. */
function apart(p: Pt[], q: Pt[]): boolean {
  return [p, q].some((shape) => shape.some((a, i) => {
    const b = shape[(i + 1) % shape.length]!, size = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (size < CLEAR) return false;
    const across = (list: Pt[]) => list.map((c) => ((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / size), [u, v] = [across(p), across(q)];
    return Math.min(...u) - Math.max(...v) > CLEAR || Math.min(...v) - Math.max(...u) > CLEAR;
  }));
}

/**
 * The volume each outline sweeps out along the path, once the strip as wide as the first of them is shown to stay clear of
 * itself. Null when that cannot be shown, which does not mean it crosses.
 */
export function workedOut(path: readonly PathStep[], outlines: readonly Outline[]): number[] | null {
  const runs = runsOf(path), outer = outlines[0]!;
  // How much a run is shortened at each end for every inch to the left of the path: a square corner is cut to a mitre.
  const mitre: number[] = [];
  for (const [i, run] of runs.entries()) {
    if (!Number.isFinite(run.start + run.end + run.long)) return null;
    const next = runs[i + 1], corner = next ? wrapped(next.start - run.end) : 0, bent = run.bend || next?.bend;
    if (bent && Math.abs(corner) > SMOOTH) return null;
    mitre.push(bent ? 0 : Math.tan(corner / 2));
  }
  /** How long a run is, this far to the left of the path. */
  const longAt = (i: number, left: number) => runs[i]!.long - left * (runs[i]!.bend ? runs[i]!.bend!.turn : (mitre[i - 1] ?? 0) + mitre[i]!);
  const sides = [-outer.high, -outer.low];
  if (runs.some((_, i) => sides.some((left) => !(longAt(i, left) > CLEAR)))) return null;
  // The strip in pieces with outward corners, in the order of the path. Each lies the other side of a line from the next.
  const pieces = runs.flatMap((run, i): Pt[][] => {
    if (!run.bend) {
      const end = (p: Pt, lean: number) => sides.map((left) => toward(toward(p, run.start, lean * left), run.start + Math.PI / 2, left)); // CAD: a quarter turn
      const [a, b] = end(run.a, mitre[i - 1] ?? 0), [c, d] = end(run.b, -mitre[i]!);
      return [[a!, b!, d!, c!]];
    }
    const { c, r, turn } = run.bend, n = Math.ceil(Math.abs(turn) / PIECE), first = Math.atan2(run.a[1] - c[1], run.a[0] - c[0]);
    const [near, far] = sides.map((left) => r - Math.sign(turn) * left).sort((x, y) => x - y) as [number, number];
    return Array.from({ length: n }, (_, k) => {
      const [from, mid, to] = [k, k + 0.5, k + 1].map((j) => first + (turn * j) / n) as [number, number, number]; // CAD: half way along the piece
      return [toward(c, from, near), toward(c, from, far), toward(c, mid, far / Math.cos(turn / n / 2)), toward(c, to, far), toward(c, to, near)];
    });
  });
  if (pieces.some((p, i) => pieces.slice(i + 2).some((q) => !apart(p, q)))) return null;
  return outlines.map(({ area, x }) => area * runs.reduce((sum, _, i) => sum + longAt(i, -x), 0));
}

export const agrees = (volume: number, worked: number) => Math.abs(volume - worked) <= AGREES * worked;

/** An outline's figures, from a slab of it 1 in thick. */
export function outlineOf(slab: Shape3D): Outline {
  const { volume: area, centerOfMass: [x, y] } = measureShapeVolumeProperties(slab), [low, high] = slab.boundingBox.bounds;
  return { area, x, y, low: low[0], high: high[0] };
}

/**
 * A tube from its outside and its insides, each swept on its own: their skins together, with each end's flat face opened where
 * the insides come out. No cutting, so nothing is approximate. Null when the two ends cannot be told for certain.
 */
export function hollow(solids: readonly Shape3D[], path: readonly PathStep[], outlines: readonly Outline[]): Shape3D | null {
  const runs = runsOf(path), last = runs.at(-1)!;
  const ends = [{ p: runs[0]!.a, way: runs[0]!.start }, { p: last.b, way: last.end }];
  const skins: Face[] = [], caps: Face[][] = [[], []];
  for (const [i, solid] of solids.entries()) {
    const { x, y } = outlines[i]!;
    const middles = ends.map(({ p, way }) => toward(p, way - Math.PI / 2, x)); // CAD: a quarter turn to the right
    const found = [0, 0];
    for (const face of solid.faces) {
      const at = face.geomType === "PLANE" ? face.center : null;
      const end = at ? middles.findIndex((m, k) => Math.hypot(at.x - m[0], at.y - m[1], at.z - y) < CLEAR && Math.abs(face.normalAt().dot(new Vector([Math.cos(ends[k]!.way), Math.sin(ends[k]!.way), 0]))) > 1 - CLEAR) : -1;
      if (end < 0) skins.push(face);
      else { caps[end]!.push(face); found[end]!++; }
    }
    if (found.some((n) => n !== 1)) return null;
  }
  const rings = caps.map(([outer, ...inner]) => addHolesInFace(outer!, inner.map((f) => f.outerWire())));
  const [r, clear] = localGC(), tidy = r(new (getOC().ShapeUpgrade_UnifySameDomain)(makeSolid([...skins, ...rings]).wrapped, true, true, false));
  try {
    tidy.SetAngularTolerance(0.001); // CAD: radians, as a cut is tidied, so the faces come out the same
    tidy.Build();
    return cast(r(tidy.Shape())) as Shape3D;
  } finally {
    clear();
  }
}

/** What the modeller was asked to do for sweeps, for the tests: outlines swept, insides cut out, and searches of a mesh. */
export const sweepWork = { swept: 0, cut: 0, searched: 0 };

const MOST_KEPT = 200; // CAD: a count of solids held in memory: the most steps one list may have (timeline.ts)
const kept = new Map<string, { shape: Shape3D; volume: number }>();

/** A copy of a solid made on the flat, moved to this start on a plane. It shares nothing with the first, so no later step can change the one kept. */
function placed(shape: Shape3D, at: Plane, start: Pt): Solid {
  const o = at.toWorldCoords([...start]), oc = getOC(), [r, clear] = localGC();
  try {
    const axes = r(new oc.gp_Ax3(r(new oc.gp_Pnt(o.x, o.y, o.z)), r(new oc.gp_Dir(at.zDir.x, at.zDir.y, at.zDir.z)), r(new oc.gp_Dir(at.xDir.x, at.xDir.y, at.xDir.z))));
    const move = r(new oc.gp_Trsf()), home = r(new oc.gp_Ax3());
    move.SetDisplacement(home, axes);
    return cast(r(r(new oc.BRepBuilderAPI_Transform(shape.wrapped, move, true, false)).Shape())) as Solid;
  } finally {
    clear();
  }
}

/** A sweep starting at `start` on the plane `at`: made once for the same key, and kept with its volume. The oldest goes, and its memory with it. */
export function once(key: string, at: Plane, start: Pt, make: () => { shape: Shape3D; volume: number }): { shape: Solid; volume: number } {
  const found = kept.get(key) ?? make();
  kept.delete(key); kept.set(key, found); // most recent last
  if (kept.size > MOST_KEPT) {
    const [oldest, { shape }] = kept.entries().next().value!;
    kept.delete(oldest);
    shape.delete();
  }
  return { shape: placed(found.shape, at, start), volume: found.volume };
}

const FINEST = 1e-12; // CAD: inches; two paths this close are one path, moved
/** The path from its own start, so the same path anywhere on the plane reads the same. */
export const fromStart = (path: readonly PathStep[], [x, y]: Pt): PathStep[] => {
  const by = ([a, b]: Pt): [number, number] => [a - x, b - y].map((v) => Math.round(v / FINEST) * FINEST) as [number, number];
  return path.map((s) => ("line" in s ? { line: by(s.line) } : { arc: { via: by(s.arc.via), to: by(s.arc.to) } }));
};
