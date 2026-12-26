// WORKLIST D2 (docs/superpowers/specs/2026-12-13-sketcher-design.md, sections 4 and 10): from a closed sketch to the
// outline every outline plate takes. The sketch's lines, arcs and circles (construction left out) join into closed loops
// through the points they share; the largest loop is the plate's outline, the loops inside it its cut-outs, and a circle
// inside it a round hole. A sketch that is not one piece of steel is refused by name, in this order: a loose end, a branch,
// edges that cross or touch, a loop that encloses nothing, no loop at all, two outlines side by side, an island. Each cut-out
// that is not a circle is measured at its narrowest, so a plate made from the sketch holds it to the 1/16 smallest cut. Pure:
// no solver, the sketch is taken as drawn.
import { Refusal } from "./refusal.ts";
import { listed, SMALLEST } from "./drawn-common.ts";
import { checkOutline, loopArea, pointInPolygon, segPoints, sweep, type Outline, type P2, type Seg } from "./outlines.ts";
import type { DrawnSketch } from "./sketch.ts";
import { decimal } from "./units.ts";

export interface SketchProfile {
  /** Lines and true arcs, outer counter-clockwise, cut-outs clockwise, shifted so its box starts at (0, 0). */
  outline: Outline;
  /** Each circle inside the outline, a round hole, in the shifted frame, in the order of the circles' ids. */
  holes: { id: string; x: number; y: number; d: number }[];
  /** Each cut-out that is not a circle, in the order of the outline's holes: its first item, and how wide it is at its narrowest (see narrowest). */
  cutouts: { id: string; across: number }[];
  /** The box's lower-left corner in the sketch: where the plate's corner goes. */
  shift: [number, number];
}

/** Two places are the same within this; a loop smaller than this in area encloses nothing. */
const SAME = 1e-9;
const TURN = 2 * Math.PI;
/** Ends that miss by less than this are one end, and a line shorter than this is none: the solver (SMALLEST), the outline check and the laser file (TINY) call it nothing too. */
const HAIR = 1e-6; // CAD: inches
/** The smallest gap a refusal can say in four places. */
const SAID = 1e-4; // CAD: inches

/** A line or an arc between two of the sketch's points, by id (ends) and place (a, b): a line's in order, an arc's start then end, counter-clockwise about c. */
type Path =
  | { kind: "line"; id: string; ends: readonly [string, string]; a: P2; b: P2 }
  | { kind: "arc"; id: string; ends: readonly [string, string]; a: P2; b: P2; c: P2; r: number; t0: number; sw: number };
/** A circle: closed on its own, so it has no ends. */
type Circle = { kind: "circle"; id: string; ends: readonly []; c: P2; r: number; d: number };
type Edge = Path | Circle;
type Round = Extract<Edge, { kind: "arc" | "circle" }>;
/** A closed loop: its edges (by place in the edge list, in item order), its segments as walked, and their signed area. */
interface Loop { items: number[]; segs: Seg[]; area: number; circle?: Circle }

const sub = (p: P2, q: P2): P2 => [p[0] - q[0], p[1] - q[1]];
const dot = (p: P2, q: P2) => p[0] * q[0] + p[1] * q[1];
const cross = (p: P2, q: P2) => p[0] * q[1] - p[1] * q[0];
const dist = (p: P2, q: P2) => Math.hypot(p[0] - q[0], p[1] - q[1]);
const along = (p: P2, u: P2, t: number): P2 => [p[0] + u[0] * t, p[1] + u[1] * t];
const unit = (v: P2): P2 => { const n = Math.hypot(v[0], v[1]); return [v[0] / n, v[1] / n]; };

/** Is a place on a round edge's circle within its sweep (an arc's, to 1e-9 along it past either end; a circle's is all round)? */
function onSweep(o: Round, p: P2): boolean {
  if (o.kind === "circle") return true;
  const rel = ((Math.atan2(p[1] - o.c[1], p[0] - o.c[0]) - o.t0) % TURN + TURN) % TURN, tol = SAME / o.r;
  return rel <= o.sw + tol || rel >= TURN - tol;
}

