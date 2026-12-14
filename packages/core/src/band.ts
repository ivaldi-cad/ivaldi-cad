// A strip of plate following a run of lines and arcs: the conference pedestal's side wraps, cut
// flat as a strip and rolled or bent to the pedestal's outline (DECISIONS 2026-12-09, the shop's
// powder-coat part sheet: "1/8 side wraps"). Its section is a band t wide on one side of the run;
// where two pieces of the run meet at a corner, the band's inside edge turns where their offsets
// cross. The strip's flat length is the band's mid line: its area over t.
import { checkOutline, loopArea, outlineArea, segPoints, type Outline, type P2, type Seg } from "./outlines.ts";

type Arc = Extract<Seg, { kind: "arc" }>;
/** One piece of the offset run: a line, or a circle about c (direction as the arc it came from). */
type Off = { kind: "line"; p: P2; d: P2 } | { kind: "circle"; c: P2; r: number; ccw: boolean };

const sub = (a: P2, b: P2): P2 => [a[0] - b[0], a[1] - b[1]];
const len = (a: P2) => Math.hypot(a[0], a[1]);
const radius = (s: Arc) => len(sub(s.a, s.c));

/** The run's piece moved t to the given side (+1 left of travel, -1 right). */
function offset(s: Seg, t: number, side: 1 | -1): { off: Off; a: P2; b: P2 } {
  if (s.kind === "line") {
    const d = sub(s.b, s.a), l = len(d), n: P2 = [-d[1] / l * t * side, d[0] / l * t * side];
    return { off: { kind: "line", p: [s.a[0] + n[0], s.a[1] + n[1]], d }, a: [s.a[0] + n[0], s.a[1] + n[1]], b: [s.b[0] + n[0], s.b[1] + n[1]] };
  }
  // Left of a counter-clockwise arc is its centre.
  const r = radius(s), r2 = r - (s.ccw ? 1 : -1) * side * t;
  if (r2 <= 0) throw new Error(`a wrap ${t} thick cannot follow an arc of R${r} on that side`);
  const at = (p: P2): P2 => [s.c[0] + (p[0] - s.c[0]) * r2 / r, s.c[1] + (p[1] - s.c[1]) * r2 / r];
  return { off: { kind: "circle", c: s.c, r: r2, ccw: s.ccw }, a: at(s.a), b: at(s.b) };
}

/** Where two offset pieces cross, the crossing nearest `near`. */
function cross(f: Off, g: Off, near: P2): P2 {
  const pick = (ps: P2[]) => {
    if (!ps.length) throw new Error("the wrap's offsets do not meet at a corner");
    return ps.reduce((m, p) => (len(sub(p, near)) < len(sub(m, near)) ? p : m));
  };
  if (f.kind === "line" && g.kind === "line") {
    const det = f.d[0] * (-g.d[1]) - f.d[1] * (-g.d[0]);
    if (Math.abs(det) < 1e-12 * len(f.d) * len(g.d)) return near; // straight on: the two offsets meet end to end
    const q = sub(g.p, f.p), u = (q[0] * (-g.d[1]) - q[1] * (-g.d[0])) / det;
    return [f.p[0] + f.d[0] * u, f.p[1] + f.d[1] * u];
  }
  if (f.kind === "circle" && g.kind === "circle") {
    const d = len(sub(g.c, f.c));
    if (d < 1e-12) return near;
    const a = (f.r * f.r - g.r * g.r + d * d) / (2 * d), h2 = f.r * f.r - a * a;
    if (h2 < 0) return near; // tangent: they touch where they meet
    const h = Math.sqrt(h2), e: P2 = [(g.c[0] - f.c[0]) / d, (g.c[1] - f.c[1]) / d], m: P2 = [f.c[0] + e[0] * a, f.c[1] + e[1] * a];
    return pick([[m[0] - e[1] * h, m[1] + e[0] * h], [m[0] + e[1] * h, m[1] - e[0] * h]]);
  }
  const [l, c] = (f.kind === "line" ? [f, g] : [g, f]) as [Extract<Off, { kind: "line" }>, Extract<Off, { kind: "circle" }>];
  const dl = len(l.d), u: P2 = [l.d[0] / dl, l.d[1] / dl], q = sub(l.p, c.c);
  const b = q[0] * u[0] + q[1] * u[1], disc = b * b - (q[0] * q[0] + q[1] * q[1] - c.r * c.r);
  if (disc < 0) return near;
  const s = Math.sqrt(disc);
  return pick([-b - s, -b + s].map((k): P2 => [l.p[0] + u[0] * k, l.p[1] + u[1] * k]));
}

