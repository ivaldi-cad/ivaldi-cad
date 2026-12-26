// Every part as solid geometry, straight from the part model (HANDOFF 5.2):
//   pieces: convex polyhedra in world inches (tube = 4 walls, angle = 2 legs,
//     end cuts as planes). Exact for steel and wood. A sheet is its whole
//     outline here, holes and corner radii left in, so a check that uses
//     pieces can only see a sheet as larger than it is, never smaller.
//     A bent sheet is folded: its flat, bends and legs (core sheet.ts), seen up
//     to 0.0001 in smaller outside a bend and 0.01 in beside a corner relief.
//   mesh: triangles for the screen; sheets with their holes, notches and radii.
import { sectionRects, stock } from "@gerarden-cad/core/stock";
import { cross, type Face as PartFace, type LinearPart, type Part, type Placement, type SheetPart, type Vec3 } from "@gerarden-cad/core/part";
import { foldedSteel } from "@gerarden-cad/core/sheet";
import { boxPoly, clipAll, dot, place, placer, plane, planesOf, sub, type Plane, type Poly } from "./convex.ts";
import { sheetLoops, triangulate, type P2 } from "./outline.ts";

export type Solid = Exclude<Part, { shape: "item" }>;
/** What a piece of a sheet has without its faces being made: corners, its own, each once; flats, the sheet's two flat faces, the same for all its pieces. */
export interface Piece { readonly poly: Poly; readonly planes: Plane[]; readonly corners?: Vec3[]; flats?: Plane[] }
export interface Mesh { id: string; positions: number[]; indices: number[] }

export const isSolid = (p: Part): p is Solid => p.shape !== "item";

/** A linear part's section width (local y) and height (local z). */
export function sectionOf(p: LinearPart): [number, number] {
  const s = stock(p.stock);
  if (s.kind === "tube" || s.kind === "channel") return [s.w, s.h];
  if (s.kind === "angle") return [s.a, s.b];
  if (s.kind === "strap") return [s.w, s.t];
  throw new Error(`${p.name}: linear part on ${s.kind} stock`);
}

/** Each notch of a linear part as the local box it takes out (the whole width, depth in from its face). */
export function notchBoxes(p: LinearPart): number[][] {
  const [w, h] = sectionOf(p);
  const e = 1e-6; // past the section, so a cut leaves no skin
  return p.features.flatMap((f) => {
    if (f.kind !== "notch") return [];
    const x: [number, number] = [f.at, f.at + f.length];
    if (f.face === "-z") return [[...x, -e, w + e, -e, f.depth]];
    if (f.face === "+z") return [[...x, -e, w + e, h - f.depth, h + e]];
    if (f.face === "-y") return [[...x, -e, f.depth, -e, h + e]];
    return [[...x, w - f.depth, w + e, -e, h + e]];
  });
}

/** Box a less box b, as up to six boxes. */
function less(a: number[], b: number[]): number[][] {
  if (b[0]! >= a[1]! || b[1]! <= a[0]! || b[2]! >= a[3]! || b[3]! <= a[2]! || b[4]! >= a[5]! || b[5]! <= a[4]!) return [a];
  const out: number[][] = [];
  const c = [...a];
  for (let ax = 0; ax < 3; ax++) {
    const lo = 2 * ax, hi = lo + 1;
    if (b[lo]! > c[lo]!) { const k = [...c]; k[hi] = b[lo]!; out.push(k); c[lo] = b[lo]!; }
    if (b[hi]! < c[hi]!) { const k = [...c]; k[lo] = b[hi]!; out.push(k); c[hi] = b[hi]!; }
  }
  return out; // what is left in c is the part b takes out
}

/** Local boxes [x0, x1, y0, y1, z0, z1] a part is made of, before end cuts. */
function localBoxes(p: Solid): number[][] {
  if (p.shape === "linear") {
    const cuts = notchBoxes(p);
    return cuts.reduce((bs, cut) => bs.flatMap((b) => less(b, cut)), sectionBoxes(p));
  }
  return otherBoxes(p);
}

function sectionBoxes(p: LinearPart): number[][] {
  return sectionRects(stock(p.stock)).map(([y0, y1, z0, z1]) => [0, p.length, y0, y1, z0, z1]);
}

function otherBoxes(p: Exclude<Solid, LinearPart>): number[][] {
  const s = stock(p.stock);
  if (p.shape === "sheet") return p.formed ? [[0, p.formed.outline.w, 0, p.formed.outline.h, 0, p.formed.depth]] : [[0, p.w, 0, p.h, 0, s.kind === "sheet" ? s.t : NaN]];
  if (s.kind !== "wood") throw new Error(`${p.name}: wood part on ${s.kind} stock`);
  if (p.shape === "board") return [[0, p.length, 0, s.w, 0, s.t]];
  return [[0, p.w, 0, p.h, 0, s.t]];
}

