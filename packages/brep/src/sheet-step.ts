// D9: the STEP files a forming shop gets with the flat DXF: the flat pattern as a plate, and the folded part, in inches.
// The folded part is the plate (pulled back by each bend's setback) plus each flange cut as its true cross-section: the bend arc
// at the row's inside radius, then the straight leg, extruded along the edge.
// For a pierced or notched sheet use the same relieved plate and stopped runs as the solid checks.
// Keep the existing STEP refusal for a plain partial flange until its export is supported.
// shortcut: beside a corner relief the bend keeps the leg's run all the way round, where the flat's circle stops it short, so
// inside that notch the shape is over the part, never under it: the safe side, at worst a clash that is not there. On 3/16
// plate it is up to 0.05 in over with bends to 90 degrees, and up to 0.6 in with one past that (135 beside a shallow one). Cut
// the relief into the bend when a part has to sit in that notch.
import { CompoundSketch, getOC, makeCompound, Plane, draw, type Compound, type Sketch, type Drawing, type Shape3D } from "replicad";
import { EDGES, Refusal, edgeLength, edgePoint, foldedSteel, type FlatPattern, type SheetGeom, type CutSheet } from "@gerarden-cad/core";
import { loop, rect, roundRect } from "./draw2d.ts";
import { stepOfBodies } from "./solid.ts";
import { measureVolume } from "./volume.ts";

const HAIR = 1e-6; // CAD: in, the modeller loses a strip under 0.0000005 in wide and keeps every wider one (step 2.9j)
const LOST = 1e-4; // CAD: cubic in, far under the smallest lip, far over what measuring a volume strays by
const rad = (d: number) => (d * Math.PI) / 180; // CAD: degrees to radians

/** All the interior loops in one face. Recutting a growing solid for each hole is quadratic. */
function piercedPlate(outline: Drawing, cuts: Drawing[], t: number): Shape3D {
  const base = outline.sketchOnPlane("XY") as Sketch;
  if (!cuts.length) return base.extrude(t);
  const sketch = new CompoundSketch([base, ...cuts.map(c => c.sketchOnPlane("XY") as Sketch)]);
  try { return sketch.extrude(t); } finally { sketch.delete(); }
}

/** The flat pattern as a solid plate t thick, base at Z 0. */
export function flatSolid(f: FlatPattern, t: number): Shape3D {
  return piercedPlate(loop(f.outline.outer), f.outline.holes.map(loop), t);
}

/** One flange's cross-section in (n outward from the virtual sharp, z up): the bend arc, then the leg. bend: the arc alone, that far round. */
function crossSection(g: SheetGeom, i: number, bend?: number): Drawing {
  const f = g.flanges[i]!, t = g.row.t, R = g.row.inside_r, A = bend ?? rad(f.flange.angle), up = f.flange.way === "up";
  const nc = -f.setback, zc = t + R, L = f.flange.height - f.setback; // arc centre, and the straight leg past the arc
  const at = (r: number, th: number): [number, number] => { const z = zc - r * Math.cos(th); return [nc + r * Math.sin(th), up ? z : t - z]; };
  const dir: [number, number] = [Math.cos(A), up ? Math.sin(A) : -Math.sin(A)];
  const out = (p: [number, number]): [number, number] => [p[0] + L * dir[0], p[1] + L * dir[1]];
  const q0 = at(R + t, 0), q1 = at(R + t, A), p0 = at(R, 0), p1 = at(R, A);
  const arc = draw(q0).threePointsArcTo(q1, at(R + t, A / 2));
  return (bend === undefined ? arc.lineTo(out(q1)).lineTo(out(p1)).lineTo(p1) : arc.lineTo(p1)).threePointsArcTo(p0, at(R, A / 2)).close();
}