/** The shortest distance from p to the segment ab. */
function pointSeg(p: P2, a: P2, b: P2): number {
  const ab = sub(b, a), t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / dot(ab, ab)));
  return dist(p, along(a, ab, t));
}
/** The shortest distance between the segments ab and cd: 0 where they cross, else from one of the four ends. */
function segSeg(a: P2, b: P2, c: P2, d: P2): number {
  const ab = sub(b, a), cd = sub(d, c);
  if (cross(ab, sub(c, a)) * cross(ab, sub(d, a)) < 0 && cross(cd, sub(a, c)) * cross(cd, sub(b, c)) < 0) return 0;
  return Math.min(pointSeg(a, c, d), pointSeg(b, c, d), pointSeg(c, a, b), pointSeg(d, a, b));
}
/** Where a line meets a round edge's circle within the line's length: two places, one where it only touches (tangency is contact), or none. */
function lineCircle(l: Extract<Path, { kind: "line" }>, o: Round): P2[] {
  const L = dist(l.a, l.b), u = unit(sub(l.b, l.a)), f = sub(o.c, l.a);
  const t0 = dot(f, u), h = Math.abs(cross(u, f));
  if (h > o.r + SAME) return [];
  const k = Math.abs(h - o.r) <= SAME ? 0 : Math.sqrt(o.r * o.r - h * h);
  return [t0 - k, t0 + k].filter((t) => t >= -SAME && t <= L + SAME).map((t) => along(l.a, u, t));
}
/** Where two circles whose centres are apart meet: two places, one where they only touch, or none. */
function circleCircle(p: Round, q: Round): P2[] {
  const d = dist(p.c, q.c);
  if (d > p.r + q.r + SAME || d < Math.abs(p.r - q.r) - SAME) return [];
  const u = unit(sub(q.c, p.c));
  if (Math.abs(d - p.r - q.r) <= SAME) return [along(p.c, u, p.r)];
  if (Math.abs(d - Math.abs(p.r - q.r)) <= SAME) return [along(p.c, u, p.r >= q.r ? p.r : -p.r)];
  const a = (d * d + p.r * p.r - q.r * q.r) / (2 * d), k = Math.sqrt(Math.max(0, p.r * p.r - a * a)), m = along(p.c, u, a), n: P2 = [-u[1], u[0]];
  return [along(m, n, k), along(m, n, -k)];
}
/** The least and greatest of many numbers (a loop's polygon can be too long to spread into Math.min). */
const least = (ns: readonly number[]) => ns.reduce((m, n) => Math.min(m, n), Infinity);
const most = (ns: readonly number[]) => ns.reduce((m, n) => Math.max(m, n), -Infinity);
/** How much of [a0, a1] and [b0, b1] overlap. */
const overlap = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));

/** Do two edges that share no end touch anywhere, within 1e-9? */
function touch(e: Edge, f: Edge): boolean {
  if (e.kind === "line") return f.kind === "line" ? segSeg(e.a, e.b, f.a, f.b) <= SAME : lineCircle(e, f).some((p) => onSweep(f, p));
  if (f.kind === "line") return lineCircle(f, e).some((p) => onSweep(e, p));
  if (dist(e.c, f.c) <= SAME) {
    if (Math.abs(e.r - f.r) > SAME) return false;
    // One circle: a whole circle covers anything on it; two arcs on it touch where an end of one is on the other.
    if (e.kind === "circle" || f.kind === "circle") return true;
    return [e.a, e.b].some((p) => onSweep(f, p)) || [f.a, f.b].some((p) => onSweep(e, p));
  }
  return circleCircle(e, f).some((p) => onSweep(e, p) && onSweep(f, p));
}

