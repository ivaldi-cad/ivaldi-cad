// A sweep without the waiting (roadmap step 2.43). Nearly all of a bent sweep's time went on looking for places where it runs
// through itself, on a fine mesh, and on cutting the inside out of a tube. A path is flat, all lines and arcs, so both can be
// worked out instead: whether the swept strip stays clear of itself, and the volume, which the modeller's own must match.
// What cannot be worked out here goes the long way round, in features.ts.
import { Solid, Vector, addHolesInFace, cast, draw, getOC, localGC, makeSolid, measureShapeVolumeProperties, type Face, type Plane, type Shape3D, type Sketch } from "replicad";
import { Refusal } from "@gerarden-cad/core";
import type { PathStep } from "./features.ts";
import { measureVolume } from "./volume.ts";

type Pt = readonly [number, number];
/** One closed outline of a profile: its area and its middle, x to the right of the path and y up from the path's plane. */
export interface Outline { area: number; x: number; y: number; low: number; high: number }

const CLEAR = 1e-6; // CAD: inches; a gap wider than the kernel's own looseness
const SLIGHT = 0.01 + 1e-9; // CAD: radians, and a hair for rounding; under this the modeller takes a corner for none, and carries the outline on without turning it
const TOUCH = 1e-7; // CAD: inches; the modeller's own looseness. A corner that puts the end out by no more than this is let go; each one adds its own, so ten of them can add up to ten times this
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

