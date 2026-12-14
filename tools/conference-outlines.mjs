// One-off: turns the conference table's laser outlines read from Fusion (out/conf/*.json, read
// 2026-12-09 from "Standard 10ft and 12ft Conference Table Archway" v2, "Standard 8ft Conference
// Table and Pool Table Archway" v2 and "Conference Table Base" v4) into the line and arc lists in
// packages/core/src/outlines-conference.ts. Kept so the numbers there can be traced and remade.
//   node tools/conference-outlines.mjs > packages/core/src/outlines-conference.ts
import fs from "node:fs";

const R = (x) => Math.round(x * 1e6) / 1e6;
const Rc = (x) => Math.round(x * 1e9) / 1e9;
const arch = JSON.parse(fs.readFileSync("out/conf/conf_outlines.json", "utf8"));
const base = JSON.parse(fs.readFileSync("out/conf/conf_base.json", "utf8"));
const body4 = base.find((b) => b.body === "Body4");

/** Circle through 3 points. */
function circ(a, b, c) {
  const D = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
  const s = (p) => p[0] ** 2 + p[1] ** 2;
  const x = (s(a) * (b[1] - c[1]) + s(b) * (c[1] - a[1]) + s(c) * (a[1] - b[1])) / D;
  const y = (s(a) * (c[0] - b[0]) + s(b) * (a[0] - c[0]) + s(c) * (b[0] - a[0])) / D;
  return [x, y];
}
/** The arc through a polyline's ends that strays least from its points (centre on the ends' bisector). */
function fitArc(pts) {
  const a = pts[0], c = pts[pts.length - 1];
  const m = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2], L = Math.hypot(c[0] - a[0], c[1] - a[1]);
  const n = [-(c[1] - a[1]) / L, (c[0] - a[0]) / L];
  let best = null;
  for (let t = -200; t <= 200; t += 0.0005) {
    const o = [m[0] + n[0] * t, m[1] + n[1] * t], r = Math.hypot(a[0] - o[0], a[1] - o[1]);
    let dev = 0;
    for (const q of pts) dev = Math.max(dev, Math.abs(Math.hypot(q[0] - o[0], q[1] - o[1]) - r));
    if (!best || dev < best.dev) best = { o, dev };
  }
  // Direction: the middle point is left of a->c when the arc runs clockwise about its centre.
  const mid = pts[Math.floor(pts.length / 2)];
  const cross = (c[0] - a[0]) * (mid[1] - a[1]) - (c[1] - a[1]) * (mid[0] - a[0]);
  return { seg: { kind: "arc", a, b: c, c: best.o, ccw: cross < 0 }, dev: best.dev };
}

