// WORKLIST D1: the flat face of a part that a triangle of its mesh lies on, for sketching on it (core sketchOnFace). The
// 3D view meets one triangle; the face is every triangle of the part's mesh in that plane, facing the same way and joined
// to it corner to corner (a tube's side is three walls' faces, each wall its own piece), less where another piece of the
// same part lies against it (an angle's flat leg runs under its upright leg: that strip of the leg's top is inside the
// steel, not face). Exact, from the mesh's own numbers, so a face's corner is the part's own size. That keeps the corner on
// the open face; it does not keep a plate bigger than the face out of the rest of the part (a 4 x 4 plate on a channel's
// 1-3/4 inside runs into the far flange): runsInto says when it does, and the plate is never resized to fit (D1 review R5).
// D1 review (13 Dec 2026): where the plate goes on it is checked against the part itself (plateOnFace): a face whose own
// box's corner is off it (a diagonal brace's top) has the plate's corner where it was clicked, so the plate touches.
import { drawnParts, type DrawnPlate } from "@gerarden-cad/core/drawn";
import { sketchOnFace, type OnFace, type PickedFace } from "@gerarden-cad/core/sketch-face";
import { type Box, type Vec3 } from "@gerarden-cad/core/part";
import { meet } from "./interference.ts";
import type { Mesh, Solid } from "./shape.ts";

/** A flat face: its unit normal (out of the part: the mesh is wound counter-clockwise seen from outside) and its box. */
export interface FlatFace { normal: Vec3; box: Box }

type V3 = [number, number, number];
type P = [number, number];
/** A point is on the face's plane within a millionth of an inch. */
const ON = 1e-6;
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;

