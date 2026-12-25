// Convex polyhedra with flat faces: the exact shape of every steel and wood
// piece (a tube is four wall slabs, an angle two, each cut by its end planes).
// Clipping one by the planes of another gives their exact overlap, which is
// what the interference check measures (HANDOFF 4.3).
import { cross, type Placement, type Vec3 } from "@gerarden-cad/core/part";

/** Half-space n.p <= d, n unit length, pointing out of the solid. */
export interface Plane { n: Vec3; d: number }
export interface Face { n: Vec3; pts: Vec3[] }
/** Faces wound counter-clockwise seen from outside. */
export interface Poly { faces: Face[] }

const EPS = 1e-9;
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2])];
const unit = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
const same = (a: Vec3, b: Vec3) => Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9 && Math.abs(a[2] - b[2]) < 1e-9;

export function plane(n: Vec3, d: number): Plane {
  const l = Math.hypot(n[0], n[1], n[2]);
  return { n: [n[0] / l, n[1] / l, n[2] / l], d: d / l };
}

/** Axis box [x0, x1, y0, y1, z0, z1]. */
export function boxPoly(b: readonly number[]): Poly {
  const [x0, x1, y0, y1, z0, z1] = b as [number, number, number, number, number, number];
  const P = (x: number, y: number, z: number): Vec3 => [x, y, z];
  return {
    faces: [
      { n: [-1, 0, 0], pts: [P(x0, y0, z0), P(x0, y0, z1), P(x0, y1, z1), P(x0, y1, z0)] },
      { n: [1, 0, 0], pts: [P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), P(x1, y0, z1)] },
      { n: [0, -1, 0], pts: [P(x0, y0, z0), P(x1, y0, z0), P(x1, y0, z1), P(x0, y0, z1)] },
      { n: [0, 1, 0], pts: [P(x0, y1, z0), P(x0, y1, z1), P(x1, y1, z1), P(x1, y1, z0)] },
      { n: [0, 0, -1], pts: [P(x0, y0, z0), P(x0, y1, z0), P(x1, y1, z0), P(x1, y0, z0)] },
      { n: [0, 0, 1], pts: [P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)] },
    ],
  };
}

function dedupe(pts: Vec3[]): Vec3[] {
  const out: Vec3[] = [];
  for (const p of pts) if (!out.some((q) => same(p, q))) out.push(p);
  return out;
}

/** Points on a plane, ordered counter-clockwise seen from the side n points to. */
function around(pts: Vec3[], n: Vec3): Vec3[] {
  const c = pts.reduce<Vec3>((s, p) => [s[0] + p[0] / pts.length, s[1] + p[1] / pts.length, s[2] + p[2] / pts.length], [0, 0, 0]);
  const u = unit(Math.abs(n[0]) < 0.9 ? cross(n, [1, 0, 0]) : cross(n, [0, 1, 0]));
  const w = cross(n, u);
  return pts.map((p) => ({ p, a: Math.atan2(dot(sub(p, c), w), dot(sub(p, c), u)) })).sort((x, y) => x.a - y.a).map((x) => x.p);
}

/** The part of a polyhedron inside a half-space. */
export function clip(poly: Poly, pl: Plane): Poly {
  let over = false, under = false;
  for (const f of poly.faces) for (const p of f.pts) { const by = dot(pl.n, p) - pl.d; if (by > EPS) over = true; else if (by < -EPS) under = true; }
  if (!over) return poly;
  if (!under) return { faces: [] };
  const faces: Face[] = [];
  const cut: Vec3[] = [];
  for (const f of poly.faces) {
    const out: Vec3[] = [];
    for (let i = 0, a = f.pts[0]!, da = dot(pl.n, a) - pl.d, b, db; i < f.pts.length; i++, a = b, da = db) {
      b = f.pts[(i + 1) % f.pts.length]!; db = dot(pl.n, b) - pl.d;
      if (da <= EPS) out.push(a);
      if (Math.abs(da) <= EPS) cut.push(a);
      if ((da < -EPS && db > EPS) || (da > EPS && db < -EPS)) {
        const q = lerp(a, b, da / (da - db));
        out.push(q); cut.push(q);
      }
    }
    const pts = dedupe(out);
    if (pts.length >= 3) faces.push({ n: f.n, pts });
  }
  const cap = dedupe(cut);
  if (cap.length >= 3) faces.push({ n: pl.n, pts: around(cap, pl.n) });
  return { faces };
}

/** The part of a polyhedron inside all of the planes, each moved out by so much. all: its corners, from a caller that asks many times. */
export function clipAll(poly: Poly, planes: readonly Plane[], out = 0, all?: readonly Vec3[]): Poly {
  if (!planes.length) return poly; // a square end is no cut
  all ??= vertices(poly);
  // What is left only gets smaller, so a plane every corner is outside of leaves nothing and one they are all inside of cuts
  // nothing, whatever the others cut. Most pairs of a curved table's thousands of prisms end here (step 2.11).
  const cuts: Plane[] = [];
  for (const { n, d } of planes) {
    let least = Infinity, most = -Infinity;
    for (const q of all) { const by = n[0] * q[0] + n[1] * q[1] + n[2] * q[2] - (d + out); if (by < least) least = by; if (by > most) most = by; }
    if (least >= 0) return { faces: [] };
    if (most > 0) cuts.push({ n, d: d + out });
  }
  let p = poly;
  for (const pl of cuts) { p = clip(p, pl); if (p.faces.length === 0) break; }
  return p;
}

/** The planes bounding a convex polyhedron, one per face. */
export function planesOf(poly: Poly): Plane[] {
  return poly.faces.map((f) => ({ n: f.n, d: dot(f.n, f.pts[0]!) }));
}

export function volume(poly: Poly): number {
  let v = 0;
  for (const f of poly.faces) {
    const a = f.pts[0]!;
    for (let i = 1; i + 1 < f.pts.length; i++) v += dot(a, cross(f.pts[i]!, f.pts[i + 1]!));
  }
  return v / 6;
}

export function vertices(poly: Poly): Vec3[] {
  return dedupe(poly.faces.flatMap((f) => f.pts));
}

/** Extent of a polyhedron along a unit direction. */
export const width = (poly: Poly, u: Vec3): number => extent(vertices(poly), u);
/** width() for corners already in hand. */
export function extent(corners: readonly Vec3[], u: Vec3): number {
  const d = corners.map((p) => dot(u, p));
  return d.length ? Math.max(...d) - Math.min(...d) : 0;
}

/** Where a part's own point lies in the world: toWorld written out, in its order and so to the same last bit, as a curved table asks it 50,000 times (step 2.11). */
export function placer({ o, x, y }: Placement): (q: Vec3) => Vec3 {
  const z = cross(x, y);
  return (q) => [o[0] + q[0] * x[0] + q[1] * y[0] + q[2] * z[0], o[1] + q[0] * x[1] + q[1] * y[1] + q[2] * z[1], o[2] + q[0] * x[2] + q[1] * y[2] + q[2] * z[2]];
}
/** A local polyhedron placed in the world (rotation and move only). */
export function place(poly: Poly, p: Placement): Poly {
  const { x, y } = p, z = cross(x, y), at = placer(p);
  const rot = (n: Vec3): Vec3 => [n[0] * x[0] + n[1] * y[0] + n[2] * z[0], n[0] * x[1] + n[1] * y[1] + n[2] * z[1], n[0] * x[2] + n[1] * y[2] + n[2] * z[2]];
  return { faces: poly.faces.map((f) => ({ n: rot(f.n), pts: f.pts.map(at) })) };
}
