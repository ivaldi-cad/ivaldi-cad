// Step 2.9, engine part 1 (docs/superpowers/specs/2026-12-24-sketch-in-3d-design.md): what a place in a sketch is caught on. One
// function, for the mouse, a finger and a command. The first kind found wins: a point of the sketch, a corner or circle centre of the
// model, a middle, a line or edge, level or plumb from the place before, the nearest sixteenth. Inside a kind the nearest
// wins, then the lowest id, the sketch's own before the model's (the model's in the order given).
import type { P2 } from "@gerarden-cad/core/outlines";
import type { Vec3 } from "@gerarden-cad/core/part";
import { planeFrame } from "@gerarden-cad/core/drawn-common";
import type { DrawnSketch } from "@gerarden-cad/core/sketch";
import { onSketch, type Caught } from "@gerarden-cad/core/sketch-draw";

/** An edge of the model, world inches: straight, or round about an axis, running a to b anticlockwise seen from where the axis points (a whole circle: a and b the same). */
export interface ModelEdge { a: Vec3; b: Vec3; round?: { centre: Vec3; axis: Vec3 } }
/** An edge in the sketch's own inches; a round one runs anticlockwise from a to b. on: the sketch item it is, if it is one. */
interface FlatEdge { a: P2; b: P2; centre?: P2; whole?: boolean; middle?: P2; on?: string }
/** What of the model can be caught in a sketch: gathered once, when the sketch opens. */
export interface SnapTargets { corners: Caught[]; edges: FlatEdge[] }
/** Who is pointing. pixel: how many inches of the sketch one screen pixel covers there. */
export type Pointer = { by: "mouse" | "finger"; pixel: number } | { by: "command" };

const REACH = { mouse: 12, finger: 22 }; // CAD: screen pixels a pointer reaches (the 2.9 plan)
const EXACT = 1e-6; // CAD: the same place, and on the plane, to a millionth of an inch
const TURN = 2 * Math.PI;
const LEVEL = Math.tan(3 * Math.PI / 180); // CAD: within 3 degrees of level or plumb (the 2.9 plan)
const PER_INCH = 16; // CAD: a drawn place lands on a sixteenth of an inch
const sixteenth = (x: number) => Math.round(x * PER_INCH) / PER_INCH + 0;
const apart = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** How far round from a to p, anticlockwise about c, 0 up to a whole turn. */
const round = (c: P2, a: P2, p: P2) => ((Math.atan2(p[1] - c[1], p[0] - c[0]) - Math.atan2(a[1] - c[1], a[0] - c[0])) % TURN + TURN) % TURN;

function middleOf(e: FlatEdge): P2 | undefined {
  if (e.whole) return undefined;
  if (!e.centre) return [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2];
  const { a, centre: c } = e, t = round(c, a, e.b) / 2, x = a[0] - c[0], y = a[1] - c[1];
  return [c[0] + x * Math.cos(t) - y * Math.sin(t), c[1] + x * Math.sin(t) + y * Math.cos(t)];
}

/** The place on an edge nearest p. */
function nearestOn(e: FlatEdge, p: P2): P2 {
  const { a, b, centre: c } = e;
  if (!c) {
    const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    return [a[0] + dx * t, a[1] + dy * t];
  }
  const d = apart(p, c), k = apart(a, c) / d;
  if (d > 0 && (e.whole || round(c, a, p) <= round(c, a, b))) return [c[0] + (p[0] - c[0]) * k, c[1] + (p[1] - c[1]) * k];
  return apart(p, a) <= apart(p, b) ? a : b;
}