/** The path's runs, how far it turns after each (after the last too, when the path comes back to its start), which of those corners are too slight for the modeller, and how long the runs are off the path. */
function laidOut(path: readonly PathStep[], { low, high }: Outline) {
  const runs = runsOf(path), last = runs.at(-1)!.b, sides = [-high, -low];
  const closed = Math.hypot(last[0] - runs[0]!.a[0], last[1] - runs[0]!.a[1]) <= TOUCH;
  const turns = runs.map((run, i) => { const next = runs[i + 1] ?? (closed ? runs[0] : undefined); return next ? wrapped(next.start - run.end) : 0; });
  const reach = Math.max(-low, high), far = Math.max(reach, ...runs.map((run) => run.long)), slight = turns.flatMap((turn, i) => (Math.abs(turn) < SLIGHT && Math.abs(turn) * far > TOUCH ? [i] : []));
  /** How much a run is shortened at each end for every inch to the left of the path: a corner is cut to a mitre. */
  const mitre = turns.map((turn) => Math.tan(turn / 2)), before = (i: number) => mitre.at(i - 1)!;
  /** How long a run is, this far to the left of the path. */
  const longAt = (i: number, left: number) => runs[i]!.long - left * ((runs[i]!.bend?.turn ?? 0) + before(i) + mitre[i]!);
  /** Whether both edges of the outline have some of the run left, and it reaches short of the middle of a bend. */
  const room = (i: number) => sides.every((left) => longAt(i, left) > CLEAR && (!runs[i]!.bend || runs[i]!.bend!.r > Math.sign(runs[i]!.bend!.turn) * left));
  return { runs, closed, turns, slight, reach, mitre, before, sides, longAt, room };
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
  const { runs, turns, mitre, before, sides, longAt, room } = laidOut(path, outlines[0]!);
  if (runs.some(({ start, end, long, bend }, i) => !Number.isFinite(start + end + long) || (Math.abs(turns[i]!) >= SLIGHT && (bend || runs[i + 1]?.bend)))) return null;
  if (!runs.every((_, i) => room(i))) return null;
  // The strip in pieces with outward corners, in the order of the path. Each lies the other side of a line from the next.
  const pieces = runs.flatMap((run, i): Pt[][] => {
    if (!run.bend) {
      const end = (p: Pt, lean: number) => sides.map((left) => toward(toward(p, run.start, lean * left), run.start + Math.PI / 2, left)); // CAD: a quarter turn
      const [a, b] = end(run.a, before(i)), [c, d] = end(run.b, -mitre[i]!);
      return [[a!, b!, d!, c!]];
    }
    const { c, r, turn } = run.bend, n = Math.ceil(Math.abs(turn) / PIECE), first = Math.atan2(run.a[1] - c[1], run.a[0] - c[0]);
    const [near, far] = sides.map((left) => r - Math.sign(turn) * left).sort((x, y) => x - y) as [number, number];
    /** An end of a piece, this far from the middle of the bend: on to the mitre when it is an end of the bend too. */
    const end = (angle: number, out: number, way: number, lean: number) => toward(toward(c, angle, out), way, lean * Math.sign(turn) * (r - out));
    return Array.from({ length: n }, (_, k) => {
      const [from, mid, to] = [k, k + 0.5, k + 1].map((j) => first + (turn * j) / n) as [number, number, number]; // CAD: half way along the piece
      const [a, b] = [near, far].map((out) => end(from, out, run.start, k ? 0 : before(i))), [d, e] = [far, near].map((out) => end(to, out, run.end, k < n - 1 ? 0 : -mitre[i]!));
      return [a!, b!, toward(c, mid, far / Math.cos(turn / n / 2)), d!, e!];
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
  const { runs, slight } = laidOut(path, outlines[0]!), last = runs.at(-1)!;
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
    if (!slight.length) tidy.SetAngularTolerance(0.001); // CAD: radians, as a cut is tidied, so the faces come out the same; it would flatten a slight corner
    tidy.Build();
    return cast(r(tidy.Shape())) as Shape3D;
  } finally {
    clear();
  }
}

/** Two runs that meet at a corner too slight for the modeller, and the way half way between them. */
interface Corner { into: Run; out: Run; turn: number; way: number }
/** The mitre between them, seen from above: from one side of the outline to the other, and beside a bend the point it bows towards. */
interface Joint extends Corner { p: Pt; q: Pt; bow?: Pt }

/** Which way is left of a run beside a place near it, and how far to the left of it the place lies. */
function leftOf({ a, start, bend }: Run, [x, y]: Pt): { n: Pt; by: number } {
  if (!bend) return { n: [-Math.sin(start), Math.cos(start)], by: Math.cos(start) * (y - a[1]) - Math.sin(start) * (x - a[0]) };
  const u = bend.c[0] - x, v = bend.c[1] - y, out = Math.hypot(u, v), side = Math.sign(bend.turn);
  return { n: [(side * u) / out, (side * v) / out], by: side * (bend.r - out) };
}

/** Where a wall this far to the left of one run meets the same wall of the other, and which way the mitre goes from there. Beside a bend a mitre is not quite straight. */
function meet({ into, out, turn, way }: Corner, left: number): { at: Pt; along: Pt } {
  let at = toward(into.b, way + Math.PI / 2, left / Math.cos(turn / 2)); // CAD: a quarter turn, and half the corner
  for (let step = 0; ; step++) {
    const u = leftOf(into, at), v = leftOf(out, at);
    if (!turn || step === 8) return { at, along: [u.n[0] + v.n[0], u.n[1] + v.n[1]] }; // CAD: a count; each step doubles the figures that are right
    at = toward(at, way, (v.by - u.by) / ((u.n[0] - v.n[0]) * Math.cos(way) + (u.n[1] - v.n[1]) * Math.sin(way)));
  }
}

/**
 * A sweep along a path with corners too slight for the modeller to mitre: it is taken apart there. Each piece is swept on its own,
 * a little too long, and cut off where its walls meet the next one's. Then the skins are sewn together along those cuts, with the
 * cut faces left out. Null when the path has no such corner; refused when what comes out is not one solid as big as its pieces.
 */
export function mitred(path: readonly PathStep[], outline: Outline, sweep: (path: PathStep[], from: Pt) => Shape3D, asWorked: (solid: Shape3D, volume: number) => boolean): Shape3D | null {
  const { runs, closed, turns, slight, reach, sides, room } = laidOut(path, outline);
  if (!slight.length) return null;
  if (slight.some((i) => !room(i) || !room((i + 1) % runs.length))) throw new Refusal("the modeller cannot confirm this mitre has enough room on both sides of the corner. Make the legs longer, the bends wider, or move the outline closer to the path.");
  /** How much longer or shorter a run is this far to the left than on the path itself: a bend is shorter inside. */
  const share = ({ bend }: Run, left: number) => (bend ? 1 - (Math.sign(bend.turn) * left) / bend.r : 1);
  /** How far a run goes on past a corner before it is cut off: twice what its edges need, and a little. And how deep that takes the cut. */
  const past = (run: Run, turn: number) => 2 * Math.max(...sides.map((left) => Math.abs(left * Math.tan(turn / 2)) / share(run, left))) + reach / 1000; // CAD: half the corner; a thousandth is far more than the modeller's looseness
  const deep = (run: Run, turn: number) => 2 * past(run, turn) * Math.max(...sides.map((left) => share(run, left)));
  const jointAfter = (i: number): Joint | undefined => {
    if (!breaks.includes(i)) return undefined;
    const into = runs[i]!, out = runs[(i + 1) % count]!, turn = turns[i]!, corner = { into, out, turn, way: into.end + turn / 2 }; // CAD: half the corner
    // The cut goes a thousandth of the outline clear of it, and more where a run curves away.
    const wide = reach / 1000 + Math.max(...[into, out].map((run) => (run.bend ? deep(run, turn) ** 2 / run.bend.r : 0))); // CAD: a thousandth, as above; a round leaves its tangent by the square of the way along over its width
    const [{ at: p, along: u }, { at: q, along: v }] = [meet(corner, sides[0]! - wide), meet(corner, sides[1]! + wide)], [dx, dy] = [q[0] - p[0], q[1] - p[1]];
    // As far from a leg as from the middle of a bend is a parabola, which the lines it leaves its two ends along give exactly.
    const f = (dx * v[1] - dy * v[0]) / (u[0] * v[1] - u[1] * v[0]);
    return { ...corner, p, q, bow: turn && (into.bend || out.bend) ? [p[0] + u[0] * f, p[1] + u[1] * f] : undefined };
  };
  const placeOn = ({ a, start, bend }: Run, by: number): [number, number] => {
    const [x, y] = bend ? toward(bend.c, Math.atan2(a[1] - bend.c[1], a[0] - bend.c[0]) + (Math.sign(bend.turn) * by) / bend.r, bend.r) : toward(a, start, by);
    return [x, y];
  };
  /** What a run goes on into past its corner, as a block to cut away. */
  const waste = ({ way, p, q, bow }: Joint, by: number, [low, high]: Shape3D["boundingBox"]["bounds"]): Shape3D => {
    const pen = draw([...p]), cut = bow ? pen.quadraticBezierCurveTo([...q], [...bow]) : pen.lineTo([...q]), [far, near] = [toward(q, way, by), toward(p, way, by)];
    return (cut.lineTo([...far]).lineTo([...near]).close().sketchOnPlane("XY", low[2] - 1) as Sketch).extrude(high[2] - low[2] + 2) as Shape3D; // CAD: an inch clear above and below
  };
  /** Whether a face is the one the cut left: facing along the path, and no further off the straight mitre than that bows. */
  const isCut = (face: Face, { way, p, q, bow = p }: Joint) => {
    const n = face.normalAt(), { x, y } = face.pointOnSurface(0.5, 0.5), off = (at: Pt) => Math.abs((q[0] - p[0]) * (at[1] - p[1]) - (q[1] - p[1]) * (at[0] - p[0])) / Math.hypot(q[0] - p[0], q[1] - p[1]); // CAD: the middle of the face
    return Math.abs(n.x * Math.cos(way) + n.y * Math.sin(way)) > 0.9 * n.Length && off([x, y]) < off(bow) + CLEAR; // CAD: walls and flats face across the path, near 0
  };
  const worst = slight.reduce((a, b) => (Math.abs(turns[b]!) > Math.abs(turns[a]!) ? b : a)), refused = new Refusal(`corner ${worst + 1} of the path turns by only ${Number(((Math.abs(turns[worst]!) * 180) / Math.PI).toPrecision(2))} degrees, and the modeller could not mitre so slight a corner here. Take the turn out, or use wider bends.`); // CAD: degrees in half a turn
  let breaks = slight;
  if (closed && slight.length === 1) {
    // A piece from this corner all the way round to it would lie in the way of its own cut, so the longest run is parted as well.
    const k = runs.reduce((best, { long }, i) => (long > runs[best]!.long ? i : best), 0), run = runs[k]!, long = run.long / 2, b = placeOn(run, long); // CAD: half way along
    const bend = run.bend && { ...run.bend, turn: run.bend.turn / 2 }, end = run.start + (bend?.turn ?? 0); // CAD: half the bend
    runs.splice(k, 1, { ...run, b, end, long, bend }, { ...run, a: b, start: end, long, bend });
    turns.splice(k, 0, 0);
    breaks = [k, slight[0]! + (slight[0]! < k ? 0 : 1)];
  }
  const count = runs.length;
  try {
    const skins: Face[] = [];
    let volume = 0;
    // A path that comes back to its start has no end, so its first piece starts at a corner like the others.
    for (const from of [...(closed ? [] : [0]), ...breaks.map((i) => (i + 1) % count)]) {
      const length = 1 + runs.findIndex((_, k) => breaks.includes((from + k) % count) || (!closed && from + k === count - 1));
      const piece = Array.from({ length }, (_, k) => runs[(from + k) % count]!), first = piece[0]!, last = piece.at(-1)!;
      const [head, tail] = [jointAfter((from + count - 1) % count), jointAfter((from + length - 1) % count)];
      const whole = sweep(piece.map((run, k) => {
        const to = placeOn(run, run.long + (tail && k === length - 1 ? past(run, tail.turn) : 0));
        return run.bend ? { arc: { via: placeOn(run, run.long / 2), to } } : { line: to }; // CAD: half way along
      }), placeOn(first, head ? -past(first, head.turn) : 0));
      const { bounds } = whole.boundingBox;
      let solid = whole;
      if (head) solid = solid.cut(waste(head, -deep(first, head.turn), bounds), { simplify: false });
      if (tail) solid = solid.cut(waste(tail, deep(last, tail.turn), bounds), { simplify: false });
      const joints = [head, tail].filter((j) => j !== undefined), kept = solid.faces.filter((face) => !joints.some((j) => isCut(face, j)));
      // An end cut off leaves as many faces as before. More, and the block cut into another part of the sweep or left some of the end.
      if (solid.faces.length !== whole.faces.length || kept.length !== whole.faces.length - joints.length) throw new Error("the cut is not clean");
      skins.push(...kept);
      volume += measureVolume(solid);
    }
    // Joining the flats up again can spoil the solid: round walls that hardly turn, or a path that comes back across itself.
    const sewn = makeSolid(skins), made = [sewn.simplify(), sewn].find((solid) => asWorked(solid, volume));
    if (made) return made;
  } catch { /* said in words below */ }
  throw refused;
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
/** A point of a path as given, which may be anything at all: two numbers, or refused. A third one dropped would leave a rising path flat. */
function pointOf(p: unknown, what: string): Pt {
  if (Array.isArray(p) && p.length === 2 && p.every((v) => Number.isFinite(v))) return p as unknown as Pt; // CAD: a count, across and up
  const read = [p].flat().map((v) => (typeof v === "string" ? JSON.stringify(v) : String(v ?? "nothing"))).join(", ").slice(0, 60); // CAD: a count of letters
  throw new Refusal(`${what} (${read}). A sweep's path lies on its plane, so each point of it is two numbers, across that plane and up it. Give two for each, and tilt the plane if the path must climb.`);
}
/** The path from its own start, so the same path anywhere on the plane reads the same. */
export const fromStart = (path: readonly PathStep[], from: Pt): PathStep[] => {
  const [x, y] = pointOf(from, "the path starts at");
  const by = (p: unknown, what: string) => { const [a, b] = pointOf(p, what); return [a - x, b - y].map((v) => Math.round(v / FINEST) * FINEST) as [number, number]; };
  if (!Array.isArray(path) || !path.length) throw new Refusal("the path is empty. Give it at least one line or arc.");
  return path.map((s: { line?: unknown; arc?: { via?: unknown; to?: unknown } } | null, i) => {
    const piece = `piece ${i + 1} of the path`;
    if (!s?.line === !s?.arc) throw new Refusal(`${piece} is not one line or one arc. Give each piece of the path as one or the other.`);
    return s!.arc ? { arc: { via: by(s!.arc.via, `${piece}, an arc, passes through`), to: by(s!.arc.to, `${piece}, an arc, ends at`) } } : { line: by(s!.line, `${piece}, a line, ends at`) };
  });
};