/**
 * End-cut planes in local coordinates. A 45 at one end shortens every fibre
 * by its distance from the long-point face, so the cut is the plane
 * x = depth(y, z) at the start and x = L - depth(y, z) at the far end.
 */
export function endPlanes(p: LinearPart): Plane[] {
  const s = stock(p.stock);
  const w = s.kind === "tube" || s.kind === "channel" ? s.w : s.kind === "angle" ? s.a : s.kind === "strap" ? s.w : 0;
  const h = s.kind === "tube" || s.kind === "channel" ? s.h : s.kind === "angle" ? s.b : s.kind === "strap" ? s.t : 0;
  // depth = ay*y + az*z + c
  const depth: Record<PartFace, [number, number, number]> = {
    "-y": [1, 0, 0], "+y": [-1, 0, w], "-z": [0, 1, 0], "+z": [0, -1, h],
  };
  const out: Plane[] = [];
  const [e0, e1] = p.ends;
  if (e0.angle === 45) { const [ay, az, c] = depth[e0.long]; out.push(plane([-1, ay, az], -c)); }
  if (e1.angle === 45) { const [ay, az, c] = depth[e1.long]; out.push(plane([1, ay, az], p.length - c)); }
  return out;
}

/**
 * A convex face swept along a vector square to it, as one piece placed in the world. The face may wind either way. A curved table is
 * 8,000 of these and most are only asked where they are, so the faces are made for one that is really cut (step 2.11).
 */
function prism(face: readonly Vec3[], along: Vec3, at: Placement, corners = [...face, ...face.map((p) => add(p, along))].map(placer(at))): Piece {
  let poly: Poly | undefined, planes: Plane[] | undefined;
  return {
    corners,
    get poly() { return poly ??= place(swept(face, along), at); },
    get planes() { return planes ??= planesOf(this.poly); },
  };
}
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
function swept(face: readonly Vec3[], along: Vec3): Poly {
  const length = Math.hypot(...along), u: Vec3 = [along[0] / length, along[1] / length, along[2] / length];
  // Counter-clockwise seen from the far end: its area then points the way it is swept.
  const base = face.reduce((sum, p, i) => sum + dot(cross(p, face[(i + 1) % face.length]!), u), 0) > 0 ? face : [...face].reverse();
  const far = base.map((p) => add(p, along));
  return { faces: [
    { n: [-u[0], -u[1], -u[2]], pts: [base[0]!, ...base.slice(1).reverse()] },
    { n: u, pts: far },
    ...base.map((a, i) => {
      const j = (i + 1) % base.length, n = cross(sub(base[j]!, a), u), l = Math.hypot(...n);
      return { n: [n[0] / l, n[1] / l, n[2] / l] as Vec3, pts: [a, base[j]!, far[j]!, far[i]!] };
    }),
  ] };
}

/** An outline less its holes, t thick, as triangular prisms: its exact shape, each piece convex. */
function triPrisms(outer: readonly P2[], holes: readonly (readonly P2[])[], t: number, at: Placement): Piece[] {
  const flat = [...outer, ...holes.flat()].map(([x, y]): Vec3 => [x, y, 0]), along: Vec3 = [0, 0, t], inPlace = placer(at);
  const near = flat.map(inPlace), far = flat.map((p) => inPlace(add(p, along))); // each point once, for all its triangles
  const tris = triangulate(outer, holes);
  const out: Piece[] = [];
  for (let i = 0; i < tris.length; i += 3) {
    const [ia, ib, ic] = [tris[i]!, tris[i + 1]!, tris[i + 2]!], [a, b, c] = [flat[ia]!, flat[ib]!, flat[ic]!];
    // Skip slivers: three points in a line hold no steel.
    if (Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) < 1e-12) continue;
    out.push(prism([a, b, c], along, at, [near[ia]!, near[ib]!, near[ic]!, far[ia]!, far[ib]!, far[ic]!]));
  }
  const flats = out[0]?.planes.slice(0, 2); // CAD: the first two faces of swept()
  if (flats) for (const p of out) p.flats = flats;
  return out;
}

