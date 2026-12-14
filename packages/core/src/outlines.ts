// Exact sheet outlines that are not a plain rectangle with round corners: the
// shop's own standard laser parts, copied from the shop's files as lines and
// true arcs (HANDOFF 4.1: a 2D outline with true arcs). A sheet part that
// carries one is drawn, weighed, meshed and written to DXF from these
// segments, so the screen, the weight, the exact solid and the laser file
// all come from one outline.
//
// Local frame: x in [0, w], y in [0, h]; the outer loop runs counter-clockwise,
// each hole clockwise.

export type P2 = readonly [number, number];
/** A line, or an arc from a to b about c, travelled counter-clockwise when ccw. */
export type Seg = { kind: "line"; a: P2; b: P2 } | { kind: "arc"; a: P2; b: P2; c: P2; ccw: boolean };

export interface Outline {
  id: string;
  /** Where the geometry was read from. */
  source: string;
  w: number;
  h: number;
  /** The size the shop's own file name gives it ("3.72 x 1"); the laser file is named with this, not the model decimals. */
  fileSize?: string;
  outer: readonly Seg[];
  holes: readonly (readonly Seg[])[];
}

const polar = (c: P2, r: number, deg: number): P2 => [c[0] + r * Math.cos(deg * Math.PI / 180), c[1] + r * Math.sin(deg * Math.PI / 180)];
const dist = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const shift = (p: P2, d: P2): P2 => [p[0] + d[0], p[1] + d[1]];

/** Signed sweep of an arc in radians (positive counter-clockwise). */
export function sweep(s: Extract<Seg, { kind: "arc" }>): number {
  const a0 = Math.atan2(s.a[1] - s.c[1], s.a[0] - s.c[0]);
  const a1 = Math.atan2(s.b[1] - s.c[1], s.b[0] - s.c[0]);
  let d = a1 - a0;
  if (s.ccw) { while (d <= 0) d += 2 * Math.PI; } else { while (d >= 0) d -= 2 * Math.PI; }
  return d;
}

/** Signed area of a closed loop of segments (Green's theorem, exact for arcs). */
export function loopArea(loop: readonly Seg[]): number {
  let a = 0;
  for (const s of loop) {
    if (s.kind === "line") { a += (s.a[0] * s.b[1] - s.b[0] * s.a[1]) / 2; continue; }
    const r = dist(s.a, s.c);
    const t0 = Math.atan2(s.a[1] - s.c[1], s.a[0] - s.c[0]);
    const t1 = t0 + sweep(s);
    a += (r * (s.c[0] * (Math.sin(t1) - Math.sin(t0)) - s.c[1] * (Math.cos(t1) - Math.cos(t0))) + r * r * (t1 - t0)) / 2;
  }
  return a;
}

/** Steel area of an outline: the outer loop less its holes. */
export function outlineArea(o: Outline): number {
  return loopArea(o.outer) - o.holes.reduce((n, h) => n + Math.abs(loopArea(h)), 0);
}

/**
 * Points along a segment, its start included and its end left out. An arc is
 * broken at every quarter (0, 90, 180, 270 degrees) it passes, so its widest
 * points are always on the polygon and the polygon fills the outline's box.
 */
export function segPoints(s: Seg, perCircle = 64): P2[] {
  if (s.kind === "line") return [s.a];
  const r = dist(s.a, s.c);
  const t0 = Math.atan2(s.a[1] - s.c[1], s.a[0] - s.c[0]);
  const sw = sweep(s);
  const q = Math.PI / 2;
  const stops = [t0];
  const dir = Math.sign(sw);
  for (let k = dir > 0 ? Math.floor(t0 / q) + 1 : Math.ceil(t0 / q) - 1; dir * (k * q - (t0 + sw)) < -1e-12; k += dir) if (Math.abs(k * q - t0) > 1e-12) stops.push(k * q);
  stops.push(t0 + sw);
  const out: P2[] = [];
  for (let j = 0; j + 1 < stops.length; j++) {
    const a = stops[j]!, d = stops[j + 1]! - a;
    const n = Math.max(1, Math.ceil(Math.abs(d) / (2 * Math.PI) * perCircle - 1e-9));
    for (let i = 0; i < n; i++) out.push([s.c[0] + r * Math.cos(a + d * i / n), s.c[1] + r * Math.sin(a + d * i / n)]);
  }
  return out;
}

/** Is the point inside the polygon (even-odd)? Moved from drawn.ts (WORKLIST D2) so a sketch's loops are tested the same way. */
export function pointInPolygon(poly: readonly P2[], x: number, y: number): boolean {
  let n = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!, [xj, yj] = poly[j]!;
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) n = !n;
  }
  return n;
}