/**
 * Do two edges meet anywhere but end to end, at a point they share? Edges that share an end both pass through it, so the
 * one other place they can meet is found from it, which keeps a fillet's tangent join (a double meeting) exact.
 */
function meetAway(e: Edge, f: Edge, points: DrawnSketch["points"]): boolean {
  const shared = e.kind === "circle" ? [] : e.ends.filter((p) => (f.ends as readonly string[]).includes(p));
  if (e.kind === "circle" || f.kind === "circle" || !shared.length) return touch(e, f);
  const id = shared[0]!, S = points[id]!;
  const atShared = (p: P2) => shared.some((q) => dist(points[q]!, p) <= SAME);
  const far = (x: Path) => (x.ends[0] === id ? x.b : x.a);
  if (e.kind === "line" && f.kind === "line") {
    const ue = unit(sub(far(e), S)), uf = unit(sub(far(f), S));
    if (Math.abs(cross(ue, uf)) <= SAME && dot(ue, uf) > 0) return true; // they run back along each other
    return pointSeg(far(e), f.a, f.b) <= SAME || pointSeg(far(f), e.a, e.b) <= SAME;
  }
  if (e.kind === "line" || f.kind === "line") {
    const l = e.kind === "line" ? e : (f as Extract<Path, { kind: "line" }>), o = e.kind === "line" ? (f as Extract<Path, { kind: "arc" }>) : e;
    // The line leaves S along u; it meets the arc's circle again t along (t near 0 where it is tangent at S).
    const L = dist(S, far(l)), u = unit(sub(far(l), S)), t = -2 * dot(u, sub(S, o.c));
    if (t < -SAME || t > L + SAME) return false;
    const Q = along(S, u, t);
    return onSweep(o, Q) && !atShared(Q);
  }
  if (dist(e.c, f.c) <= SAME) {
    // On one circle: refused where the sweeps overlap; where they only touch end to end, that must be at a shared point.
    const rel = ((f.t0 - e.t0) % TURN + TURN) % TURN;
    if (overlap(0, e.sw, rel, rel + f.sw) + overlap(0, e.sw, rel - TURN, rel + f.sw - TURN) > SAME / Math.min(e.r, f.r)) return true;
    return [e.a, e.b].some((p) => onSweep(f, p) && !atShared(p)) || [f.a, f.b].some((p) => onSweep(e, p) && !atShared(p));
  }
  // Two circles through S meet again at S's mirror in the line through their centres (S itself where they are tangent).
  const v = sub(f.c, e.c), m = along(e.c, v, dot(sub(S, e.c), v) / dot(v, v)), Q: P2 = [2 * m[0] - S[0], 2 * m[1] - S[1]];
  return onSweep(e, Q) && onSweep(f, Q) && !atShared(Q);
}

/** A segment run the other way: an arc's end becomes its start and it turns the other way. */
const back = (s: Seg): Seg => (s.kind === "line" ? { kind: "line", a: s.b, b: s.a } : { kind: "arc", a: s.b, b: s.a, c: s.c, ccw: !s.ccw });
/** A loop as a polygon: each segment's start, then its arc's points (segPoints at 360 to a circle, its quarters included), so arc bulge counts. */
const ring = (segs: readonly Seg[]): P2[] => segs.flatMap((s) => [s.a, ...segPoints(s, 360).slice(1)]);
/** A loop run counter-clockwise (ccw) or clockwise, from its lowest point, leftmost of those within 1e-9 of the lowest. */
function written(loop: Loop, ccw: boolean): Seg[] {
  const segs = (loop.area > 0) === ccw ? loop.segs : [...loop.segs].reverse().map(back);
  const low = least(segs.map((s) => s.a[1]));
  let k = -1;
  segs.forEach((s, i) => { if (s.a[1] <= low + SAME && (k < 0 || s.a[0] < segs[k]!.a[0])) k = i; });
  return [...segs.slice(k), ...segs.slice(0, k)];
}