/** The folded part as one solid: base at Z 0 and plate thickness t, flanges rising (up) or dropping (down) at their angle. partWay: for the checks, take a flange that does not run its whole edge. pieces: gets what was joined, the bends round a corner relief apart, as they may lie over the rest. */
export function foldedSolid(g: CutSheet, partWay = false, pieces?: { joined: Shape3D[]; over: Shape3D[] }): Shape3D {
  const { w, h } = g.plate, t = g.row.t;
  const cut = { bottom: 0, right: 0, top: 0, left: 0 };
  let whole = true;
  for (const f of g.flanges) {
    if (f.a !== 0 || Math.abs(f.b - edgeLength(g.plate, f.flange.edge)) > 1e-9) whole = false; // CAD: 1e-9 in, float noise on the edge length
    cut[f.flange.edge] = f.setback;
  }
  if (!whole && !partWay && !g.cuts && !g.notches) throw new Refusal("A folded STEP of a flange that does not run the whole edge is not built yet.");
  const flat = () => {
    // A slot's wall a hair from where a bend starts is moved onto it: the strip of plate between them is too thin for the
    // modeller, which drops it and with it the join of the plate and that lip.
    const pts = foldedSteel(g).flat.map((p): [number, number] => [p[0], p[1]]);
    for (const f of g.flanges) {
      const k = f.flange.edge === "bottom" || f.flange.edge === "top" ? 1 : 0, start = edgePoint(g.plate, f.flange.edge, 0, -f.setback)[k];
      for (const p of pts) if (Math.abs(p[k] - start) < HAIR) p[k] = start;
    }
    // That leaves an edge that runs out and back over itself: take out a point the outline turns back at, or stays at.
    for (let i = 0; i < pts.length;) {
      const a = pts.at(i - 1)!, b = pts[i]!, c = pts[(i + 1) % pts.length]!;
      const back = [0, 1].some((k) => a[k] === b[k] && b[k] === c[k] && (a[1 - k]! - b[1 - k]!) * (c[1 - k]! - b[1 - k]!) > 0);
      if (back || Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-9) { pts.splice(i, 1); i = Math.max(0, i - 1); } // CAD: 1e-9 in, a line of no length
      else i++;
    }
    return loop(pts.map((a, i) => ({ kind: "line" as const, a, b: pts[(i + 1) % pts.length]! })));
  };
  const cuts = (g.cuts ?? []).filter(c => !c.edge).map(c => roundRect(c.w, c.h, c.r).translate(c.x, c.y));
  let body = piercedPlate(whole ? rect(cut.left, cut.bottom, w - cut.right, h - cut.top) : flat(), cuts, t);
  for (const n of g.notches ?? []) {
    const x = n.at - n.w / 2, y = n.at + n.w / 2;
    const notch = n.edge === "bottom" ? rect(x, 0, y, n.depth) : n.edge === "top" ? rect(x, h - n.depth, y, h)
      : n.edge === "left" ? rect(0, x, n.depth, y) : rect(w - n.depth, x, w, y);
    body = body.cut(notch.sketchOnPlane("XY").extrude(t) as unknown as Shape3D);
  }
  pieces?.joined.push(body);
  g.flanges.forEach((f, i) => {
    const e = f.flange.edge;
    const [ox, oy] = edgePoint(g.plate, e, f.b, 0), [sx, sy] = edgePoint(g.plate, e, f.b + 1, 0), [nx, ny] = edgePoint(g.plate, e, f.b, 1);
    const along: [number, number, number] = [sx - ox, sy - oy, 0]; // the plane faces back toward the flange's start, so its up is Z
    const out: [number, number, number] = [nx - ox, ny - oy, 0];
    /** The cross-section along the edge from one place to another. */
    const run = (from: number, to: number, bend?: number) => {
      const [x, y] = edgePoint(g.plate, e, to, 0);
      return crossSection(g, i, bend).sketchOnPlane(new Plane([x, y, 0], out, [-along[0], -along[1], 0])).extrude(to - from) as unknown as Shape3D;
    };
    // Tools on this lip cannot reach a different face leaning over it.
    const tools: Shape3D[] = [];
    let leg = run(f.a, f.b);
    for (const c of g.cuts ?? []) if (c.edge === e) {
      // The inner tangent of an up bend and the outer tangent of a down bend face along
      // the cutting normal (edge direction crossed with the rising or falling leg).
      const angle = rad(f.flange.angle), sn = Math.sin(angle), cs = Math.cos(angle), up = f.flange.way === "up";
      const R = g.row.inside_r, radius = up ? R : R + t, straight = c.y - f.setback;
      const [x, y] = edgePoint(g.plate, e, c.x, -f.setback + radius * sn + straight * cs);
      const z = t + R - radius * cs + straight * sn, tilt = up ? sn : -sn;
      const plane = new Plane([x, y, up ? z : t - z], along, [out[0] * tilt, out[1] * tilt, -cs]);
      tools.push(roundRect(c.w, c.h, c.r).sketchOnPlane(plane).extrude(t) as unknown as Shape3D);
    }
    if (tools.length) leg = leg.cut(tools.length === 1 ? tools[0]! : makeCompound(tools) as Shape3D);
    pieces?.joined.push(leg);
    body = body.fuse(leg);
    if (!partWay && whole) return;
    // Beside a corner relief the flat's circle comes back toward the corner as the bend starts, so the steel reaches further
    // there than the leg does: fuse that much of the bend over its widest run, which is where it starts.
    const far = (rad(f.flange.angle) * (f.allowance - f.setback)) / f.allowance; // past this the circle is back at the leg's end
    for (const [after, from, to] of [[EDGES[(EDGES.indexOf(e) + 3) % 4], f.a, -1], [e, f.b, 1]] as const) { // CAD: the corner before this edge, and the one after
      const c = g.corners.find((x) => x.after === after);
      const extra = c ? Math.sqrt(c.r ** 2 - f.d ** 2) - Math.sqrt(c.r ** 2 - (f.setback - f.d) ** 2) : 0;
      if (!(extra > 1e-6)) continue; // CAD: 1e-6 in, far under what the check reads; past 90 degrees it can be no number
      const more = run(Math.min(from, from + to * extra), Math.max(from, from + to * extra), far);
      pieces?.over.push(more);
      body = body.fuse(more);
    }
  });
  return body;
}

/** The folded part, if the modeller made one valid solid of it with all its steel. It can lose the plate and still call the rest valid. */
function wholeFold(g: SheetGeom): Shape3D | undefined {
  const pieces = { joined: [] as Shape3D[], over: [] as Shape3D[] }, s = foldedSolid(g, false, pieces);
  if (((s as Partial<Compound>).solids?.length ?? 1) !== 1) return undefined; // a lone solid has no list of its own
  const check = new (getOC().BRepCheck_Analyzer)(s.wrapped);
  try { if (!check.IsValid()) return undefined; } finally { check.delete(); }
  const sum = (list: Shape3D[]) => list.reduce((v, p) => v + measureVolume(p), 0), least = sum(pieces.joined), v = measureVolume(s);
  return v > least - LOST && v < least + sum(pieces.over) + LOST ? s : undefined;
}

/** The STEP the forming shop gets: the folded part and, beside it, the flat pattern, one named product each. Refused if the fold is not one valid solid with all its steel. */
export function sheetStep(g: SheetGeom, f: FlatPattern, name: string): Blob {
  const folded = wholeFold(g);
  if (!folded) throw new Refusal(`"${name}" did not fold into one sound piece, so no STEP file was written. Change where one of its flanges stops, or its angle, by a little and try again.`);
  return stepOfBodies([{ name: `${name} / folded`, shape: folded }, { name: `${name} / flat`, shape: flatSolid(f, g.row.t) }]);
}
