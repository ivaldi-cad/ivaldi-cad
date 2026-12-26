// D9: the STEP files a forming shop gets with the flat DXF: the flat pattern as a plate, and the folded part, in inches.
// The folded part is the plate (pulled back by each bend's setback) plus each flange cut as its true cross-section: the bend arc
// at the row's inside radius, then the straight leg, extruded along the edge.
// shortcut: beside a corner relief the bend keeps the leg's run all the way round, where the flat's circle stops it short, so
// inside that notch the shape is over the part, never under it: the safe side, at worst a clash that is not there. On 3/16
// plate it is up to 0.05 in over with bends to 90 degrees, and up to 0.6 in with one past that (135 beside a shallow one). Cut
// the relief into the bend when a part has to sit in that notch.
import { cast, CompoundSketch, getOC, makeCompound, Plane, Transformation, draw, type Compound, type Sketch, type Drawing, type Shape3D } from "replicad";
import { cross, EDGES, Refusal, edgeLength, edgePoint, foldedSteel, type Corner, type CutSheet, type FlangeGeom, type FlatPattern, type SheetGeom, type SheetPart } from "@gerarden-cad/core";
import { loop, rect, roundRect } from "./draw2d.ts";
import { stepOfBodies } from "./solid.ts";
import { measureVolume } from "./volume.ts";

const HAIR = 1e-6; // CAD: in, the modeller loses a strip under 0.0000005 in wide and keeps every wider one (step 2.9j)
const LOST = 1e-4; // CAD: cubic in, a sixth of a 1/8 in hole in 16 ga, and over the 0.00006 one corner's straight pieces were seen to add
const rad = (d: number) => (d * Math.PI) / 180; // CAD: degrees to radians

/** How much wider a bend is where it starts than where its lip runs, beside a round corner relief. Past 90 degrees it can be no number. */
const wider = (f: FlangeGeom, c: Corner) => Math.sqrt(c.r ** 2 - f.d ** 2) - Math.sqrt(c.r ** 2 - (f.setback - f.d) ** 2);
/** How far round the bend that circle is back at the lip's end. */
const backAt = (f: FlangeGeom) => (rad(f.flange.angle) * (f.allowance - f.setback)) / f.allowance;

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

/** The folded part as one solid: base at Z 0 and plate thickness t, flanges rising (up) or dropping (down) at their angle. _partWay: read no more, a flange that stops short is folded for everyone (step 3.1i); the checks still pass it. */
export function foldedSolid(g: CutSheet, _partWay = false): Shape3D {
  const { w, h } = g.plate, t = g.row.t;
  const cut = { bottom: 0, right: 0, top: 0, left: 0 };
  let whole = true;
  for (const f of g.flanges) {
    if (f.a !== 0 || Math.abs(f.b - edgeLength(g.plate, f.flange.edge)) > 1e-9) whole = false; // CAD: 1e-9 in, float noise on the edge length
    cut[f.flange.edge] = f.setback;
  }
  const flat = () => {
    // Where a lip stops beside one that runs to their corner, its slot's wall can be a hair from where that one's bend starts.
    // The wall is moved onto it: the strip of plate between them is too thin for the modeller, which drops it and with it the
    // join of the plate and that lip. Nothing else moves: the lip's own end stays where the design puts it.
    const pts = foldedSteel(g).flat.map((p): [number, number] => [p[0], p[1]]);
    for (const f of g.flanges) for (const side of [3, 1]) { // CAD: the edge before this one, and the one after
      const e = f.flange.edge, k = e === "bottom" || e === "top" ? 1 : 0, start = edgePoint(g.plate, e, 0, -f.setback)[k];
      const q = g.flanges.find((x) => x.flange.edge === EDGES[(EDGES.indexOf(e) + side) % 4]); // CAD: four edges
      if (!q || (side === 1 ? f.flange.to : f.flange.from) || !(side === 1 ? q.flange.from : q.flange.to)) continue; // this one runs to the corner, that one stops
      const wall = side === 1 ? q.a - g.row.t : q.b + g.row.t; // the slot is one thickness wide
      if (Math.abs(edgePoint(g.plate, q.flange.edge, wall, 0)[k] - start) >= HAIR) continue;
      for (const n of [0, -q.setback - g.row.t]) {
        const [x, y] = edgePoint(g.plate, q.flange.edge, wall, n);
        for (const p of pts) if (Math.hypot(p[0] - x, p[1] - y) < 1e-9) p[k] = start; // CAD: 1e-9 in, the same corner
      }
    }
    // That leaves an edge that runs out and back over itself: take out a point the outline turns back at, or stays at.
    for (let i = 0; i < pts.length;) {
      const a = pts.at(i - 1)!, b = pts[i]!, c = pts[(i + 1) % pts.length]!;
      const back = [0, 1].some((k) => Math.abs(a[k]! - b[k]!) < 1e-9 && Math.abs(b[k]! - c[k]!) < 1e-9 && (a[1 - k]! - b[1 - k]!) * (c[1 - k]! - b[1 - k]!) > 0); // CAD: 1e-9 in, float noise where a round relief ends on that line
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
    // A lip no higher than its bend has no straight leg: under a hair of one, draw the bend alone.
    let leg = run(f.a, f.b, f.flange.height - f.setback < HAIR ? rad(f.flange.angle) : undefined);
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
    body = body.fuse(leg);
    // Beside a corner relief the flat's circle comes back toward the corner as the bend starts, so the steel reaches further
    // there than the leg does: fuse that much of the bend over its widest run, which is where it starts.
    const far = backAt(f);
    for (const [after, from, to] of [[EDGES[(EDGES.indexOf(e) + 3) % 4], f.a, -1], [e, f.b, 1]] as const) { // CAD: the corner before this edge, and the one after
      const c = g.corners.find((x) => x.after === after);
      const extra = c ? wider(f, c) : 0;
      if (extra > 1e-6) body = body.fuse(run(Math.min(from, from + to * extra), Math.max(from, from + to * extra), far)); // CAD: 1e-6 in, far under what the check reads
    }
  });
  return body;
}