/**
 * The sketch's edges that are not construction, in item order, with every hair closed (step 2.38, E39): two loose ends nearer than HAIR are one point, and
 * a line or an arc shorter than that is left out, its two ends one point, as long as no end moves by more than HAIR in all. The point is where an arc has it, so the arc stays as drawn; where two arcs
 * meet, the second gets its centre put back as far from the one end as from the other. A sketch with no hair in it comes out just as drawn.
 */
function edgesOf(s: DrawnSketch): { edges: Edge[]; points: DrawnSketch["points"] } {
  const one = new Map<string, string>(), of = (p: string): string => (one.has(p) ? of(one.get(p)!) : p);
  const near = (p: string, q: string) => dist(s.points[p]!, s.points[q]!) < HAIR;
  const drawn = Object.entries(s.items).filter(([, it]) => !it.construction);
  const onArc = new Set(drawn.flatMap(([, it]) => ("arc" in it ? it.arc.slice(1) : [])));
  /** What is one point with each. */
  const same = new Map(Object.keys(s.points).map((p) => [p, [p]]));
  /** Makes p and q one point; not when that takes an end farther than a hair from where it was drawn, as many short lines in a row would. */
  const join = (p: string, q: string): boolean => {
    const [a, b] = [of(p), of(q)], [stay, go] = onArc.has(b) && !onArc.has(a) ? [b, a] : [a, b];
    if (stay === go) return true;
    if (!same.get(go)!.every((x) => near(x, stay))) return false;
    one.set(go, stay);
    same.get(stay)!.push(...same.get(go)!);
    return true;
  };
  const arcOf = (it: { arc: [string, string, string] }) => { const c = s.points[it.arc[0]]!, a = s.points[it.arc[1]]!, b = s.points[it.arc[2]]!; return { a, b, c, sw: sweep({ kind: "arc", a, b, c, ccw: true }) }; };
  const kept = drawn.filter(([, it]) => {
    if ("circle" in it) return true;
    const [p, q] = "line" in it ? it.line : [it.arc[1], it.arc[2]];
    return !near(p, q) || ("arc" in it && arcOf(it).sw > Math.PI) || !join(p, q);
  });
  const ends = kept.flatMap(([, it]) => ("line" in it ? it.line : "arc" in it ? it.arc.slice(1) : []).map(of));
  const loose = new Set(ends.filter((p) => ends.indexOf(p) === ends.lastIndexOf(p)));
  for (const p of loose) {
    loose.delete(p);
    const q = [...loose].find((x) => near(p, x));
    if (q !== undefined) { loose.delete(q); join(p, q); }
  }
  const points = Object.fromEntries(Object.keys(s.points).map((p) => [p, s.points[of(p)]!]));
  const edges = kept.map(([id, it]): Edge => {
    if ("line" in it) return { kind: "line", id, ends: [of(it.line[0]), of(it.line[1])], a: points[it.line[0]]!, b: points[it.line[1]]! };
    if ("circle" in it) return { kind: "circle", id, ends: [], c: points[it.circle]!, r: it.d / 2, d: it.d };
    const [, p, q] = it.arc, [a, b] = [points[p]!, points[q]!], was = arcOf(it);
    let c = was.c;
    if (of(p) === of(q)) return { kind: "circle", id, ends: [], c, r: dist(a, c), d: 2 * dist(a, c) }; // all the way round
    if (a !== was.a || b !== was.b) { const u = unit(sub(b, a)), [x, y] = along(c, u, (dot(sub(a, c), u) + dot(sub(b, c), u)) / 2); c = [x, y]; }
    return { kind: "arc", id, ends: [of(p), of(q)], a, b, c, r: dist(a, c), t0: Math.atan2(a[1] - c[1], a[0] - c[0]), sw: sweep({ kind: "arc", a, b, c, ccw: true }) };
  });
  return { edges, points };
}