let worst = 0;
/** One face loop to 2D segments in (u, v) = pick(point), circles split in two arcs, splines as two arcs. */
function loop2d(segs, pick, flipArcs) {
  const out = [];
  for (const s of segs) {
    if (s.k === "line") out.push({ kind: "line", a: pick(s.a), b: pick(s.b) });
    else if (s.k === "arc") out.push({ kind: "arc", a: pick(s.a), b: pick(s.b), c: pick(s.c), ccw: flipArcs(s.n) });
    else if (s.k === "circle") {
      const c = pick(s.c), r = s.r, ccw = flipArcs(s.n);
      const p0 = [c[0] + r, c[1]], p1 = [c[0] - r, c[1]];
      out.push({ kind: "arc", a: p0, b: p1, c, ccw }, { kind: "arc", a: p1, b: p0, c, ccw });
    } else {
      const pts = s.pts.map(pick), k = Math.floor(pts.length / 2);
      for (const part of [pts.slice(0, k + 1), pts.slice(k)]) { const f = fitArc(part); worst = Math.max(worst, f.dev); out.push(f.seg); }
    }
  }
  return out;
}
const area = (loop) => {
  // Polygon area from the ends and arc mid points, enough for the sign.
  let a = 0; const pts = [];
  for (const s of loop) { pts.push(s.a); if (s.kind === "arc") { const r = Math.hypot(s.a[0] - s.c[0], s.a[1] - s.c[1]); let t0 = Math.atan2(s.a[1] - s.c[1], s.a[0] - s.c[0]), t1 = Math.atan2(s.b[1] - s.c[1], s.b[0] - s.c[0]); let d = t1 - t0; if (s.ccw) { while (d <= 0) d += 2 * Math.PI; } else { while (d >= 0) d -= 2 * Math.PI; } pts.push([s.c[0] + r * Math.cos(t0 + d / 2), s.c[1] + r * Math.sin(t0 + d / 2)]); } }
  for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; }
  return a / 2;
};
const rev = (loop) => loop.slice().reverse().map((s) => (s.kind === "line" ? { kind: "line", a: s.b, b: s.a } : { kind: "arc", a: s.b, b: s.a, c: s.c, ccw: !s.ccw }));
/** The model's points are read to a millionth, so an arc's two ends can sit a millionth apart in radius: move its centre onto their bisector. */
function trueCentre(s) {
  const m = [(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2], u = [s.b[0] - s.a[0], s.b[1] - s.a[1]], L = Math.hypot(...u);
  if (L < 1e-9) return s.c;
  const n = [-u[1] / L, u[0] / L], t = (s.c[0] - m[0]) * n[0] + (s.c[1] - m[1]) * n[1];
  return [m[0] + n[0] * t, m[1] + n[1] * t];
}
const mv = (loop, d) => loop.map((s) => ({ ...s, a: [R(s.a[0] + d[0]), R(s.a[1] + d[1])], b: [R(s.b[0] + d[0]), R(s.b[1] + d[1])], ...(s.c ? { c: (() => { const c = trueCentre({ a: [R(s.a[0] + d[0]), R(s.a[1] + d[1])], b: [R(s.b[0] + d[0]), R(s.b[1] + d[1])], c: [s.c[0] + d[0], s.c[1] + d[1]] }); return [Rc(c[0]), Rc(c[1])]; })() } : {}) }));

/** A face to an outline: outer counter-clockwise, holes clockwise, moved so its box starts at 0, 0. */
function outline(face, pick, nAxis, mirrored = false) {
  // An arc about +n runs counter-clockwise seen from +n; picking (u, v) mirrored from the right-handed pair turns that round.
  const sgn = (n) => (n[nAxis] > 0) !== mirrored;
  let loops = face.loops.map((l) => ({ outer: l.outer, segs: loop2d(l.segs, pick, sgn) }));
  loops = loops.map((l) => ({ outer: l.outer, segs: (area(l.segs) > 0) === l.outer ? l.segs : rev(l.segs) }));
  const pts = loops.find((l) => l.outer).segs.flatMap((s) => [s.a, s.b]);
  let x0 = Math.min(...pts.map((p) => p[0])), y0 = Math.min(...pts.map((p) => p[1]));
  let x1 = Math.max(...pts.map((p) => p[0])), y1 = Math.max(...pts.map((p) => p[1]));
  // Arcs can bulge past their ends: widen the box by each arc's extreme points.
  for (const s of loops.find((l) => l.outer).segs) if (s.kind === "arc") {
    const r = Math.hypot(s.a[0] - s.c[0], s.a[1] - s.c[1]);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ang = Math.atan2(dy, dx), t0 = Math.atan2(s.a[1] - s.c[1], s.a[0] - s.c[0]); let d = Math.atan2(s.b[1] - s.c[1], s.b[0] - s.c[0]) - t0;
      if (s.ccw) { while (d <= 0) d += 2 * Math.PI; } else { while (d >= 0) d -= 2 * Math.PI; }
      let e = ang - t0; if (d > 0) { while (e < 0) e += 2 * Math.PI; if (e > d) continue; } else { while (e > 0) e -= 2 * Math.PI; if (e < d) continue; }
      const p = [s.c[0] + r * dx, s.c[1] + r * dy]; x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]);
    }
  }
  const d = [-x0, -y0];
  return { w: R(x1 - x0), h: R(y1 - y0), shift: d, outer: mv(loops.find((l) => l.outer).segs, d), holes: loops.filter((l) => !l.outer).map((l) => mv(l.segs, d)) };
}

const big = (b) => b.faces.reduce((m, f) => (f.area > m.area ? f : m));
const a10 = outline(big(arch.arch1012.bodies[0]), (p) => [p[0], p[1]], 2);
const a8 = outline(big(arch.arch8.bodies[0]), (p) => [p[0], p[1]], 2);
// The pedestal face at z = 4 (Conference Table Base, Body4): the hourglass and its window.
const pedFace = body4.faces.find((f) => f.type === "Plane" && Math.abs(f.o[2] - 4) < 1e-3 && f.area > 200);
const ped = outline(pedFace, (p) => [p[0], p[1]], 2);
// The bracket's base plate: the three faces at z = 4.188 together are the window, with eight 1-1/2 holes.
const tops = body4.faces.filter((f) => f.type === "Plane" && Math.abs(f.o[2] - 4.1875) < 2e-3);
const win = ped.holes[0];
const baseHoles = tops.flatMap((f) => f.loops.filter((l) => !l.outer)).map((l) => mv(loop2d(l.segs, (p) => [p[0], p[1]], (n) => n[2] > 0), ped.shift)).map((h) => (area(h) < 0 ? h : rev(h)));
// The bracket's arm plate (the face at x = 10.3): (u, v) = (z - 4.1875, y), y from the pedestal's foot.
const armFace = body4.faces.find((f) => f.type === "Plane" && Math.abs(f.o[0] - 10.3) < 2e-3 && f.area > 60);
const arm = outline(armFace, (p) => [p[2], p[1]], 0, true);
// The outer plate on the pedestal's outside face (z = -0.25).
const outFace = body4.faces.find((f) => f.type === "Plane" && Math.abs(f.o[2] + 0.25) < 2e-3 && f.area > 100);
const outer = outline(outFace, (p) => [p[0], p[1]], 2);