/**
 * The least and the most steel the fold may have, worked out from the flat and not from anything the modeller made: the flat's
 * area, and each bend's arc at half the thickness in place of its allowance. Beside a round corner relief the fold keeps the
 * lip's run where the flat follows the circle, so there it has what lies between the two, and the bend's wider start. Where both
 * bends start past the end of the other's lip, they cross over the corner, and what they share is counted once.
 */
function steelOf(g: SheetGeom, flat: FlatPattern): [number, number] {
  const mid = g.row.inside_r + g.row.t / 2; // CAD: half the thickness
  let area = flat.area, shared = 0;
  for (const f of g.flanges) {
    area += (f.b - f.a) * (rad(f.flange.angle) * mid - f.allowance);
    for (const c of g.corners) if (c.after === f.flange.edge || c.after === EDGES[(EDGES.indexOf(f.flange.edge) + 3) % 4]) { // CAD: the corner after this edge, and the one before
      /** The area under the relief's circle from its middle out to x. */
      const under = (x: number) => (x * Math.sqrt(c.r ** 2 - x ** 2) + c.r ** 2 * Math.asin(x / c.r)) / 2; // CAD: a circle's own formula
      const extra = wider(f, c);
      area += under(f.d) + under(Math.min(c.r, f.setback - f.d)) - f.setback * Math.sqrt(c.r ** 2 - f.d ** 2);
      if (extra > 0) area += extra * backAt(f) * mid;
    }
  }
  for (const c of g.corners) {
    const p = g.flanges.find((f) => f.flange.edge === c.after)!, q = g.flanges.find((f) => f.flange.edge === EDGES[(EDGES.indexOf(c.after) + 1) % 4])!; // CAD: the edge after that one
    shared += Math.max(0, q.setback - (edgeLength(g.plate, c.after) - p.b)) * Math.max(0, p.setback - q.a);
  }
  const stray = LOST * (1 + g.corners.length); // the plate's side of a round relief is drawn in short straight pieces
  return [(area - shared) * g.row.t - stray, area * g.row.t + stray];
}

/** The folded part, if the modeller made one valid solid of it with the right amount of steel; else refused by name. That does not say each hole is in its place. */
function provenFold(g: SheetGeom, flat: FlatPattern, name: string, files: string): Shape3D {
  const no = () => new Refusal(`"${name}" folded into a shape that could not be proven right, so ${files} was written. You could try a small change to where one of its flanges stops, or to its angle or height.`);
  const s = foldedSolid(g), [least, most] = steelOf(g, flat);
  if (((s as Partial<Compound>).solids?.length ?? 1) !== 1) throw no(); // a lone solid has no list of its own
  const check = new (getOC().BRepCheck_Analyzer)(s.wrapped);
  try { if (!check.IsValid()) throw no(); } finally { check.delete(); }
  const v = measureVolume(s);
  if (!(v > least && v < most)) throw no();
  return s;
}

/** A bent plate's proven fold where the design puts it: the kernel's own frame change, from the plate's flat frame to its place. */
export function foldInPlace(p: SheetPart): Shape3D {
  const { o, x, y } = p.place, { geom, flat } = p.sheetMetal!;
  const fold = provenFold(geom, flat, p.name, "no STEP, GLB or STL file");
  return cast(new Transformation().coordSystemChange({ origin: [...o], xDir: [...x], zDir: [...cross(x, y)] }, "reference").transform(fold.wrapped)) as Shape3D;
}

/** The STEP the forming shop gets: the folded part and, clear beside it, the flat pattern, one named product each. Refused if the fold is not one valid solid with the right amount of steel. */
export function sheetStep(g: SheetGeom, f: FlatPattern, name: string): Blob {
  const folded = provenFold(g, f, name, "no STEP file");
  const beside = folded.boundingBox.bounds[1][0] + 1; // CAD: 1 in to the right of the fold, a flat starts at X 0
  return stepOfBodies([{ name: `${name} / folded`, shape: folded }, { name: `${name} / flat`, shape: flatSolid(f, g.row.t).translate(beside, 0, 0) }]);
}