/** The outline and round holes a closed sketch makes, shifted so the outline's box starts at (0, 0). Throws a Refusal. */
export function profileOf(s: DrawnSketch): SketchProfile {
  const refuse = (why: string): never => { throw new Refusal(`"${s.name}": ${why}`); };
  const { edges, points } = edgesOf(s);
  // Each point's edge ends, in item order (a line's a then b, an arc's start then end).
  type End = { e: Path; i: number; end: 0 | 1 };
  const ends = new Map<string, End[]>();
  edges.forEach((e, i) => {
    if (e.kind !== "circle") for (const end of [0, 1] as const) ends.set(e.ends[end], [...(ends.get(e.ends[end]) ?? []), { e, i, end }]);
  });

  for (const [i, e] of edges.entries()) {
    for (const p of e.ends) {
      if (ends.get(p)!.some((x) => x.i !== i)) continue;
      const gap = (q: string) => dist(points[q]!, points[p]!), others = Object.keys(points).filter((q) => q !== p);
      const twin = others.find((q) => gap(q) < HAIR);
      // The other side of a gap too small to see: the nearest end that goes nowhere either.
      const other = others.filter((q) => ends.get(q)?.length === 1 && gap(q) < SMALLEST).sort((x, y) => gap(x) - gap(y))[0];
      const why = twin ? `${twin} is in the same place: make them one point.`
        : other ? `${other} is ${gap(other) < SAID ? "under " : ""}${decimal(Math.max(gap(other), SAID))} in away: make them one point.`
        : "join it to another line or make it construction.";
      refuse(`${e.kind} ${e.id} ends at ${p} and goes nowhere; ${why}`);
    }
  }
  for (const p of Object.keys(points)) {
    const at = ends.get(p) ?? [];
    if (at.length >= 3) refuse(`${listed([...new Set(at.map((x) => x.e.id))])} all meet at ${p}; a plate's edge passes each point once, so make one of them construction or take it out.`);
  }
  for (let i = 0; i < edges.length; i++) {
    for (let j = i + 1; j < edges.length; j++) {
      const e = edges[i]!, f = edges[j]!;
      if (meetAway(e, f, points)) refuse(`${e.kind} ${e.id} and ${f.kind} ${f.id} meet away from their ends; a plate's edges meet only end to end, at a point they share.`);
    }
  }

  // Every point now ends exactly two edges, so a walk from any line or arc comes back to it: a closed loop. A circle is one alone.
  const loops: Loop[] = [];
  const walked = new Set<number>();
  edges.forEach((e, i) => {
    if (walked.has(i)) return;
    const items: number[] = [], segs: Seg[] = [];
    if (e.kind === "circle") {
      const low: P2 = [e.c[0], e.c[1] - e.r], top: P2 = [e.c[0], e.c[1] + e.r];
      items.push(i);
      segs.push({ kind: "arc", a: low, b: top, c: e.c, ccw: true }, { kind: "arc", a: top, b: low, c: e.c, ccw: true });
    } else {
      let at: End = { e, i, end: 0 };
      do {
        const [a, b] = at.end === 0 ? [at.e.a, at.e.b] : [at.e.b, at.e.a];
        items.push(at.i);
        segs.push(at.e.kind === "line" ? { kind: "line", a, b } : { kind: "arc", a, b, c: at.e.c, ccw: at.end === 0 });
        const from = at;
        at = ends.get(at.e.ends[1 - at.end]!)!.find((x) => x.i !== from.i || x.end === from.end)!;
      } while (at.i !== i);
    }
    items.forEach((k) => walked.add(k));
    loops.push({ items: items.sort((x, y) => x - y), segs, area: loopArea(segs), circle: e.kind === "circle" ? e : undefined });
  });
  const named = (l: Loop) => l.items.map((k) => edges[k]!.id);
  for (const l of loops) if (Math.abs(l.area) < SAME) refuse(`the loop through ${listed(named(l))} encloses nothing.`);
  if (!loops.length) throw new Refusal(`"${s.name}" has no closed outline to make a plate from.`);

  // The outline is the largest loop (the first found on a tie); every other loop is a cut-out inside it, and none inside another.
  const outer = loops.reduce((best, l) => (Math.abs(l.area) > Math.abs(best.area) ? l : best));
  const cuts = loops.filter((l) => l !== outer);
  const rings = new Map(loops.map((l) => [l, ring(l.segs)]));
  const within = (l: Loop, of: Loop) => pointInPolygon(rings.get(of)!, l.segs[0]!.a[0], l.segs[0]!.a[1]); // its first point; a circle's lowest
  for (const l of cuts) {
    if (!within(l, outer)) throw new Refusal(`"${s.name}" has two outlines side by side, through ${named(outer)[0]} and through ${named(l)[0]}; a plate is one outline, so draw them as two sketches.`);
  }
  for (const l of cuts) {
    for (const k of cuts) if (k !== l && within(l, k)) refuse(`the loop through ${named(l)[0]} sits inside the cut-out through ${named(k)[0]}, so it would fall out; a plate is one piece of steel.`);
  }

  // The box is the written outline's points, so its arc bulge counts; adding 0 keeps a -0 out of the numbers.
  const run = written(outer, true), box = ring(run), xs = box.map((p) => p[0]), ys = box.map((p) => p[1]);
  const x0 = least(xs), y0 = least(ys);
  const shift: [number, number] = [x0 + 0, y0 + 0];
  const mv = (p: P2): P2 => [p[0] - shift[0] + 0, p[1] - shift[1] + 0];
  const moved = (g: Seg): Seg => (g.kind === "line" ? { kind: "line", a: mv(g.a), b: mv(g.b) } : { kind: "arc", a: mv(g.a), b: mv(g.b), c: mv(g.c), ccw: g.ccw });
  const shaped = cuts.filter((l) => !l.circle);
  const outline: Outline = {
    id: `sketch ${s.name}`, source: "drawn in Ivaldi CAD as a sketch (WORKLIST D2)",
    w: most(xs) - x0, h: most(ys) - y0,
    outer: run.map(moved),
    holes: shaped.map((l) => written(l, false).map(moved)),
  };
  const holes = cuts.flatMap((l) => (l.circle ? [l.circle] : [])).sort((p, q) => Number(p.id.slice(1)) - Number(q.id.slice(1)))
    .map((o) => { const [x, y] = mv(o.c); return { id: o.id, x, y, d: o.d }; });
  checkOutline(outline);
  const cutouts = shaped.map((l, k) => ({ id: named(l)[0]!, across: narrowest(outline.holes[k]!) }));
  return { outline, holes, cutouts, shift };
}