// The hex foot plate (Body5, 4.56 x 4.8 x 1/4), the pad under each foot.
const hexFace = big(base.find((b) => b.body === "Body5"));
const hex = outline(hexFace, (p) => [p[0], p[2]], 1, true);

const lit = (loop) => "[\n" + loop.map((s) => s.kind === "line" ? `    L(${s.a.map(R)}, ${s.b.map(R)}),` : `    A(${s.a.map(R)}, ${s.b.map(R)}, ${s.c.map(Rc)}, ${s.ccw}),`).join("\n") + "\n  ]";
const emit = (name, o, extra = "") => `/** ${name} */\nexport const ${extra}`;
void emit;
const pts = (o) => `{ w: ${o.w}, h: ${o.h}, outer: ${lit(o.outer)}, holes: [${o.holes.map(lit).join(", ")}] }`;
process.stdout.write(`// Generated by tools/conference-outlines.mjs from the shapes read out of Fusion on 2026-12-09. Do not edit
// by hand: remake it. Coordinates in inches, each part's box from 0, 0; outer loops counter-clockwise, holes
// clockwise. The window's two sides are splines in the model: each is two arcs here, within ${worst.toFixed(4)}".
// L(ax, ay, bx, by): a line. A(ax, ay, bx, by, cx, cy, ccw): an arc about c.
import type { Seg } from "./outlines.ts";

type Raw = { w: number; h: number; outer: readonly Seg[]; holes: readonly (readonly Seg[])[] };
const L = (ax: number, ay: number, bx: number, by: number): Seg => ({ kind: "line", a: [ax, ay], b: [bx, by] });
const A = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number, ccw: boolean): Seg => ({ kind: "arc", a: [ax, ay], b: [bx, by], c: [cx, cy], ccw });

/** "Standard 10ft and 12ft Conference Table Archway" v2: 1/4 plate, windows and bolt holes. */
export const ARCHWAY_10: Raw = ${pts(a10)};

/** "Standard 8ft Conference Table and Pool Table Archway" v2. */
export const ARCHWAY_8: Raw = ${pts(a8)};

/** "Conference Table Base" v4: the pedestal's front and back face, the hourglass with its window (u across, v up from the foot). */
export const PEDESTAL: Raw = ${pts(ped)};

/** The archway support bracket's base plate: the window's shape, with its eight 1-1/2 holes (from its own box). */
export const BRACKET_BASE: Raw = { w: ${outer.w}, h: ${outer.h}, outer: ${lit(mv(rev(win), outer.shift.map((x, i) => x - ped.shift[i])))}, holes: [${baseHoles.map((h) => lit(mv(h, outer.shift.map((x, i) => x - ped.shift[i])))).join(", ")}] };
/** Where the base plate's box sits in PEDESTAL u, v: the window's box (as the outer plate's). */
export const BRACKET_BASE_AT: readonly [number, number] = [${R(-outer.shift[0] + ped.shift[0])}, ${R(-outer.shift[1] + ped.shift[1])}];

/** The bracket's arm plate: u out from the base plate, v up, as the arm stands (from its own box). */
export const BRACKET_ARM: Raw = ${pts(arm)};
/** Where the arm's box sits: its v from the pedestal's foot (PEDESTAL v). */
export const BRACKET_ARM_V0 = ${R(-arm.shift[1] + ped.shift[1])};

/** The outer plate bolted on the pedestal's outside face (same u, v as PEDESTAL, from its own box). */
export const OUTER_PLATE: Raw = ${pts(outer)};
export const OUTER_PLATE_AT: readonly [number, number] = [${R(-outer.shift[0] + ped.shift[0])}, ${R(-outer.shift[1] + ped.shift[1])}];
`);
process.stdout.write(`
/** The hex foot plate under each pedestal foot (Conference Table Base, 4.56 x 4.8, 1/4). */
export const FOOT_HEX: Raw = ${pts(hex)};
`);
process.stderr.write(`spline fit worst ${worst}\nped ${ped.w} x ${ped.h} shift ${ped.shift}\narch10 ${a10.w} x ${a10.h} holes ${a10.holes.length}\narch8 ${a8.w} x ${a8.h} holes ${a8.holes.length}\narm ${arm.w} x ${arm.h}\nouter ${outer.w} x ${outer.h} holes ${outer.holes.length}\nbase holes ${baseHoles.length}\n`);