/** The part of a flat polygon where f is 0 or more (one side of a line). */
function keep(poly: P[], f: (p: P) => number): P[] {
  const out: P[] = [];
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length]!, fp = f(p), fq = f(q);
    if (fp >= 0) out.push(p);
    if ((fp >= 0) !== (fq >= 0)) { const s = fp / (fp - fq); out.push([p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s]); }
  });
  return out;
}
const area = (poly: P[]) => Math.abs(poly.reduce((s, p, i) => { const q = poly[(i + 1) % poly.length]!; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
const perimeter = (poly: P[]) => poly.reduce((s, p, i) => { const q = poly[(i + 1) % poly.length]!; return s + Math.hypot(q[0] - p[0], q[1] - p[1]); }, 0);
/** A piece worth keeping: not a sliver left by rounding (on average a millionth of an inch wide or less). */
const real = (poly: P[]) => poly.length >= 3 && area(poly) > ON * perimeter(poly);

/** A convex polygon less a triangle: the pieces of it outside each of the triangle's edges in turn. */
function less(poly: P[], tri: P[]): P[][] {
  const turn = (tri[1]![0] - tri[0]![0]) * (tri[2]![1] - tri[0]![1]) - (tri[1]![1] - tri[0]![1]) * (tri[2]![0] - tri[0]![0]);
  const t = turn >= 0 ? tri : [tri[0]!, tri[2]!, tri[1]!];
  const out: P[][] = [];
  let rest = poly;
  for (let i = 0; i < 3 && rest.length >= 3; i++) {
    const a = t[i]!, b = t[(i + 1) % 3]!;
    const left = (p: P) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
    const outside = keep(rest, (p) => -left(p));
    if (real(outside)) out.push(outside);
    rest = keep(rest, left);
  }
  return out;
}

/** The flat face triangle t of mesh m lies on: its outward normal and its box. */
export function flatFace(m: Pick<Mesh, "positions" | "indices">, t: number): FlatFace {
  const Pos = m.positions, I = m.indices, count = I.length / 3;
  if (!Number.isInteger(t) || t < 0 || t >= count) throw new Error(`flatFace: the mesh has no triangle ${t}`);
  const pt = (v: number): V3 => [Pos[3 * v]!, Pos[3 * v + 1]!, Pos[3 * v + 2]!];
  const corners = (i: number): V3[] => [pt(I[3 * i]!), pt(I[3 * i + 1]!), pt(I[3 * i + 2]!)];
  const turn = (c: V3[]) => cross(sub(c[1]!, c[0]!), sub(c[2]!, c[0]!));
  const seed = corners(t), ns = turn(seed), len = Math.hypot(...ns);
  if (!(len > 1e-14)) throw new Error(`flatFace: triangle ${t} has no area`);
  const n: V3 = [ns[0] / len, ns[1] / len, ns[2] / len], d = dot(n, seed[0]!);
  // The triangles in its plane, by which way they face.
  const same: number[] = [], against: number[] = [];
  for (let i = 0; i < count; i++) {
    const c = corners(i);
    if (c.some((p) => Math.abs(dot(n, p) - d) > ON)) continue;
    const ni = turn(c);
    if (!(Math.hypot(...ni) > 1e-14)) continue;
    (dot(ni, n) > 0 ? same : against).push(i);
  }
  // Joined corner to corner (the same place to a hundred-thousandth of an inch), from t outward.
  const key = (p: V3) => p.map((x) => Math.round(x * 1e5)).join(",");
  const at = new Map<string, number[]>();
  for (const i of same) for (const p of corners(i)) { const k = key(p), list = at.get(k); if (list) list.push(i); else at.set(k, [i]); }
  const face = new Set([t]), todo = [t];
  while (todo.length) for (const p of corners(todo.pop()!)) for (const j of at.get(key(p)) ?? []) if (!face.has(j)) { face.add(j); todo.push(j); }
  // Flat on the plane square to the normal's largest part: across it (u, v), and back to the plane along it.
  const k = [0, 1, 2].reduce((b, i) => (Math.abs(n[i]!) > Math.abs(n[b]!) ? i : b), 0), [u, v] = [0, 1, 2].filter((i) => i !== k) as [number, number];
  const flat = (p: V3): P => [p[u]!, p[v]!];
  const lift = (q: P): V3 => { const r: V3 = [0, 0, 0]; r[u] = q[0]; r[v] = q[1]; r[k] = (d - n[u]! * q[0] - n[v]! * q[1]) / n[k]!; return r; };
  const tris = [...face].map((i) => corners(i).map(flat));
  const all = tris.flat(), lo = [Math.min(...all.map((p) => p[0])), Math.min(...all.map((p) => p[1])), Math.max(...all.map((p) => p[0])), Math.max(...all.map((p) => p[1]))] as const;
  // Less what lies against it, facing the other way: another piece of the part, so inside the steel.
  const overlaps = (c: P[]) => Math.max(...c.map((p) => p[0])) > lo[0] + ON && Math.min(...c.map((p) => p[0])) < lo[2] - ON
    && Math.max(...c.map((p) => p[1])) > lo[1] + ON && Math.min(...c.map((p) => p[1])) < lo[3] - ON;
  const cover = against.map((i) => corners(i).map(flat)).filter(overlaps);
  let pieces = tris.filter(real);
  for (const c of cover) pieces = pieces.flatMap((p) => less(p, c));
  // A face wholly against another piece cannot be met from outside; should it be, it is the triangles as they are.
  const pts = (pieces.length ? pieces : tris).flat().map(lift);
  const box = ([0, 1, 2] as const).flatMap((i) => [Math.min(...pts.map((p) => p[i])), Math.max(...pts.map((p) => p[i]))]) as unknown as Box;
  return { normal: n, box };
}

/** The plate as the design builds it, put where a face says: its plane, corner and thickness. */
export function plateAt(plate: DrawnPlate, o: Pick<OnFace, "plane" | "at" | "toward">): Solid {
  const { toward: _, ...rest } = plate;
  return drawnParts([{ ...rest, plane: o.plane, at: o.at, ...(o.toward ? { toward: true } : {}) }], 1)[0]! as Solid;
}

/**
 * Where a plate drawn on a picked face goes (core sketchOnFace): on the face's lower-left corner when the plate put there
 * touches the part, as "nothing floats" counts a touch; else its corner where the face was clicked, which is on the face
 * (D1 review R2: a diagonal brace's top, a round end or a face drawn corner by corner does not reach the corner of its own
 * box, and a plate put there floated beside the part). Without the part, or for a plate that cannot be made yet (its
 * editor says why), the face's corner. Throws core's Refusal for a face not square to the room.
 */
export function plateOnFace(face: PickedFace, plate: DrawnPlate, part?: Solid, name?: string): OnFace {
  const o = sketchOnFace(face, name);
  if (!part || o.corner === "point") return o;
  let touch: boolean;
  try { touch = meet(plateAt(plate, o), part).touch; } catch { return o; }
  return touch ? o : sketchOnFace(face, name, "point");
}

/**
 * The plate as drawn runs into the part it was put on, over the overlap limits of check 4.3 (D1 review R5: a plate wider
 * than a channel's inside runs into its flange). False for a plate that cannot be made yet: its editor says why.
 */
export function runsInto(plate: DrawnPlate, part: Solid): boolean {
  try { return meet(drawnParts([plate], 1)[0]! as Solid, part).clash; } catch { return false; }
}

/** The room's own order of the six sides a flat face can look to: top, front, right, left, back, bottom. */
const SIDES: readonly [axis: number, way: number][] = [[2, 1], [1, -1], [0, 1], [0, -1], [1, 1], [2, -1]]; // CAD: an axis (x 0, y 1, z 2) and which way along it
/**
 * Every flat face of mesh m that is square to the room, once each, for picking one without a pointer (step S3). Ordered by
 * the side it looks to, and on one side the outermost first. A face is flatFace's: triangles of one plane joined corner to
 * corner. A leaning one (a mitre, a hole's wall) takes no sketch, so it is not listed.
 * shortcut: a tessellated hole whose wall has a facet exactly square would list that sliver, drop it by its width when seen.
 */
export function flatFaces(m: Pick<Mesh, "positions" | "indices">): FlatFace[] {
  const Pos = m.positions, I = m.indices, pt = (v: number): V3 => [Pos[3 * v]!, Pos[3 * v + 1]!, Pos[3 * v + 2]!]; // CAD: a mesh keeps three numbers to a point
  const planes = new Map<string, { t: number; corners: string[]; side: number; at: number }[]>();
  for (let t = 0; t < I.length / 3; t++) { // CAD: three corners to a triangle
    const c = [0, 1, 2].map((i) => pt(I[3 * t + i]!)), n = cross(sub(c[1]!, c[0]!), sub(c[2]!, c[0]!)), len = Math.hypot(...n); // CAD: three corners to a triangle
    if (!(len > 1e-14)) continue; // CAD: a triangle with no area
    const side = SIDES.findIndex(([axis, way]) => way * n[axis]! / len > 1 - 1e-9); // CAD: square to the room within rounding
    if (side < 0) continue;
    const [axis, way] = SIDES[side]!, at = way * c[0]![axis]!; // CAD: how far out the first corner stands
    const plane = `${side} ${Math.round(at * 1e5)}`, list = planes.get(plane) ?? []; // CAD: one plane to a hundred-thousandth of an inch
    list.push({ t, corners: c.map((p) => p.map((x) => Math.round(x * 1e5)).join(",")), side, at }); // CAD: one place to a hundred-thousandth of an inch
    planes.set(plane, list);
  }
  const found: (FlatFace & { side: number; at: number })[] = [];
  for (const list of planes.values()) {
    // The pieces of one plane that hang together, corner to corner: one face each, whatever order the triangles come in.
    let rest = list;
    while (rest.length) {
      const first = rest[0]!, met = new Set(first.corners); // CAD: the first of those left
      for (let grew = true; grew; ) {
        grew = false;
        rest = rest.filter((r) => { if (!r.corners.some((k) => met.has(k))) return true; for (const k of r.corners) met.add(k); grew = true; return false; });
      }
      found.push({ ...flatFace(m, first.t), side: first.side, at: first.at });
    }
  }
  return found.sort((a, b) => a.side - b.side || b.at - a.at).map(({ normal, box }) => ({ normal, box }));
}