const back = (s: Seg): Seg => (s.kind === "line" ? { kind: "line", a: s.b, b: s.a } : { kind: "arc", a: s.b, b: s.a, c: s.c, ccw: !s.ccw });
const reverse = (loop: readonly Seg[]): Seg[] => loop.slice().reverse().map(back);
const moved = (s: Seg, d: P2): Seg => {
  const m = (p: P2): P2 => [p[0] + d[0], p[1] + d[1]];
  return s.kind === "line" ? { kind: "line", a: m(s.a), b: m(s.b) } : { kind: "arc", a: m(s.a), b: m(s.b), c: m(s.c), ccw: s.ccw };
};

export interface Band {
  /** The band in its own box from 0, 0 (an Outline, as a laser part's). */
  outline: Outline;
  /** Where that box starts in the run's coordinates. */
  at: P2;
  /** The strip's flat length: the band's mid line (its area over t). */
  length: number;
}

/**
 * The band t wide beside `run` (pieces end to start), to its left or right as it is travelled.
 * An open run is closed by square ends; a closed run (closed: true) gives a ring with the run as
 * one edge, the other edge its offset.
 */
export function band(id: string, run: readonly Seg[], t: number, side: "left" | "right", closed = false): Band {
  const sg: 1 | -1 = side === "left" ? 1 : -1;
  const offs = run.map((s) => offset(s, t, sg));
  const n = run.length;
  // The offset run's corners: where each piece meets the next.
  const starts: P2[] = offs.map((o) => o.a), ends: P2[] = offs.map((o) => o.b);
  for (let i = 0; i < n; i++) {
    const j = i + 1;
    if (j === n && !closed) break;
    const k = j % n;
    const p = cross(offs[i]!.off, offs[k]!.off, ends[i]!);
    ends[i] = p;
    starts[k] = p;
  }
  const inner: Seg[] = run.map((s, i) => (s.kind === "line"
    ? { kind: "line", a: starts[i]!, b: ends[i]! }
    : { kind: "arc", a: starts[i]!, b: ends[i]!, c: s.c, ccw: s.ccw }));
  let outer: Seg[], holes: Seg[][];
  if (closed) {
    const [big, small] = Math.abs(loopArea(inner)) > Math.abs(loopArea(run)) ? [inner, [...run]] : [[...run], inner];
    outer = loopArea(big) > 0 ? big : reverse(big);
    holes = [loopArea(small) < 0 ? small : reverse(small)];
  } else {
    const loop: Seg[] = [...run, { kind: "line", a: run[n - 1]!.b, b: ends[n - 1]! }, ...reverse(inner), { kind: "line", a: starts[0]!, b: run[0]!.a }];
    outer = loopArea(loop) > 0 ? loop : reverse(loop);
    holes = [];
  }
  const pts = outer.flatMap((s) => [...segPoints(s), s.b]);
  const x0 = Math.min(...pts.map((p) => p[0])), y0 = Math.min(...pts.map((p) => p[1]));
  const x1 = Math.max(...pts.map((p) => p[0])), y1 = Math.max(...pts.map((p) => p[1]));
  const d: P2 = [-x0, -y0];
  const outline: Outline = { id, source: "a strip following the outline (core band.ts)", w: x1 - x0, h: y1 - y0, outer: outer.map((s) => moved(s, d)), holes: holes.map((h) => h.map((s) => moved(s, d))) };
  checkOutline(outline);
  return { outline, at: [x0, y0], length: outlineArea(outline) / t };
}