// Final review, Important 1: how narrow a cut-out is, so a plate made from a sketch holds every cut-out to the 1/16 smallest
// cut as the form plate holds its slots, whatever way the cut-out turns.

/**
 * How square two stretches of a cut-out's edge must face each other across its air to measure across it: each within 10
 * degrees of the line between them, the laser's own measure for its thin-web check (shop dxf.ts, FACING: half its 20 degree
 * sharpest point).
 */
const FACING = Math.cos((10 * Math.PI) / 180);
/** An arc of a cut-out run counter-clockwise: centre, radius, start angle and sweep; round when it curves round the air (its centre on the air's side). */
interface Bend { c: P2; r: number; s: number; w: number; round: boolean }
const angleOf = (p: P2, c: P2) => Math.atan2(p[1] - c[1], p[0] - c[0]);
/** An arc of a clockwise cut-out (air on its right): one run clockwise curves round the air. */
function bendOf(g: Extract<Seg, { kind: "arc" }>): Bend {
  const from = g.ccw ? g.a : g.b;
  return { c: g.c, r: dist(g.a, g.c), s: angleOf(from, g.c), w: Math.abs(sweep(g)), round: !g.ccw };
}
/** Is the angle t on a bend's run, to 1e-9 along it past either end? */
function onBend(b: Bend, t: number): boolean {
  const rel = ((t - b.s) % TURN + TURN) % TURN, tol = SAME / b.r;
  return rel <= b.w + tol || rel >= TURN - tol;
}
const onCircle = (b: Bend, t: number): P2 => [b.c[0] + b.r * Math.cos(t), b.c[1] + b.r * Math.sin(t)];
/** How far along the line through a and b, as a share of ab, the point of it nearest p is. */
const share = (a: P2, b: P2, p: P2) => dot(sub(p, a), sub(b, a)) / dot(sub(b, a), sub(b, a));
/** The point of a line or an arc nearest p. */
function nearestOn(g: Seg, p: P2): P2 {
  if (g.kind === "line") return along(g.a, sub(g.b, g.a), Math.max(0, Math.min(1, share(g.a, g.b, p))));
  const b = bendOf(g);
  if (dist(p, b.c) > SAME && onBend(b, angleOf(p, b.c))) return onCircle(b, angleOf(p, b.c));
  return dist(p, g.a) <= dist(p, g.b) ? g.a : g.b;
}
/** The points of g square to o: a line's nearest an arc's centre; an arc's on the line from its centre to o's centre, or square to o's line. */
function squareOn(g: Seg, o: Seg): P2[] {
  if (g.kind === "line") return o.kind === "line" ? [] : [nearestOn(g, o.c)];
  const b = bendOf(g);
  const to = o.kind === "arc" ? o.c : along(o.a, sub(o.b, o.a), share(o.a, o.b, g.c));
  if (dist(to, b.c) <= SAME) return [];
  const t = angleOf(to, b.c);
  return [t, t + Math.PI].filter((x) => onBend(b, x)).map((x) => onCircle(b, x));
}
/** The least distance between two lines or arcs that do not meet, and where: at an end of one, or where both are square to the line between them. */
export function nearestPair(e: Seg, f: Seg): { d: number; p: P2; q: P2 } {
  let best = { d: Infinity, p: e.a, q: f.a };
  for (const p of [e.a, e.b, ...squareOn(e, f)]) { const q = nearestOn(f, p), d = dist(p, q); if (d < best.d) best = { d, p, q }; }
  for (const q of [f.a, f.b, ...squareOn(f, e)]) { const p = nearestOn(e, q), d = dist(p, q); if (d < best.d) best = { d, p, q }; }
  return best;
}
/** Which way the air is from a point of a clockwise cut-out's edge: to the right of the way it runs. */
function intoAir(g: Seg, p: P2): P2 {
  if (g.kind === "line") { const t = unit(sub(g.b, g.a)); return [t[1], -t[0]]; }
  const d = unit(sub(p, g.c));
  return g.ccw ? d : [-d[0], -d[1]];
}
/** The corners of the smallest convex polygon round the points (Andrew's monotone chain), counter-clockwise. */
function hullOf(ps: readonly P2[]): P2[] {
  const s = [...ps].sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  if (s.length < 3) return s;
  const half = (xs: readonly P2[]) => {
    const h: P2[] = [];
    for (const p of xs) {
      while (h.length >= 2 && cross(sub(h[h.length - 1]!, h[h.length - 2]!), sub(p, h[h.length - 1]!)) <= 0) h.pop();
      h.push(p);
    }
    h.pop();
    return h;
  };
  return [...half(s), ...half([...s].reverse())];
}
/**
 * How wide a cut-out is, the narrowest gap between two parallel lines that hold it, exactly, arcs included. It turns with the
 * cut-out, so a slot drawn at an angle measures as one drawn square (a box would not). The width W(t) in a direction t is the
 * reach of the cut-out that way and the opposite way; its least is where the point or arc reaching furthest changes (a side of
 * the corners' hull, a line from a corner touching an arc, a line touching two arcs, an arc's end) or straight through an
 * arc's centre to a corner or another arc's centre. Only an arc that curves round the air reaches out; one that bulges into
 * it lies inside the rest.
 */