export function pieces(p: Solid): Piece[] {
  if (p.shape === "sheet" && p.sheetMetal) {
    const { geom } = p.sheetMetal, steel = foldedSteel(geom);
    return [...triPrisms(steel.flat, [], geom.row.t, p.place), ...steel.prisms.map((x) => prism(x.face, x.along, p.place))];
  }
  // A shaped sheet: an outline, or a strip formed to one.
  if (p.shape === "sheet" && (p.outline || p.formed)) {
    const s = stock(p.stock);
    const { outer, holes } = sheetLoops(p.formed ? { ...p, outline: p.formed.outline } : p);
    return triPrisms(outer, holes, p.formed ? p.formed.depth : s.kind === "sheet" ? s.t : NaN, p.place);
  }
  const cuts = p.shape === "linear" ? endPlanes(p) : [];
  return localBoxes(p)
    .map((b) => clipAll(boxPoly(b), cuts))
    .filter((q) => q.faces.length > 0)
    .map((q) => { const poly = place(q, p.place); return { poly, planes: planesOf(poly) }; });
}

function sheetMesh(p: SheetPart, t: number): { positions: number[]; indices: number[] } {
  const { outer, holes } = sheetLoops(p);
  const flat = [...outer, ...holes.flat()];
  const n = flat.length;
  const positions: number[] = [];
  for (const z of [0, t]) for (const [x, y] of flat) positions.push(x, y, z);
  const indices: number[] = [];
  const tris = triangulate(outer, holes);
  for (let i = 0; i < tris.length; i += 3) {
    const a = tris[i]!, b = tris[i + 1]!, c = tris[i + 2]!;
    indices.push(n + a, n + b, n + c); // top, +z
    indices.push(a, c, b); // bottom, -z
  }
  let base = 0;
  for (const loop of [outer, ...holes]) {
    for (let i = 0; i < loop.length; i++) {
      const a = base + i, b = base + (i + 1) % loop.length;
      indices.push(a, b, n + b, a, n + b, n + a);
    }
    base += loop.length;
  }
  return { positions, indices };
}

/** Triangles in world inches, wound counter-clockwise seen from outside. */
export function mesh(p: Solid): Mesh {
  if (p.shape === "sheet") {
    const s = stock(p.stock);
    if (s.kind !== "sheet") throw new Error(`${p.name}: sheet part on ${s.kind} stock`);
    const local = p.formed ? sheetMesh({ ...p, outline: p.formed.outline }, p.formed.depth) : sheetMesh(p, s.t);
    const positions: number[] = [];
    for (let i = 0; i < local.positions.length; i += 3) {
      const w = placePoint(p, local.positions[i]!, local.positions[i + 1]!, local.positions[i + 2]!);
      positions.push(w[0], w[1], w[2]);
    }
    return { id: p.id, positions, indices: local.indices };
  }
  const positions: number[] = [];
  const indices: number[] = [];
  for (const { poly } of pieces(p)) {
    for (const f of poly.faces) {
      const base = positions.length / 3;
      for (const q of f.pts) positions.push(q[0], q[1], q[2]);
      for (let i = 1; i + 1 < f.pts.length; i++) indices.push(base, base + i, base + i + 1);
    }
  }
  return { id: p.id, positions, indices };
}

function placePoint(p: Solid, x: number, y: number, z: number): [number, number, number] {
  const { o, x: X, y: Y } = p.place;
  const Z = [X[1] * Y[2] - X[2] * Y[1], X[2] * Y[0] - X[0] * Y[2], X[0] * Y[1] - X[1] * Y[0]];
  return [0, 1, 2].map((i) => o[i]! + x * X[i]! + y * Y[i]! + z * Z[i]!) as [number, number, number];
}

/** Enclosed volume of a closed, outward-wound mesh. */
export function meshVolume(m: Pick<Mesh, "positions" | "indices">): number {
  const P = m.positions;
  let v = 0;
  for (let i = 0; i < m.indices.length; i += 3) {
    const a = 3 * m.indices[i]!, b = 3 * m.indices[i + 1]!, c = 3 * m.indices[i + 2]!;
    v += P[a]! * (P[b + 1]! * P[c + 2]! - P[b + 2]! * P[c + 1]!)
      - P[a + 1]! * (P[b]! * P[c + 2]! - P[b + 2]! * P[c]!)
      + P[a + 2]! * (P[b]! * P[c + 1]! - P[b + 1]! * P[c]!);
  }
  return v / 6;
}

export function meshBox(m: Pick<Mesh, "positions">): [number, number, number, number, number, number] {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < m.positions.length; i++) {
    const k = i % 3, v = m.positions[i]!;
    if (v < lo[k]!) lo[k] = v;
    if (v > hi[k]!) hi[k] = v;
  }
  return [lo[0]!, hi[0]!, lo[1]!, hi[1]!, lo[2]!, hi[2]!];
}
