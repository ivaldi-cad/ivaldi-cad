// Sheet outlines for the screen: the corner radii, round holes and half-round
// notches as fine polygons (the exact arcs belong to the drawings and DXFs),
// and a triangulation of an outline with holes for the mesh.
import { segPoints } from "@gerarden-cad/core/outlines";
import { type SheetPart } from "@gerarden-cad/core/part";

export type P2 = readonly [number, number];

/** Segments in a full circle. A 64-gon holds 99.84% of a circle's area. */
export const ARC_SEGMENTS = 64;

const arc = (cx: number, cy: number, r: number, a0: number, a1: number): P2[] => {
  const n = Math.max(1, Math.ceil(Math.abs(a1 - a0) / (2 * Math.PI) * ARC_SEGMENTS));
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = a0 + (a1 - a0) * i / n;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as const;
  });
};

/** Outer loop (counter-clockwise) and hole loops (clockwise), local x, y. */
export function sheetLoops(s: Pick<SheetPart, "w" | "h" | "r" | "holes" | "notches" | "outline" | "slots">): { outer: P2[]; holes: P2[][] } {
  if (s.outline) {
    // A shop standard outline (core outlines.ts): its own lines and arcs, arcs as fine polygons.
    const loop = (segs: readonly Parameters<typeof segPoints>[0][]) => segs.flatMap((g) => segPoints(g, ARC_SEGMENTS));
    // A drawn plate's shaped outline (END-RESULT B9) keeps its round holes and slots as holes and slots.
    const round = s.holes.map((o) => arc(o.x, o.y, o.d / 2, 0, -2 * Math.PI).slice(0, -1));
    return { outer: loop(s.outline.outer), holes: [...s.outline.holes.map(loop), ...round, ...(s.slots ?? []).map(slotLoop)] };
  }
  const { w, h, r } = s;
  // Edges in travel order: start, end, direction t, inward normal m.
  const edges: { a: P2; b: P2; t: P2; m: P2; on: (x: number, y: number) => boolean }[] = [
    { a: [r, 0], b: [w - r, 0], t: [1, 0], m: [0, 1], on: (_x, y) => Math.abs(y) < 1e-9 },
    { a: [w, r], b: [w, h - r], t: [0, 1], m: [-1, 0], on: (x) => Math.abs(x - w) < 1e-9 },
    { a: [w - r, h], b: [r, h], t: [-1, 0], m: [0, -1], on: (_x, y) => Math.abs(y - h) < 1e-9 },
    { a: [0, h - r], b: [0, r], t: [0, -1], m: [1, 0], on: (x) => Math.abs(x) < 1e-9 },
  ];
  const corners: [number, number, number][] = [[w - r, r, -Math.PI / 2], [w - r, h - r, 0], [r, h - r, Math.PI / 2], [r, r, Math.PI]];
  const outer: P2[] = [];
  const push = (p: P2) => { const q = outer[outer.length - 1]; if (!q || Math.hypot(q[0] - p[0], q[1] - p[1]) > 1e-9) outer.push(p); };
  const used = new Set<number>();
  edges.forEach((e, i) => {
    push(e.a);
    const along = (x: number, y: number) => (x - e.a[0]) * e.t[0] + (y - e.a[1]) * e.t[1];
    const ns = s.notches.map((n, k) => ({ n, k })).filter(({ n }) => e.on(n.x, n.y)).sort((p, q) => along(p.n.x, p.n.y) - along(q.n.x, q.n.y));
    for (const { n, k } of ns) {
      used.add(k);
      for (let j = 0; j <= ARC_SEGMENTS / 2; j++) {
        const f = Math.PI * j / (ARC_SEGMENTS / 2);
        push([n.x - n.r * Math.cos(f) * e.t[0] + n.r * Math.sin(f) * e.m[0], n.y - n.r * Math.cos(f) * e.t[1] + n.r * Math.sin(f) * e.m[1]]);
      }
    }
    push(e.b);
    const [cx, cy, a0] = corners[i]!;
    if (r > 0) for (const p of arc(cx, cy, r, a0, a0 + Math.PI / 2)) push(p);
  });
  if (used.size !== s.notches.length) throw new Error("a notch is not centred on an edge of its sheet");
  const f = outer[0]!, l = outer[outer.length - 1]!;
  if (Math.hypot(f[0] - l[0], f[1] - l[1]) < 1e-9) outer.pop();
  const holes = s.holes.map((o) => arc(o.x, o.y, o.d / 2, 0, -2 * Math.PI).slice(0, -1));
  return { outer, holes: [...holes, ...(s.slots ?? []).map(slotLoop)] };
}