function width(loop: readonly Seg[]): number {
  const corners = hullOf(loop.map((g) => g.a));
  const bends = loop.flatMap((g) => (g.kind === "arc" && !g.ccw ? [bendOf(g)] : []));
  const reach = (t: number) => {
    const u: P2 = [Math.cos(t), Math.sin(t)];
    let h = most(corners.map((p) => dot(p, u)));
    for (const b of bends) if (onBend(b, t)) h = Math.max(h, dot(b.c, u) + b.r);
    return h;
  };
  const ts: number[] = [];
  corners.forEach((p, i) => { const q = corners[(i + 1) % corners.length]!; if (dist(p, q) > SAME) ts.push(angleOf(q, p) + Math.PI / 2); });
  for (const b of bends) {
    ts.push(b.s, b.s + b.w);
    for (const p of corners) {
      const L = dist(p, b.c);
      if (L <= SAME) continue;
      ts.push(angleOf(p, b.c));
      if (L >= b.r) ts.push(angleOf(p, b.c) + Math.acos(b.r / L), angleOf(p, b.c) - Math.acos(b.r / L));
    }
    for (const o of bends) {
      const L = dist(b.c, o.c);
      if (o === b || L <= SAME) continue;
      ts.push(angleOf(o.c, b.c));
      if (Math.abs(o.r - b.r) <= L) ts.push(angleOf(b.c, o.c) + Math.acos((o.r - b.r) / L), angleOf(b.c, o.c) - Math.acos((o.r - b.r) / L));
    }
  }
  return least(ts.map((t) => reach(t) + reach(t + Math.PI)));
}
/**
 * How wide a cut-out (a clockwise loop, its air on the right, as the outline's holes are written) is at its narrowest, across
 * its air: the least of its width; the gap between two stretches of its edge not next to each other that face each other
 * across the air, measured as the laser's thin-web check measures the steel (shop dxf.ts), which finds a narrow leg of an L;
 * the gap between two next to each other where both are square to the line between them, which finds a thin crescent; and
 * across an arc that curves round the air through half a turn or more, or two arcs about one centre on opposite sides,
 * which finds a narrow round end. A sharp corner of the air is a corner, not a gap: it is not measured. Like the laser's,
 * the 10 degree facing reads a curve drawn as many short lines up to about 1.5 percent narrow; a true arc reads exactly.
 */
