// The flat pattern of a plate with flanges (WORKLIST F3): one outline, its bend lines and its flat size.
import type { DrawnNotch, DrawnSlot } from "./drawn.ts";
import type { Outline, P2, Seg } from "./outlines.ts";
import { outlineArea } from "./outlines.ts";
import { EDGES, edgeLength, edgePoint, type Edge, type SheetGeom } from "./sheet.ts";

/** A bend line on the flat, along the bend's neutral line, with how it folds. */
export interface BendLine { readonly edge: Edge; readonly a: P2; readonly b: P2; readonly angle: number; readonly way: "up" | "down" }
export interface FlatPattern { readonly outline: Outline; readonly bends: readonly BendLine[]; readonly w: number; readonly h: number; readonly area: number; readonly holeCount?: number }

const line = (a: P2, b: P2): Seg => ({ kind: "line", a, b });

/** Where one line runs straight back over the one before (relief slots that meet), the two are one line or none. */
function noDoubling(segs: Seg[]): void {
  for (let i = 0; i < segs.length && segs.length > 2;) {
    const g = segs[i]!, h = segs[(i + 1) % segs.length]!;
    if (g.kind === "line" && h.kind === "line") {
      const ux = g.b[0] - g.a[0], uy = g.b[1] - g.a[1], vx = h.b[0] - h.a[0], vy = h.b[1] - h.a[1];
      if (ux * vx + uy * vy < 0 && Math.abs(ux * vy - uy * vx) <= 1e-9 * Math.hypot(ux, uy) * Math.hypot(vx, vy)) { // CAD: 1e-9, float noise on parallel lines
        const one = Math.hypot(h.b[0] - g.a[0], h.b[1] - g.a[1]) > 1e-9 ? [line(g.a, h.b)] : []; // CAD: 1e-9 in, no length
        const last = i === segs.length - 1;
        if (last) { segs.pop(); segs.shift(); segs.push(...one); } else segs.splice(i, 2, ...one);
        // With nothing left between them, the lines either side now meet end to end within float noise.
        i = 0; continue;
      }
    }
    i++;
  }
}

/** x runs counter-clockwise along a lip's edge, y runs up its outside leg from the virtual sharp.
 * A round hole is a slot with both sizes equal to its diameter. Without an edge, x and y are plate coordinates. */
export interface SheetCutout extends DrawnSlot { edge?: Edge; hole?: boolean }
export interface CutSheet extends SheetGeom { cuts?: SheetCutout[]; notches?: DrawnNotch[] }

/** Clockwise lines and quarter circles, omitting zero-length sides on a round end. */
function cutLoop(x: number, y: number, w: number, h: number, r: number): Seg[] {
  const a = w / 2 - r, b = h / 2 - r;
  const run: Seg[] = [];
  const corners: P2[] = [[-1, 1], [1, 1], [1, -1], [-1, -1]];
  for (const [u, v] of corners) {
    const c: P2 = [x + u * a, y + v * b];
    const side: P2 = [c[0] + u * r, c[1]], end: P2 = [c[0], c[1] + v * r];
    const [p, q] = u === v ? [end, side] : [side, end];
    if (r > 0) run.push({ kind: "arc", a: p, b: q, c, ccw: false });
    const next: P2 = u === v ? [q[0], y - v * b] : [x - u * a, q[1]];
    if (q[0] !== next[0] || q[1] !== next[1]) run.push(line(q, next));
  }
  return run;
}