/** A rounded slot (a backer's cable slot, Client A 15) as a hole loop: clockwise, its corner arcs as fine polygons. */
function slotLoop(o: { x: number; y: number; w: number; h: number; r: number }): P2[] {
  const a = o.w / 2 - o.r, b = o.h / 2 - o.r;
  const ccw: P2[] = [];
  const push = (p: P2) => { const q = ccw[ccw.length - 1]; if (!q || Math.hypot(q[0] - p[0], q[1] - p[1]) > 1e-9) ccw.push(p); };
  // Counter-clockwise from the bottom edge, each corner's arc after the edge that runs into it; then reversed.
  const corners: [number, number, number][] = [[a, -b, -Math.PI / 2], [a, b, 0], [-a, b, Math.PI / 2], [-a, -b, Math.PI]];
  for (const [cx, cy, a0] of corners) {
    if (o.r > 0) for (const p of arc(o.x + cx, o.y + cy, o.r, a0, a0 + Math.PI / 2)) push(p);
    else push([o.x + cx, o.y + cy]);
  }
  const f = ccw[0]!, l = ccw[ccw.length - 1]!;
  if (Math.hypot(f[0] - l[0], f[1] - l[1]) < 1e-9) ccw.pop();
  return ccw.reverse();
}

export function area(loop: readonly P2[]): number {
  let a = 0;
  for (let i = 0; i < loop.length; i++) {
    const p = loop[i]!, q = loop[(i + 1) % loop.length]!;
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}

const crs = (o: P2, a: P2, b: P2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

function inTri(p: P2, a: P2, b: P2, c: P2): boolean {
  return crs(a, b, p) > 1e-12 && crs(b, c, p) > 1e-12 && crs(c, a, p) > 1e-12;
}

/** True when p lies on the segment a-c, strictly between its ends. */
function onSeg(p: P2, a: P2, c: P2): boolean {
  return Math.abs(crs(a, c, p)) < 1e-12 && (p[0] - a[0]) * (p[0] - c[0]) + (p[1] - a[1]) * (p[1] - c[1]) < 0;
}

/**
 * Triangles (index triples into [...outer, ...holes.flat()]) covering a
 * counter-clockwise outer loop less its clockwise holes. Holes are joined to
 * the outer loop by bridges (Eberly), then ears are clipped.
 */
export function triangulate(outer: readonly P2[], holes: readonly (readonly P2[])[]): readonly number[] {
  // A curved table's outline takes 30 ms, and the same one comes back for each like part, each check and each picture (step 2.11).
  const key = JSON.stringify([outer, holes]);
  let tris = cutUp.get(key);
  if (!tris) {
    if (cutUp.size >= OUTLINES_KEPT) cutUp.clear();
    cutUp.set(key, tris = Object.freeze(ears(outer, holes))); // every asker gets the same one
  }
  return tris;
}
const OUTLINES_KEPT = 200; // CAD: a few designs' worth of outlines
const cutUp = new Map<string, readonly number[]>();

function ears(outer: readonly P2[], holes: readonly (readonly P2[])[]): number[] {
  const pts: P2[] = [...outer, ...holes.flat()];
  let ring = outer.map((_, i) => i);
  let base = outer.length;
  const hs = holes.map((h) => { const idx = h.map((_, i) => base + i); base += h.length; return idx; });
  hs.sort((a, b) => Math.max(...b.map((i) => pts[i]![0])) - Math.max(...a.map((i) => pts[i]![0])));
  for (const h of hs) {
    let mi = 0;
    for (let i = 1; i < h.length; i++) if (pts[h[i]!]![0] > pts[h[mi]!]![0]) mi = i;
    const M = pts[h[mi]!]!;
    // Nearest edge of the ring hit by a ray from M toward +x. Seen from inside, that edge runs upward
    // (the inside is on the left of every edge), which also picks the right copy of a bridge already
    // in the ring twice, once each way.
    let best = Infinity, bi = -1;
    for (let i = 0; i < ring.length; i++) {
      const a = pts[ring[i]!]!, b = pts[ring[(i + 1) % ring.length]!]!;
      if (!(a[1] <= M[1] && b[1] > M[1])) continue;
      const x = a[0] + (M[1] - a[1]) * (b[0] - a[0]) / (b[1] - a[1]);
      if (x >= M[0] && x < best) { best = x; bi = a[0] > b[0] ? i : (i + 1) % ring.length; }
    }
    if (bi < 0) throw new Error("a hole lies outside its sheet");
    const I: P2 = [best, M[1]];
    let P = bi;
    const Pp = pts[ring[P]!]!;
    let angle = Infinity;
    for (let i = 0; i < ring.length; i++) {
      const q = pts[ring[i]!]!;
      if (i === bi || (q[0] === Pp[0] && q[1] === Pp[1])) continue;
      const inside = crs(M, I, Pp) > 0 ? inTri(q, M, I, Pp) : inTri(q, M, Pp, I);
      if (!inside) continue;
      const a = Math.abs(Math.atan2(q[1] - M[1], q[0] - M[0]));
      if (a < angle) { angle = a; P = i; }
    }
    // A point in the ring more than once (the ends of earlier bridges): join at the copy whose corner M lies inside.
    const at = pts[ring[P]!]!;
    const copies = ring.map((_, k) => k).filter((k) => { const q = pts[ring[k]!]!; return q[0] === at[0] && q[1] === at[1]; });
    if (copies.length > 1) {
      const sees = (k: number) => {
        const a = pts[ring[(k + ring.length - 1) % ring.length]!]!, c = pts[ring[(k + 1) % ring.length]!]!;
        return crs(a, at, c) >= 0 ? crs(a, at, M) >= 0 && crs(at, c, M) >= 0 : crs(a, at, M) > 0 || crs(at, c, M) > 0;
      };
      P = copies.find(sees) ?? P;
    }
    const loop = [...h.slice(mi), ...h.slice(0, mi), h[mi]!];
    ring = [...ring.slice(0, P + 1), ...loop, ring[P]!, ...ring.slice(P + 1)];
  }
  const tris: number[] = [];
  let guard = ring.length * ring.length + 10;
  // The search starts again after each ear, so a corner keeps the point that last stood in its way: while that is still in the ring,
  // and the corner's two neighbours are the same, it is no ear. The same ears come out in the same order (step 2.11).
  const [prev, next, inWay, copies] = [-1, -1, 0, 0].map((v) => new Int32Array(pts.length).fill(v)) as [Int32Array, Int32Array, Int32Array, Int32Array];
  for (const i of ring) copies[i]!++;
  const byX = Int32Array.from(pts.keys()).sort((i, j) => pts[i]![0] - pts[j]![0]), [xs, ys] = [0, 1].map((k) => Float64Array.from(byX, (i) => pts[i]![k]!)) as [Float64Array, Float64Array];
  const drop = (i: number) => { copies[ring[i]!]!--; ring.splice(i, 1); };
  // The first point that keeps a corner from being an ear, or -1. On its own, so that it is made fast after a few corners and stays so.
  // Only the points beside the corner can be in its way: those within its box, found along X. A hair of room keeps one that is on the line in doubt.
  const blocker = (a: P2, b: P2, c: P2): number => {
    const hair = 1e-6; // CAD: a hair of arithmetic
    const x0 = Math.min(a[0], b[0], c[0]) - hair, x1 = Math.max(a[0], b[0], c[0]) + hair, y0 = Math.min(a[1], b[1], c[1]) - hair, y1 = Math.max(a[1], b[1], c[1]) + hair;
    let n = 0;
    for (let end = xs.length; n < end;) { const mid = (n + end) >> 1; if (xs[mid]! < x0) n = mid + 1; else end = mid; }
    for (; n < xs.length && xs[n]! <= x1; n++) {
      if (ys[n]! < y0 || ys[n]! > y1 || !copies[byX[n]!]) continue;
      const q = pts[byX[n]!]!;
      // A point on the new diagonal a-c blocks the ear too: cutting it would run the ring along a hole's
      // edge (slots one above another, whose corners share an x: Client B's vented fridge back).
      if (!inTri(q, a, b, c) && !onSeg(q, a, c)) continue;
      if ((q[0] === a[0] && q[1] === a[1]) || (q[0] === b[0] && q[1] === b[1]) || (q[0] === c[0] && q[1] === c[1])) continue;
      return byX[n]!;
    }
    return -1;
  };
  while (ring.length > 3 && guard-- > 0) {
    let cut = false;
    for (let i = 0; i < ring.length && !cut; i++) {
      const ia = ring[(i + ring.length - 1) % ring.length]!, ib = ring[i]!, ic = ring[(i + 1) % ring.length]!;
      if (prev[ib] === ia && next[ib] === ic && copies[inWay[ib]!]) continue;
      const a = pts[ia]!, b = pts[ib]!, c = pts[ic]!;
      const k = crs(a, b, c);
      if (Math.abs(k) < 1e-12) {
        // Straight through (or a doubled point): drop it. A point strictly between two others keeps a
        // flat triangle, so the edges either side of it still meet the triangles already cut there
        // (no T-junction: the mesh stays closed). A doubled point needs none.
        if ((a[0] - b[0]) * (c[0] - b[0]) + (a[1] - b[1]) * (c[1] - b[1]) <= 0) {
          const same = (p: P2, q: P2) => p[0] === q[0] && p[1] === q[1];
          if (!same(a, b) && !same(b, c)) tris.push(ia, ib, ic);
          drop(i); cut = true;
        }
        continue;
      }
      if (k < 0) { prev[ib] = ia; next[ib] = ic; inWay[ib] = ib; continue; } // an inward corner stands in its own way
      const j = blocker(a, b, c);
      if (j < 0) { tris.push(ia, ib, ic); drop(i); cut = true; } else { prev[ib] = ia; next[ib] = ic; inWay[ib] = j; }
    }
    if (!cut) throw new Error("outline could not be triangulated (it crosses itself)");
  }
  if (ring.length === 3) {
    const [ia, ib, ic] = ring as [number, number, number];
    if (crs(pts[ia]!, pts[ib]!, pts[ic]!) > 1e-12) tris.push(ia, ib, ic);
  }
  return tris;
}