export function narrowest(loop: readonly Seg[]): number {
  let best = width(loop);
  const n = loop.length;
  const across = (e: Seg, f: Seg, p: P2, q: P2) => {
    const d = dist(p, q);
    if (d >= best || d <= SAME) return;
    const u = unit(sub(q, p));
    if (dot(intoAir(e, p), u) > FACING && -dot(intoAir(f, q), u) > FACING) best = d;
  };
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const e = loop[i]!, f = loop[j]!;
      if (j > i + 1 && !(i === 0 && j === n - 1)) { const m = nearestPair(e, f); across(e, f, m.p, m.q); continue; }
      // Next to each other they are nearest where they meet; they face each other only where both are square to the line
      // between them (a thin crescent's two arcs, through their centres).
      for (const p of squareOn(e, f)) across(e, f, p, nearestOn(f, p));
      for (const q of squareOn(f, e)) across(e, f, nearestOn(e, q), q);
    }
  }
  const bends = loop.flatMap((g) => (g.kind === "arc" ? [bendOf(g)] : [])).filter((b) => b.round);
  bends.forEach((b, i) => bends.slice(i).forEach((o) => {
    if (dist(b.c, o.c) > SAME) return;
    // Opposite points: b's run turned half a turn meets o's.
    const rel = ((o.s - b.s - Math.PI) % TURN + TURN) % TURN, tol = SAME / Math.min(b.r, o.r);
    if (rel <= b.w + tol || rel + o.w >= TURN - tol) best = Math.min(best, b.r + o.r);
  }));
  return best;
}