/** Checks every loop closes end to start, within a millionth. */
export function checkOutline(o: Outline): void {
  for (const loop of [o.outer, ...o.holes]) {
    loop.forEach((s, i) => {
      const next = loop[(i + 1) % loop.length]!;
      if (dist(s.b, next.a) > 1e-6) throw new Error(`${o.id}: segment ${i + 1} does not meet segment ${(i + 2) % loop.length || loop.length}`);
      if (s.kind === "arc" && Math.abs(dist(s.a, s.c) - dist(s.b, s.c)) > 1e-6) throw new Error(`${o.id}: arc ${i + 1} ends at two radii`);
    });
  }
}

/**
 * The shop's top gusset, "table gussets Rotated slot.DXF" (R17), 11 ga. Read
 * from the copy Kyle was sent in three laser packs: a 45 degree trapezoid 4 x 1 at the sharp
 * corners, R0.10 on the long-edge corners, R0.50 on the short-edge corners, a
 * shallow scallop in the middle of the long edge, and one 1/4 x 5/8 slot
 * running across the 1" width. Coordinates below are the file's own (centred
 * on the origin, long edge at y = +0.5), moved to the local frame at the end.
 * The long edge is the one welded to the rail.
 */
function gusset(): Outline {
  const r2 = Math.SQRT2;
  // Long-edge corners: fillet R0.10 between y = 0.5 and the 45 end x - y = 1.5.
  const cL: P2 = [1.9 - 0.1 * r2, 0.4];
  // Short-edge corners: fillet R0.50 between y = -0.5 and the same 45 end.
  const cS: P2 = [1.5 - 0.5 * r2, 0];
  // Scallop: two R0.50 arcs tangent to the long edge, joined by an R0.5818838 arc (the file's numbers).
  const cA: P2 = [0.4569093828, 0], cM: P2 = [0, 0.98066632];
  const rM = 0.5818838271040024;
  const k = 0.5 / (0.5 + rM);
  const t: P2 = [cA[0] + (cM[0] - cA[0]) * k, cA[1] + (cM[1] - cA[1]) * k]; // where the R0.50 meets the scallop arc
  const m = (p: P2): P2 => [-p[0], p[1]];
  const outer: Seg[] = [
    { kind: "arc", a: polar(cL, 0.1, -45), b: [cL[0], 0.5], c: cL, ccw: true },
    { kind: "line", a: [cL[0], 0.5], b: [cA[0], 0.5] },
    { kind: "arc", a: [cA[0], 0.5], b: t, c: cA, ccw: true },
    { kind: "arc", a: t, b: m(t), c: cM, ccw: false },
    { kind: "arc", a: m(t), b: m([cA[0], 0.5]), c: m(cA), ccw: true },
    { kind: "line", a: m([cA[0], 0.5]), b: m([cL[0], 0.5]) },
    { kind: "arc", a: m([cL[0], 0.5]), b: m(polar(cL, 0.1, -45)), c: m(cL), ccw: true },
    { kind: "line", a: m(polar(cL, 0.1, -45)), b: m(polar(cS, 0.5, -45)) },
    { kind: "arc", a: m(polar(cS, 0.5, -45)), b: m([cS[0], -0.5]), c: m(cS), ccw: true },
    { kind: "line", a: m([cS[0], -0.5]), b: [cS[0], -0.5] },
    { kind: "arc", a: [cS[0], -0.5], b: polar(cS, 0.5, -45), c: cS, ccw: true },
    { kind: "line", a: polar(cS, 0.5, -45), b: polar(cL, 0.1, -45) },
  ];
  // Slot 1/4 wide, 5/8 long overall, across the width (the file's centres).
  const top: P2 = [0, 0.1154445215], bot: P2 = [0, -0.2595554785], r = 0.125;
  const slot: Seg[] = [
    { kind: "line", a: [r, top[1]], b: [r, bot[1]] },
    { kind: "arc", a: [r, bot[1]], b: [-r, bot[1]], c: bot, ccw: false },
    { kind: "line", a: [-r, bot[1]], b: [-r, top[1]] },
    { kind: "arc", a: [-r, top[1]], b: [r, top[1]], c: top, ccw: false },
  ];
  const x1 = cL[0] + 0.1; // the round on the long-edge corner is the widest point
  const d: P2 = [x1, 0.5];
  const mv = (s: Seg): Seg => s.kind === "line" ? { kind: "line", a: shift(s.a, d), b: shift(s.b, d) }
    : { kind: "arc", a: shift(s.a, d), b: shift(s.b, d), c: shift(s.c, d), ccw: s.ccw };
  const o: Outline = {
    id: "top gusset",
    source: "shop file table gussets Rotated slot.DXF (R17), as sent in _laser/Client C v7, Client Y r2, Client D v3 r5",
    // Named as the shop names its file, "Top gusset rotated slot 3.72 x 1" (DECISIONS 2026-12-08: the standard gusset file in packs).
    w: 2 * x1, h: 1, fileSize: "3.72 x 1", outer: outer.map(mv), holes: [slot.map(mv)],
  };
  checkOutline(o);
  return o;
}

export const OUTLINES = { gusset: gusset() } as const;