/** The corners, circle centres and edges of the model that lie on the sketch's plane, each corner once. */
export function snapTargets(s: Pick<DrawnSketch, "plane" | "at">, edges: readonly ModelEdge[]): SnapTargets {
  const out: SnapTargets = { corners: [], edges: [] }, seen = new Set<string>();
  const corner = (at: P2, kind: "corner" | "centre") => {
    const key = at.map((x) => Math.round(x / EXACT)).join();
    if (!seen.has(key)) { seen.add(key); out.corners.push({ at, kind }); }
  };
  const { x, y } = planeFrame(s.plane, s.at, 0);
  const normal = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
  for (const e of edges) {
    const a = onSketch(s, e.a), b = onSketch(s, e.b), flat = (p: { off: number }) => Math.abs(p.off) <= EXACT;
    const whole = e.round !== undefined && Math.hypot(e.a[0] - e.b[0], e.a[1] - e.b[1], e.a[2] - e.b[2]) <= EXACT;
    if (!whole) for (const p of [a, b]) if (flat(p)) corner(p.at, "corner");
    if (!flat(a) || !flat(b)) continue;
    if (!e.round) { const f: FlatEdge = { a: a.at, b: b.at }; out.edges.push({ ...f, middle: middleOf(f) }); continue; }
    const { axis, centre } = e.round, c = onSketch(s, centre), along = (v: readonly number[]) => axis[0] * v[0]! + axis[1] * v[1]! + axis[2] * v[2]!, up = along(normal);
    // The furthest the circle gets from the plane: its centre's own distance, and its radius times how much its axis leans.
    if (Math.abs(c.off) + apart(a.at, c.at) * Math.hypot(along(x), along(y)) / Math.hypot(...axis) > EXACT) continue;
    corner(c.at, "centre");
    const f: FlatEdge = { a: up > 0 ? a.at : b.at, b: up > 0 ? b.at : a.at, centre: c.at, whole };
    out.edges.push({ ...f, middle: middleOf(f) });
  }
  return out;
}

const byId = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });

/** The sketch's own lines, arcs and circles, lowest id first. Only a line's middle can be locked to, so only a line has one. */
function sketchEdges(s: DrawnSketch): FlatEdge[] {
  return Object.keys(s.items).sort(byId).map((on): FlatEdge => {
    const it = s.items[on]!, at = (id: string): P2 => s.points[id]!;
    if ("line" in it) { const f: FlatEdge = { a: at(it.line[0]), b: at(it.line[1]), on }; return { ...f, middle: middleOf(f) }; }
    if ("arc" in it) return { centre: at(it.arc[0]), a: at(it.arc[1]), b: at(it.arc[2]), on };
    const c = at(it.circle), a: P2 = [c[0] + it.d / 2, c[1]];
    return { centre: c, a, b: a, whole: true, on };
  });
}

/** Level or plumb from one place to another: within 3 degrees for a pointer, exactly for a command. */
function wayFrom(from: P2, p: P2, exact: boolean): "level" | "plumb" | undefined {
  const dx = Math.abs(p[0] - from[0]), dy = Math.abs(p[1] - from[1]);
  if (Math.max(dx, dy) <= EXACT) return undefined;
  if (dy <= (exact ? EXACT : dx * LEVEL)) return "level";
  return dx <= (exact ? EXACT : dy * LEVEL) ? "plumb" : undefined;
}

/**
 * What a place in a sketch is caught on. from: the place before it, for a shape that can be level or plumb from there (a
 * line, a slot). A command's place moves only onto what it is already on; it is never rounded.
 * shortcut: the reach is a circle on the sketch, so on a plane seen at a slant it is fewer pixels one way; measure on the screen if that is felt.
 */
export function catchPlace(s: DrawnSketch, model: SnapTargets, p: P2, who: Pointer, from?: P2): Caught {
  const exact = who.by === "command", reach = who.by === "command" ? EXACT : REACH[who.by] * who.pixel;
  const nearest = (list: Iterable<Caught>): Caught | undefined => {
    let best: Caught | undefined, far = reach;
    for (const c of list) { const d = apart(c.at, p); if (best ? d < far - 1e-9 : d <= reach) { best = c; far = d; } } // CAD: as near, but for rounding
    return best;
  };
  const kept = (c: Caught): Caught => { const way = from && wayFrom(from, c.at, exact); return way ? { ...c, way } : c; };
  const edges = [...sketchEdges(s), ...model.edges];
  const named = (kind: Caught["kind"], at: P2, on?: string): Caught => (on ? { at, kind, on } : { at, kind });
  const found = nearest(Object.keys(s.points).sort(byId).map((id) => named("point", s.points[id]!, id)))
    ?? nearest(model.corners)
    ?? nearest(edges.flatMap((e) => (e.middle ? [named("middle", e.middle, e.on)] : [])))
    ?? nearest(edges.map((e) => named("edge", nearestOn(e, p), e.on)));
  if (found) return kept(found);
  const to = exact ? (x: number) => x : sixteenth, way = from && wayFrom(from, p, exact);
  if (from && way) return { at: way === "level" ? [to(p[0]), from[1]] : [from[0], to(p[1])], kind: way, way };
  return kept({ at: [to(p[0]), to(p[1])], kind: exact ? "free" : "grid" });
}