export function flatPattern(g: CutSheet, id = "flat"): FlatPattern {
  const { plate: p, row } = g;
  const rel = row.t; // bend relief width, as in sheet.ts
  const by = new Map(g.flanges.map((f) => [f.flange.edge, f]));
  const at = (e: Edge) => (s: number, n: number): P2 => edgePoint(p, e, s, n);
  const pts: (P2 | { arc: [P2, P2, P2, P2] })[] = []; // points in order; an arc entry runs from its first point to its second about its third, round the corner it cuts (fourth)
  EDGES.forEach((e, i) => {
    const P = at(e), L = edgeLength(p, e), f = by.get(e);
    const prev = EDGES[(i + 3) % 4]!; // CAD: modular edge index (four edges) and a one-millionth-inch join tolerance
    const cornerStart = g.corners.find((c) => c.after === prev), cornerEnd = g.corners.find((c) => c.after === e);
    // A relief slot one relief wide of a corner takes the corner with it: the outline never goes out to it and back.
    const taken = (by.get(prev)?.flange.to ?? 0) > 0 && edgeLength(p, prev) - by.get(prev)!.b - rel < 1e-9; // CAD: 1e-9 in, float noise on an exact relief width
    if (!f) {
      if (!taken) pts.push(P(0, 0));
      const along = (n: DrawnNotch) => e === "left" || e === "top" ? L - n.at : n.at;
      for (const n of (g.notches ?? []).filter(n => n.edge === e).sort((a, b) => along(a) - along(b))) {
        const start = along(n) - n.w / 2, end = start + n.w;
        pts.push(P(start, 0), P(start, -n.depth), P(end, -n.depth), P(end, 0));
      }
      return;
    }
    const depth = f.setback + rel; // a relief reaches one relief width past where the bend starts
    if (cornerStart) pts.push({ arc: [at(prev)(by.get(prev)!.b, 0), P(f.a, 0), P(cornerStart.cs, cornerStart.cn), P(0, 0)] }); // round the corner relief, arriving from the previous flange
    else if (f.a > rel + 1e-9) pts.push(...(taken ? [] : [P(0, 0)]), P(f.a - rel, 0), P(f.a - rel, -depth), P(f.a, -depth), P(f.a, 0)); // CAD: 1e-9 in, float noise on an exact relief width
    else if (f.a > 0) pts.push(P(0, -depth), P(f.a, -depth), P(f.a, 0));
    else if (!taken) pts.push(P(0, 0));
    pts.push(P(f.a, f.grow), P(f.b, f.grow));
    if (cornerEnd) return; // the next edge's arc starts from this flange's end
    if (f.b < L - rel - 1e-9) pts.push(P(f.b, 0), P(f.b, -depth), P(f.b + rel, -depth), P(f.b + rel, 0)); // CAD: 1e-9 in, float noise on an exact relief width
    else if (f.b < L) pts.push(P(f.b, 0), P(f.b, -depth), P(L, -depth));
    else pts.push(P(L, 0));
  });
  // Walk the points into segments, closing the loop.
  const flat: ({ p: P2 } | { arc: [P2, P2, P2, P2] })[] = pts.map((x) => ("arc" in x ? x : { p: x }));
  const segs: Seg[] = [];
  let cur: P2 | undefined; let first: P2 | undefined;
  const go = (to: P2) => { if (cur) { if (Math.hypot(cur[0] - to[0], cur[1] - to[1]) > 1e-12) segs.push(line(cur, to)); } else first = to; cur = to; }; // CAD: modular edge index (four edges) and a one-millionth-inch join tolerance
  for (const x of flat) {
    if ("p" in x) { go(x.p); continue; }
    const [a, b, c, corner] = x.arc;
    go(a);
    const ta = Math.atan2(a[1] - c[1], a[0] - c[0]), tb = Math.atan2(b[1] - c[1], b[0] - c[0]);
    // Take the way round that bulges into the plate, away from the corner the relief cuts.
    const r = Math.hypot(a[0] - c[0], a[1] - c[1]);
    const sw = (((tb - ta) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    const far = (ang: number) => Math.hypot(c[0] + r * Math.cos(ang) - corner[0], c[1] + r * Math.sin(ang) - corner[1]);
    segs.push({ kind: "arc", a, b, c, ccw: far(ta + sw / 2) > far(ta - (2 * Math.PI - sw) / 2) });
    cur = b;
  }
  if (cur && first) go(first);
  noDoubling(segs);
  // Move to the lower left of its box, the frame an outline lives in.
  const xs = segs.flatMap((s) => [s.a[0], s.b[0]]), ys = segs.flatMap((s) => [s.a[1], s.b[1]]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), x1 = Math.max(...xs), y1 = Math.max(...ys);
  const mv = (q: P2): P2 => [q[0] - x0, q[1] - y0];
  const outer = segs.map((s): Seg => (s.kind === "line" ? line(mv(s.a), mv(s.b)) : { ...s, a: mv(s.a), b: mv(s.b), c: mv(s.c) }));
  const holes = (g.cuts ?? []).map(({ edge, x, y, w, h, r }) => {
    const centre: P2 = edge ? edgePoint(p, edge, x, y - by.get(edge)!.deduction) : [x, y];
    const side = edge === "left" || edge === "right";
    return cutLoop(...mv(centre), side ? h : w, side ? w : h, r);
  });
  const outline: Outline = { id, source: "flat pattern", w: x1 - x0, h: y1 - y0, outer, holes };
  // A bend line ends where it meets a corner relief: the neutral line runs through the circle's centre, so one radius in.
  const bends = g.flanges.map((f): BendLine => {
    const e = f.flange.edge, cs = g.corners.find((c) => c.after === EDGES[(EDGES.indexOf(e) + 3) % 4]), ce = g.corners.find((c) => c.after === e); // CAD: geometry index and bound arithmetic, no shop numbers
    const a = cs ? cs.cs + cs.r : f.a, b = ce ? edgeLength(p, e) + ce.cn - ce.r : f.b;
    return { edge: e, a: mv(edgePoint(p, e, a, -f.d)), b: mv(edgePoint(p, e, b, -f.d)), angle: f.flange.angle, way: f.flange.way };
  });
  return { outline, bends, w: outline.w, h: outline.h, area: outlineArea(outline), ...(g.cuts ? { holeCount: g.cuts.filter(c => c.hole).length } : {}) };
}
